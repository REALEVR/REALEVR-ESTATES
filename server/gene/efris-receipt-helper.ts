/**
 * EFRIS receipt helper for rent paid through RentRail.
 *
 * WHY: URA requires an EFRIS e-receipt for rent, issued under the LANDLORD's own TIN for the amount actually paid
 * (URA notice on additional EFRIS taxpayers, Aug 2026: real estate, incl. renting, is a designated sector; landlords
 * earning under UGX 2.82m a year in rent are exempt). RealEVR cannot issue that receipt itself (see ./rentrail.ts's top
 * doc comment), and a direct system-to-system link needs URA accreditation that RealEVR hasn't got yet.
 *
 * WHAT THIS DOES (a stopgap until that link exists):
 *  1. A landlord saves their TIN once, and whether they're registered on EFRIS (GET/POST /landlord-tax).
 *  2. For each rent payment that has been collected, the landlord's dashboard shows the details URA asks for, ready to
 *     copy into the EFRIS app or web portal (GET /payments/:id/efris-details).
 *  3. The landlord types the URA receipt number back in (POST /payments/:id/efris-receipt); the tenant then sees it
 *     beside their payment and gets an in-app notice.
 *
 * It never contacts URA and never calls anything a receipt that URA didn't issue: the number shown is what the
 * landlord typed, and the UI says so.
 */
import type { Express, Request, Response } from 'express'
import { readCollection, writeCollection, nowIso } from './store'
import type { RentRailPayment } from './rentrail'

const TAX_COLLECTION = 'rentrail_landlord_tax'

export interface LandlordTaxProfile {
    id: number // the landlord's user id
    tin: string
    onEfris: boolean
    updatedAt: string
}

// Money has reached RealEVR (or the landlord) for these, so a receipt is due.
const RECEIPTABLE = new Set<RentRailPayment['status']>(['collected', 'held', 'payout_processing', 'payout_pending_manual', 'paid_out'])

/** Uganda TINs are 10 digits. */
export function normalizeTin(input: unknown): string | null {
    const digits = String(input ?? '').replace(/\D/g, '')
    return digits.length === 10 ? digits : null
}

/** EFRIS fiscal document numbers are long digit strings; allow letters and dashes in case of other formats. */
export function normalizeReceiptNo(input: unknown): string | null {
    const v = String(input ?? '').trim().replace(/\s+/g, '')
    return /^[A-Za-z0-9-]{6,40}$/.test(v) ? v : null
}

export function efrisDetailsFor(payment: RentRailPayment, tax?: LandlordTaxProfile) {
    const paidOn = new Date(payment.createdAt)
    return {
        landlordTin: tax?.tin ?? null,
        buyerName: payment.tenantName,
        description: 'Residential rent',
        amount: payment.amount, // the full rent the tenant paid, not the payout net of RealEVR's fee
        currency: payment.currency,
        paidOn: paidOn.toISOString().slice(0, 10),
        paymentMethod: 'Mobile money',
        reference: payment.txRef,
    }
}

function loadTax(): LandlordTaxProfile[] {
    return readCollection<LandlordTaxProfile>(TAX_COLLECTION)
}

export function registerEfrisReceiptHelperRoutes(
    app: Express,
    store: { loadPayments: () => RentRailPayment[]; savePayments: (rows: RentRailPayment[]) => void }
): void {
    const signedIn = (req: Request) => (req.isAuthenticated?.() && req.user ? (req.user as { id: number }) : null)

    /** [AUTH] The signed-in landlord's own TIN and EFRIS status. */
    app.get('/api/gene/rentrail/landlord-tax', (req: Request, res: Response) => {
        const user = signedIn(req)
        if (!user) return res.status(401).json({ message: 'Sign in first.' })
        const row = loadTax().find((t) => t.id === user.id)
        res.json(row ?? { id: user.id, tin: '', onEfris: false, updatedAt: null })
    })

    /** [AUTH] Save the signed-in landlord's TIN and whether they're on EFRIS. */
    app.post('/api/gene/rentrail/landlord-tax', (req: Request, res: Response) => {
        const user = signedIn(req)
        if (!user) return res.status(401).json({ message: 'Sign in first.' })
        const tin = normalizeTin(req.body?.tin)
        if (!tin) return res.status(400).json({ message: 'A Uganda TIN has 10 digits.' })
        const rows = loadTax()
        const row: LandlordTaxProfile = { id: user.id, tin, onEfris: req.body?.onEfris === true, updatedAt: nowIso() }
        const idx = rows.findIndex((t) => t.id === user.id)
        if (idx === -1) rows.push(row)
        else rows[idx] = row
        writeCollection(TAX_COLLECTION, rows)
        res.json(row)
    })

    /** [AUTH, the payment's landlord] What to type into EFRIS for this payment. */
    app.get('/api/gene/rentrail/payments/:id/efris-details', (req: Request, res: Response) => {
        const user = signedIn(req)
        if (!user) return res.status(401).json({ message: 'Sign in first.' })
        const payment = store.loadPayments().find((p) => p.id === Number(req.params.id))
        if (!payment) return res.status(404).json({ message: 'Payment not found.' })
        if (payment.landlordUserId == null || payment.landlordUserId !== user.id) {
            return res.status(403).json({ message: 'Only the landlord paid can see these details.' })
        }
        if (!RECEIPTABLE.has(payment.status)) return res.status(400).json({ message: 'This payment has not been collected yet.' })
        const tax = loadTax().find((t) => t.id === user.id)
        res.json(efrisDetailsFor(payment, tax))
    })

    /** [AUTH, the payment's landlord] Record the URA receipt number the landlord issued for this rent. */
    app.post('/api/gene/rentrail/payments/:id/efris-receipt', async (req: Request, res: Response) => {
        const user = signedIn(req)
        if (!user) return res.status(401).json({ message: 'Sign in first.' })
        const receiptNo = normalizeReceiptNo(req.body?.receiptNo)
        if (!receiptNo) return res.status(400).json({ message: 'Enter the receipt number exactly as URA shows it (6 to 40 letters or digits).' })
        // Save against the FULL collection: savePayments overwrites the whole file.
        const rows = store.loadPayments()
        const idx = rows.findIndex((p) => p.id === Number(req.params.id))
        if (idx === -1) return res.status(404).json({ message: 'Payment not found.' })
        const payment = rows[idx]
        if (payment.landlordUserId == null || payment.landlordUserId !== user.id) {
            return res.status(403).json({ message: 'Only the landlord paid can add the receipt number.' })
        }
        if (!RECEIPTABLE.has(payment.status)) return res.status(400).json({ message: 'This payment has not been collected yet.' })
        const isFirst = !payment.landlordEfrisReceiptNo
        payment.landlordEfrisReceiptNo = receiptNo
        payment.landlordEfrisReceiptAddedAt = nowIso()
        payment.updatedAt = nowIso()
        store.savePayments(rows)
        if (isFirst && payment.tenantUserId) {
            try {
                const { createNotification } = await import('../models/Notification')
                await createNotification({
                    userId: String(payment.tenantUserId),
                    title: 'Your landlord added a URA receipt',
                    message: `${payment.landlordName || 'Your landlord'} added URA receipt number ${receiptNo} for your ${payment.amount.toLocaleString()} ${payment.currency} rent payment.`,
                    type: 'payment',
                    link: `/rentrail/callback?paymentId=${payment.id}`,
                    data: { paymentId: payment.id, txRef: payment.txRef },
                })
            } catch (err) {
                console.error('[gene/efris-receipt-helper] failed to notify tenant:', err)
            }
        }
        res.json({ id: payment.id, landlordEfrisReceiptNo: payment.landlordEfrisReceiptNo, landlordEfrisReceiptAddedAt: payment.landlordEfrisReceiptAddedAt })
    })
}
