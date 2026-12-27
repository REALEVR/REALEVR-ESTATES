/**
 * Reels: short upright videos cut from each home's own content, for RealEVR's channels and for the agent.
 *
 * Every home gets up to three different cuts from the same footage, so it can be posted more than once:
 *   tour   the best rooms, named, with the price and place on screen
 *   price  "What UGX 2,000,000 a month gets you in Kyanja"
 *   teaser three quick rooms and a question; the price comes at the end
 * Footage: the agent's video walk-through first, then moving shots filmed from the 360 tour (tour-shots.ts).
 * Pieces are made one at a time and joined at the end, because the server has 1 GB of memory. There is no sound on
 * purpose: TikTok, Instagram and WhatsApp let you add music they have the rights to.
 */
import type { Express, Request, Response, RequestHandler } from 'express'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { nanoid } from 'nanoid'
import QRCode from 'qrcode'
import { storage } from './storage'
import { uploadFileToS3, getS3FileUrl } from './s3-util'
import { readCollection, writeCollection, nextId, nowIso } from './gene/store'
import { requireStrictAdmin } from './gene/admin-guard'
import { originalsFor } from './agent-content'
import { tourRoomShots, SHOT_FPS, SHOT_SEC, type RoomShot } from './tour-shots'
import { availabilityLabel, downloadOwnFile, fontArg, listingUrl, priceLabel, serialRender, shareCaption, wrapText } from './promo-video'

const execFileAsync = promisify(execFile)
const COLLECTION = 'reels'
const MAX_ROOMS = 6
const MIN_ROOMS = 3
const END_SEC = 3
const NIGHTLY_HOMES = 4
const REMAKE_AFTER_DAYS = 30

export type ReelCut = 'tour' | 'price' | 'teaser'
export interface Reel {
    id: number
    propertyId: number
    title: string
    cut: ReelCut
    url: string
    posterUrl: string
    durationSec: number
    caption: string
    createdAt: string
    hidden?: boolean
}

/** Only homes someone can take now: never advertise a rented or not yet empty home, an auction, or one whose listing is gone. */
export function canReel(p: any): boolean {
    if (p?.availableFrom && new Date(p.availableFrom).getTime() > Date.now()) return false
    return !!p && p.isAvailable !== false && !['auctions', 'bank_sales'].includes(String(p.category))
}

export interface CutPlan {
    cut: ReelCut
    rooms: number
    secPerRoom: number
    /** Big words over the opening shots. */
    hook: string
    /** Price and place stay on screen (otherwise they are kept for the end). */
    details: boolean
}

/** Which cuts this home gets, given how many rooms were filmed. */
export function planCuts(p: any, rooms: number): CutPlan[] {
    if (rooms < MIN_ROOMS) return []
    const area = String(p.location || '').split(',').map((s: string) => s.trim()).filter(Boolean).pop() || ''
    const plans: CutPlan[] = [{ cut: 'tour', rooms: Math.min(rooms, MAX_ROOMS), secPerRoom: SHOT_SEC, hook: '', details: true }]
    if (Number(p.price) > 0 && area) {
        const per = p.category === 'rental_units' ? ' a month' : p.category === 'bnbs' || p.category === 'furnished_houses' ? ' a night' : ''
        const amount = `${p.currency || 'UGX'} ${Number(p.price).toLocaleString('en-US')}`
        plans.push({ cut: 'price', rooms: Math.min(rooms, 4), secPerRoom: 2.6, hook: `What ${amount}${per} gets you in ${area}`, details: false })
    }
    plans.push({ cut: 'teaser', rooms: 3, secPerRoom: 2, hook: 'Would you live here?', details: false })
    return plans
}

async function ffmpeg(cwd: string, args: string[]): Promise<void> {
    await execFileAsync('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', ...args], { cwd, maxBuffer: 16 * 1024 * 1024, timeout: 10 * 60 * 1000 })
}

/** Rooms from the agent's own video walk-through, one short shot per stop. */
async function walkthroughShots(p: any, work: string, max: number): Promise<RoomShot[]> {
    const video = Array.isArray(p.videos) && p.videos.length ? p.videos[p.videos.length - 1] : null
    if (!video?.url || !(await downloadOwnFile(video.url, path.join(work, 'walk.mp4'), 200 * 1024 * 1024))) return []
    const length = Number(video.durationSec) || 0
    const stops = (Array.isArray(video.chapters) ? video.chapters : []).filter((c: any) => Number.isFinite(Number(c?.t)) && Number(c.t) + 0.5 + SHOT_SEC <= length)
    const shots: RoomShot[] = []
    for (const stop of stops.slice(0, max)) {
        const file = `walk_${shots.length}.mp4`
        await ffmpeg(work, [
            '-ss', (Number(stop.t) + 0.5).toFixed(2), '-t', String(SHOT_SEC), '-i', 'walk.mp4',
            '-filter_complex',
            `[0:v]fps=${SHOT_FPS},split[a][b];[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=24:2,eq=brightness=-0.12[bg];` +
                `[b]scale=1080:1920:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p[v]`,
            '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-threads', '2', file,
        ])
        shots.push({ file: path.join(work, file), label: String(stop.label || '') })
    }
    return shots
}

const ENCODE = ['-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-r', String(SHOT_FPS), '-threads', '2', '-video_track_timescale', '12800']

async function renderCut(p: any, plan: CutPlan, shots: RoomShot[], work: string): Promise<{ file: string; poster: string; durationSec: number }> {
    const font = fontArg()
    let n = 0
    // Words go through files (textfile=, expansion=none), so nothing an owner types is read as ffmpeg syntax.
    const text = (value: string, style: string) => {
        const f = `${plan.cut}_t${n++}.txt`
        fs.writeFileSync(path.join(work, f), value, 'utf8')
        return `drawtext=${font}:expansion=none:textfile=${f}:${style}`
    }
    const parts: string[] = []
    for (let i = 0; i < plan.rooms; i++) {
        const filters: string[] = []
        if (plan.details) {
            filters.push('drawbox=x=0:y=ih-560:w=iw:h=560:color=black@0.5:t=fill')
            filters.push(text(` ${availabilityLabel(p)} `, 'fontsize=46:fontcolor=0x0b1220:box=1:boxcolor=0xf5c469:boxborderw=20:x=60:y=230'))
            filters.push(text(wrapText(p.title, 26, 2), 'fontsize=58:fontcolor=white:line_spacing=12:x=60:y=h-520'))
            filters.push(text(priceLabel(p), 'fontsize=56:fontcolor=0xf5c469:x=60:y=h-350'))
            filters.push(text(wrapText(p.location || '', 34, 1), 'fontsize=38:fontcolor=white@0.9:x=60:y=h-265'))
        } else if (i < 2) {
            const hook = wrapText(plan.hook, 19, 4)
            filters.push(text(hook, 'fontsize=84:fontcolor=white:borderw=5:bordercolor=black@0.65:line_spacing=16:x=60:y=300'))
        }
        if (shots[i].label) filters.push(text(` ${shots[i].label} `, `fontsize=40:fontcolor=white:box=1:boxcolor=0x0b1220@0.75:boxborderw=16:x=60:y=h-${plan.details ? 660 : 420}`))
        const part = `${plan.cut}_${i}.mp4`
        await ffmpeg(work, ['-i', shots[i].file, '-t', String(plan.secPerRoom), '-vf', filters.join(',') || 'null', ...ENCODE, part])
        parts.push(part)
    }

    // The last card: price, place, link and QR code.
    const logo = path.join(process.cwd(), 'client', 'src', 'assets', 'logo-icon.png')
    const hasLogo = fs.existsSync(logo)
    const centre = 'x=(w-text_w)/2'
    const card = [
        text(plan.cut === 'teaser' ? 'Take the 360 tour' : 'Walk through it in 360', `fontsize=60:fontcolor=white:${centre}:y=380`),
        text(wrapText(p.title, 30, 2).split('\n')[0], `fontsize=46:fontcolor=white@0.85:${centre}:y=480`),
        text(priceLabel(p), `fontsize=58:fontcolor=0xf5c469:${centre}:y=560`),
        text(wrapText(p.location || '', 34, 1), `fontsize=40:fontcolor=white@0.85:${centre}:y=650`),
        text(listingUrl(p.id).replace(/^https?:\/\//, ''), `fontsize=38:fontcolor=white:${centre}:y=1220`),
        text('RealEVR Estates', `fontsize=48:fontcolor=0xf5c469:${centre}:y=1320`),
    ].join(',')
    await QRCode.toFile(path.join(work, 'qr.png'), listingUrl(p.id), { width: 420, margin: 1, color: { dark: '#0b1220', light: '#ffffff' } })
    await ffmpeg(work, [
        '-f', 'lavfi', '-i', `color=c=0x0b1220:s=1080x1920:d=${END_SEC}:r=${SHOT_FPS}`, '-i', 'qr.png', ...(hasLogo ? ['-i', logo] : []),
        '-filter_complex',
        `[0:v]${card}[t];[t][1:v]overlay=(W-w)/2:750${hasLogo ? '[q];[2:v]scale=170:-1,format=rgba,lutrgb=r=255:g=255:b=255[l];[q][l]overlay=(W-w)/2:180' : ''},fade=t=in:st=0:d=0.25,format=yuv420p[v]`,
        '-map', '[v]', '-t', String(END_SEC), ...ENCODE, `${plan.cut}_end.mp4`,
    ])
    parts.push(`${plan.cut}_end.mp4`)

    fs.writeFileSync(path.join(work, `${plan.cut}.list`), parts.map((f) => `file '${f}'`).join('\n'))
    const file = path.join(work, `${plan.cut}.mp4`)
    // A silent track, because some apps refuse a video without one.
    await ffmpeg(work, [
        '-f', 'concat', '-safe', '0', '-i', `${plan.cut}.list`, '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
        '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '64k', '-shortest', '-movflags', '+faststart', '-map_metadata', '-1', `${plan.cut}.mp4`,
    ])
    const poster = path.join(work, `${plan.cut}.jpg`)
    await ffmpeg(work, ['-ss', '1', '-i', `${plan.cut}.mp4`, '-frames:v', '1', '-vf', 'scale=540:-2', '-q:v', '4', `${plan.cut}.jpg`])
    return { file, poster, durationSec: Math.round(plan.rooms * plan.secPerRoom + END_SEC) }
}

/** Film and cut a home's reels into `work`, without saving them anywhere. */
export async function cutReels(p: any, work: string): Promise<{ plan: CutPlan; file: string; poster: string; durationSec: number }[]> {
    const shots = await walkthroughShots(p, work, MAX_ROOMS)
    if (shots.length < MAX_ROOMS) shots.push(...(await tourRoomShots(p, work, MAX_ROOMS - shots.length)))
    const out = []
    for (const plan of planCuts(p, shots.length)) out.push({ plan, ...(await renderCut(p, plan, shots, work)) })
    return out
}

/** Make a home's reels and keep them; the previous set stays in storage but is replaced in the lists. */
export function makeReels(propertyId: number): Promise<number> {
    return serialRender(async () => {
        const p: any = await storage.getProperty(propertyId)
        if (!canReel(p)) return 0
        const work = fs.mkdtempSync(path.join(os.tmpdir(), 'realevr-reel-'))
        try {
            const made: Omit<Reel, 'id'>[] = []
            for (const { plan, file, poster, durationSec } of await cutReels(p, work)) {
                const base = `promos/property_${propertyId}/reel_${plan.cut}_${nanoid(8)}`
                await uploadFileToS3(`${base}.mp4`, fs.readFileSync(file), 'video/mp4')
                await uploadFileToS3(`${base}.jpg`, fs.readFileSync(poster), 'image/jpeg')
                made.push({
                    propertyId, title: String(p.title || '').trim(), cut: plan.cut, url: getS3FileUrl(`${base}.mp4`), posterUrl: getS3FileUrl(`${base}.jpg`),
                    durationSec, caption: plan.hook ? `${plan.hook}\n\n${shareCaption(p)}` : shareCaption(p), createdAt: nowIso(),
                })
            }
            if (made.length) {
                const rows = readCollection<Reel>(COLLECTION).filter((r) => r.propertyId !== propertyId)
                for (const m of made) rows.push({ id: nextId(rows), ...m })
                writeCollection(COLLECTION, rows)
            }
            console.log(`[reels] ${made.length} made for ${propertyId}`)
            return made.length
        } finally {
            fs.rm(work, { recursive: true, force: true }, () => {})
        }
    })
}

const waiting = new Set<number>()
/** Queue a home's reels in the background; asking twice makes them once. */
export function makeReelsSoon(propertyId: number): boolean {
    if (waiting.has(propertyId)) return false
    waiting.add(propertyId)
    void makeReels(propertyId)
        .catch((e) => console.error(`[reels] failed for ${propertyId}:`, String(e?.message).slice(0, 300)))
        .finally(() => waiting.delete(propertyId))
    return true
}

let nightly = false
/** Each night, a few homes: those never done first, then the oldest set. A few at a time, so the site stays fast. */
export async function runNightlyReels(): Promise<void> {
    if (nightly) return
    nightly = true
    try {
        const last = new Map<number, string>()
        for (const r of readCollection<Reel>(COLLECTION)) if (r.createdAt > (last.get(r.propertyId) ?? '')) last.set(r.propertyId, r.createdAt)
        const cutoff = new Date(Date.now() - REMAKE_AFTER_DAYS * 86_400_000).toISOString()
        const due = (await storage.getAllProperties())
            .filter((p: any) => canReel(p) && (last.get(Number(p.id)) ?? '') < cutoff)
            .sort((a: any, b: any) => (last.get(Number(a.id)) ?? '').localeCompare(last.get(Number(b.id)) ?? '') || Number(b.id) - Number(a.id))
        let made = 0
        for (const p of due) {
            if (made >= NIGHTLY_HOMES) break
            if (await makeReels(Number(p.id)).catch((e) => (console.error(`[reels] failed for ${p.id}:`, String(e?.message).slice(0, 300)), 0))) made++
        }
    } finally {
        nightly = false
    }
}

export function registerReelRoutes(app: Express, ownerOrAdminOfProperty: RequestHandler): void {
    /** [admin] Every reel, every home and what its agent has uploaded. */
    app.get('/api/admin/reels', requireStrictAdmin, async (_req: Request, res: Response) => {
        const homes = (await storage.getAllProperties()) as any[]
        const available = new Set(homes.filter(canReel).map((p) => Number(p.id)))
        const originals = originalsFor()
        res.json({
            // A home that has been rented or taken down drops out of the list, so nobody posts it by mistake.
            reels: readCollection<Reel>(COLLECTION).filter((r) => !r.hidden && available.has(r.propertyId)).reverse(),
            homes: homes.filter(canReel).map((p) => ({ id: Number(p.id), title: p.title, making: waiting.has(Number(p.id)) })),
            originals: originals.map(({ key: _key, ...o }) => ({ ...o, title: homes.find((p) => Number(p.id) === o.propertyId)?.title ?? 'Listing removed' })).reverse(),
        })
    })

    /** [admin] Make (or remake) one home's reels now. */
    app.post('/api/admin/reels/:id', requireStrictAdmin, async (req: Request, res: Response) => {
        const p = await storage.getProperty(Number(req.params.id))
        if (!canReel(p)) return res.status(400).json({ message: 'This home is not available, so no reels are made for it.' })
        makeReelsSoon(Number(req.params.id))
        res.status(202).json({ started: true })
    })

    /** [admin] Take a reel you do not like out of every list. */
    app.delete('/api/admin/reels/:id', requireStrictAdmin, (req: Request, res: Response) => {
        const rows = readCollection<Reel>(COLLECTION)
        const row = rows.find((r) => r.id === Number(req.params.id))
        if (!row) return res.status(404).json({ message: 'That reel was not found.' })
        row.hidden = true
        writeCollection(COLLECTION, rows)
        res.json({ ok: true })
    })

    /** [owner/admin] The reels made for this home. */
    app.get('/api/properties/:id/reels', ownerOrAdminOfProperty, async (req: Request, res: Response) => {
        const p = await storage.getProperty(Number(req.params.id))
        res.json(canReel(p) ? readCollection<Reel>(COLLECTION).filter((r) => r.propertyId === Number(req.params.id) && !r.hidden) : [])
    })
}
