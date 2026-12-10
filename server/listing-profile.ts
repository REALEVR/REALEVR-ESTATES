/**
 * What the owner or agent told us about a home (answers to shared/listing-questions.ts), plus the history of the
 * promo content we made for it. One row per listing in the GENE collection `listing_profiles`.
 */
import { readCollection, writeCollection, nextId, nowIso } from './gene/store'
import { ListingAnswers, answerHighlights } from '@shared/listing-questions'

const COLLECTION = 'listing_profiles'

export interface PromoHistoryItem {
    url: string
    posterUrl: string
    createdAt: string
    reason: 'new' | 'monthly' | 'ready-again' | 'details-updated' | 'manual'
    caption: string
}

export interface ListingProfile {
    id: number
    propertyId: number
    answers: ListingAnswers
    updatedAt: string
    lastPromoAt?: string
    /** false once the owner turned off promo emails (one-click link in each email, or the dashboard). */
    promoEmails?: boolean
    /** Random code in this listing's "stop promo emails" link. Private: never send the whole profile to a client. */
    unsubToken?: string
    promoHistory: PromoHistoryItem[]
}

export function getProfile(propertyId: number): ListingProfile {
    const rows = readCollection<ListingProfile>(COLLECTION)
    return rows.find((r) => r.propertyId === propertyId) || { id: 0, propertyId, answers: {}, updatedAt: '', promoHistory: [] }
}

export function saveProfile(propertyId: number, change: Partial<Omit<ListingProfile, 'id' | 'propertyId'>>): ListingProfile {
    const rows = readCollection<ListingProfile>(COLLECTION)
    const i = rows.findIndex((r) => r.propertyId === propertyId)
    const base = i >= 0 ? rows[i] : { id: nextId(rows), propertyId, answers: {}, updatedAt: nowIso(), promoHistory: [] }
    const next: ListingProfile = { ...base, ...change, updatedAt: nowIso() }
    next.promoHistory = (next.promoHistory || []).slice(-24)
    if (i >= 0) rows[i] = next
    else rows.push(next)
    writeCollection(COLLECTION, rows)
    return next
}

export function profileHighlights(propertyId: number, max = 3): string[] {
    return answerHighlights(getProfile(propertyId).answers, max)
}
