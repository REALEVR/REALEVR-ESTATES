/**
 * Everything an agent or owner uploads for a home, kept as they sent it.
 *
 * The site publishes its own smaller, steadied copies; the originals used to be thrown away after that. They are now kept
 * so reels can always be re-cut from the best quality. They stay PRIVATE: phone files can carry the exact place and
 * device they were filmed with, so they live under images/original/ (outside the bucket's public-read policy, see
 * s3-tour-hosting.ts) and only an administrator can open one, through a link that lasts 15 minutes.
 */
import type { Express, Request, Response } from 'express'
import fs from 'fs'
import { nanoid } from 'nanoid'
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { getS3Client } from './s3-util'
import { readCollection, writeCollection, nextId, nowIso } from './gene/store'
import { requireStrictAdmin } from './gene/admin-guard'

const COLLECTION = 'agent_content'
const EXT: Record<string, string> = {
    'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-matroska': 'mkv', 'video/3gpp': '3gp',
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif',
}

export interface AgentContent {
    id: number
    propertyId: number
    kind: 'video' | 'photo'
    room: string
    key: string
    bytes: number
    contentType: string
    createdAt: string
}

/** Keep one original. Give a path (streamed, so big videos never sit in memory) or the bytes. Never throws. */
export async function keepOriginal(propertyId: number, src: { path?: string; buffer?: Buffer; contentType: string; room?: string }): Promise<void> {
    try {
        const contentType = src.contentType.split(';')[0].toLowerCase()
        const ext = EXT[contentType]
        if (!ext || !Number.isInteger(propertyId) || propertyId <= 0) return
        const bytes = src.path ? fs.statSync(src.path).size : src.buffer?.length ?? 0
        if (!bytes) return
        const key = `images/original/agent-content/property_${propertyId}/${nanoid(16)}.${ext}`
        await getS3Client().send(new PutObjectCommand({
            Bucket: process.env.AWS_S3_BUCKET_NAME!,
            Key: key,
            Body: src.path ? fs.createReadStream(src.path) : src.buffer,
            ContentLength: bytes,
            ContentType: contentType,
        }))
        const rows = readCollection<AgentContent>(COLLECTION)
        rows.push({ id: nextId(rows), propertyId, kind: contentType.startsWith('video/') ? 'video' : 'photo', room: (src.room || '').slice(0, 60), key, bytes, contentType, createdAt: nowIso() })
        writeCollection(COLLECTION, rows)
    } catch (err: any) {
        // The agent's upload must still go through if keeping a copy fails.
        console.error('[agent-content] could not keep an original', err?.message)
    }
}

export function originalsFor(propertyId?: number): AgentContent[] {
    const rows = readCollection<AgentContent>(COLLECTION)
    return propertyId ? rows.filter((r) => r.propertyId === propertyId) : rows
}

export function registerAgentContentRoutes(app: Express): void {
    /** [admin] Open one saved original. */
    app.get('/api/admin/agent-content/:id/file', requireStrictAdmin, async (req: Request, res: Response) => {
        const row = originalsFor().find((r) => r.id === Number(req.params.id))
        if (!row) return res.status(404).json({ message: 'That file was not found.' })
        const url = await getSignedUrl(getS3Client(), new GetObjectCommand({ Bucket: process.env.AWS_S3_BUCKET_NAME!, Key: row.key }), { expiresIn: 15 * 60 })
        res.set('Cache-Control', 'no-store').redirect(url)
    })
}
