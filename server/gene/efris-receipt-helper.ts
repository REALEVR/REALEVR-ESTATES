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
 *  4. The moment rent is collected, prepareRentReceipt() makes the receipt record by itself: if a real EFRIS link is
 *     plugged in (./rent-receipt-issuer.ts) and the landlord is registered, it issues the URA receipt automatically;
 *     otherwise it marks the payment as waiting on the landlord and sends them the ready-made details.
 *  5. A tenant can attach up to 3 screenshots of their payment (for example the mobile money message) as proof. They
 *     are re-encoded (which strips location and other metadata) and kept privately: only the tenant, the landlord paid
 *     and admins can open them, through this server, never by a public link.
 *
 * It never calls anything a URA receipt that URA didn't issue: the number shown is either what the landlord typed or
 * what a connected EFRIS provider returned, and the UI says which.
 */
import type { Express, Request, Response } from 'express'
import multer from 'multer'
import sharp from 'sharp'
import { nanoid } from 'nanoid'
import { GetObjectCommand } from '@aws-sdk/client-s3'
import { readCollection, writeCollection, nowIso } from './store'
import type { RentRailPayment } from './rentrail'
import { getRentReceiptIssuer } from './rent-receipt-issuer'
import { uploadFileToS3, deleteFileFromS3, getS3Client } from '../s3-util'

const TAX_COLLECTION = 'rentrail_landlord_tax'

export interface LandlordTaxProfile {
    id: number // the landlord's user id
    tin: string
    onEfris: boolean
    // The landlord says their rent income is under URA's yearly threshold (UGX 2.82m), so no URA receipt is needed.
    exempt?: boolean
    updatedAt: string
}

export interface PaymentProof {
    id: string // random and long; also names the private file, so it is never shown outside the people in the payment
    uploadedAt: string
}

const MAX_PROOFS = 3
const proofKey = (paymentId: number, proofId: string) => `rentrail-proofs/${paymentId}/${proofId}.jpg`

const proofUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) => {
        if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) cb(null, true)
        else cb(new Error('Please attach a JPG, PNG or WebP screenshot.') as any)
    },
})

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

async function notify(userId: number | undefined, title: string, message: string, link: string, payment: RentRailPayment) {
    if (userId == null) return
    try {
        const { createNotification } = await import('../models/Notification')
        await createNotification({ userId: String(userId), title, message, type: 'payment', link, data: { paymentId: payment.id, txRef: payment.txRef } })
    } catch (err) {
        console.error('[gene/efris-receipt-helper] notification failed:', err)
    }
}

const TENANT_LINK = (p: RentRailPayment) => `/rentrail/callback?paymentId=${p.id}`
const LANDLORD_LINK = '/agent/dashboard?tab=rentpay'

/**
 * Makes the URA receipt record for a payment the moment its rent is collected. Mutates `payment`; the caller saves it.
 * Never throws: a failure here must not undo a confirmed collection.
 */
export async function prepareRentReceipt(payment: RentRailPayment): Promise<void> {
    try {
        if (payment.landlordEfrisReceiptNo) return // already done
        const tax = payment.landlordUserId != null ? loadTax().find((t) => t.id === payment.landlordUserId) : undefined
        if (tax?.exempt) {
            payment.landlordEfrisReceiptStatus = 'landlord_exempt'
            return
        }
        if (tax?.tin && tax.onEfris) {
            const result = await getRentReceiptIssuer().issue({ ...efrisDetailsFor(payment, tax), landlordTin: tax.tin })
            if (result.status === 'issued') {
                payment.landlordEfrisReceiptNo = result.receiptNo
                payment.landlordEfrisReceiptAddedAt = result.issuedAt
                payment.landlordEfrisReceiptSource = 'efris_api'
                payment.landlordEfrisReceiptStatus = 'issued'
                await notify(payment.tenantUserId, 'Your URA rent receipt is ready',
                    `URA receipt ${result.receiptNo} was issued for your ${payment.amount.toLocaleString()} ${payment.currency} rent.`, TENANT_LINK(payment), payment)
                return
            }
            if (result.status === 'failed') payment.landlordEfrisReceiptError = result.error
        }
        payment.landlordEfrisReceiptStatus = 'awaiting_landlord'
        await notify(payment.landlordUserId, 'Rent received: URA receipt details are ready',
            `${payment.tenantName} paid ${payment.amount.toLocaleString()} ${payment.currency} rent. The details for their URA e-receipt are ready to copy in your Rent Pay tab.`,
            LANDLORD_LINK, payment)
    } catch (err) {
        console.error('[gene/efris-receipt-helper] prepareRentReceipt failed:', err)
    }
}

/** What a payment's own people see about its proofs: ids and times only. */
export function canSeePayment(payment: RentRailPayment, user: { id: number; role?: string }): boolean {
    return user.role === 'admin' || user.id === payment.tenantUserId || (payment.landlordUserId != null && user.id === payment.landlordUserId)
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
        res.json(row ?? { id: user.id, tin: '', onEfris: false, exempt: false, updatedAt: null })
    })

    /** [AUTH] Save the signed-in landlord's TIN and whether they're on EFRIS. */
    app.post('/api/gene/rentrail/landlord-tax', (req: Request, res: Response) => {
        const user = signedIn(req)
        if (!user) return res.status(401).json({ message: 'Sign in first.' })
        const exempt = req.body?.exempt === true
        const tin = normalizeTin(req.body?.tin)
        // An exempt landlord needn't have a TIN to hand; anyone issuing receipts does.
        if (!tin && !(exempt && !String(req.body?.tin ?? '').trim())) return res.status(400).json({ message: 'A Uganda TIN has 10 digits.' })
        const rows = loadTax()
        const row: LandlordTaxProfile = { id: user.id, tin: tin ?? '', onEfris: !exempt && req.body?.onEfris === true, exempt, updatedAt: nowIso() }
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
        payment.landlordEfrisReceiptSource = 'landlord'
        payment.landlordEfrisReceiptStatus = 'issued'
        payment.landlordEfrisReceiptError = undefined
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

    /** [AUTH, the payment's tenant] Attach a screenshot of the payment (for example the mobile money message) as proof. */
    app.post('/api/gene/rentrail/payments/:id/proof', (req: Request, res: Response) => {
        const user = signedIn(req)
        if (!user) return res.status(401).json({ message: 'Sign in first.' })
        proofUpload.single('file')(req, res, async (err: any) => {
            if (err) return res.status(400).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'That picture is too big. The limit is 8 MB.' : err.message })
            try {
                if (!req.file) return res.status(400).json({ message: 'Choose a screenshot to attach.' })
                const before = store.loadPayments().find((p) => p.id === Number(req.params.id))
                if (!before) return res.status(404).json({ message: 'Payment not found.' })
                if (before.tenantUserId !== user.id) return res.status(403).json({ message: 'Only the tenant who paid can attach proof.' })
                if ((before.paymentProofs?.length ?? 0) >= MAX_PROOFS) return res.status(400).json({ message: `You can attach up to ${MAX_PROOFS} screenshots. Remove one first.` })
                let jpeg: Buffer
                try {
                    // Re-encoding drops location and other metadata a phone may have stored in the picture.
                    jpeg = await sharp(req.file.buffer).rotate().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()
                } catch {
                    return res.status(400).json({ message: "We couldn't read that file as a picture." })
                }
                const proof: PaymentProof = { id: nanoid(24), uploadedAt: nowIso() }
                await uploadFileToS3(proofKey(before.id, proof.id), jpeg, 'image/jpeg')
                // Save against the FULL collection, read fresh after the upload.
                const rows = store.loadPayments()
                const payment = rows.find((p) => p.id === before.id)
                if (!payment) return res.status(404).json({ message: 'Payment not found.' })
                payment.paymentProofs = [...(payment.paymentProofs ?? []), proof]
                payment.updatedAt = nowIso()
                store.savePayments(rows)
                await notify(payment.landlordUserId, 'Tenant added proof of payment',
                    `${payment.tenantName} attached a screenshot of their ${payment.amount.toLocaleString()} ${payment.currency} rent payment.`, LANDLORD_LINK, payment)
                res.json({ id: payment.id, paymentProofs: payment.paymentProofs })
            } catch (e) {
                console.error('[gene/efris-receipt-helper] proof upload failed:', e)
                res.status(500).json({ message: 'Could not save the screenshot. Try again.' })
            }
        })
    })

    /** [AUTH, the payment's tenant, landlord or an admin] Open one proof screenshot. Served from here, never by a public link. */
    app.get('/api/gene/rentrail/payments/:id/proof/:proofId', async (req: Request, res: Response) => {
        const user = signedIn(req) as { id: number; role?: string } | null
        if (!user) return res.status(401).json({ message: 'Sign in first.' })
        const payment = store.loadPayments().find((p) => p.id === Number(req.params.id))
        if (!payment) return res.status(404).json({ message: 'Payment not found.' })
        if (!canSeePayment(payment, user)) return res.status(403).json({ message: 'Not your payment.' })
        const proof = payment.paymentProofs?.find((p) => p.id === req.params.proofId)
        if (!proof) return res.status(404).json({ message: 'Screenshot not found.' })
        try {
            const obj = await getS3Client().send(new GetObjectCommand({ Bucket: process.env.AWS_S3_BUCKET_NAME!, Key: proofKey(payment.id, proof.id) }))
            const bytes = await obj.Body!.transformToByteArray()
            res.setHeader('Content-Type', 'image/jpeg')
            res.setHeader('Cache-Control', 'private, no-store')
            res.setHeader('X-Content-Type-Options', 'nosniff')
            res.send(Buffer.from(bytes))
        } catch (e) {
            console.error('[gene/efris-receipt-helper] proof read failed:', e)
            res.status(500).json({ message: 'Could not open the screenshot.' })
        }
    })

    /** [AUTH, the payment's tenant] Remove a proof screenshot they attached. */
    app.delete('/api/gene/rentrail/payments/:id/proof/:proofId', async (req: Request, res: Response) => {
        const user = signedIn(req)
        if (!user) return res.status(401).json({ message: 'Sign in first.' })
        const rows = store.loadPayments()
        const payment = rows.find((p) => p.id === Number(req.params.id))
        if (!payment) return res.status(404).json({ message: 'Payment not found.' })
        if (payment.tenantUserId !== user.id) return res.status(403).json({ message: 'Only the tenant who paid can remove proof.' })
        const proof = payment.paymentProofs?.find((p) => p.id === req.params.proofId)
        if (!proof) return res.status(404).json({ message: 'Screenshot not found.' })
        payment.paymentProofs = payment.paymentProofs!.filter((p) => p.id !== proof.id)
        payment.updatedAt = nowIso()
        store.savePayments(rows)
        deleteFileFromS3(proofKey(payment.id, proof.id)).catch((e) => console.error('[gene/efris-receipt-helper] proof delete failed:', e))
        res.json({ id: payment.id, paymentProofs: payment.paymentProofs })
    })
}
