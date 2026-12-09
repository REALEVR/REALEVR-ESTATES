/**
 * Payout number verification for a listing.
 *
 * Rent taken through RealEVR (./rentrail.ts) is paid out only to the listing's `payoutPhone`, and only once
 * `payoutPhoneVerifiedAt` is set. That happens here: the listing's owner (or an admin) names a mobile money number,
 * we send a 6-digit code to that number on WhatsApp, and the number is saved only when the code comes back.
 * The tenant never chooses who gets paid.
 *
 * Self-serve listings get this for free: their landlord already confirmed a code on the same number
 * (see ./self-serve-listing.ts), so the listing is created with the number already verified.
 */
import type { Express, Request, Response } from 'express'
import { randomBytes, timingSafeEqual } from 'crypto'
import { readCollection, writeCollection, nowIso } from './store'
import { storage } from '../storage'
import { canManageProperty } from '../lib/security'
import { sendWhatsAppMessage } from './whatsapp'
import { normalizeUgandaPhone } from './rentrail'

const COLLECTION = 'payout-phone-otps'
const OTP_LIFETIME_MS = 10 * 60 * 1000
const RESEND_COOLDOWN_MS = 45 * 1000
const MAX_ATTEMPTS = 5

interface PendingPayoutPhone {
    propertyId: number
    phone: string // 256XXXXXXXXX
    name?: string
    code: string
    expiresAt: string
    sentAt: string
    attempts: number
    requestedBy: number
}

function load(): PendingPayoutPhone[] {
    return readCollection<PendingPayoutPhone>(COLLECTION)
}
function save(rows: PendingPayoutPhone[]): void {
    writeCollection(COLLECTION, rows)
}

async function loadManagedProperty(req: Request, res: Response): Promise<any | null> {
    if (!req.isAuthenticated?.() || !req.user) {
        res.status(401).json({ message: 'Sign in first.' })
        return null
    }
    const raw = String(req.params.id ?? '')
    if (!/^\d{1,15}$/.test(raw)) {
        res.status(400).json({ message: 'Invalid listing id.' })
        return null
    }
    const property = await storage.getProperty(Number(raw))
    if (!property) {
        res.status(404).json({ message: 'Listing not found.' })
        return null
    }
    if (!canManageProperty(req.user as any, property as any)) {
        res.status(403).json({ message: 'You can only set the payout number on your own listings.' })
        return null
    }
    return property
}

function codesMatch(a: string, b: string): boolean {
    const x = Buffer.from(a)
    const y = Buffer.from(b)
    return x.length === y.length && timingSafeEqual(x, y)
}

export function registerPayoutPhoneRoutes(app: Express): void {
    /** [AUTH, owner/admin] Current payout number for a listing (masked). */
    app.get('/api/properties/:id/payout-phone', async (req: Request, res: Response) => {
        const property = await loadManagedProperty(req, res)
        if (!property) return
        const phone: string | undefined = property.payoutPhone || undefined
        res.json({
            verified: !!(phone && property.payoutPhoneVerifiedAt),
            phoneMasked: phone ? `${'*'.repeat(Math.max(0, phone.length - 3))}${phone.slice(-3)}` : null,
            name: property.payoutName || property.landlordName || null,
            verifiedAt: property.payoutPhoneVerifiedAt || null,
        })
    })

    /** [AUTH, owner/admin] Send a code to the number that should receive rent for this listing. */
    app.post('/api/properties/:id/payout-phone/start', async (req: Request, res: Response) => {
        try {
            const property = await loadManagedProperty(req, res)
            if (!property) return
            const phone = normalizeUgandaPhone(String(req.body?.phone ?? ''))
            if (!phone) return res.status(400).json({ message: "That doesn't look like a valid Uganda mobile money number." })
            const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : undefined

            const rows = load().filter((r) => new Date(r.expiresAt).getTime() > Date.now())
            const existing = rows.find((r) => r.propertyId === property.id)
            if (existing && Date.now() - new Date(existing.sentAt).getTime() < RESEND_COOLDOWN_MS) {
                return res.status(429).json({ message: 'Please wait a moment before asking for another code.' })
            }
            const code = String(randomBytes(3).readUIntBE(0, 3) % 1000000).padStart(6, '0')
            const entry: PendingPayoutPhone = {
                propertyId: property.id,
                phone,
                name,
                code,
                expiresAt: new Date(Date.now() + OTP_LIFETIME_MS).toISOString(),
                sentAt: nowIso(),
                attempts: 0,
                requestedBy: (req.user as any).id,
            }
            save([...rows.filter((r) => r.propertyId !== property.id), entry])

            const sent = await sendWhatsAppMessage(
                phone,
                `RealEVR Estates: ${code} is your code to receive rent for "${property.title}" on this number. It expires in 10 minutes. If you did not ask for this, ignore this message.`
            )
            if (!sent.sent) {
                return res.status(502).json({ message: "We couldn't send the code on WhatsApp. Check the number uses WhatsApp and try again." })
            }
            res.json({ status: 'otp_sent', message: `We sent a code on WhatsApp to the number ending ${phone.slice(-4)}.` })
        } catch (err) {
            console.error('[payout-phone] start failed', err)
            res.status(500).json({ message: 'Could not start verification.' })
        }
    })

    /** [AUTH, owner/admin] Confirm the code; the number becomes the listing's verified payout number. */
    app.post('/api/properties/:id/payout-phone/verify', async (req: Request, res: Response) => {
        try {
            const property = await loadManagedProperty(req, res)
            if (!property) return
            const code = String(req.body?.code ?? '').trim()
            const rows = load()
            const idx = rows.findIndex((r) => r.propertyId === property.id)
            if (idx === -1) return res.status(400).json({ message: 'Ask for a code first.' })
            const entry = rows[idx]
            if (new Date(entry.expiresAt).getTime() < Date.now()) {
                save(rows.filter((_, i) => i !== idx))
                return res.status(400).json({ message: 'That code has expired. Ask for a new one.' })
            }
            if (entry.attempts >= MAX_ATTEMPTS) {
                save(rows.filter((_, i) => i !== idx))
                return res.status(429).json({ message: 'Too many wrong codes. Ask for a new one.' })
            }
            if (!/^\d{6}$/.test(code) || !codesMatch(code, entry.code)) {
                entry.attempts += 1
                save(rows)
                return res.status(400).json({ message: 'That code is not right.' })
            }
            await storage.updateProperty(property.id, {
                payoutPhone: entry.phone,
                payoutName: entry.name || property.landlordName || null,
                payoutPhoneVerifiedAt: nowIso(),
            } as any)
            save(rows.filter((_, i) => i !== idx))
            res.json({ status: 'verified', phoneMasked: `${'*'.repeat(entry.phone.length - 3)}${entry.phone.slice(-3)}` })
        } catch (err) {
            console.error('[payout-phone] verify failed', err)
            res.status(500).json({ message: 'Could not verify the code.' })
        }
    })
}
