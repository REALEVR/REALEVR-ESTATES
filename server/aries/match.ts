/**
 * Hard requirements: does a listing qualify at all? Reuses the shared filter test (the same one the /properties page
 * and the public discovery API use) and adds the few rules a recommendation needs on top of it.
 */
import { amenityMatches, matchesFilters, TYPE_SYNONYMS, type PropertyFilters } from '../../shared/property-filters'
import type { AriesListing, AriesQuery } from './types'

/** Same rule as the public listing API: a listing marked unavailable is never offered. */
export function isAvailable(p: AriesListing): boolean {
    return p.isAvailable !== false
}

export function toFilters(q: AriesQuery): PropertyFilters {
    return {
        location: q.location,
        category: q.category,
        propertyType: q.propertyType,
        minPrice: q.minPrice,
        maxPrice: q.maxPrice,
        currency: q.currency,
        bedrooms: q.bedrooms,
        amenities: q.amenities,
    }
}

const priceOf = (p: AriesListing) => Number(p.price) || 0
export const currencyOf = (p: AriesListing) => String(p.currency || 'UGX').toUpperCase()
export const queryCurrency = (q: AriesQuery) => String(q.currency || 'UGX').toUpperCase()

/** Does the listing meet every requirement in the query? */
export function meetsRequirements(p: AriesListing, q: AriesQuery): boolean {
    if (!isAvailable(p)) return false
    if (!matchesFilters(p, toFilters(q))) return false
    // A listing with no price ("price on request") cannot be shown to be inside a budget.
    if ((q.maxPrice || q.minPrice) && priceOf(p) <= 0) return false
    if (q.bathrooms && (Number(p.bathrooms) || 0) < q.bathrooms) return false
    if (q.featuredOnly && !p.isFeatured) return false
    return true
}

/** Which requirements of the query a listing meets, one flag each, for ranking and explanations. */
export interface RequirementCheck {
    location: 'field' | 'title' | 'no' | null
    budget: 'within' | 'above' | 'below' | 'other-currency' | 'no-price' | null
    bedrooms: 'exact' | 'more' | 'fewer' | null
    propertyType: 'field' | 'title' | 'no' | null
    category: boolean | null
    amenities: { matched: string[]; missing: string[] }
    bathrooms: boolean | null
}

export function checkRequirements(p: AriesListing, q: AriesQuery): RequirementCheck {
    const words = (q.location ?? '').toLowerCase().split(/\s+/).filter(Boolean)
    const loc = String(p.location ?? '').toLowerCase()
    const title = String(p.title ?? '').toLowerCase()
    let location: RequirementCheck['location'] = null
    if (words.length) {
        if (words.every((w) => loc.includes(w))) location = 'field'
        else if (words.every((w) => `${loc} ${title}`.includes(w))) location = 'title'
        else location = 'no'
    }

    let budget: RequirementCheck['budget'] = null
    if (q.maxPrice || q.minPrice) {
        const price = priceOf(p)
        if (currencyOf(p) !== queryCurrency(q)) budget = 'other-currency'
        else if (price <= 0) budget = 'no-price'
        else if (q.maxPrice && price > q.maxPrice) budget = 'above'
        else if (q.minPrice && price < q.minPrice) budget = 'below'
        else budget = 'within'
    }

    let bedrooms: RequirementCheck['bedrooms'] = null
    if (q.bedrooms) {
        const beds = Number(p.bedrooms) || 0
        bedrooms = beds === q.bedrooms ? 'exact' : beds > q.bedrooms ? 'more' : 'fewer'
    }

    let propertyType: RequirementCheck['propertyType'] = null
    if (q.propertyType) {
        const synonyms = TYPE_SYNONYMS[q.propertyType] ?? [q.propertyType]
        if (synonyms.some((w) => String(p.propertyType ?? '').toLowerCase().includes(w))) propertyType = 'field'
        else if (synonyms.some((w) => title.includes(w))) propertyType = 'title'
        else propertyType = 'no'
    }

    return {
        location,
        budget,
        bedrooms,
        propertyType,
        category: q.category ? p.category === q.category : null,
        amenities: amenityMatches(p, q.amenities),
        bathrooms: q.bathrooms ? (Number(p.bathrooms) || 0) >= q.bathrooms : null,
    }
}
