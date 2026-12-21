/**
 * GENE Platform — agent-submitted property listings, paid as a referral fee.
 *
 * FILENAME NOTE: this module started life as a "landlord pays to list"
 * flow, hence the filename. The actual product ask (corrected mid-build) is
 * the other way round: an AGENT (anyone — doesn't need an existing account)
 * submits a property, the LANDLORD/MANAGER verifies it's real over a
 * WhatsApp OTP sent to *their* number, and RealEVR then owes the AGENT a
 * flat 1,000 UGX referral fee for the listing — pending admin approval.
 * Kept the filename (and the /api/gene/self-serve/* route prefix, and the
 * /list-your-property page path) to avoid an unnecessary cross-file rename;
 * everything inside now reflects the real flow.
 *
 * THE FLOW:
 *   1. Agent fills in the property + their own contact info (who gets paid)
 *      and the landlord/manager's contact info (who must vouch for it).
 *   2. Agent uploads one cover photo.
 *   3. We text a 6-digit OTP to the LANDLORD's WhatsApp number — not the
 *      agent's — asking them to confirm this agent has permission to list
 *      their property. This is the actual verification step; nothing here
 *      verifies the agent is who they say they are, only that a real
 *      landlord/manager vouched for this specific listing.
 *   4. On correct OTP: the property goes live immediately, owned by an
 *      auto-created (or reused) 'agent'-role account for the AGENT's phone
 *      number, and a 1,000 UGX payout request is created in
 *      `gene_listing_payout_requests`, status `pending_admin_review`.
 *   5. The platform owner is notified immediately across every channel
 *      (in-app, email, both WhatsApp numbers — see gene/admin-notify.ts)
 *      so approval doesn't require polling a dashboard — see
 *      server/gene/admin-guard.ts for why approval itself
 *      is a strict admin-only action, not the looser admin-or-agent check
 *      most GENE routes use.
 *   6. The agent gets a WhatsApp message with a magic-login link into their
 *      new Agent Dashboard (server/gene/magic-login.ts, same as before) —
 *      that's also where the EXISTING guided tour-capture flow
 *      (server/room-capture.ts) lives, for adding photos/a 360 tour.
 *   7. The landlord gets a short confirmation text too, naming the agent,
 *      so they have a record of who they vouched for.
 *
 * HONESTY NOTE — payouts: this module never claims to move real money on
 * its own. A payout request is created `pending_admin_review` and only
 * moves forward once a strict admin approves it via
 * POST /api/gene/self-serve/payout-requests/:id/approve — and even then,
 * same policy as server/gene/referral-rewards.ts and payments-core.ts, it
 * becomes `approved_manual_payout_required` (not `paid`) because no live
 * mobile-money *disbursement* credential exists in this environment (IoTec
 * as integrated elsewhere in this codebase is a *collections* API — it
 * takes money in, it doesn't send it out). A human sends the 1,000 UGX and
 * marks it paid via .../mark-paid.
 *
 * HONESTY NOTE — verification: the WhatsApp OTP proves the person who
 * received it controls that WhatsApp number, and that they were willing to
 * type the code back in to confirm this specific listing. It does not
 * cryptographically prove they are the legal owner/manager of the
 * property — same trust model as most low-friction marketplace
 * verification. Flagged here, not hidden.
 *
 * UGANDA-SPECIFIC PHONE HANDLING: unchanged from the original draft — see
 * `toWhatsappFormat()` below (any African country).
 *
 * Persistence: shared JSON-file collection store (see ./store.ts).
 */
import { deliverPromoSoon } from '../promo-delivery'
import type { Express, Request, Response } from 'express'
import { nanoid } from 'nanoid'
import { readCollection, writeCollection, nextId, nowIso } from './store'
import { storage } from '../storage'
import { tidyListingLocation, tidyListingTitle } from '../../shared/listing-text'
import { hashPassword } from '../auth'
import { sendWhatsAppMessage } from './whatsapp'
import { normalizePhone, findLinkByPhone, linkPhoneToUser } from './whatsapp-concierge'
import { issueMagicLoginLink } from './magic-login'
import { paidUploadsEnabled } from './paid-uploads'
import { DEFAULT_COUNTRY, countryName, currenciesForCountry, currencyForCountry, isAfricanCountry, toInternationalDigits } from '../../shared/africa'
import { requireStrictAdmin } from './admin-guard'
import { notifyAdminsEverywhere } from './admin-notify'
import { randomBytes } from 'crypto'

const COLLECTION = 'gene_selfserve_submissions'

// The WhatsApp code is the ONLY proof that the landlord agreed to a listing. Without WhatsApp set up the code
// cannot reach them, so the old behaviour (show the code to whoever is filling the form in) let anybody
// "verify" their own listing. That is fine on a developer's machine and not on the live site, where anyone in
// Africa can now list: there, no WhatsApp means no verification until it is configured.
const whatsappConfigured = () => Boolean(process.env.WHATSAPP_BUSINESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID)
const showCodeInsteadOfSending = () => !whatsappConfigured() && process.env.NODE_ENV !== 'production'
const VERIFICATION_UNAVAILABLE = 'Verification by WhatsApp is not available right now, so new listings cannot go live yet. Please try again later.'
const PAYOUT_COLLECTION = 'gene_listing_payout_requests'
const REFERRAL_FEE_UGX = 1000
// Paying a fee per upload is switched off (paid-uploads.ts): the listing still goes live after the landlord confirms it.
const payoutAmountUgx = () => (paidUploadsEnabled() ? REFERRAL_FEE_UGX : 0)
const OTP_LIFETIME_MS = 10 * 60 * 1000 // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 45 * 1000
const MAX_OTP_ATTEMPTS = 5
const SELF_SERVE_CATEGORIES = new Set(['rental_units', 'furnished_houses', 'for_sale'])

/**
 * FRAUD/SYBIL CAPS — added per the monetization playbook's referral-payout
 * economics section: the true cost of a payout (~1,000 UGX nominal + mobile
 * money disbursement fees) means one person acting as both the "agent" and
 * the landlord's OTP recipient — or one number generating an unusual burst
 * of listings — can quietly cost real money with zero conversion
 * possibility. Two independent checks:
 *   1. Agent phone and landlord phone must always be different numbers —
 *      enforced at submission time (POST /start), before any OTP is sent.
 *   2. A rolling 30-day cap on how many payout-eligible listings the SAME
 *      agent phone or the SAME landlord phone may generate. Going over a cap
 *      does not block the listing (it's still a real property) — it flags
 *      the payout `flagged_fraud_review` instead of the normal
 *      `pending_admin_review`, so a strict admin sees exactly why before
 *      approving. Both are overridable via env without a code change.
 */
const MAX_PAYOUTS_PER_AGENT_PHONE_PER_30D = Number(process.env.SELF_SERVE_MAX_PAYOUTS_PER_AGENT_30D) || 10
const MAX_PAYOUTS_PER_LANDLORD_PHONE_PER_30D = Number(process.env.SELF_SERVE_MAX_PAYOUTS_PER_LANDLORD_30D) || 5
const FRAUD_WINDOW_MS = 30 * 24 * 60 * 60 * 1000 // 30 days

// Who gets notified for approval (that's separate from who's *allowed* to
// approve — enforced by role==='admin' in requireStrictAdmin) now lives in
// gene/admin-notify.ts's getAdminWhatsappNumbers, shared with every other
// admin-facing notification in the app instead of duplicated here.

type SubmissionStatus = 'draft' | 'otp_sent' | 'live' | 'expired'

interface PropertyDraft {
    title: string
    location: string
    /** ISO code of the African country the property is in. */
    country: string
    /** The currency the price is in: that country's own, or US dollars. */
    currency: string
    price: number
    description: string
    bedrooms: number
    bathrooms: number
    squareMeters: number
    propertyType: string
    category: string
    amenities?: string[]
}

interface SelfServeSubmission {
    id: number
    token: string // caller must present this on every follow-up call — not guessable, not sequential
    status: SubmissionStatus
    draft: PropertyDraft

    // The agent — submits the listing, gets paid.
    agentName: string
    agentPhoneWhatsapp: string // normalized 256XXXXXXXXX
    agentEmail?: string
    agentUserId?: number // set once we authenticated them as a logged-in session, if any

    // The landlord/manager — verifies via OTP, gets nothing paid, gets a courtesy confirmation text.
    landlordName: string
    landlordPhoneWhatsapp: string // normalized 256XXXXXXXXX — this is where the OTP goes

    coverImageUrl?: string
    payoutAmount: number
    payoutCurrency: 'UGX'
    otpCode?: string
    otpExpiresAt?: string
    otpLastSentAt?: string
    otpAttempts: number
    createdUserId?: number // the agent's account id, once created
    createdPropertyId?: number
    createdAt: string
    updatedAt: string
}

export type ListingPayoutStatus =
    | 'pending_admin_review'
    | 'flagged_fraud_review'
    | 'approved_manual_payout_required'
    | 'paid'
    | 'rejected'

export interface ListingPayoutRequest {
    id: number
    submissionId: number
    agentUserId: number
    propertyId: number
    amountUgx: number
    status: ListingPayoutStatus
    // Denormalized for a readable admin list without joining three collections:
    propertyTitle: string
    agentName: string
    agentPhone: string
    landlordName: string
    landlordPhone: string
    createdAt: string
    decidedAt?: string
    decidedBy?: string
    note?: string
    /** Why this landed in flagged_fraud_review instead of the normal queue — set once, never cleared, so the reason survives even after an admin approves past it. */
    fraudFlagReason?: string
}

function readSubmissions(): SelfServeSubmission[] {
    return readCollection<SelfServeSubmission>(COLLECTION)
}
function writeSubmissions(rows: SelfServeSubmission[]): void {
    writeCollection(COLLECTION, rows)
}
function findByIdAndToken(id: number, token: string): SelfServeSubmission | undefined {
    return readSubmissions().find((r) => r.id === id && r.token === token)
}
function saveSubmission(updated: SelfServeSubmission): void {
    const rows = readSubmissions()
    const idx = rows.findIndex((r) => r.id === updated.id)
    updated.updatedAt = nowIso()
    if (idx === -1) rows.push(updated)
    else rows[idx] = updated
    writeSubmissions(rows)
}

function readPayouts(): ListingPayoutRequest[] {
    return readCollection<ListingPayoutRequest>(PAYOUT_COLLECTION)
}
function writePayouts(rows: ListingPayoutRequest[]): void {
    writeCollection(PAYOUT_COLLECTION, rows)
}

/** Fraud check #2 — see the const block above. Counts payout requests in the
 * last 30 days for a given agent or landlord phone, excluding only
 * `rejected` ones (a rejected request shouldn't count against a future
 * legitimate one). Returns the reason string to flag with, or null if under
 * both caps. */
function checkFraudCaps(agentPhone: string, landlordPhone: string): string | null {
    const cutoff = Date.now() - FRAUD_WINDOW_MS
    const recent = readPayouts().filter((r) => r.status !== 'rejected' && new Date(r.createdAt).getTime() >= cutoff)

    const agentCount = recent.filter((r) => r.agentPhone === agentPhone).length
    if (agentCount >= MAX_PAYOUTS_PER_AGENT_PHONE_PER_30D) {
        return `Agent phone ${agentPhone} has ${agentCount} payout-eligible listings in the last 30 days (cap: ${MAX_PAYOUTS_PER_AGENT_PHONE_PER_30D}).`
    }

    const landlordCount = recent.filter((r) => r.landlordPhone === landlordPhone).length
    if (landlordCount >= MAX_PAYOUTS_PER_LANDLORD_PHONE_PER_30D) {
        return `Landlord/manager phone ${landlordPhone} has vouched for ${landlordCount} payout-eligible listings in the last 30 days (cap: ${MAX_PAYOUTS_PER_LANDLORD_PHONE_PER_30D}).`
    }

    return null
}

/** Exported for other GENE modules (e.g. boost-placement.ts's take-rate
 * instrumentation) that need to know which live properties came through the
 * agent-referral flow, without duplicating this module's collection/types. */
export function getLiveReferredPropertyIds(): number[] {
    return readSubmissions()
        .filter((s) => s.status === 'live' && typeof s.createdPropertyId === 'number')
        .map((s) => s.createdPropertyId as number)
}

/** Public, safe-to-return view of a submission — never leaks the OTP code. */
function toPublicView(s: SelfServeSubmission) {
    return {
        id: s.id,
        status: s.status,
        draft: s.draft,
        coverImageUrl: s.coverImageUrl ?? null,
        payoutAmount: s.payoutAmount,
        payoutCurrency: s.payoutCurrency,
        landlordPhoneMasked: maskPhone(s.landlordPhoneWhatsapp),
        createdPropertyId: s.createdPropertyId ?? null,
    }
}

function maskPhone(phone: string): string {
    return phone.length > 4 ? `${'•'.repeat(phone.length - 4)}${phone.slice(-4)}` : phone
}

// ---------------------------------------------------------------------------
// Phone handling — any African country (shared/africa.ts).
// ---------------------------------------------------------------------------

// A number typed the way people type it anywhere in Africa (+, 00, country code, or the
// local leading 0) becomes the digits WhatsApp needs. `country` is where a local number is.
function toWhatsappFormat(raw: string, country: string = DEFAULT_COUNTRY): string | null {
    return toInternationalDigits(raw, country)
}

// ---------------------------------------------------------------------------
// Draft validation
// ---------------------------------------------------------------------------

function validateDraft(body: any): { draft: PropertyDraft } | { error: string } {
    const title = String(body?.title ?? '').trim()
    const location = String(body?.location ?? '').trim()
    const description = String(body?.description ?? '').trim()
    const propertyType = String(body?.propertyType ?? '').trim()
    const category = String(body?.category ?? '').trim()
    const price = Number(body?.price)
    const bedrooms = Number(body?.bedrooms)
    const bathrooms = Number(body?.bathrooms)
    const squareMeters = Number(body?.squareMeters)
    const country = isAfricanCountry(body?.country) ? String(body.country).toUpperCase() : DEFAULT_COUNTRY
    const requestedCurrency = String(body?.currency ?? '').toUpperCase()
    const currency = currenciesForCountry(country).includes(requestedCurrency) ? requestedCurrency : currencyForCountry(country)
    const amenities = Array.isArray(body?.amenities) ? body.amenities.filter((a: any) => typeof a === 'string') : undefined

    if (!title) return { error: 'Title is required.' }
    if (!location) return { error: 'Location is required.' }
    if (!description) return { error: 'A short description is required.' }
    if (!propertyType) return { error: 'Property type is required.' }
    if (!SELF_SERVE_CATEGORIES.has(category)) {
        return { error: 'Category must be one of: rental_units, furnished_houses, for_sale. (Bank auction listings go through our team.)' }
    }
    if (!Number.isFinite(price) || price <= 0) return { error: 'Price must be a positive number.' }
    if (!Number.isFinite(bedrooms) || bedrooms < 0) return { error: 'Bedrooms must be 0 or more.' }
    if (!Number.isFinite(bathrooms) || bathrooms < 0) return { error: 'Bathrooms must be 0 or more.' }
    if (!Number.isFinite(squareMeters) || squareMeters <= 0) return { error: 'Size (sq m) must be a positive number.' }

    return { draft: { title, location, country, currency, description, propertyType, category, price, bedrooms, bathrooms, squareMeters, amenities } }
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

export function registerSelfServeListingRoutes(app: Express): void {
    // Step 1 — property details + agent contact + landlord/manager contact.
    app.post('/api/gene/self-serve/start', (req: Request, res: Response) => {
        try {
            const validated = validateDraft(req.body)
            if ('error' in validated) return res.status(400).json({ message: validated.error })

            const agentName = String(req.body?.agentName ?? '').trim()
            const agentPhoneRaw = String(req.body?.agentPhone ?? '').trim()
            const agentEmail = typeof req.body?.agentEmail === 'string' ? req.body.agentEmail.trim() : undefined
            const landlordName = String(req.body?.landlordName ?? '').trim()
            const landlordPhoneRaw = String(req.body?.landlordPhone ?? '').trim()

            if (!agentName) return res.status(400).json({ message: 'Your name is required.' })
            const agentPhoneWhatsapp = toWhatsappFormat(agentPhoneRaw, validated.draft.country)
            if (!agentPhoneWhatsapp) {
                return res.status(400).json({ message: `Enter a valid phone number for yourself in ${countryName(validated.draft.country)} (or with its +code) — this is where your dashboard link goes.` })
            }
            if (!landlordName) return res.status(400).json({ message: "The landlord/manager's name is required." })
            const landlordPhoneWhatsapp = toWhatsappFormat(landlordPhoneRaw, validated.draft.country)
            if (!landlordPhoneWhatsapp) {
                return res.status(400).json({ message: "Enter a valid phone number for the landlord/manager (or with its +code) — we'll text them a code to confirm this listing." })
            }
            // Fraud check #1 — see the const block above. Blocked outright,
            // not just flagged, because there is no legitimate reason the
            // agent and the person verifying them are the same phone.
            if (agentPhoneWhatsapp === landlordPhoneWhatsapp) {
                return res.status(400).json({
                    message: "The agent and landlord/manager numbers must be different — RealEVR can't verify a listing where the same number is on both sides.",
                })
            }

            // If the submitter is logged in, remember their account so we can
            // credit the payout to it instead of auto-creating a duplicate —
            // this is optional; an anonymous visitor can still submit.
            const agentUserId = req.isAuthenticated?.() && req.user ? (req.user as any).id : undefined

            const rows = readSubmissions()
            const submission: SelfServeSubmission = {
                id: nextId(rows),
                token: nanoid(24),
                status: 'draft',
                draft: validated.draft,
                agentName,
                agentPhoneWhatsapp,
                agentEmail: agentEmail || undefined,
                agentUserId,
                landlordName,
                landlordPhoneWhatsapp,
                payoutAmount: payoutAmountUgx(),
                payoutCurrency: 'UGX',
                otpAttempts: 0,
                createdAt: nowIso(),
                updatedAt: nowIso(),
            }
            saveSubmission(submission)
            res.status(201).json({ submissionId: submission.id, token: submission.token, payoutAmount: submission.payoutAmount, payoutCurrency: 'UGX' })
        } catch (err) {
            console.error('[gene/self-serve] start failed:', err)
            res.status(500).json({ message: 'Could not start your listing. Please try again.' })
        }
    })

    // Step 2 — cover photo. Reuses the exact same multer+S3 upload chain the
    // existing (auth-gated) /api/upload/property-image route uses.
    app.post('/api/gene/self-serve/:id/cover-photo', async (req: Request, res: Response) => {
        const id = Number(req.params.id)
        const token = String(req.query.token ?? req.body?.token ?? '')
        const submission = findByIdAndToken(id, token)
        if (!submission) return res.status(404).json({ message: 'Listing draft not found.' })
        if (submission.status !== 'draft') return res.status(409).json({ message: 'This listing has already moved past the photo step.' })

        const { uploadPropertyImage } = await import('../upload')
        ;(req as any).photoPurpose = 'listing'
        uploadPropertyImage(req as any, res as any, (err: any) => {
            if (err) return res.status(400).json({ message: err.message || 'Upload failed.' })
            const file = (req as any).file
            if (!file) return res.status(400).json({ message: 'No image uploaded.' })
            const imageUrl = file.s3Url || `/uploads/images/${file.filename}`
            submission.coverImageUrl = imageUrl
            saveSubmission(submission)
            res.json({ imageUrl })
        })
    })

    // Step 3 — send the verification code to the LANDLORD's WhatsApp number.
    app.post('/api/gene/self-serve/:id/send-verification', async (req: Request, res: Response) => {
        const id = Number(req.params.id)
        const token = String(req.body?.token ?? '')
        const submission = findByIdAndToken(id, token)
        if (!submission) return res.status(404).json({ message: 'Listing draft not found.' })
        if (submission.status !== 'draft') return res.status(409).json({ message: `This listing is already ${submission.status.replace('_', ' ')}.` })
        if (!submission.coverImageUrl) return res.status(400).json({ message: 'Add a cover photo before requesting verification.' })

        if (!whatsappConfigured() && !showCodeInsteadOfSending()) return res.status(503).json({ message: VERIFICATION_UNAVAILABLE })
        try {
            await sendOtp(submission)
            res.json({ status: 'otp_sent', message: `We've texted a verification code to the landlord/manager's WhatsApp (ending ${submission.landlordPhoneWhatsapp.slice(-4)}).` })
        } catch (err) {
            console.error('[gene/self-serve] send-verification failed:', err)
            res.status(500).json({ message: 'Could not send the verification code. Please try again.' })
        }
    })

    // Poll status (e.g. after a page refresh).
    app.get('/api/gene/self-serve/:id/status', (req: Request, res: Response) => {
        const id = Number(req.params.id)
        const token = String(req.query.token ?? '')
        const submission = findByIdAndToken(id, token)
        if (!submission) return res.status(404).json({ message: 'Listing draft not found.' })

        const payload: any = { ...toPublicView(submission), whatsappConfigured: whatsappConfigured() }
        // Dev-mode fallback only: if WhatsApp isn't configured we can't
        // actually deliver the OTP, so surface it — clearly labeled, never
        // silently pretended to have been sent.
        if (showCodeInsteadOfSending() && submission.status === 'otp_sent' && submission.otpCode) {
            payload.devOtpCode = submission.otpCode
        }
        res.json(payload)
    })

    // Resend OTP (cooldown-limited).
    app.post('/api/gene/self-serve/:id/resend-otp', async (req: Request, res: Response) => {
        const id = Number(req.params.id)
        const token = String(req.body?.token ?? '')
        const submission = findByIdAndToken(id, token)
        if (!submission) return res.status(404).json({ message: 'Listing draft not found.' })
        if (submission.status !== 'otp_sent') {
            return res.status(409).json({ message: 'No verification code to resend at this stage.' })
        }
        if (submission.otpLastSentAt && Date.now() - new Date(submission.otpLastSentAt).getTime() < OTP_RESEND_COOLDOWN_MS) {
            return res.status(429).json({ message: 'Please wait a moment before requesting another code.' })
        }
        if (!whatsappConfigured() && !showCodeInsteadOfSending()) return res.status(503).json({ message: VERIFICATION_UNAVAILABLE })
        await sendOtp(submission)
        res.json({ sent: true, whatsappConfigured: whatsappConfigured(), devOtpCode: showCodeInsteadOfSending() ? submission.otpCode : undefined })
    })

    // Step 4 — verify the code, go live, create the payout request.
    app.post('/api/gene/self-serve/:id/verify-otp', async (req: Request, res: Response) => {
        const id = Number(req.params.id)
        const token = String(req.body?.token ?? '')
        const code = String(req.body?.code ?? '').trim()
        const submission = findByIdAndToken(id, token)
        if (!submission) return res.status(404).json({ message: 'Listing draft not found.' })
        if (submission.status !== 'otp_sent') return res.status(409).json({ message: 'No verification pending for this listing.' })

        if (submission.otpAttempts >= MAX_OTP_ATTEMPTS) {
            return res.status(429).json({ message: 'Too many incorrect attempts. Request a new code.' })
        }
        if (!submission.otpExpiresAt || new Date(submission.otpExpiresAt).getTime() < Date.now()) {
            return res.status(400).json({ message: 'That code has expired. Request a new one.' })
        }
        if (!code || code !== submission.otpCode) {
            submission.otpAttempts += 1
            saveSubmission(submission)
            return res.status(400).json({ message: 'Incorrect code.', attemptsRemaining: MAX_OTP_ATTEMPTS - submission.otpAttempts })
        }

        try {
            const { userId, isNewAccount } = await getOrCreateAgentUser(submission)

            const property = await storage.createProperty({
                title: tidyListingTitle(submission.draft.title) || submission.draft.title,
                location: tidyListingLocation(submission.draft.location) || submission.draft.location,
                price: submission.draft.price,
                currency: submission.draft.currency ?? 'UGX',
                country: submission.draft.country ?? DEFAULT_COUNTRY,
                description: submission.draft.description,
                bedrooms: submission.draft.bedrooms,
                bathrooms: submission.draft.bathrooms,
                squareMeters: submission.draft.squareMeters,
                imageUrl: submission.coverImageUrl || '',
                rating: '0',
                reviewCount: 0,
                propertyType: submission.draft.propertyType,
                category: submission.draft.category,
                isFeatured: false,
                hasTour: false, // no guided tour yet — added afterwards from the dashboard
                tourUrl: null,
                tourQuality: null,
                amenities: submission.draft.amenities ?? [],
                monthlyPrice: null,
                isAvailable: true,
                // The agent is the account managing this listing day-to-day
                // (toggling availability, replying to inquiries) — the
                // landlord's contact stays in this module's own records for
                // verification/audit, not surfaced as the public contact.
                ownerContactInfo: submission.agentPhoneWhatsapp,
                ownerId: userId,
                // The landlord confirmed a one-time code on this number, so rent paid through RealEVR goes here.
                payoutPhone: submission.landlordPhoneWhatsapp,
                payoutName: submission.landlordName,
                payoutPhoneVerifiedAt: nowIso(),
                yearOfConstruction: null,
                buildingAge: null,
                propertyCondition: null,
                auctionStart: null,
                auctionEnd: null,
                bankName: null,
                auctionDate: null,
                startingBid: null,
                currentBid: null,
                bidIncrement: null,
                auctionStatus: null,
            } as any)

            submission.status = 'live'
            submission.createdUserId = userId
            submission.createdPropertyId = property.id
            saveSubmission(submission)

            const paid = submission.payoutAmount > 0
            let payout: ListingPayoutRequest | null = null
            if (paid) {
                const payoutRows = readPayouts()
                const fraudFlagReason = checkFraudCaps(submission.agentPhoneWhatsapp, submission.landlordPhoneWhatsapp)
                const created: ListingPayoutRequest = {
                    id: nextId(payoutRows),
                    submissionId: submission.id,
                    agentUserId: userId,
                    propertyId: property.id,
                    amountUgx: submission.payoutAmount,
                    status: fraudFlagReason ? 'flagged_fraud_review' : 'pending_admin_review',
                    propertyTitle: property.title,
                    agentName: submission.agentName,
                    agentPhone: submission.agentPhoneWhatsapp,
                    landlordName: submission.landlordName,
                    landlordPhone: submission.landlordPhoneWhatsapp,
                    createdAt: nowIso(),
                    ...(fraudFlagReason ? { fraudFlagReason } : {}),
                }
                payoutRows.push(created)
                writePayouts(payoutRows)
                payout = created
            }

            const { url } = issueMagicLoginLink(userId)
            const introLine = isNewAccount
                ? `🎉 "${property.title}" is live on RealEVR Estates! We set up a landlord dashboard for you.`
                : `🎉 "${property.title}" has been added to your RealEVR dashboard.`
            const agentMessage = [
                introLine,
                `Open it here to add photos or a virtual tour, see interested tenants, and manage availability: ${url}`,
                paid ? `Your ${submission.payoutAmount} UGX listing referral fee is pending review by our team — you'll get a WhatsApp message once it's approved.` : '',
                `You can also just text "dashboard" here anytime for a fresh link, or "available ${property.id}" / "unavailable ${property.id}" to toggle this listing.`,
            ]
                .filter(Boolean)
                .join('\n\n')
            const agentSendResult = await sendWhatsAppMessage(submission.agentPhoneWhatsapp, agentMessage)

            // Courtesy confirmation to the landlord — they now have a record
            // of exactly who they vouched for.
            await sendWhatsAppMessage(
                submission.landlordPhoneWhatsapp,
                `Thanks for confirming! "${property.title}" is now live on RealEVR Estates, listed by ${submission.agentName}. If you didn't authorize this, reply here or contact us at realevrestates.com/contact.`
            )

            if (payout) {
                notifyAdminsOfPendingPayout(payout).catch((err) =>
                    console.error('[gene/self-serve] admin payout notification failed:', err)
                )
            }

            res.json({
                status: 'live',
                propertyId: property.id,
                payoutStatus: payout?.status ?? null,
                whatsappConfigured: agentSendResult.sent,
                // The sign-in link is shown on screen only for an account this submission just created. For an existing
                // account it goes to that account's own phone only: returning it here let anyone who typed a known
                // agent's number take over that agent's account.
                dashboardUrl: !agentSendResult.sent && isNewAccount ? url : undefined,
            })
            if (property.imageUrl) deliverPromoSoon(property.id, 'new')
        } catch (err) {
            console.error('[gene/self-serve] verify-otp / provisioning failed:', err)
            res.status(500).json({ message: 'Verification succeeded but we hit an error setting up your listing. Please contact support.' })
        }
    })

    // -----------------------------------------------------------------------
    // Admin payout approval — STRICT admin only (see admin-guard.ts).
    //
    // IMPORTANT — registered BEFORE the "rehydrate" GET /:id route below:
    // Express matches routes in registration order, and ':id' matches any
    // string including the literal "payout-requests". Registering these
    // specific routes first is what lets them win instead of being
    // swallowed by the ':id' wildcard (caught by this module's own smoke
    // test — see docs/GENE_PLATFORM.md's verification notes).
    // -----------------------------------------------------------------------

    // GET /api/gene/self-serve/payout-requests — [STRICT ADMIN]
    // Optional ?status= and ?flagged=true (fraudFlagReason set, any status).
    // Sorted OLDEST first when listing anything still awaiting a decision
    // (pending_admin_review / flagged_fraud_review) so the queue surfaces
    // the most-overdue request first, per the admin-queue-upgrade ask —
    // everything else (already-decided rows) stays newest-first. Each row
    // also gets a computed `agingHours` so the client can flag anything
    // that's sat too long without reading dates itself.
    app.get('/api/gene/self-serve/payout-requests', requireStrictAdmin, (req: Request, res: Response) => {
        try {
            const status = typeof req.query.status === 'string' ? req.query.status : undefined
            const flaggedOnly = req.query.flagged === 'true'
            let rows = readPayouts()
            if (status) rows = rows.filter((r) => r.status === status)
            if (flaggedOnly) rows = rows.filter((r) => Boolean(r.fraudFlagReason))

            const isAwaitingDecision = (s: ListingPayoutStatus) => s === 'pending_admin_review' || s === 'flagged_fraud_review'
            rows.sort((a, b) => {
                const aWaiting = isAwaitingDecision(a.status)
                const bWaiting = isAwaitingDecision(b.status)
                if (aWaiting && bWaiting) return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() // oldest first
                if (aWaiting !== bWaiting) return aWaiting ? -1 : 1 // awaiting-decision rows float to the top regardless of filter
                return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() // decided rows: newest first
            })

            const withAging = rows.map((r) => ({
                ...r,
                agingHours: Math.round((Date.now() - new Date(r.createdAt).getTime()) / (60 * 60 * 1000)),
            }))
            res.json(withAging)
        } catch (err) {
            console.error('[gene/self-serve] GET payout-requests failed:', err)
            res.status(500).json({ message: 'Failed to load payout requests.' })
        }
    })

    // POST /api/gene/self-serve/payout-requests/bulk-approve — [STRICT ADMIN]
    // { ids: number[] }. Deliberately only touches rows in the plain
    // "pending_admin_review" status — flagged_fraud_review rows are excluded
    // on purpose and must be approved individually, so a bulk click can
    // never wave through something the fraud caps specifically flagged.
    app.post('/api/gene/self-serve/payout-requests/bulk-approve', requireStrictAdmin, (req: Request, res: Response) => {
        try {
            const ids: unknown = req.body?.ids
            if (!Array.isArray(ids) || ids.length === 0) {
                return res.status(400).json({ message: 'ids (non-empty array of payout request ids) is required.' })
            }
            const idSet = new Set(ids.map((v) => Number(v)))
            const decidedBy = (req.user as any)?.username ?? (req.user as any)?.email ?? 'unknown-admin'

            const rows = readPayouts()
            const approved: number[] = []
            const skipped: Array<{ id: number; reason: string }> = []

            for (const id of Array.from(idSet)) {
                const idx = rows.findIndex((r) => r.id === id)
                if (idx === -1) {
                    skipped.push({ id, reason: 'not found' })
                    continue
                }
                if (rows[idx].status !== 'pending_admin_review') {
                    skipped.push({ id, reason: `status is "${rows[idx].status}", not bulk-approvable (flagged rows need individual review)` })
                    continue
                }
                rows[idx] = {
                    ...rows[idx],
                    status: 'approved_manual_payout_required',
                    decidedAt: nowIso(),
                    decidedBy,
                    note: 'Approved (bulk) — send via mobile money manually, then mark as paid.',
                }
                approved.push(id)
            }
            writePayouts(rows)

            for (const id of approved) {
                const row = rows.find((r) => r.id === id)
                if (row) notifyAgentOfDecision(row, 'approved').catch((err) => console.error('[gene/self-serve] bulk approval notification failed:', err))
            }

            res.json({ approved, skipped })
        } catch (err) {
            console.error('[gene/self-serve] bulk-approve failed:', err)
            res.status(500).json({ message: 'Bulk approve failed.' })
        }
    })

    // POST /api/gene/self-serve/payout-requests/:id/approve — [STRICT ADMIN]
    app.post('/api/gene/self-serve/payout-requests/:id/approve', requireStrictAdmin, (req: Request, res: Response) => {
        try {
            const rows = readPayouts()
            const idx = rows.findIndex((r) => String(r.id) === req.params.id)
            if (idx === -1) return res.status(404).json({ message: 'Payout request not found.' })
            // A flagged request is approvable too — the flag is a prompt for
            // the admin to look closer, not an automatic block. It stays
            // visible via fraudFlagReason even after approval.
            if (rows[idx].status !== 'pending_admin_review' && rows[idx].status !== 'flagged_fraud_review') {
                return res.status(400).json({ message: `Cannot approve a request in status "${rows[idx].status}".` })
            }
            const decidedBy = (req.user as any)?.username ?? (req.user as any)?.email ?? 'unknown-admin'
            rows[idx] = {
                ...rows[idx],
                // Same honesty policy as referral-rewards.ts: no live
                // disbursement gateway exists, so approval means "cleared to
                // pay", not "paid" — a human still sends the money.
                status: 'approved_manual_payout_required',
                decidedAt: nowIso(),
                decidedBy,
                note: 'Approved — send via mobile money manually, then mark as paid.',
            }
            writePayouts(rows)
            notifyAgentOfDecision(rows[idx], 'approved').catch((err) =>
                console.error('[gene/self-serve] agent approval notification failed:', err)
            )
            res.json(rows[idx])
        } catch (err) {
            console.error('[gene/self-serve] approve failed:', err)
            res.status(500).json({ message: 'Failed to approve payout request.' })
        }
    })

    // POST /api/gene/self-serve/payout-requests/:id/mark-paid — [STRICT ADMIN]
    app.post('/api/gene/self-serve/payout-requests/:id/mark-paid', requireStrictAdmin, (req: Request, res: Response) => {
        try {
            const rows = readPayouts()
            const idx = rows.findIndex((r) => String(r.id) === req.params.id)
            if (idx === -1) return res.status(404).json({ message: 'Payout request not found.' })
            if (rows[idx].status !== 'approved_manual_payout_required') {
                return res.status(400).json({ message: `Cannot mark paid a request in status "${rows[idx].status}".` })
            }
            rows[idx] = { ...rows[idx], status: 'paid', decidedAt: nowIso() }
            writePayouts(rows)
            notifyAgentOfDecision(rows[idx], 'paid').catch((err) =>
                console.error('[gene/self-serve] agent paid notification failed:', err)
            )
            res.json(rows[idx])
        } catch (err) {
            console.error('[gene/self-serve] mark-paid failed:', err)
            res.status(500).json({ message: 'Failed to mark payout request as paid.' })
        }
    })

    // POST /api/gene/self-serve/payout-requests/:id/reject — [STRICT ADMIN] { reason }
    app.post('/api/gene/self-serve/payout-requests/:id/reject', requireStrictAdmin, (req: Request, res: Response) => {
        try {
            const rows = readPayouts()
            const idx = rows.findIndex((r) => String(r.id) === req.params.id)
            if (idx === -1) return res.status(404).json({ message: 'Payout request not found.' })
            if (rows[idx].status !== 'pending_admin_review' && rows[idx].status !== 'flagged_fraud_review') {
                return res.status(400).json({ message: `Cannot reject a request in status "${rows[idx].status}".` })
            }
            const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined
            rows[idx] = {
                ...rows[idx],
                status: 'rejected',
                decidedAt: nowIso(),
                decidedBy: (req.user as any)?.username ?? (req.user as any)?.email ?? 'unknown-admin',
                note: reason,
            }
            writePayouts(rows)
            notifyAgentOfDecision(rows[idx], 'rejected').catch((err) =>
                console.error('[gene/self-serve] agent rejection notification failed:', err)
            )
            res.json(rows[idx])
        } catch (err) {
            console.error('[gene/self-serve] reject failed:', err)
            res.status(500).json({ message: 'Failed to reject payout request.' })
        }
    })

    // Rehydrate a submission's public state (e.g. after a page refresh).
    // Registered LAST — see the note above the admin payout routes above for
    // why: this ':id' wildcard must not be given the chance to shadow them.
    app.get('/api/gene/self-serve/:id', (req: Request, res: Response) => {
        const id = Number(req.params.id)
        const token = String(req.query.token ?? '')
        const submission = findByIdAndToken(id, token)
        if (!submission) return res.status(404).json({ message: 'Listing draft not found.' })
        res.json(toPublicView(submission))
    })
}

async function sendOtp(submission: SelfServeSubmission): Promise<void> {
    const code = String(randomBytes(3).readUIntBE(0, 3) % 1000000).padStart(6, '0')
    submission.otpCode = code
    submission.otpExpiresAt = new Date(Date.now() + OTP_LIFETIME_MS).toISOString()
    submission.otpLastSentAt = nowIso()
    submission.otpAttempts = 0
    submission.status = 'otp_sent'
    saveSubmission(submission)

    await sendWhatsAppMessage(
        submission.landlordPhoneWhatsapp,
        `${submission.agentName} wants to list "${submission.draft.title}" on RealEVR Estates on your behalf. Your verification code is ${code} (expires in 10 minutes). Share it with them only if you authorize this listing.`
    )
}

/** Notifies the platform owner across all three channels (in-app, email,
 * both WhatsApp numbers — via gene/admin-notify.ts) that a payout needs
 * review. Best-effort — never throws into the request path that created
 * the payout. Used to be WhatsApp-only; brought to parity with every other
 * admin notification in the app.
 * NOTE on the WhatsApp leg specifically: this is a business-initiated
 * message. If neither admin number has messaged the WhatsApp Business
 * number within the last 24 hours, Meta may reject a freeform text like
 * this outside that session window — see server/gene/whatsapp-growth.ts's
 * docstring for the template-message workaround if that becomes a problem
 * in practice. */
async function notifyAdminsOfPendingPayout(payout: ListingPayoutRequest): Promise<void> {
    const summaryLine = payout.fraudFlagReason
        ? `🚩 Flagged listing payout needs review: ${payout.amountUgx} UGX for "${payout.propertyTitle}".`
        : `💰 New listing payout pending review: ${payout.amountUgx} UGX for "${payout.propertyTitle}".`
    const message = [
        summaryLine,
        `Agent: ${payout.agentName} (${payout.agentPhone})`,
        `Vouched for by: ${payout.landlordName} (${payout.landlordPhone})`,
        ...(payout.fraudFlagReason ? [`Flag reason: ${payout.fraudFlagReason}`] : []),
        `Review it in the admin dashboard: Payout Approvals → request #${payout.id}.`,
    ].join('\n')
    await notifyAdminsEverywhere({
        title: payout.fraudFlagReason ? 'Flagged listing payout needs review' : 'New listing payout pending review',
        message,
        html: `<p>${summaryLine}</p>
             <ul>
               <li><strong>Agent:</strong> ${payout.agentName} (${payout.agentPhone})</li>
               <li><strong>Vouched for by:</strong> ${payout.landlordName} (${payout.landlordPhone})</li>
               ${payout.fraudFlagReason ? `<li><strong>Flag reason:</strong> ${payout.fraudFlagReason}</li>` : ''}
             </ul>
             <p>Review it in the admin dashboard: Payout Approvals → request #${payout.id}.</p>`,
        whatsappMessage: message,
        link: '/admin/payout-approvals',
    })
}

/** Best-effort WhatsApp notification to the agent when their payout's status changes. */
async function notifyAgentOfDecision(payout: ListingPayoutRequest, decision: 'approved' | 'paid' | 'rejected'): Promise<void> {
    const messages: Record<typeof decision, string> = {
        approved: `✅ Your ${payout.amountUgx} UGX referral fee for "${payout.propertyTitle}" was approved and will be sent to you shortly.`,
        paid: `💸 Your ${payout.amountUgx} UGX referral fee for "${payout.propertyTitle}" has been sent. Thanks for listing with RealEVR!`,
        rejected: `Your payout request for "${payout.propertyTitle}" was not approved.${payout.note ? ` Reason: ${payout.note}` : ' Contact support for details.'}`,
    }
    await sendWhatsAppMessage(payout.agentPhone, messages[decision])
}

/** Finds an existing account already linked to the agent's phone (a
 * returning agent just gets a new property added to their existing
 * account), or creates a fresh one. Never creates a duplicate for the same
 * number. If the submitter was logged in when they started the submission,
 * that account is reused directly instead of phone-matching. */
async function getOrCreateAgentUser(submission: SelfServeSubmission): Promise<{ userId: number; isNewAccount: boolean }> {
    if (submission.agentUserId) {
        const existing = await storage.getUser(submission.agentUserId)
        if (existing) return { userId: existing.id, isNewAccount: false }
    }

    const normalized = normalizePhone(submission.agentPhoneWhatsapp)
    const existingLink = findLinkByPhone(normalized)
    if (existingLink) {
        return { userId: existingLink.userId, isNewAccount: false }
    }

    const randomPassword = randomBytes(24).toString('hex')
    const hashedPassword = await hashPassword(randomPassword)
    const usernameSuffix = normalized.slice(-6)
    const username = `agent_${usernameSuffix}_${nanoid(4)}`
    const email = submission.agentEmail || `${username}@selfserve.realevrestates.local`

    const user = await storage.createUser({
        username,
        password: hashedPassword,
        email,
        fullName: submission.agentName,
        membershipPlan: 'self-serve', // NOT the recurring paid plan — see subscriptionMiddleware note in routes.ts
        role: 'agent',
        isVerified: true, // the LANDLORD's number was OTP-verified for this listing, not the agent's — see file-top honesty note
        membershipStartDate: null,
        membershipEndDate: null,
        phoneNumber: submission.agentPhoneWhatsapp,
        companyName: undefined,
        licenseNumber: undefined,
        subscriptionPaymentId: undefined,
        subscriptionStatus: 'inactive', // truthful — they did not subscribe; self-serve tag is what grants dashboard access
    } as any)

    linkPhoneToUser(user.id, user.username, normalized)

    return { userId: user.id, isNewAccount: true }
}
