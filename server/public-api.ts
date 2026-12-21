/**
 * Public API for partner websites and apps, plus share links and an embeddable listing card.
 *
 *   GET /api/public/v1/listings            available listings (filters: category, location, country, limit, offset)
 *   GET /api/public/v1/listings/:id        one listing
 *   GET /api/public/v1/listings/:id/share  caption, promo video and ready-made share links (WhatsApp, Facebook, X, Telegram)
 *   GET /api/oembed?url=...                oEmbed, so pasting a listing link into a CMS shows the card
 *   GET /embed/listing/:id                 the card itself, for an <iframe>
 *
 * Read-only, no sign-in, open to any origin, rate-limited per visitor. Only public fields leave: never the owner's
 * contact details, payout number or internal flags. Links carry ?ref=<partner> when a partner passes one.
 */
import type { Express, Request, Response, NextFunction } from 'express'
import { storage } from './storage'
import { rateLimit } from './lib/security'
import { listingUrl, priceLabel, availabilityLabel, shareCaption, publicBaseUrl } from './promo-video'
import { tidyListingLocation, tidyListingTitle } from '../shared/listing-text'

const CATEGORIES = new Set(['rental_units', 'for_sale', 'bank_sales', 'bnbs'])

function refParam(req: Request): string {
    const ref = typeof req.query.ref === 'string' ? req.query.ref : ''
    return /^[A-Za-z0-9_-]{1,40}$/.test(ref) ? ref : ''
}

function withRef(url: string, ref: string): string {
    return ref ? `${url}?ref=${encodeURIComponent(ref)}` : url
}

export function toPublicListing(p: any, ref = '') {
    const videos = Array.isArray(p.videos) ? p.videos : []
    return {
        id: p.id,
        title: tidyListingTitle(p.title),
        category: p.category,
        propertyType: p.propertyType ?? null,
        location: tidyListingLocation(p.location),
        country: p.country ?? null,
        latitude: p.latitude ?? null,
        longitude: p.longitude ?? null,
        price: Number(p.price) || null,
        currency: p.currency || 'UGX',
        priceLabel: priceLabel(p),
        bedrooms: p.bedrooms ?? null,
        bathrooms: p.bathrooms ?? null,
        squareMeters: p.squareMeters ?? null,
        amenities: Array.isArray(p.amenities) ? p.amenities : [],
        description: typeof p.description === 'string' ? p.description.slice(0, 2000) : '',
        isAvailable: p.isAvailable !== false,
        availability: availabilityLabel(p),
        availableFrom: p.availableFrom ?? null,
        imageUrl: p.imageUrl ?? null,
        hasVirtualTour: !!p.hasTour,
        videos: videos.map((v: any) => ({ url: v.url, posterUrl: v.posterUrl, durationSec: v.durationSec })),
        promoVideo: p.promoVideo ? { url: p.promoVideo.url, posterUrl: p.promoVideo.posterUrl, durationSec: p.promoVideo.durationSec } : null,
        url: withRef(listingUrl(p.id), ref),
        embedUrl: `${publicBaseUrl()}/embed/listing/${p.id}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`,
    }
}

export function shareLinks(p: any, ref = '') {
    const url = withRef(listingUrl(p.id), ref)
    const caption = shareCaption(p).replace(listingUrl(p.id), url)
    const enc = encodeURIComponent
    return {
        url,
        caption,
        videoUrl: p.promoVideo?.url ?? null,
        posterUrl: p.promoVideo?.posterUrl ?? p.imageUrl ?? null,
        links: {
            whatsapp: `https://wa.me/?text=${enc(caption)}`,
            facebook: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`,
            x: `https://twitter.com/intent/tweet?text=${enc(`${p.title} · ${priceLabel(p)}`)}&url=${enc(url)}`,
            telegram: `https://t.me/share/url?url=${enc(url)}&text=${enc(`${p.title} · ${priceLabel(p)}`)}`,
            linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`,
            email: `mailto:?subject=${enc(p.title)}&body=${enc(caption)}`,
        },
        // Instagram and TikTok have no web share link: download the video, post it, paste the caption.
        manual: ['instagram', 'tiktok'],
    }
}

const esc = (s: unknown) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

function openCors(_req: Request, res: Response, next: NextFunction) {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
    res.setHeader('Cache-Control', 'public, max-age=120')
    next()
}

async function findListing(idRaw: string): Promise<any | null> {
    if (!/^\d{1,15}$/.test(idRaw)) return null
    const p: any = await storage.getProperty(Number(idRaw))
    return p ?? null
}

export function registerPublicApiRoutes(app: Express): void {
    const limiter = rateLimit({ windowMs: 60_000, max: 120, name: 'public-api', message: 'Too many requests. Slow down a little.' })
    app.options(['/api/public/v1/*', '/api/oembed'], openCors, (_req, res) => res.sendStatus(204))

    app.get('/api/public/v1/listings', openCors, limiter, async (req: Request, res: Response) => {
        try {
            const ref = refParam(req)
            const category = typeof req.query.category === 'string' && CATEGORIES.has(req.query.category) ? req.query.category : null
            const location = typeof req.query.location === 'string' ? req.query.location.toLowerCase().slice(0, 80) : ''
            const country = typeof req.query.country === 'string' ? req.query.country.toLowerCase().slice(0, 60) : ''
            const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20))
            const offset = Math.max(0, Number(req.query.offset) || 0)
            const all = ((await storage.getAllProperties()) as any[])
                .filter((p) => p.isAvailable !== false)
                .filter((p) => !category || p.category === category)
                .filter((p) => !location || String(p.location || '').toLowerCase().includes(location))
                .filter((p) => !country || String(p.country || '').toLowerCase() === country)
                .sort((a, b) => Number(b.id) - Number(a.id))
            res.json({
                total: all.length,
                limit,
                offset,
                listings: all.slice(offset, offset + limit).map((p) => toPublicListing(p, ref)),
            })
        } catch (err) {
            console.error('[public-api] list failed', err)
            res.status(500).json({ message: 'Could not load listings.' })
        }
    })

    app.get('/api/public/v1/listings/:id', openCors, limiter, async (req: Request, res: Response) => {
        const p = await findListing(req.params.id)
        if (!p) return res.status(404).json({ message: 'Listing not found.' })
        res.json(toPublicListing(p, refParam(req)))
    })

    app.get('/api/public/v1/listings/:id/share', openCors, limiter, async (req: Request, res: Response) => {
        const p = await findListing(req.params.id)
        if (!p) return res.status(404).json({ message: 'Listing not found.' })
        res.json(shareLinks(p, refParam(req)))
    })

    app.get('/api/oembed', openCors, limiter, async (req: Request, res: Response) => {
        const raw = typeof req.query.url === 'string' ? req.query.url : ''
        const m = raw.match(/\/property\/(\d{1,15})(?:[/?#]|$)/)
        const p = m ? await findListing(m[1]) : null
        if (!p) return res.status(404).json({ message: 'Unknown listing link.' })
        const width = Math.min(600, Math.max(280, Number(req.query.maxwidth) || 400))
        const height = Math.round(width * 1.6)
        res.json({
            version: '1.0',
            type: 'rich',
            provider_name: 'RealEVR Estates',
            provider_url: publicBaseUrl(),
            title: `${p.title} · ${priceLabel(p)}`,
            thumbnail_url: p.promoVideo?.posterUrl ?? p.imageUrl ?? undefined,
            width,
            height,
            html: `<iframe src="${esc(`${publicBaseUrl()}/embed/listing/${p.id}`)}" width="${width}" height="${height}" style="border:0;border-radius:12px;max-width:100%" loading="lazy" allow="fullscreen" title="${esc(p.title)}"></iframe>`,
        })
    })

    app.get('/embed/listing/:id', limiter, async (req: Request, res: Response) => {
        const p = await findListing(req.params.id)
        if (!p) return res.status(404).send('Listing not found.')
        const ref = refParam(req)
        const url = withRef(listingUrl(p.id), ref || 'embed')
        const video = p.promoVideo?.url ?? (Array.isArray(p.videos) && p.videos.length ? p.videos[p.videos.length - 1].url : null)
        const poster = p.promoVideo?.posterUrl ?? p.imageUrl ?? ''
        // Any site may show this card, so it drops the site-wide SAMEORIGIN framing rule for this page only.
        res.removeHeader('X-Frame-Options')
        res.setHeader('Content-Security-Policy', "frame-ancestors *; default-src 'none'; img-src https: data:; media-src https:; style-src 'unsafe-inline'")
        res.setHeader('Cache-Control', 'public, max-age=300')
        res.type('html').send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#0b1220;color:#fff}
.card{display:flex;flex-direction:column;height:100vh}.media{position:relative;flex:1;min-height:0;background:#000}
.media video,.media img{width:100%;height:100%;object-fit:cover;display:block}
.badge{position:absolute;top:12px;left:12px;background:#f5c469;color:#0b1220;font-weight:700;font-size:12px;letter-spacing:.06em;padding:6px 10px;border-radius:999px}
.info{padding:14px 16px 16px}.t{font-size:17px;font-weight:700;margin:0 0 4px}.p{color:#f5c469;font-weight:700;margin:0 0 2px}.l{opacity:.8;font-size:14px;margin:0 0 12px}
a.btn{display:block;text-align:center;background:#f5c469;color:#0b1220;text-decoration:none;font-weight:700;padding:11px;border-radius:10px}
.by{display:block;text-align:center;font-size:11px;opacity:.6;margin-top:8px;color:#fff;text-decoration:none}
</style></head><body><div class="card"><div class="media">
${video ? `<video src="${esc(video)}" poster="${esc(poster)}" muted autoplay loop playsinline controls></video>` : poster ? `<img src="${esc(poster)}" alt="">` : ''}
<span class="badge">${esc(availabilityLabel(p))}</span></div>
<div class="info"><p class="t">${esc(p.title)}</p><p class="p">${esc(priceLabel(p))}</p><p class="l">${esc(p.location)}</p>
<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">View and book on RealEVR</a>
<a class="by" href="${esc(withRef(publicBaseUrl(), ref || 'embed'))}" target="_blank" rel="noopener">List your property free on RealEVR Estates</a></div></div></body></html>`)
    })
}
