/**
 * Promo content for owners and agents, delivered to them:
 *  - a promo video the moment a listing goes live (and again when they record new footage),
 *  - a fresh one every month, but only while the home is empty and ready to move into,
 *  - straight away when a rented home is marked empty again.
 * Each video comes with a ready-to-paste caption built from the owner's answers (shared/listing-questions.ts).
 * Delivered by email to the listing's owner account, and kept in the dashboard.
 */
import type { Express, Request, Response, RequestHandler } from 'express'
import crypto from 'crypto'
import { storage } from './storage'
import { renderPromoVideo, shareCaption, publicBaseUrl } from './promo-video'
import { getProfile, saveProfile, PromoHistoryItem } from './listing-profile'
import { cleanAnswers, answersComplete, answerHighlights } from '@shared/listing-questions'
import { REALEVR_WHATSAPP, displayNumber, waLink } from '../shared/whatsapp-contacts'
import { sendEmail } from './email-service'
import { requireStrictAdmin } from './gene/admin-guard'

export type Occupancy = 'ready' | 'soon' | 'occupied'

const todayIso = () => new Date().toISOString().slice(0, 10)

export function occupancyOf(p: any): { status: Occupancy; readyFrom: string | null } {
    if (p?.isAvailable === false) return { status: 'occupied', readyFrom: p.availableFrom || null }
    if (p?.availableFrom && String(p.availableFrom).slice(0, 10) > todayIso()) return { status: 'soon', readyFrom: String(p.availableFrom).slice(0, 10) }
    return { status: 'ready', readyFrom: null }
}

/** Auctions and bank sales are not "moved into"; everything else gets promo content while empty. */
function promotable(p: any): boolean {
    return !!p && !['auctions', 'bank_sales'].includes(String(p.category)) && occupancyOf(p).status === 'ready'
}


const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

const INTRO: Record<PromoHistoryItem['reason'], string> = {
    new: 'Your promo video is ready',
    monthly: "This month's promo video is ready",
    'ready-again': 'Your home is back on the market. Here is a fresh promo video',
    'details-updated': 'Your promo video was updated',
    manual: 'Your promo video is ready',
}

const DAY = 24 * 3600 * 1000
const promoedWithin = (propertyId: number, ms: number) => {
    const last = getProfile(propertyId).lastPromoAt
    return !!last && Date.now() - Date.parse(last) < ms
}

/** Made the first time a listing is emailed, then reused so links in older emails keep working. */
function unsubscribeToken(propertyId: number): string {
    const saved = getProfile(propertyId).unsubToken
    if (saved) return saved
    const token = crypto.randomBytes(16).toString('hex')
    saveProfile(propertyId, { unsubToken: token })
    return token
}
const unsubscribeUrl = (propertyId: number) => `${publicBaseUrl()}/api/promos/unsubscribe?p=${propertyId}&t=${unsubscribeToken(propertyId)}`

async function notifyOwner(p: any, item: PromoHistoryItem): Promise<void> {
    if (getProfile(Number(p.id)).promoEmails === false) return
    const owner: any = p.ownerId ? await storage.getUser(Number(p.ownerId)).catch(() => null) : null
    const dashboard = `${publicBaseUrl()}/agent/dashboard`
    const title = String(p.title || 'your listing').trim()
    const lines = [
        `🎬 ${INTRO[item.reason]} for "${title}".`,
        `Download it and post it on your WhatsApp status, TikTok, Instagram and Facebook:\n${item.url}`,
        `Caption to paste with it:\n\n${item.caption}`,
        `Rented it out? Mark it as rented in your dashboard and we'll pause these videos until it's empty again: ${dashboard}`,
    ]
    const email = owner?.email && /@/.test(owner.email) ? owner.email : null
    if (email) {
        const html = `<div style="font-family:Arial,sans-serif;max-width:560px;color:#0b1220">
<h2 style="margin:0 0 8px">${esc(INTRO[item.reason])}</h2>
<p>For <strong>${esc(title)}</strong>. Post it on your WhatsApp status, TikTok, Instagram and Facebook.</p>
<p><a href="${esc(item.url)}"><img src="${esc(item.posterUrl)}" alt="Promo video" width="240" style="border-radius:12px"></a></p>
<p><a href="${esc(item.url)}" style="background:#f5c469;color:#0b1220;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:bold">Download the video</a></p>
<p style="margin-top:20px"><strong>Caption to paste:</strong></p>
<pre style="white-space:pre-wrap;font-family:inherit;background:#f6f3ee;padding:12px;border-radius:8px">${esc(item.caption)}</pre>
<p style="color:#555;font-size:13px">Questions? WhatsApp us: ${REALEVR_WHATSAPP.map((n) => `<a href="${waLink(n, `Hi RealEVR, about my listing "${title}"`)}">${displayNumber(n)}</a>`).join(' or ')}</p>
<p style="color:#555;font-size:13px">Rented it out? <a href="${esc(dashboard)}">Mark it as rented</a> and we'll pause these videos until it's empty again.</p>
<p style="color:#999;font-size:12px"><a href="${esc(unsubscribeUrl(Number(p.id)))}" style="color:#999">Stop promo emails for this listing</a></p>
</div>`
        await sendEmail({ to: email, subject: `${INTRO[item.reason]}: ${title}`, html, text: lines.join('\n\n') }).catch(() => false)
    }
}

/** Make a promo video for a listing, keep it in the listing's history and (unless notify is false) send it to the owner. */
export async function deliverPromo(propertyId: number, reason: PromoHistoryItem['reason'], opts: { notify?: boolean; variant?: number } = {}): Promise<PromoHistoryItem | null> {
    const p: any = await storage.getProperty(propertyId)
    if (!p) return null
    if (!p.imageUrl && !(Array.isArray(p.videos) && p.videos.length)) return null
    const promo = await renderPromoVideo(propertyId, () => {}, { variant: opts.variant })
    const fresh: any = (await storage.getProperty(propertyId)) || p
    const item: PromoHistoryItem = { url: promo.url, posterUrl: promo.posterUrl, createdAt: promo.createdAt, reason, caption: shareCaption(fresh) }
    const profile = getProfile(propertyId)
    saveProfile(propertyId, { answers: profile.answers, promoHistory: [...(profile.promoHistory || []), item], lastPromoAt: item.createdAt })
    if (opts.notify !== false) await notifyOwner(fresh, item)
    return item
}

const pendingRefresh = new Map<number, NodeJS.Timeout>()
/** Owners save answers several times in a row; refresh the promo once, 10 minutes after the last save. */
function refreshAfterEdits(propertyId: number): void {
    clearTimeout(pendingRefresh.get(propertyId) as any)
    pendingRefresh.set(propertyId, setTimeout(() => {
        pendingRefresh.delete(propertyId)
        deliverPromoSoon(propertyId, 'details-updated', false)
    }, 10 * 60 * 1000))
}

/** Fire-and-forget form used right after a listing is created or new footage arrives. */
export function deliverPromoSoon(propertyId: number, reason: PromoHistoryItem['reason'], notify = true): void {
    void deliverPromo(propertyId, reason, { notify }).catch((e) => console.warn(`[promo-delivery] ${reason} promo skipped for ${propertyId}:`, e?.message))
}

let monthlyRunning = false

/** Once a month: a new promo video for every listing that is empty and ready to move into. Rented homes are skipped. */
export async function runMonthlyPromos(): Promise<{ made: number; skipped: number }> {
    if (monthlyRunning) return { made: 0, skipped: 0 }
    monthlyRunning = true
    let made = 0
    let skipped = 0
    try {
        const now = new Date()
        const variant = now.getUTCFullYear() * 12 + now.getUTCMonth()
        const all: any[] = await storage.getAllProperties()
        for (const p of all) {
            if (made >= 300) break
            const profile = getProfile(Number(p.id))
            const recent = promoedWithin(Number(p.id), 20 * DAY)
            if (!promotable(p) || !p.ownerId || recent || profile.promoEmails === false || (!p.imageUrl && !(Array.isArray(p.videos) && p.videos.length))) {
                skipped++
                continue
            }
            try {
                await deliverPromo(Number(p.id), 'monthly', { variant })
                made++
            } catch (e: any) {
                console.warn('[promo-delivery] monthly promo failed for', p.id, e?.message)
                skipped++
            }
        }
        console.log(`[promo-delivery] monthly promos: ${made} made, ${skipped} skipped`)
    } finally {
        monthlyRunning = false
    }
    return { made, skipped }
}

/** A tenant confirmed they moved in: the home is now occupied, so its promo content pauses. */
export async function markOccupiedAfterMoveIn(propertyId: number): Promise<void> {
    const p: any = await storage.getProperty(propertyId)
    if (p && p.category === 'rental_units' && p.isAvailable !== false) await storage.updateProperty(propertyId, { isAvailable: false } as any)
}

export function registerPromoDeliveryRoutes(app: Express, ownerOrAdminOfProperty: RequestHandler): void {
    /** [owner/admin] The answers about the home, whether it is empty, and the promo content made so far. */
    app.get('/api/properties/:id/details', ownerOrAdminOfProperty, async (req: Request, res: Response) => {
        const id = Number(req.params.id)
        const p: any = await storage.getProperty(id)
        const profile = getProfile(id)
        res.json({
            answers: profile.answers,
            complete: answersComplete(profile.answers),
            highlights: answerHighlights(profile.answers, 4),
            occupancy: occupancyOf(p),
            promoHistory: [...(profile.promoHistory || [])].reverse().slice(0, 12),
            promoEmails: profile.promoEmails !== false,
            caption: shareCaption(p),
        })
    })

    /** [owner/admin] Save the answers. A home that is ready gets its promo video refreshed with the new selling points. */
    app.put('/api/properties/:id/details', ownerOrAdminOfProperty, async (req: Request, res: Response) => {
        const id = Number(req.params.id)
        const answers = cleanAnswers(req.body?.answers)
        const before = JSON.stringify(getProfile(id).answers)
        saveProfile(id, { answers })
        const p: any = await storage.getProperty(id)
        if (before !== JSON.stringify(answers) && promotable(p)) refreshAfterEdits(id)
        res.json({ ok: true, complete: answersComplete(answers), highlights: answerHighlights(answers, 4) })
    })

    /** [owner/admin] Mark the home empty and ready, empty soon (with a date), or rented. */
    app.post('/api/properties/:id/occupancy', ownerOrAdminOfProperty, async (req: Request, res: Response) => {
        const id = Number(req.params.id)
        const status = String(req.body?.status || '')
        if (!['ready', 'soon', 'occupied'].includes(status)) return res.status(400).json({ message: 'Choose empty, empty soon or rented.' })
        const readyFrom = String(req.body?.readyFrom || '')
        if (status === 'soon' && (!/^\d{4}-\d{2}-\d{2}$/.test(readyFrom) || readyFrom <= todayIso())) {
            return res.status(400).json({ message: 'Pick the date it will be empty (after today).' })
        }
        const p: any = await storage.getProperty(id)
        const wasReady = occupancyOf(p).status === 'ready'
        const change =
            status === 'ready' ? { isAvailable: true, availableFrom: null } :
            status === 'soon' ? { isAvailable: true, availableFrom: readyFrom } :
            { isAvailable: false, availableFrom: null }
        await storage.updateProperty(id, change as any)
        const updated: any = await storage.getProperty(id)
        // A fresh video when a home comes back on the market, but not on every toggle: at most one per 3 days.
        if (!wasReady && promotable(updated) && !promoedWithin(id, 3 * DAY)) deliverPromoSoon(id, 'ready-again')
        res.json({ ok: true, occupancy: occupancyOf(updated) })
    })

    /** [owner/admin] Turn promo emails for this listing on or off. */
    app.post('/api/properties/:id/promo-emails', ownerOrAdminOfProperty, (req: Request, res: Response) => {
        const id = Number(req.params.id)
        const on = req.body?.on !== false
        saveProfile(id, { promoEmails: on })
        res.json({ ok: true, promoEmails: on })
    })

    /** [public, signed link] One-click "stop promo emails" from the email footer. */
    app.get('/api/promos/unsubscribe', (req: Request, res: Response) => {
        const id = Number(req.query.p)
        const t = String(req.query.t || '')
        const saved = Number.isInteger(id) && id > 0 ? getProfile(id).unsubToken : undefined
        const good = !!saved && /^[0-9a-f]{32}$/.test(t) && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(saved))
        res.type('html')
        if (!good) return res.status(400).send('<p style="font-family:Arial">This link is not valid.</p>')
        saveProfile(id, { promoEmails: false })
        res.send(`<div style="font-family:Arial;max-width:480px;margin:60px auto;text-align:center"><h2>Promo emails stopped</h2><p>You won't get promo videos by email for this listing. You can turn them back on from your <a href="${publicBaseUrl()}/agent/dashboard">dashboard</a>.</p></div>`)
    })

    /** [public] What the owner told us about the home, for the listing page. Nothing private is asked in the questionnaire. */
    app.get('/api/properties/:id/about', async (req: Request, res: Response) => {
        const id = Number(req.params.id)
        if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid listing id.' })
        res.set('Cache-Control', 'public, max-age=300')
        res.json({ answers: getProfile(id).answers })
    })

    /** [admin] Run this month's promos now instead of waiting for the 1st. */
    app.post('/api/admin/promos/run-monthly', requireStrictAdmin, (_req: Request, res: Response) => {
        res.status(202).json({ started: true })
        void runMonthlyPromos()
    })
}

/** Daily: homes whose "empty from" date is today get their promo straight away. */
export async function runReadyTodayPromos(): Promise<void> {
    const today = todayIso()
    const all: any[] = await storage.getAllProperties()
    for (const p of all) {
        if (String(p.availableFrom || '').slice(0, 10) !== today || !p.ownerId || !promotable(p) || promoedWithin(Number(p.id), 3 * DAY)) continue
        await deliverPromo(Number(p.id), 'ready-again').catch((e) => console.warn('[promo-delivery] ready-today failed for', p.id, e?.message))
    }
}
