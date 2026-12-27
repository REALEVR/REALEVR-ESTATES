/**
 * Promo videos: a 9:16 video for each listing, ready for WhatsApp status, TikTok, Instagram/Facebook Reels and Stories.
 *
 * Built with ffmpeg from what the listing already has: short clips from its video walk-through if it has one,
 * otherwise its photos (cover + room photos), gently zooming. Over it: an "AVAILABLE NOW" badge, the title, price and
 * place. It ends on a card with the link to the listing, a QR code and "List your property free on RealEVR".
 *
 * Stored on S3 under promos/property_<id>/ and on the listing as `promoVideo`. Text is passed to ffmpeg through files
 * (textfile=, expansion=none), so nothing an owner types can be read as ffmpeg syntax.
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
import { roomPhotoPaths } from './room-capture'
import { profileHighlights } from './listing-profile'

const execFileAsync = promisify(execFile)
const W = 1080
const H = 1920
const FPS = 30
const PHOTO_SEC = 2.8
const CLIP_SEC = 3
const END_SEC = 3.5
const MAX_SHOTS = 6

export interface PromoVideo {
    url: string
    posterUrl: string
    durationSec: number
    createdAt: string
}

export function publicBaseUrl(): string {
    const v = process.env.PUBLIC_URL || process.env.BASE_URL || process.env.SITE_URL || 'https://estates.realevr.com'
    return v.replace(/\/+$/, '')
}

export function listingUrl(id: number): string {
    return `${publicBaseUrl()}/property/${id}`
}

export function priceLabel(p: any): string {
    const amount = Number(p.price)
    if (!Number.isFinite(amount) || amount <= 0) return 'Price on request'
    const unit = p.category === 'rental_units' ? ' / month' : p.category === 'bnbs' || p.category === 'furnished_houses' ? ' / night' : ''
    return `${p.currency || 'UGX'} ${amount.toLocaleString('en-US')}${unit}`
}

export function availabilityLabel(p: any): string {
    if (p.isAvailable === false) return 'NOT AVAILABLE'
    if (p.category === 'for_sale' || p.category === 'bank_sales') return 'FOR SALE'
    if (p.category === 'bnbs' || p.category === 'furnished_houses') return 'BOOK NOW'
    return 'AVAILABLE NOW'
}

/** The caption owners paste with the video: what it is, the price, its best points, and the link. */
export function shareCaption(p: any, highlights: string[] = profileHighlights(Number(p.id), 4)): string {
    const kind = p.category === 'rental_units' ? 'for rent' : p.category === 'bnbs' || p.category === 'furnished_houses' ? 'to book' : 'for sale'
    const points = highlights.length ? `\n✔ ${highlights.join('\n✔ ')}` : ''
    return `${String(p.title).trim()} is available ${kind} in ${p.location}. ${priceLabel(p)}.${points}\nSee the video walk-through and pay safely on RealEVR: ${listingUrl(p.id)}`
}

export interface PromoOptions {
    /** Changes the headline and the order of the shots, so each month's video looks new. */
    variant?: number
}

const BADGES: Record<string, string[]> = {
    rent: ['AVAILABLE NOW', 'READY TO MOVE IN', 'MOVE IN THIS MONTH'],
    bnb: ['BOOK NOW', 'DATES OPEN', 'BOOK YOUR STAY'],
}
const END_LINES = ['See the video walk-through', 'Take the full video tour', 'Book a viewing today']

export function wrapText(text: string, max: number, lines: number): string {
    const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ')
    const out: string[] = []
    let cur = ''
    for (const w of words) {
        if ((cur + ' ' + w).trim().length > max) {
            if (cur) out.push(cur)
            cur = w
        } else cur = (cur + ' ' + w).trim()
        if (out.length === lines) break
    }
    if (out.length < lines && cur) out.push(cur)
    const joined = out.slice(0, lines)
    if (words.join(' ').length > joined.join(' ').length && joined.length) joined[joined.length - 1] = joined[joined.length - 1].replace(/.{0,2}$/, '…')
    return joined.join('\n')
}

const FONT_CANDIDATES = [
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    'C:/Windows/Fonts/arialbd.ttf',
]
export function fontArg(): string {
    const f = FONT_CANDIDATES.find((c) => fs.existsSync(c))
    // ffmpeg filter values need ':' and '\' escaped; the path is ours, not user input.
    return f ? `fontfile='${f.replace(/\\/g, '/').replace(/:/g, '\\:')}'` : `font='Sans'`
}

/** Only fetch files from our own bucket: an owner-set URL must never make the server call other hosts. */
export async function downloadOwnFile(url: string, dest: string, maxBytes = 25 * 1024 * 1024): Promise<boolean> {
    try {
        const own = new URL(getS3FileUrl('x'))
        const u = new URL(url)
        if (u.protocol !== 'https:' || u.host !== own.host) return false
        const res = await fetch(u, { redirect: 'error' })
        if (!res.ok || Number(res.headers.get('content-length') ?? 0) > maxBytes) return false
        const buf = Buffer.from(await res.arrayBuffer())
        if (buf.length > maxBytes) return false
        fs.writeFileSync(dest, buf)
        return true
    } catch {
        return false
    }
}

type Shot = { kind: 'photo'; file: string } | { kind: 'clip'; file: string; start: number }

async function collectShots(p: any, work: string): Promise<Shot[]> {
    const shots: Shot[] = []
    const video = Array.isArray(p.videos) && p.videos.length ? p.videos[p.videos.length - 1] : null
    if (video?.url) {
        const local = path.join(work, 'walkthrough.mp4')
        if (await downloadOwnFile(video.url, local, 200 * 1024 * 1024)) {
            const stops: number[] = (video.chapters ?? []).map((c: any) => Number(c.t)).filter((t: number) => Number.isFinite(t))
            const duration = Number(video.durationSec) || 30
            const picks = stops.length >= 3 ? stops : [0.1, 0.3, 0.5, 0.7].map((f) => f * duration)
            for (const t of picks.slice(0, MAX_SHOTS)) shots.push({ kind: 'clip', file: local, start: Math.max(0, Math.min(t + 0.5, duration - CLIP_SEC - 0.2)) })
        }
    }
    if (shots.length < 3) {
        if (p.imageUrl) {
            const f = path.join(work, 'cover')
            if (await downloadOwnFile(p.imageUrl, f)) shots.unshift({ kind: 'photo', file: f })
        }
        for (const f of roomPhotoPaths(String(p.id), MAX_SHOTS)) if (shots.length < MAX_SHOTS) shots.push({ kind: 'photo', file: f })
    }
    return shots.slice(0, MAX_SHOTS)
}

// One render at a time: the server has 1 GB of memory.
let queue: Promise<unknown> = Promise.resolve()
export function serialRender<T>(fn: () => Promise<T>): Promise<T> {
    const run = queue.then(fn, fn)
    queue = run.catch(() => {})
    return run
}

export async function renderPromoVideo(
    propertyId: number,
    onProgress: (pct: number, msg: string) => void = () => {},
    opts: PromoOptions = {}
): Promise<PromoVideo> {
    return serialRender(async () => {
        const p: any = await storage.getProperty(propertyId)
        if (!p) throw new Error('Listing not found.')
        const work = fs.mkdtempSync(path.join(os.tmpdir(), 'realevr-promo-'))
        try {
            onProgress(10, 'Gathering photos and video...')
            const collected = await collectShots(p, work)
            if (collected.length === 0) throw new Error('Add a cover photo or a video walk-through first.')
            const variant = Math.max(0, Math.floor(opts.variant || 0))
            const turn = collected.length > 1 ? variant % collected.length : 0
            const shots = [...collected.slice(turn), ...collected.slice(0, turn)]
            const highlights = profileHighlights(propertyId, 3)
            const kindKey = p.category === 'bnbs' || p.category === 'furnished_houses' ? 'bnb' : p.category === 'rental_units' ? 'rent' : ''
            const badgeText = p.isAvailable !== false && kindKey ? BADGES[kindKey][variant % 3] : availabilityLabel(p)
            // Fewer photos: hold each one longer so the video is never too short to watch.
            const nPhotos = shots.filter((s) => s.kind === 'photo').length
            const photoSec = nPhotos <= 1 ? 5 : nPhotos <= 3 ? 4 : PHOTO_SEC

            const font = fontArg()
            const txt = (name: string, value: string) => {
                const f = path.join(work, `${name}.txt`)
                fs.writeFileSync(f, value, 'utf8')
                return `textfile='${f.replace(/\\/g, '/').replace(/:/g, '\\:')}'`
            }
            const badge = txt('badge', ` ${badgeText} `)
            const title = txt('title', wrapText(p.title, 24, 2))
            const price = txt('price', priceLabel(p))
            const place = txt('place', wrapText(p.location || '', 30, 1))
            const endHead = txt('endhead', END_LINES[variant % END_LINES.length])
            const hl = highlights.length ? txt('hl', wrapText(highlights.join('  ·  '), 40, 2)) : ''
            const up = hl ? 110 : 0
            const endUrl = txt('endurl', listingUrl(p.id).replace(/^https?:\/\//, ''))
            const endFoot = txt('endfoot', 'Owners, agents & BnB hosts:\nlist your property FREE on RealEVR')

            const qr = path.join(work, 'qr.png')
            await QRCode.toFile(qr, listingUrl(p.id), { width: 420, margin: 1, color: { dark: '#0b1220', light: '#ffffff' } })
            const logoSrc = path.join(process.cwd(), 'client', 'src', 'assets', 'logo-icon.png')
            const hasLogo = fs.existsSync(logoSrc)

            const args: string[] = ['-hide_banner', '-nostdin', '-y']
            for (const s of shots) {
                if (s.kind === 'clip') args.push('-ss', s.start.toFixed(2), '-t', String(CLIP_SEC), '-i', s.file)
                else args.push('-i', s.file)
            }
            const qrIdx = shots.length
            args.push('-i', qr)
            const logoIdx = hasLogo ? shots.length + 1 : -1
            if (hasLogo) args.push('-i', logoSrc)
            const audioIdx = shots.length + (hasLogo ? 2 : 1)
            args.push('-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo')

            const parts: string[] = []
            const frames = Math.round(photoSec * FPS)
            shots.forEach((s, i) => {
                const cover = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=24:2,eq=brightness=-0.12`
                const fit = `scale=${W}:${H}:force_original_aspect_ratio=decrease`
                if (s.kind === 'photo') {
                    parts.push(
                        `[${i}:v]format=rgb24,split[a${i}][b${i}];[a${i}]${cover}[bg${i}];[b${i}]${fit}[fg${i}];` +
                            `[bg${i}][fg${i}]overlay=(W-w)/2:(H-h)/2,scale=${W * 2}:${H * 2},` +
                            `zoompan=z='min(zoom+0.0007,1.08)':d=${frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${W}x${H}:fps=${FPS},` +
                            `setsar=1,format=yuv420p,fade=t=in:st=0:d=0.3,fade=t=out:st=${(photoSec - 0.3).toFixed(2)}:d=0.3[s${i}]`
                    )
                } else {
                    parts.push(
                        `[${i}:v]fps=${FPS},split[a${i}][b${i}];[a${i}]${cover}[bg${i}];[b${i}]${fit}[fg${i}];` +
                            `[bg${i}][fg${i}]overlay=(W-w)/2:(H-h)/2:shortest=1,trim=duration=${CLIP_SEC},setpts=PTS-STARTPTS,` +
                            `setsar=1,format=yuv420p,fade=t=in:st=0:d=0.3,fade=t=out:st=${CLIP_SEC - 0.3}:d=0.3[s${i}]`
                    )
                }
            })
            const bodySec = shots.reduce((n, s) => n + (s.kind === 'clip' ? CLIP_SEC : photoSec), 0)
            parts.push(`color=c=0x0b1220:s=${W}x${H}:d=${END_SEC}:r=${FPS},format=yuv420p,setsar=1[end]`)
            parts.push(`${shots.map((_, i) => `[s${i}]`).join('')}[end]concat=n=${shots.length + 1}:v=1:a=0[cat]`)

            const onBody = `enable='lt(t,${bodySec.toFixed(2)})'`
            const onEnd = `enable='gte(t,${bodySec.toFixed(2)})'`
            const dt = (opts: string) => `drawtext=${font}:expansion=none:${opts}`
            const chain = [
                `drawbox=x=0:y=ih-${560 + up}:w=iw:h=${560 + up}:color=black@0.55:t=fill:${onBody}`,
                dt(`${badge}:fontsize=52:fontcolor=0x0b1220:box=1:boxcolor=0xf5c469:boxborderw=22:x=60:y=170:${onBody}`),
                dt(`${title}:fontsize=64:fontcolor=white:line_spacing=14:x=60:y=h-${520 + up}:${onBody}`),
                dt(`${price}:fontsize=58:fontcolor=0xf5c469:x=60:y=h-${300 + up}:${onBody}`),
                dt(`${place}:fontsize=40:fontcolor=white@0.9:x=60:y=h-${200 + up}:${onBody}`),
                ...(hl ? [dt(`${hl}:fontsize=36:fontcolor=0xf5c469:line_spacing=10:x=60:y=h-190:${onBody}`)] : []),
                dt(`${endHead}:fontsize=58:fontcolor=white:x=(w-text_w)/2:y=330:${onEnd}`),
                dt(`${title}:fontsize=50:fontcolor=0xf5c469:line_spacing=10:x=(w-text_w)/2:y=430:${onEnd}`),
                dt(`${endUrl}:fontsize=40:fontcolor=white:x=(w-text_w)/2:y=1150:${onEnd}`),
                dt(`${endFoot}:fontsize=42:fontcolor=white@0.85:line_spacing=12:x=(w-text_w)/2:y=1500:${onEnd}`),
            ].join(',')
            parts.push(`[cat]${chain}[txt]`)
            parts.push(`[${qrIdx}:v]format=rgba[qr]`)
            parts.push(`[txt][qr]overlay=(W-w)/2:640:${onEnd}[withqr]`)
            if (hasLogo) {
                parts.push(`[${logoIdx}:v]scale=200:-1,format=rgba[logo]`)
                parts.push(`[withqr][logo]overlay=W-w-50:60[out]`)
            } else parts.push(`[withqr]null[out]`)

            const out = path.join(work, 'promo.mp4')
            args.push(
                '-filter_complex', parts.join(';'),
                '-map', '[out]', '-map', `${audioIdx}:a`,
                '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-threads', '2',
                '-c:a', 'aac', '-b:a', '64k', '-shortest',
                '-movflags', '+faststart', '-map_metadata', '-1',
                out
            )
            onProgress(30, 'Making the promo video...')
            await execFileAsync('ffmpeg', args, { maxBuffer: 64 * 1024 * 1024, timeout: 15 * 60 * 1000 })

            onProgress(85, 'Saving...')
            const poster = path.join(work, 'poster.jpg')
            await execFileAsync('ffmpeg', ['-hide_banner', '-nostdin', '-y', '-ss', '1', '-i', out, '-frames:v', '1', '-q:v', '3', poster])
            const id = nanoid(8)
            const key = `promos/property_${propertyId}/${id}.mp4`
            const posterKey = `promos/property_${propertyId}/${id}.jpg`
            await uploadFileToS3(key, fs.readFileSync(out), 'video/mp4')
            await uploadFileToS3(posterKey, fs.readFileSync(poster), 'image/jpeg')
            const promo: PromoVideo = {
                url: getS3FileUrl(key),
                posterUrl: getS3FileUrl(posterKey),
                durationSec: Math.round(bodySec + END_SEC),
                createdAt: new Date().toISOString(),
            }
            await storage.updateProperty(propertyId, { promoVideo: promo } as any)
            return promo
        } finally {
            fs.rm(work, { recursive: true, force: true }, () => {})
        }
    })
}

export function registerPromoVideoRoutes(app: Express, ownerOrAdminOfProperty: RequestHandler): void {
    /** [owner/admin] Make (or remake) the listing's promo video; follow progress at /api/upload/virtual-tour/progress/:jobId. */
    app.post('/api/properties/:id/promo-video', ownerOrAdminOfProperty, async (req: Request, res: Response) => {
        const id = Number(req.params.id)
        const { createJob, sendProgress } = (await import('./tour-progress-manager')) as any
        const jobId = createJob()
        res.status(202).json({ jobId })
        renderPromoVideo(id, (progress, message) => sendProgress(jobId, { progress, message }))
            .then((promo) => sendProgress(jobId, { progress: 100, message: 'Your promo video is ready.', done: true, promo }))
            .catch((err) => {
                console.error('[promo-video] failed', err?.message)
                const message = typeof err?.message === 'string' && !err.message.startsWith('Command failed') ? err.message : 'We could not make the video. Try again.'
                sendProgress(jobId, { error: message, done: true })
            })
    })
}
