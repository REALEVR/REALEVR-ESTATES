/**
 * Ranking: a plain weighted score, so the order is deterministic, explainable and easy to tune. Each weight is named;
 * ties fall back to featured first, then newest (highest id) first, the order Kevin has always used.
 */
import { placeTier, type Place } from '../../shared/africa'
import { checkRequirements, currencyOf, queryCurrency } from './match'
import type { AriesListing, AriesQuery } from './types'

export const WEIGHTS = {
    locationInLocationField: 30,
    locationInTitleOnly: 15,
    withinBudget: 12,
    /** Up to this many extra points the further under a maximum budget a listing is. */
    budgetHeadroom: 3,
    bedroomsExact: 20,
    bedroomsMore: 10,
    typeInTypeField: 15,
    typeInTitleOnly: 8,
    categoryMatch: 10,
    perAmenity: 8,
    bathroomsMet: 5,
    featured: 6,
    virtualTour: 3,
    hasImage: 2,
    /** At most this many points from page views, so popularity never outweighs a stated requirement. */
    maxPopularity: 4,
    nearCity: 8,
    nearCountry: 4,
    /** Points lost per 10% over the original budget (alternatives only). */
    overBudgetPer10Pct: 4,
    /** Points lost per bedroom short of what was asked (alternatives only). */
    perMissingBedroom: 6,
} as const

/** Score a listing against what the visitor originally asked for. Pure. */
export function scoreListing(p: AriesListing, q: AriesQuery, near?: Place | null): number {
    const c = checkRequirements(p, q)
    let score = 0
    if (c.location === 'field') score += WEIGHTS.locationInLocationField
    else if (c.location === 'title') score += WEIGHTS.locationInTitleOnly
    if (c.budget === 'within') {
        score += WEIGHTS.withinBudget
        if (q.maxPrice) score += WEIGHTS.budgetHeadroom * Math.max(0, 1 - Number(p.price) / q.maxPrice)
    }
    if (c.budget === 'above' && q.maxPrice && currencyOf(p) === queryCurrency(q)) {
        const over = (Number(p.price) - q.maxPrice) / q.maxPrice
        score -= Math.ceil(over * 10) * WEIGHTS.overBudgetPer10Pct
    }
    if (c.bedrooms === 'exact') score += WEIGHTS.bedroomsExact
    else if (c.bedrooms === 'more') score += WEIGHTS.bedroomsMore
    else if (c.bedrooms === 'fewer') score -= ((q.bedrooms ?? 0) - (Number(p.bedrooms) || 0)) * WEIGHTS.perMissingBedroom
    if (c.propertyType === 'field') score += WEIGHTS.typeInTypeField
    else if (c.propertyType === 'title') score += WEIGHTS.typeInTitleOnly
    if (c.category) score += WEIGHTS.categoryMatch
    score += c.amenities.matched.length * WEIGHTS.perAmenity
    if (c.bathrooms) score += WEIGHTS.bathroomsMet
    if (p.isFeatured) score += WEIGHTS.featured
    if (p.tourUrl && p.hasTour !== false) score += WEIGHTS.virtualTour
    if (p.imageUrl) score += WEIGHTS.hasImage
    const views = Number(p.viewCount) || 0
    if (views > 0) score += Math.min(WEIGHTS.maxPopularity, Math.log10(views + 1))
    // Near the visitor only matters when they did not name an area themselves.
    if (near && !q.location) {
        const tier = placeTier(p, near)
        if (tier === 0) score += WEIGHTS.nearCity
        else if (tier === 1) score += WEIGHTS.nearCountry
    }
    return Math.round(score * 100) / 100
}

/** Best first. Stable and deterministic: score, then featured, then newest. */
export function rankListings(listings: AriesListing[], q: AriesQuery, near?: Place | null): Array<{ listing: AriesListing; score: number }> {
    return listings
        .map((listing) => ({ listing, score: scoreListing(listing, q, near) }))
        .sort(
            (a, b) =>
                b.score - a.score ||
                Number(!!b.listing.isFeatured) - Number(!!a.listing.isFeatured) ||
                Number(b.listing.id) - Number(a.listing.id)
        )
}
