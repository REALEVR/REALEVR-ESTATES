/**
 * Kevin remembers what a visitor is looking for (kevin-leads.ts already keeps it per chat session, and for signed-in
 * visitors in their My Agent profile). This module adds the other half: when they ask him to ("let me know when one
 * comes up", "alert me"), he tells them when a matching home is newly listed.
 *
 * Opt-in only, and only through channels the platform already has:
 *   - email (server/email-service.ts: Resend or SMTP, whichever is configured), to the address they gave Kevin or
 *     their account email, with a one-tap stop link in every message;
 *   - browser push (server/gene/web-push.ts) when they are signed in and allowed notifications on this site.
 * WhatsApp is not used: outside the 24-hour reply window Meta only allows approved templates, and the one this app
 * has (WHATSAPP_ALERT_TEMPLATE) is a utility template for owners, not for listing alerts.
 *
 * Matching uses ARIES exactly (no relaxed alternatives): an alert is only sent for a home that meets every
 * requirement they gave, priced in their currency when they gave a budget.
 *
 * The hourly job (server/cron) remembers the highest listing id it has seen, so each new listing is considered once,
 * and the very first run only records where to start: existing listings are never sent as "new".
 */
import { randomBytes } from 'crypto'
import type { Express, Request, Response } from 'express'
import { currencyForCountry } from '../../shared/africa'
import { meetsRequirements } from '../aries/match'
import { explainListing } from '../aries/explain'
import type { AriesListing, AriesQuery } from '../aries/types'
import { readCollection, writeCollection, nowIso } from './store'
import type { KevinLead } from './kevin-leads'

/** At most this many homes in one alert. */
export const MAX_PER_ALERT = 3
/** Property ids remembered per visitor so the same home is never sent twice. */
const MAX_SENT_REMEMBERED = 200
const STATE_COLLECTION = 'kevin_alert_state'

export interface LeadAlerts {
    on: boolean
    /** When they last switched alerts on or off. */
    changedAt: string
    /** Random, per visitor: the stop link. Never derived from a secret. */
    token: string
    /** Homes already sent. */
    sent?: number[]
    lastSentAt?: string
}

// ---------------------------------------------------------------------------
// Understanding the request
// ---------------------------------------------------------------------------

/** "Let me know when one comes up", "alert me", "email me new listings", "notify me if something opens up". */
export function wantsAlerts(message: string): boolean {
    const t = message.toLowerCase()
    if (stopsAlerts(t)) return false
    if (/\b(alert|notify) me\b/.test(t)) return true
    if (/\b(set up|turn on|switch on|start|send me|i want|i'?d like)\b.{0,20}\b(alerts?|notifications?)\b/.test(t)) return true
    return /\b(let me know|tell me|email me|inform me|update me|message me|ping me)\b.{0,40}\b(when|if|once|as soon as|whenever|new|comes? (?:up|in|on)|listed|available|opens? up)\b/.test(t)
}

/** "Stop the alerts", "unsubscribe", "no more emails". */
export function stopsAlerts(message: string): boolean {
    const t = message.toLowerCase()
    return /\b(stop|cancel|turn off|switch off|unsubscribe(?: me)?(?: from)?|no more|don'?t send(?: me)?)\b.{0,20}\b(alerts?|notifications?|emails?|updates?)\b/.test(t) || /^\s*unsubscribe\b/.test(t)
}

/** What their alert looks for, from what Kevin remembers. Null when too vague to alert on (it would match everything). */
export function queryForLead(lead: Pick<KevinLead, 'location' | 'category' | 'propertyType' | 'bedrooms' | 'minBudget' | 'maxBudget' | 'country'>): AriesQuery | null {
    if (!lead.location && !lead.category && !lead.propertyType) return null
    const q: AriesQuery = {}
    if (lead.location) q.location = lead.location
    if (lead.category) q.category = lead.category
    if (lead.propertyType) q.propertyType = lead.propertyType
    if (lead.bedrooms) q.bedrooms = lead.bedrooms
    if (lead.minBudget) q.minPrice = lead.minBudget
    if (lead.maxBudget) q.maxPrice = lead.maxBudget
    // Kevin hears a budget in the visitor's own currency (see kevin-brain.ts); without a country that is shillings.
    if (q.minPrice || q.maxPrice) q.currency = lead.country ? currencyForCountry(lead.country) : 'UGX'
    return q
}

export function alertsAddress(lead: Pick<KevinLead, 'email' | 'accountEmail'>): string | null {
    return lead.email || lead.accountEmail || null
}

/** Switch alerts on or off on a lead (a new object; the old one is untouched). */
export function withAlerts(lead: KevinLead, on: boolean, now = nowIso()): KevinLead {
    const current = lead.alerts
    if (current && current.on === on) return lead
    return { ...lead, alerts: { ...(current ?? { token: randomBytes(16).toString('hex') }), on, changedAt: now } }
}

/** What Kevin says after switching alerts on or off, so the visitor knows it happened and how to reach them. */
export function alertsConfirmation(lead: KevinLead, hasPush: boolean): string {
    if (!lead.alerts?.on) return 'Done: I have switched off your new-listing alerts.'
    const q = queryForLead(lead)
    const address = alertsAddress(lead)
    if (!q) return 'Happy to. Tell me what you are looking for (the area, and whether to rent, buy or stay) and I will let you know when a match is listed.'
    if (!address && !hasPush) return 'Happy to. What email address should I send new matches to?'
    return `Done: I will ${address ? `email ${address}` : 'send you a notification'} when a new home matching what you asked for is listed. Say "stop alerts" any time.`
}

// ---------------------------------------------------------------------------
// Finding what to send
// ---------------------------------------------------------------------------

export interface AlertPlan {
    lead: KevinLead
    listings: AriesListing[]
}

/** Which new listings each subscribed visitor should hear about. Pure. */
export function planAlerts(leads: KevinLead[], newListings: AriesListing[]): AlertPlan[] {
    const plans: AlertPlan[] = []
    for (const lead of leads) {
        if (!lead.alerts?.on) continue
        const q = queryForLead(lead)
        if (!q) continue
        const sent = new Set(lead.alerts.sent ?? [])
        const matches = newListings
            .filter((p) => !sent.has(Number(p.id)) && meetsRequirements(p, q))
            .sort((a, b) => Number(!!b.isFeatured) - Number(!!a.isFeatured) || Number(b.id) - Number(a.id))
            .slice(0, MAX_PER_ALERT)
        if (matches.length) plans.push({ lead, listings: matches })
    }
    return plans
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
const money = (p: AriesListing) => (Number(p.price) > 0 ? `${String(p.currency || 'UGX')} ${Number(p.price).toLocaleString('en-US')}` : 'Price on request')

export function alertEmail(plan: AlertPlan, base: string): { subject: string; html: string; text: string } {
    const q = queryForLead(plan.lead) ?? {}
    const stop = `${base}/api/kevin/alerts/stop?token=${encodeURIComponent(plan.lead.alerts?.token ?? '')}`
    const first = (plan.lead.name ?? '').split(' ')[0]
    const items = plan.listings.map((p) => ({ p, why: explainListing(p, q).explanation, url: `${base}/property/${Number(p.id)}` }))
    const subject = plan.listings.length === 1 ? `New on RealEVR: ${String(plan.listings[0].title ?? 'a home that matches')}`.slice(0, 120) : `${plan.listings.length} new homes that match what you asked Kevin for`
    const html =
        `<p>Hello${first ? ` ${esc(first)}` : ''},</p><p>You asked Kevin to tell you when a home like this is listed on RealEVR Estates:</p>` +
        items
            .map(({ p, why, url }) => `<p><a href="${esc(url)}"><strong>${esc(String(p.title ?? 'A new home'))}</strong></a><br>${esc(String(p.location ?? ''))} · ${esc(money(p))}<br><span style="color:#555">${esc(why)}</span></p>`)
            .join('') +
        `<p style="color:#777;font-size:12px">You get these because you asked Kevin for alerts. <a href="${esc(stop)}">Stop these alerts</a>.</p>`
    const text =
        `Hello${first ? ` ${first}` : ''},\n\nYou asked Kevin to tell you when a home like this is listed on RealEVR Estates:\n\n` +
        items.map(({ p, why, url }) => `${String(p.title ?? 'A new home')}\n${String(p.location ?? '')} · ${money(p)}\n${why}\n${url}`).join('\n\n') +
        `\n\nStop these alerts: ${stop}\n`
    return { subject, html, text }
}

// ---------------------------------------------------------------------------
// The job
// ---------------------------------------------------------------------------

export interface AlertDeps {
    listings: () => Promise<AriesListing[]>
    leads: () => Promise<KevinLead[]>
    saveLead: (lead: KevinLead) => Promise<void>
    sendEmail: (to: string, message: { subject: string; html: string; text: string }) => Promise<boolean>
    /** Sends a browser notification to a signed-in user; resolves to how many devices got it. */
    sendPush: (userId: number, title: string, body: string, url: string) => Promise<number>
    readState: () => { lastSeenId: number } | null
    writeState: (state: { lastSeenId: number }) => void
    base: string
    now?: () => string
}

export interface AlertRunResult {
    started: boolean
    newListings: number
    alerted: number
    failed: number
}

export async function runKevinAlertsWith(deps: AlertDeps): Promise<AlertRunResult> {
    const all = await deps.listings()
    const maxId = all.reduce((m, p) => Math.max(m, Number(p.id) || 0), 0)
    const state = deps.readState()
    if (!state) {
        deps.writeState({ lastSeenId: maxId })
        return { started: true, newListings: 0, alerted: 0, failed: 0 }
    }
    const fresh = all.filter((p) => Number(p.id) > state.lastSeenId && p.isAvailable !== false)
    if (!fresh.length) {
        if (maxId > state.lastSeenId) deps.writeState({ lastSeenId: maxId })
        return { started: false, newListings: 0, alerted: 0, failed: 0 }
    }
    const plans = planAlerts(await deps.leads(), fresh)
    let alerted = 0
    let failed = 0
    for (const plan of plans) {
        const { lead } = plan
        let delivered = false
        const address = alertsAddress(lead)
        try {
            if (address) delivered = await deps.sendEmail(address, alertEmail(plan, deps.base))
            if (lead.userId) {
                const first = plan.listings[0]
                const devices = await deps.sendPush(
                    lead.userId,
                    plan.listings.length === 1 ? 'A new home matches your search' : `${plan.listings.length} new homes match your search`,
                    `${String(first.title ?? '')} · ${String(first.location ?? '')} · ${money(first)}`.slice(0, 140),
                    `/property/${Number(first.id)}`
                )
                delivered = delivered || devices > 0
            }
        } catch (err) {
            console.error('[kevin-alerts] could not deliver an alert:', err)
        }
        if (!delivered) {
            failed++
            continue
        }
        alerted++
        const sent = [...(lead.alerts?.sent ?? []), ...plan.listings.map((p) => Number(p.id))].slice(-MAX_SENT_REMEMBERED)
        await deps.saveLead({ ...lead, alerts: { ...lead.alerts!, sent, lastSentAt: deps.now?.() ?? nowIso() } })
    }
    deps.writeState({ lastSeenId: maxId })
    return { started: false, newListings: fresh.length, alerted, failed }
}

/** The hourly run with the real storage, email and push. Never throws. */
export async function runKevinAlerts(): Promise<AlertRunResult | null> {
    try {
        const [{ storage }, leadsModule, email, push, { getCanonicalBaseUrl }] = await Promise.all([
            import('../storage'),
            import('./kevin-leads'),
            import('../email-service'),
            import('./web-push'),
            import('../sitemap'),
        ])
        const result = await runKevinAlertsWith({
            listings: async () => (await storage.getAllProperties()) as unknown as AriesListing[],
            leads: async () => (await leadsModule.listLeads({ includeAnonymous: true })).filter((l) => l.alerts?.on),
            saveLead: leadsModule.saveLead,
            sendEmail: (to, m) => email.sendEmail({ to, subject: m.subject, html: m.html, text: m.text }),
            sendPush: async (userId, title, body, url) => (await push.sendPushToUser(userId, title, body, url)).sent,
            readState: () => readCollection<{ lastSeenId: number }>(STATE_COLLECTION)[0] ?? null,
            writeState: (s) => writeCollection(STATE_COLLECTION, [s]),
            base: getCanonicalBaseUrl(),
        })
        if (result.alerted || result.failed) console.log(`[kevin-alerts] ${result.newListings} new listings, ${result.alerted} alerts sent, ${result.failed} failed`)
        return result
    } catch (err) {
        console.error('[kevin-alerts] run failed:', err)
        return null
    }
}

// ---------------------------------------------------------------------------
// The stop link
// ---------------------------------------------------------------------------

const page = (title: string, body: string) =>
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;line-height:1.5"><h1 style="font-size:1.3rem">${title}</h1><p>${body}</p><p><a href="/">Back to RealEVR Estates</a></p></body></html>`

export function registerKevinAlertRoutes(app: Express): void {
    // GET /api/kevin/alerts/stop?token=… — [PUBLIC] the link in every alert email. The token is random per visitor.
    app.get('/api/kevin/alerts/stop', async (req: Request, res: Response) => {
        const token = typeof req.query.token === 'string' ? req.query.token.trim() : ''
        res.set('Cache-Control', 'no-store')
        if (!/^[a-f0-9]{32}$/.test(token)) return res.status(400).type('html').send(page('Link not recognised', 'This stop link is incomplete. Copy the whole link from the email, or tell Kevin "stop alerts".'))
        try {
            const { listLeads, saveLead } = await import('./kevin-leads')
            const lead = (await listLeads({ includeAnonymous: true })).find((l) => l.alerts?.token === token)
            if (!lead) return res.status(404).type('html').send(page('Link not recognised', 'We could not find these alerts. They may already be switched off.'))
            if (lead.alerts?.on) await saveLead(withAlerts(lead, false))
            return res.type('html').send(page('Alerts switched off', 'You will not get any more new-listing alerts from Kevin. You can switch them on again by asking him.'))
        } catch (err) {
            console.error('[kevin-alerts] stop link failed:', err)
            return res.status(500).type('html').send(page('Something went wrong', 'Please try the link again in a minute, or tell Kevin "stop alerts".'))
        }
    })
}
