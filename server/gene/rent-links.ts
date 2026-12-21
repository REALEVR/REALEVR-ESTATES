/**
 * Rent links and paying any landlord through RealEVR Estates.
 *
 * 1. RENT LINKS. Each tenant gets a private link and QR code per home (a "rent pass"), so paying next month's rent is one
 *    tap. A pass is made automatically when a tenant confirms they moved into a home found on Estates, and when a
 *    landlord who isn't on Estates confirms a tenant (below). The link works only for the tenant it belongs to, and the
 *    tenant can replace it at any time, which stops the old one working.
 *
 * 2. ANY LANDLORD. A tenant whose home isn't listed on Estates can add their landlord's name, mobile money number and
 *    the home's address. Nobody can be paid until that landlord confirms: RealEVR sends a private confirmation link to
 *    that number on WhatsApp, and only someone who gets messages on that number can open it. The landlord sees who is
 *    asking and for which home, and taps Confirm or "This isn't me". So a tenant can't send rent to a wrong or made-up
 *    number, and nobody can redirect another person's rent.
 *
 * Who gets paid always comes from a verified record (a listing's verified payout number, or a landlord's own
 * confirmation), never from what the payer types at payment time.
 */
import type { Express, Request, Response } from 'express'
import crypto from 'crypto'
import QRCode from 'qrcode'
import { readCollection, writeCollection, nextId, nowIso } from './store'
import { storage } from '../storage'
import { sendWhatsAppMessage } from './whatsapp'

const PASSES = 'rentrail_rent_passes'
const LANDLORDS = 'rentrail_external_landlords'
const CONFIRM_LIFETIME_MS = 14 * 24 * 3600_000
const MAX_OPEN_REQUESTS = 5
const RESEND_COOLDOWN_MS = 60_000

export interface RentPass {
    id: number
    token: string // the secret in the link and QR code
    tenantUserId: number
    kind: 'listing' | 'external'
    propertyId?: number
    externalLandlordId?: number
    label: string // the home, as the tenant sees it
    landlordName?: string
    lastAmount?: number // prefilled next time
    createdAt: string
    revokedAt?: string
}

export interface ExternalLandlord {
    id: number
    token: string // the secret in the confirmation link sent to the landlord's WhatsApp
    requestedByUserId: number
    tenantName: string
    landlordName: string
    landlordPhone: string // 256XXXXXXXXX
    propertyAddress: string
    status: 'awaiting_landlord' | 'confirmed' | 'declined' | 'expired'
    createdAt: string
    sentAt: string
    expiresAt: string
    confirmedAt?: string
    confirmedName?: string // the name the landlord gave when confirming
    declinedAt?: string
}

const loadPasses = () => readCollection<RentPass>(PASSES)
const savePasses = (rows: RentPass[]) => writeCollection(PASSES, rows)
const loadLandlords = () => readCollection<ExternalLandlord>(LANDLORDS).map(expire)
const saveLandlords = (rows: ExternalLandlord[]) => writeCollection(LANDLORDS, rows)
const secret = (bytes = 18) => crypto.randomBytes(bytes).toString('base64url')
const baseUrl = () => (process.env.PUBLIC_URL || process.env.BASE_URL || process.env.SITE_URL || 'https://estates.realevr.com').replace(/\/$/, '')
export const passLink = (p: RentPass) => `${baseUrl()}/pay-rent/${p.token}`
const mask = (phone: string) => `${'*'.repeat(Math.max(0, phone.length - 3))}${phone.slice(-3)}`

function expire(l: ExternalLandlord): ExternalLandlord {
    if (l.status === 'awaiting_landlord' && new Date(l.expiresAt).getTime() < Date.now()) return { ...l, status: 'expired' }
    return l
}

const signedIn = (req: Request) => (req.isAuthenticated?.() && req.user ? (req.user as { id: number; fullName?: string; username?: string; role?: string }) : null)

/** One live pass per tenant per home; returns the existing one if there is one. */
export function ensurePass(input: Omit<RentPass, 'id' | 'token' | 'createdAt'>): RentPass {
    const rows = loadPasses()
    const existing = rows.find(
        (p) =>
            !p.revokedAt &&
            p.tenantUserId === input.tenantUserId &&
            p.kind === input.kind &&
            (input.kind === 'listing' ? p.propertyId === input.propertyId : p.externalLandlordId === input.externalLandlordId)
    )
    if (existing) return existing
    const pass: RentPass = { ...input, id: nextId(rows), token: secret(), createdAt: nowIso() }
    rows.push(pass)
    savePasses(rows)
    return pass
}

/** For POST /pay: the active pass behind a link, if it belongs to this tenant. */
export function findPassForTenant(token: string, tenantUserId: number): RentPass | null {
    const p = loadPasses().find((x) => x.token === token && !x.revokedAt)
    return p && p.tenantUserId === tenantUserId ? p : null
}

/** For POST /pay: a landlord who confirmed this tenant. */
export function findConfirmedLandlord(id: number, tenantUserId: number): ExternalLandlord | null {
    const l = loadLandlords().find((x) => x.id === id)
    return l && l.status === 'confirmed' && l.requestedByUserId === tenantUserId ? l : null
}

export function rememberAmount(passId: number, amount: number): void {
    const rows = loadPasses()
    const p = rows.find((x) => x.id === passId)
    if (p) {
        p.lastAmount = amount
        savePasses(rows)
    }
}

async function notify(userId: number, title: string, message: string, link: string) {
    try {
        const { createNotification } = await import('../models/Notification')
        await createNotification({ userId: String(userId), title, message, type: 'payment', link, data: {} })
    } catch (err) {
        console.error('[gene/rent-links] notification failed:', err)
    }
}

const publicPass = (p: RentPass) => ({
    id: p.id,
    kind: p.kind,
    label: p.label,
    landlordName: p.landlordName,
    lastAmount: p.lastAmount,
    link: passLink(p),
    createdAt: p.createdAt,
})

export function registerRentLinkRoutes(app: Express, normalizeUgandaPhone: (s: string) => string | null): void {
    /** [AUTH] The signed-in tenant's rent links. */
    app.get('/api/gene/rentrail/passes', (req: Request, res: Response) => {
        const user = signedIn(req)
        if (!user) return res.status(401).json({ message: 'Sign in first.' })
        res.json(loadPasses().filter((p) => p.tenantUserId === user.id && !p.revokedAt).map(publicPass))
    })

    /** [AUTH, owner] Replace a rent link: the old link and QR code stop working at once. */
    app.post('/api/gene/rentrail/passes/:id/renew', (req: Request, res: Response) => {
        const user = signedIn(req)
        if (!user) return res.status(401).json({ message: 'Sign in first.' })
        const rows = loadPasses()
        const p = rows.find((x) => x.id === Number(req.params.id) && !x.revokedAt)
        if (!p || p.tenantUserId !== user.id) return res.status(404).json({ message: 'Rent link not found.' })
        p.revokedAt = nowIso()
        const fresh: RentPass = { ...p, id: nextId(rows), token: secret(), createdAt: nowIso(), revokedAt: undefined }
        rows.push(fresh)
        savePasses(rows)
        res.json(publicPass(fresh))
    })

    /** [AUTH, owner] The QR code for a rent link, as a PNG to save or print. */
    app.get('/api/gene/rentrail/passes/:id/qr.png', async (req: Request, res: Response) => {
        const user = signedIn(req)
        if (!user) return res.status(401).json({ message: 'Sign in first.' })
        const p = loadPasses().find((x) => x.id === Number(req.params.id) && !x.revokedAt)
        if (!p || p.tenantUserId !== user.id) return res.status(404).json({ message: 'Rent link not found.' })
        const png = await QRCode.toBuffer(passLink(p), { width: 480, margin: 2, errorCorrectionLevel: 'M' })
        res.setHeader('Content-Type', 'image/png')
        res.setHeader('Cache-Control', 'private, no-store')
        res.send(png)
    })

    /** [AUTH, owner] What the pay page shows for a rent link. */
    app.get('/api/gene/rentrail/pass/:token', (req: Request, res: Response) => {
        const user = signedIn(req)
        if (!user) return res.status(401).json({ message: 'Sign in to use your rent link.' })
        const p = loadPasses().find((x) => x.token === req.params.token)
        if (!p || p.revokedAt) return res.status(404).json({ message: 'This rent link has been replaced or no longer works. Open your dashboard for your current one.' })
        if (p.tenantUserId !== user.id) return res.status(403).json({ message: 'This rent link belongs to another account. Sign in as the tenant it was made for.' })
        res.json(publicPass(p))
    })

    /** [AUTH] Add a landlord who isn't on Estates. They get a WhatsApp link and must confirm before anyone can pay them. */
    app.post('/api/gene/rentrail/external-landlords', async (req: Request, res: Response) => {
        const user = signedIn(req)
        if (!user) return res.status(401).json({ message: 'Sign in first.' })
        const landlordName = String(req.body?.landlordName ?? '').trim().slice(0, 120)
        const propertyAddress = String(req.body?.propertyAddress ?? '').trim().slice(0, 200)
        const tenantName = String(req.body?.tenantName ?? user.fullName ?? '').trim().slice(0, 120)
        const landlordPhone = normalizeUgandaPhone(String(req.body?.landlordPhone ?? ''))
        if (!landlordName) return res.status(400).json({ message: "Enter your landlord's name." })
        if (!landlordPhone) return res.status(400).json({ message: "That doesn't look like a valid Uganda mobile money number for your landlord." })
        if (propertyAddress.length < 6) return res.status(400).json({ message: 'Enter the address of the home you rent.' })
        if (!tenantName) return res.status(400).json({ message: 'Enter your name, so your landlord knows who is asking.' })

        const rows = loadLandlords()
        const mine = rows.filter((l) => l.requestedByUserId === user.id)
        if (mine.filter((l) => l.status === 'awaiting_landlord').length >= MAX_OPEN_REQUESTS) {
            return res.status(429).json({ message: 'You have several landlords still to confirm. Wait for them, or remove one first.' })
        }
        const same = mine.find((l) => l.landlordPhone === landlordPhone && (l.status === 'awaiting_landlord' || l.status === 'confirmed'))
        if (same?.status === 'confirmed') return res.status(409).json({ message: 'This landlord has already confirmed you. You can pay them from your rent links.' })
        if (same && Date.now() - new Date(same.sentAt).getTime() < RESEND_COOLDOWN_MS) {
            return res.status(429).json({ message: 'We just sent your landlord a link. Give them a moment.' })
        }
        const now = nowIso()
        const entry: ExternalLandlord = same
            ? { ...same, landlordName, propertyAddress, tenantName, sentAt: now, expiresAt: new Date(Date.now() + CONFIRM_LIFETIME_MS).toISOString() }
            : {
                  id: nextId(rows),
                  token: secret(24),
                  requestedByUserId: user.id,
                  tenantName,
                  landlordName,
                  landlordPhone,
                  propertyAddress,
                  status: 'awaiting_landlord',
                  createdAt: now,
                  sentAt: now,
                  expiresAt: new Date(Date.now() + CONFIRM_LIFETIME_MS).toISOString(),
              }
        const sent = await sendWhatsAppMessage(
            landlordPhone,
            [
                `RealEVR Estates: ${tenantName} says they rent ${propertyAddress} from you and would like to pay you rent on this mobile money number through RealEVR.`,
                ``,
                `If that's right, confirm here: ${baseUrl()}/rentrail/landlord/${entry.token}`,
                ``,
                `If you don't know this person, open the link and tap "This isn't me", or ignore this message. Nobody can pay rent to you through RealEVR until you confirm.`,
            ].join('\n')
        )
        if (!sent.sent) return res.status(502).json({ message: "We couldn't reach that number on WhatsApp. Check it's your landlord's WhatsApp number and try again." })
        saveLandlords(same ? rows.map((l) => (l.id === same.id ? entry : l)) : [...rows, entry])
        res.json({ id: entry.id, status: entry.status, message: `We sent your landlord a link on WhatsApp to the number ending ${landlordPhone.slice(-4)}. You can pay once they confirm.` })
    })

    /** [AUTH] The tenant's landlords who aren't on Estates, with where each confirmation stands. */
    app.get('/api/gene/rentrail/external-landlords', (req: Request, res: Response) => {
        const user = signedIn(req)
        if (!user) return res.status(401).json({ message: 'Sign in first.' })
        res.json(
            loadLandlords()
                .filter((l) => l.requestedByUserId === user.id)
                .map((l) => ({ id: l.id, landlordName: l.confirmedName || l.landlordName, landlordPhone: mask(l.landlordPhone), propertyAddress: l.propertyAddress, status: l.status, createdAt: l.createdAt }))
        )
    })

    /** [PUBLIC, holder of the WhatsApp link] What the landlord is asked to confirm. */
    app.get('/api/gene/rentrail/landlord-confirm/:token', (req: Request, res: Response) => {
        const l = loadLandlords().find((x) => x.token === req.params.token)
        if (!l) return res.status(404).json({ message: 'This link is not valid.' })
        res.json({ tenantName: l.tenantName, landlordName: l.landlordName, landlordPhone: mask(l.landlordPhone), propertyAddress: l.propertyAddress, status: l.status })
    })

    /** [PUBLIC, holder of the WhatsApp link] The landlord confirms or declines. */
    app.post('/api/gene/rentrail/landlord-confirm/:token', async (req: Request, res: Response) => {
        const rows = loadLandlords()
        const l = rows.find((x) => x.token === req.params.token)
        if (!l) return res.status(404).json({ message: 'This link is not valid.' })
        if (l.status !== 'awaiting_landlord') return res.status(409).json({ message: l.status === 'expired' ? 'This link has expired. Ask your tenant to send a new one.' : 'This has already been answered.', status: l.status })
        const action = req.body?.action
        if (action === 'decline') {
            l.status = 'declined'
            l.declinedAt = nowIso()
            saveLandlords(rows)
            await notify(l.requestedByUserId, 'Your landlord did not confirm', `The owner of the number ending ${l.landlordPhone.slice(-4)} said they don't rent ${l.propertyAddress} to you, so rent can't be paid to that number.`, '/rentrail')
            return res.json({ status: l.status })
        }
        if (action !== 'confirm') return res.status(400).json({ message: 'Choose Confirm or "This isn\'t me".' })
        const name = String(req.body?.name ?? '').trim().slice(0, 120)
        if (name.length < 2) return res.status(400).json({ message: 'Enter your name as it should appear for your tenant.' })
        l.status = 'confirmed'
        l.confirmedAt = nowIso()
        l.confirmedName = name
        saveLandlords(rows)
        const pass = ensurePass({ tenantUserId: l.requestedByUserId, kind: 'external', externalLandlordId: l.id, label: l.propertyAddress, landlordName: name })
        await notify(l.requestedByUserId, 'Your landlord confirmed', `${name} confirmed you rent ${l.propertyAddress}. Your rent link is ready.`, '/dashboard?tab=rentpay')
        res.json({ status: l.status, passId: pass.id })
    })

    /** [AUTH] Make a rent link for a home found on Estates, once the tenant has paid rent for it through Estates. */
    app.post('/api/gene/rentrail/passes', async (req: Request, res: Response) => {
        const user = signedIn(req)
        if (!user) return res.status(401).json({ message: 'Sign in first.' })
        const propertyId = Number(req.body?.propertyId)
        const paid = readCollection<{ tenantUserId?: number; propertyId?: number; status: string }>('rentrail_payments').some(
            (p) => p.tenantUserId === user.id && p.propertyId === propertyId && ['held', 'payout_processing', 'payout_pending_manual', 'paid_out'].includes(p.status)
        )
        if (!paid) return res.status(400).json({ message: 'A rent link is made once you have paid rent for this home through RealEVR Estates.' })
        const property: any = await storage.getProperty(propertyId)
        if (!property) return res.status(404).json({ message: 'That home was not found.' })
        const pass = ensurePass({ tenantUserId: user.id, kind: 'listing', propertyId, label: property.title || `Home ${propertyId}`, landlordName: property.landlordName || property.payoutName || undefined })
        res.json(publicPass(pass))
    })
}

export { mask as maskPhone }
