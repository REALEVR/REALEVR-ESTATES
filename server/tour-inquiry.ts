/**
 * Emails RealEVR when a visitor taps WhatsApp inside a virtual tour. The chat itself goes straight from the visitor to the
 * host, so without this nobody at RealEVR would know it happened.
 *
 * Tours are static pages in the tour bucket, a different origin from this API, so they send a plain form post
 * (navigator.sendBeacon) that needs no CORS answer. Anyone can post here: only a tour id, a room name and two phone numbers
 * are read (the visitor's own, which the tour asks for, and the host's), each is checked, and the property's name comes from our own records, never from the request.
 *
 * This does NOT record a lead in gene/lead-metering: those count toward what a host is billed.
 */
import type { Express, Request, Response } from 'express'

export interface TourInquiry {
    tour: string
    room: string
    host: string
    visitor: string
}

/** Where tour inquiries go. */
export const TOUR_INQUIRY_EMAIL = 'realevrug@gmail.com'
interface Listing {
    title?: string | null
    location?: string | null
}
interface Deps {
    getProperty: (id: number) => Promise<Listing | null | undefined>
    sendEmail: (options: { to: string; subject: string; html: string; text?: string }) => Promise<boolean>
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
const oneLine = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '')

/** Null when the request does not look like one of our tours, or has no usable visitor number. */
export function readTourInquiry(body: unknown): TourInquiry | null {
    const b = (body ?? {}) as Record<string, unknown>
    const tour = oneLine(b.tour, 60)
    if (!/^[a-z0-9-]{3,60}$/.test(tour)) return null
    const visitor = oneLine(b.visitor, 20)
    if (!/^[1-9]\d{8,14}$/.test(visitor)) return null
    const host = oneLine(b.host, 20)
    return { tour, room: oneLine(b.room, 60), host: /^256\d{9}$/.test(host) ? host : '', visitor }
}

export function tourInquiryEmail(q: TourInquiry, listing: Listing | null | undefined, at: Date) {
    const name = oneLine(listing?.title, 120) || `Tour ${q.tour}`
    const when = at.toLocaleString('en-GB', { timeZone: 'Africa/Kampala', dateStyle: 'medium', timeStyle: 'short' })
    const rows: Array<[string, string]> = [
        ["Visitor's number", `+${q.visitor}`],
        ["Host's number", q.host && `+${q.host}`],
        ['Property', name],
        ['Location', oneLine(listing?.location, 160)],
        ['Room they were viewing', q.room],
        ['Time', `${when} (Kampala)`],
        ['Listing', listing ? `https://estates.realevr.com/property/${q.tour}` : ''],
    ]
    const shown = rows.filter(([, v]) => v)
    const note = 'A visitor opened WhatsApp from the virtual tour. The visitor typed their own number, and we cannot see whether they pressed Send, so follow up with them or the host.'
    return {
        subject: `Tour inquiry: ${name}`,
        html: `<p>${note}</p><table cellpadding="6">${shown.map(([k, v]) => `<tr><td><b>${k}</b></td><td>${esc(v)}</td></tr>`).join('')}</table>`,
        text: `${note}\n\n${shown.map(([k, v]) => `${k}: ${v}`).join('\n')}`,
    }
}

export function registerTourInquiryRoutes(app: Express, deps: Deps): void {
    app.post('/api/tour-inquiry', async (req: Request, res: Response) => {
        const q = readTourInquiry(req.body)
        if (!q) return res.status(400).json({ message: 'Unknown tour or number.' })
        res.status(204).end() // the visitor is already on their way to WhatsApp; do not make them wait for email
        try {
            const id = Number(q.tour)
            const listing = Number.isFinite(id) ? await deps.getProperty(id).catch(() => null) : null
            const mail = tourInquiryEmail(q, listing, new Date())
            const sent = await deps.sendEmail({ to: TOUR_INQUIRY_EMAIL, ...mail })
            if (!sent) console.error(`[tour-inquiry] no alert email went out for ${q.tour}`)
        } catch (err) {
            console.error('[tour-inquiry] failed:', err)
        }
    })
}
