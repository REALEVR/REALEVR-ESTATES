/**
 * ARIES: the property matching and recommendation engine behind Kevin.
 *
 * Kevin talks; ARIES decides which real listings to put in front of the visitor, in what order, and why. Everything
 * here works on listing rows exactly as storage returns them: no property, price, amenity or distance is invented,
 * and prices are only compared within one currency (there is no reliable exchange-rate source in this codebase).
 */
import type { Place } from '../../shared/africa'

/** A stored listing as `storage.getAllProperties()` returns it. Kept loose on purpose: ARIES reads, never writes. */
export type AriesListing = Record<string, any>

/** What the visitor asked for. Every field is optional; the shape is a superset of Kevin's SearchQuery. */
export interface AriesQuery {
    /** Place words, each of which must appear in the listing's location or title. */
    location?: string
    /** rental_units | for_sale | furnished_houses | bank_sales */
    category?: string
    /** apartment | house | land | commercial | hostel (see shared/property-filters.ts) */
    propertyType?: string
    minPrice?: number
    /** A hard ceiling for exact matches. */
    maxPrice?: number
    /** The currency minPrice/maxPrice are in (default UGX). Listings priced in another currency never match a budget. */
    currency?: string
    /** At least this many bedrooms. */
    bedrooms?: number
    /** At least this many bathrooms (only when the listing records them). */
    bathrooms?: number
    /** Amenity words ("parking", "wifi"): the listing's own amenities list must have each one. */
    amenities?: string[]
    /** Only featured listings. */
    featuredOnly?: boolean
}

/** The requirement ARIES loosened to find alternatives, in the order it tries them. */
export type RelaxStep = 'amenities' | 'budget' | 'area' | 'type' | 'bedrooms' | 'category'

export interface AriesOptions {
    /** How many recommendations to return (default 3). */
    limit?: number
    /** Where the visitor is: their city, then their country, gets a small boost when they named no area. */
    near?: Place | null
    /** Look for clearly labelled alternatives when nothing matches exactly (default true). */
    relax?: boolean
}

export interface AriesRecommendation {
    listing: AriesListing
    /** Higher is better. Deterministic for the same listings and query. */
    score: number
    /** True only when the listing meets every requirement of the original query. */
    exact: boolean
    /** Short facts behind the recommendation, each backed by a listing field ("within your UGX 2,000,000 budget"). */
    reasons: string[]
    /** Where an alternative falls short of the original query ("UGX 2,400,000, above your UGX 2,000,000 budget"). */
    differences: string[]
    /** One sentence for the visitor, built from reasons and differences. */
    explanation: string
}

export interface AriesResult {
    /** The query as asked. */
    query: AriesQuery
    /** The query that produced these results (the same as `query` for exact matches). */
    used: AriesQuery
    /** True when every recommendation meets the original query. */
    exact: boolean
    /** The last requirement loosened, or null for exact matches / nothing found. */
    relaxed: RelaxStep | null
    /** Every requirement loosened, in order. */
    relaxedSteps: RelaxStep[]
    /** How many listings matched `used` in total. */
    total: number
    recommendations: AriesRecommendation[]
}
