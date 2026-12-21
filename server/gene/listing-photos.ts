/**
 * The property page's photo gallery: GET /api/properties/:id/photos.
 *
 * A listing's photos are its cover photo plus, when its tour was captured with the phone flow, the room-by-room photos
 * that tour already holds (the "gallery" rooms of its tour.json in S3). Nothing else is added: a listing with only a cover
 * photo returns one photo, and the page then shows no gallery.
 *
 * The tour folder is only read for this bucket and this property's own tours/ folder (resolveGeneratedTourFolder), so a
 * stored URL can never make the server read anything else. Results are kept for ten minutes per listing and tour.
 */
import type { Express, Request, Response } from 'express'
import { storage } from '../storage'
import { buildGallery, type GalleryPhoto } from '@shared/listing-page'
import { NotAGeneratedTourError, readTourObject, resolveGeneratedTourFolder } from '../s3-tour-hosting'

const CACHE_MS = 10 * 60_000
const cache = new Map<string, { at: number; photos: GalleryPhoto[] }>()

interface TourJsonRoom {
    name?: unknown
    mode?: unknown
    photos?: unknown
}

/** Gallery-room photos of a published phone-captured tour, as public URLs. Relative paths only; anything else is dropped. */
export function photosFromTourJson(raw: unknown, folderUrl: string): GalleryPhoto[] {
    const rooms = (raw as { rooms?: unknown })?.rooms
    if (!Array.isArray(rooms)) return []
    const out: GalleryPhoto[] = []
    for (const room of rooms as TourJsonRoom[]) {
        if (room?.mode !== 'gallery' || !Array.isArray(room.photos)) continue
        const name = typeof room.name === 'string' && room.name.trim() ? room.name.trim().slice(0, 60) : 'Room'
        for (const rel of room.photos) {
            if (typeof rel !== 'string' || !/^rooms\/[\w.-]+\/[\w.-]+\.(jpe?g|png|webp)$/i.test(rel) || rel.includes('..')) continue
            out.push({ url: `${folderUrl}${rel}`, caption: name })
        }
    }
    return out
}

async function tourPhotos(tourUrl: string, propertyId: number): Promise<GalleryPhoto[]> {
    let folder: string
    try {
        folder = resolveGeneratedTourFolder(tourUrl, String(propertyId))
    } catch (err) {
        if (err instanceof NotAGeneratedTourError) return []
        throw err
    }
    const body = await readTourObject(`${folder}tour.json`)
    if (!body) return []
    const origin = new URL(tourUrl).origin
    const folderUrl = `${origin}/${folder.split('/').map(encodeURIComponent).join('/')}`
    return photosFromTourJson(JSON.parse(body.toString('utf8')), folderUrl)
}

export function registerListingPhotoRoutes(app: Express): void {
    app.get('/api/properties/:id/photos', async (req: Request, res: Response) => {
        const id = Number(req.params.id)
        if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid property id.' })
        try {
            const property = await storage.getProperty(id)
            if (!property) return res.status(404).json({ message: 'Property not found.' })

            const key = `${id}|${property.imageUrl ?? ''}|${property.tourUrl ?? ''}`
            const hit = cache.get(key)
            if (hit && Date.now() - hit.at < CACHE_MS) return res.set('Cache-Control', 'public, max-age=300').json({ photos: hit.photos })

            let extra: GalleryPhoto[] = []
            if (property.tourUrl && property.hasTour !== false) {
                // A tour that cannot be read still leaves the cover photo; the page must not break over it.
                extra = await tourPhotos(property.tourUrl, id).catch((err) => {
                    console.warn(`[gene/listing-photos] could not read tour photos for listing ${id}:`, err?.message || err)
                    return []
                })
            }
            const photos = buildGallery(property.imageUrl, extra)
            cache.set(key, { at: Date.now(), photos })
            res.set('Cache-Control', 'public, max-age=300').json({ photos })
        } catch (err) {
            console.error('[gene/listing-photos] failed:', err)
            res.status(500).json({ message: 'Could not load photos.' })
        }
    })
}
