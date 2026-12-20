/**
 * The public shape of a listing and the search over it, shared by the open listings API and the MCP server
 * (server/ai-discovery.ts, server/assistants/mcp.ts). Only what the website already shows anyone: no owner phone numbers
 * or emails, no unavailable listings, no private fields.
 */
import { FILTER_CATEGORIES, matchesFilters, type PropertyFilters } from '../../shared/property-filters'
import { countryName, inferListingCountry, listingCity } from '../../shared/africa'

export type Listing = Record<string, any>
export interface ListingSource {
    getAllProperties(): Promise<Listing[]>
}

export const SITE_NAME = 'RealEVR Estates'
export const MAX_LIMIT = 20
export const DEFAULT_LIMIT = 10
/** Paging stops here: past a few hundred results a narrower search serves the person better than page 30. */
export const MAX_OFFSET = 500
export const PROPERTY_TYPES = ['apartment', 'house', 'land', 'commercial', 'hostel']
export { FILTER_CATEGORIES }

// ---------------------------------------------------------------------------
// Turning a stored listing into the public shape
// ---------------------------------------------------------------------------

/** Agents sometimes type their number into the description. The page shows the right contact, so the API leaves these out. */
export function stripContacts(text: string): string {
    return text
        .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '')
        .replace(/https?:\/\/(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)\S*/gi, '')
        .replace(/\+\d[\d\s().-]{7,}\d/g, '') // +256 702 742333
        .replace(/\b0\d{2,3}[\s.-]?\d{3}[\s.-]?\d{3,4}\b/g, '') // 0702 742 333
}

export function publicListing(p: Listing, base: string) {
    const city = listingCity(p)
    const country = inferListingCountry(p)
    const id = Number(p.id)
    return {
        id,
        title: String(p.title ?? ''),
        category: String(p.category ?? ''),
        propertyType: String(p.propertyType ?? ''),
        location: String(p.location ?? ''),
        city: city?.name ?? null,
        country: countryName(country) || null,
        bedrooms: Number(p.bedrooms) || 0,
        bathrooms: Number(p.bathrooms) || 0,
        squareMeters: Number(p.squareMeters) || null,
        price: Number(p.price) || 0,
        currency: String(p.currency || 'UGX'),
        monthlyPrice: p.monthlyPrice ? Number(p.monthlyPrice) : null,
        furnished: p.category === 'furnished_houses',
        amenities: Array.isArray(p.amenities) ? p.amenities.filter((a: unknown) => typeof a === 'string' && a.trim()).slice(0, 20) : [],
        description: stripContacts(String(p.description ?? '')).replace(/\s+/g, ' ').trim().slice(0, 400),
        hasVirtualTour: !!p.tourUrl && p.hasTour !== false,
        featured: !!p.isFeatured,
        image: p.imageUrl ? (String(p.imageUrl).startsWith('http') ? String(p.imageUrl) : `${base}${String(p.imageUrl).startsWith('/') ? '' : '/'}${p.imageUrl}`) : null,
        // The page has the 360° tour, photos, map and the way to contact the owner.
        url: `${base}/property/${id}`,
    }
}

export type PublicListing = ReturnType<typeof publicListing>

export const isPublic = (p: Listing) => p.isAvailable !== false

const STOP = new Set(['a', 'an', 'the', 'in', 'for', 'to', 'of', 'with', 'and', 'near', 'at', 'on', 'me', 'find', 'show', 'looking', 'want', 'need', 'home', 'homes', 'place', 'places', 'property', 'properties', 'house', 'houses'])

/** Free text ("cheap furnished flat near the university") matched against what a listing says about itself. */
function textScore(p: Listing, q: string): number {
    const terms = q.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w))
    if (!terms.length) return 1
    const title = `${p.title ?? ''} ${p.location ?? ''}`.toLowerCase()
    const rest = `${p.description ?? ''} ${p.propertyType ?? ''} ${(Array.isArray(p.amenities) ? p.amenities.join(' ') : '')}`.toLowerCase()
    let score = 0
    for (const t of terms) {
        if (title.includes(t)) score += 3
        else if (rest.includes(t)) score += 1
    }
    return score
}

export interface SearchInput {
    q?: string
    location?: string
    category?: string
    type?: string
    bedrooms?: number
    minPrice?: number
    maxPrice?: number
    currency?: string
    limit?: number
    offset?: number
}

export function positive(v: unknown): number | undefined {
    const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN
    return Number.isFinite(n) && n > 0 ? n : undefined
}

export function parseSearch(raw: Record<string, unknown>): SearchInput {
    const str = (v: unknown, max = 100) => (typeof v === 'string' ? v.trim().slice(0, max) : '') || undefined
    const category = str(raw.category)
    const type = str(raw.type ?? raw.property_type)?.toLowerCase()
    const currency = str(raw.currency, 3)?.toUpperCase()
    return {
        q: str(raw.q ?? raw.query, 200),
        location: str(raw.location, 60),
        category: category && FILTER_CATEGORIES.includes(category) ? category : undefined,
        type: type && PROPERTY_TYPES.includes(type) ? type : undefined,
        bedrooms: positive(raw.bedrooms),
        minPrice: positive(raw.min_price ?? raw.minPrice),
        maxPrice: positive(raw.max_price ?? raw.maxPrice),
        currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : undefined,
        limit: Math.min(MAX_LIMIT, Math.max(1, Math.floor(positive(raw.limit) ?? DEFAULT_LIMIT))),
        offset: Math.min(MAX_OFFSET, Math.floor(positive(raw.offset) ?? 0)),
    }
}

export function searchListings(all: Listing[], input: SearchInput, base: string) {
    const filters: PropertyFilters = {
        location: input.location,
        category: input.category,
        propertyType: input.type,
        bedrooms: input.bedrooms,
        minPrice: input.minPrice,
        maxPrice: input.maxPrice,
        currency: input.currency,
    }
    const scored = all
        .filter(isPublic)
        .filter((p) => matchesFilters(p, filters))
        .map((p) => ({ p, score: input.q ? textScore(p, input.q) : 1 }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || Number(!!b.p.isFeatured) - Number(!!a.p.isFeatured) || Number(b.p.viewCount ?? 0) - Number(a.p.viewCount ?? 0))
    const offset = input.offset ?? 0
    const end = offset + (input.limit ?? DEFAULT_LIMIT)
    return {
        total: scored.length,
        offset,
        /** Where the next page starts, or null when this page is the last one. */
        nextOffset: end < scored.length && end <= MAX_OFFSET ? end : null,
        results: scored.slice(offset, end).map((x) => publicListing(x.p, base)),
    }
}

// ---------------------------------------------------------------------------
// JSON Schema of the public shapes (used by the MCP tools' outputSchema and by openapi.json, which is OpenAPI 3.1)
// ---------------------------------------------------------------------------

const nullable = (type: string) => ({ type: [type, 'null'] })

export const LISTING_SCHEMA = {
    type: 'object',
    properties: {
        id: { type: 'integer' },
        title: { type: 'string' },
        category: { type: 'string', description: 'rental_units, for_sale, furnished_houses (BnB) or bank_sales' },
        propertyType: { type: 'string' },
        location: { type: 'string' },
        city: nullable('string'),
        country: nullable('string'),
        bedrooms: { type: 'integer' },
        bathrooms: { type: 'integer' },
        squareMeters: nullable('number'),
        price: { type: 'number' },
        currency: { type: 'string' },
        monthlyPrice: nullable('number'),
        furnished: { type: 'boolean' },
        amenities: { type: 'array', items: { type: 'string' } },
        description: { type: 'string' },
        hasVirtualTour: { type: 'boolean' },
        featured: { type: 'boolean' },
        image: nullable('string'),
        url: { type: 'string', description: 'The listing page: 360° tour, photos, map and how to contact the owner.' },
    },
    required: ['id', 'title', 'category', 'location', 'price', 'currency', 'url'],
}

export const SEARCH_RESULT_SCHEMA = {
    type: 'object',
    properties: {
        total: { type: 'integer', description: 'How many available listings match.' },
        offset: { type: 'integer' },
        nextOffset: { ...nullable('integer'), description: 'Pass as offset for the next page; null when there are no more.' },
        results: { type: 'array', items: LISTING_SCHEMA },
    },
    required: ['total', 'offset', 'nextOffset', 'results'],
}

export const PLACES_SCHEMA = {
    type: 'object',
    properties: {
        places: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    name: { type: 'string' },
                    slug: { type: 'string' },
                    count: { type: 'integer' },
                    cities: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, count: { type: 'integer' } } } },
                },
            },
        },
    },
    required: ['places'],
}

