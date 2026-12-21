/**
 * Small, pure helpers behind the property page's gallery, key terms, WhatsApp button and trust card. Shared so the server
 * and the tests use exactly what the page shows. Nothing here invents a value: every helper returns null or an empty list
 * when the listing does not have the fact.
 */
import type { ListingAnswers } from './listing-questions'
import { displaySquareMeters } from './listing-display'

export interface GalleryPhoto {
    url: string
    /** Room name or "Cover photo"; shown under the picture and used as its alt text. */
    caption: string
}

export const MAX_GALLERY_PHOTOS = 40

/** Cover first, then the rest, without repeats or empty addresses, capped at MAX_GALLERY_PHOTOS. */
export function buildGallery(cover: string | null | undefined, extra: GalleryPhoto[], coverCaption = 'Cover photo'): GalleryPhoto[] {
    const seen = new Set<string>()
    const out: GalleryPhoto[] = []
    const add = (p: GalleryPhoto) => {
        const url = typeof p.url === 'string' ? p.url.trim() : ''
        if (!url || seen.has(url) || out.length >= MAX_GALLERY_PHOTOS) return
        seen.add(url)
        out.push({ url, caption: p.caption })
    }
    if (cover) add({ url: cover, caption: coverCaption })
    extra.forEach(add)
    return out
}

/**
 * A phone number as wa.me wants it: country code and number, digits only. Local numbers ("0772 123456") take the
 * listing country's dialling code. Returns null for anything that is not clearly a phone number, so the page never
 * shows a WhatsApp button that opens a chat with nobody.
 */
export function waNumberFrom(phone: string | null | undefined, defaultDial = '256'): string | null {
    if (!phone || typeof phone !== 'string') return null
    const trimmed = phone.trim()
    // Free text such as "Name: X, Phone: Y" is not a number; only accept phone-shaped input.
    if (!/^[+\d][\d\s().-]*$/.test(trimmed)) return null
    let digits = trimmed.replace(/\D/g, '')
    if (trimmed.startsWith('+')) {
        // already international
    } else if (digits.startsWith('00')) {
        digits = digits.slice(2)
    } else if (digits.startsWith('0')) {
        digits = `${defaultDial}${digits.slice(1)}`
    } else if (digits.length <= 9) {
        digits = `${defaultDial}${digits}`
    }
    return /^\d{10,15}$/.test(digits) ? digits : null
}

/** The message a visitor sends on WhatsApp: which home, where, and a link back to it. */
export function listingEnquiryText(listing: { title: string; location?: string | null }, url: string, name?: string | null): string {
    const who = name && name.trim() ? `Hi, I'm ${name.trim()}. ` : 'Hi! '
    const where = listing.location ? ` in ${listing.location}` : ''
    return `${who}I saw "${listing.title}"${where} on RealEVR Estates and I'd like to know more. Is it still available? ${url}`
}

export interface KeyTerm {
    id: 'floorArea' | 'deposit' | 'monthsUpfront' | 'minStay' | 'availableFrom'
    label: string
    value: string
}

/** Answers the key-terms strip shows, so the longer "About this home" list can leave them out. */
export const KEY_TERM_ANSWER_IDS = ['deposit', 'monthsUpfront', 'minStay'] as const

const answerText = (a: ListingAnswers[string] | undefined): string | null => {
    if (a == null) return null
    const s = Array.isArray(a) ? a.join(', ') : String(a)
    return s.trim() ? s.trim() : null
}

/**
 * Floor area, deposit, rent paid upfront, shortest stay or lease, and the date a home opens, each only when the
 * listing has it. `today` is "YYYY-MM-DD"; an opening date in the past is not shown.
 */
export function buildKeyTerms(
    property: { squareMeters?: number | null; availableFrom?: string | null; category?: string | null },
    answers: ListingAnswers,
    today: string
): KeyTerm[] {
    const terms: KeyTerm[] = []
    // Sizes too small for any home are typing slips (see listing-display), so they are left out, not shown as fact.
    const area = displaySquareMeters(property.squareMeters)
    if (area !== null) {
        terms.push({ id: 'floorArea', label: 'Floor area', value: `${Math.round(area).toLocaleString('en-US')} m² (${Math.round(area * 10.7639).toLocaleString('en-US')} sq ft)` })
    }
    const deposit = answerText(answers.deposit)
    if (deposit) terms.push({ id: 'deposit', label: 'Security deposit', value: deposit === 'No deposit' ? 'None' : deposit === 'Other' ? 'Ask the owner' : deposit })
    const upfront = answerText(answers.monthsUpfront)
    if (upfront) terms.push({ id: 'monthsUpfront', label: 'Rent paid upfront', value: upfront })
    const minStay = answerText(answers.minStay)
    if (minStay) {
        const isStay = property.category === 'furnished_houses' || property.category === 'BnB'
        terms.push({ id: 'minStay', label: isStay ? 'Shortest stay' : 'Minimum lease', value: minStay })
    }
    const from = typeof property.availableFrom === 'string' ? property.availableFrom.slice(0, 10) : ''
    if (/^\d{4}-\d{2}-\d{2}$/.test(from) && from > today) {
        const d = new Date(`${from}T00:00:00Z`)
        if (!Number.isNaN(d.getTime())) {
            terms.push({ id: 'availableFrom', label: 'Available from', value: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) })
        }
    }
    return terms
}

/** After this long, an availability check is old enough that visitors are told to ask before going. */
export const AVAILABILITY_STALE_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

/** "today", "yesterday", "5 days ago", "3 weeks ago", "2 months ago" for an ISO time; null when it cannot be read. */
export function timeAgo(iso: string | null | undefined, now: number = Date.now()): string | null {
    if (!iso) return null
    const t = Date.parse(iso)
    if (Number.isNaN(t)) return null
    const days = Math.max(0, Math.floor((now - t) / DAY_MS))
    if (days === 0) return 'today'
    if (days === 1) return 'yesterday'
    if (days < 14) return `${days} days ago`
    if (days < 60) return `${Math.floor(days / 7)} weeks ago`
    const months = Math.floor(days / 30)
    if (months < 24) return `${months} months ago`
    return `${Math.floor(days / 365)} years ago`
}

export function isAvailabilityStale(iso: string | null | undefined, now: number = Date.now()): boolean {
    if (!iso) return true
    const t = Date.parse(iso)
    return Number.isNaN(t) || now - t > AVAILABILITY_STALE_DAYS * DAY_MS
}

/** Average of 1–5 star ratings to one decimal place, or null when there are none to average. */
export function averageRating(ratings: number[]): { average: number; count: number } | null {
    const valid = ratings.filter((r) => Number.isFinite(r) && r >= 1 && r <= 5)
    if (valid.length === 0) return null
    return { average: Math.round((valid.reduce((s, r) => s + r, 0) / valid.length) * 10) / 10, count: valid.length }
}

export interface WhatsAppContact {
    number: string
    /** Who the chat opens with: the listing's own contact, or RealEVR's line. */
    who: 'listing' | 'realevr'
}

/**
 * Who the listing's WhatsApp button reaches. Only a number the page already shows this visitor in full is used: the
 * listing's contact for homes for rent or sale, and a BnB host only once the stay is booked (before that their number is
 * masked). Otherwise the chat goes to RealEVR's own line, which passes the enquiry on. Null when there is neither.
 */
export function pickWhatsAppContact(input: {
    isBnB: boolean
    bookingConfirmed: boolean
    hostPhone?: string | null
    ownerContactPhone?: string | null
    ownerPhone?: string | null
    dial?: string
    realevrNumber?: string | null
}): WhatsAppContact | null {
    const dial = input.dial || '256'
    const candidates = input.isBnB
        ? input.bookingConfirmed
            ? [input.hostPhone, input.ownerContactPhone, input.ownerPhone]
            : []
        : [input.ownerContactPhone, input.ownerPhone]
    for (const c of candidates) {
        const n = waNumberFrom(c, dial)
        if (n) return { number: n, who: 'listing' }
    }
    const fallback = input.realevrNumber && /^\d{7,15}$/.test(input.realevrNumber) ? input.realevrNumber : null
    return fallback ? { number: fallback, who: 'realevr' } : null
}

export function waHref(number: string, text: string): string {
    return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}
