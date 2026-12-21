/**
 * Neighbourhoods ("areas") worked out from the listings themselves, for the map search and the area guide pages
 * (/areas/uganda/kyanja). Nothing here is looked up or made up: an area exists only because a listing's own
 * `location` text names it, every number on a guide is counted from the listings in it, and a map pin is only ever
 * a listing's own saved latitude and longitude. Pure functions, shared by the server (sitemap, /api/areas) and the browser.
 */
import { countryByCode, inferListingCountry, listingCity, slugify } from './africa'

export interface AreaListing {
    id?: number | string
    title?: string | null
    location?: string | null
    country?: string | null
    currency?: string | null
    price?: number | null
    bedrooms?: number | null
    category?: string | null
    propertyType?: string | null
    amenities?: string[] | null
    latitude?: number | null
    longitude?: number | null
    hasTour?: boolean | null
    tourUrl?: string | null
    isAvailable?: boolean | null
}

export interface AreaRef {
    name: string
    slug: string
    countryCode: string
    countrySlug: string
    countryName: string
    city?: string
}

export interface PriceRange {
    category: string
    currency: string
    count: number
    min: number
    median: number
    max: number
}

export interface AreaSummary extends AreaRef {
    path: string
    count: number
    /** Listings with their own map pin. */
    pinned: number
    withTour: number
    categories: Record<string, number>
    propertyTypes: Array<{ name: string; count: number }>
    bedrooms: { min: number; max: number } | null
    prices: PriceRange[]
    /** Amenities ticked on at least two listings here (or the only listing), most common first. */
    amenities: Array<{ name: string; count: number }>
    /** Middle of this area's own listing pins, when any listing has one. Never a looked-up neighbourhood centre. */
    center: { lat: number; lng: number } | null
}

/** Parts of an address that are not a neighbourhood: plot numbers, roads and the like. */
const NOT_AN_AREA = /^(plot|block|house|flat|apt|apartment|unit|p\.?\s?o\.?\s?box|box)\b|^\d|\b(road|rd|street|st|avenue|ave|close|lane|crescent|drive|way|highway)\.?$/i
const MAX_AREA_NAME = 40

const titleCase = (s: string) =>
    s
        .toLowerCase()
        .split(/(\s+|-)/)
        .map((w) => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w))
        .join('')

/** A real latitude/longitude pair (not missing, not 0,0, inside the globe). */
export function hasPin(p: Pick<AreaListing, 'latitude' | 'longitude'>): p is { latitude: number; longitude: number } {
    const lat = p.latitude
    const lng = p.longitude
    return (
        typeof lat === 'number' &&
        typeof lng === 'number' &&
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        Math.abs(lat) <= 90 &&
        Math.abs(lng) <= 180 &&
        !(lat === 0 && lng === 0)
    )
}

/**
 * The neighbourhood a listing's own location text names: "Kyanja, Kampala, Uganda" -> Kyanja. The part just before
 * the city when the city is named, otherwise the first part that is not the country, a city, a plot or a road.
 * Returns undefined when the text names only a city or country, so no area is ever guessed.
 */
export function listingArea(p: AreaListing): AreaRef | undefined {
    const code = inferListingCountry(p)
    const country = countryByCode(code)
    if (!country) return undefined
    const city = listingCity(p)
    const parts = String(p.location ?? '')
        .split(/[,\n]/)
        .map((x) => x.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
    const isPlaceAbove = (x: string) => {
        const l = x.toLowerCase()
        return l === country.name.toLowerCase() || country.cities.some((c) => c.name.toLowerCase() === l) || /\b(district|region|province|county)$/i.test(x)
    }
    const usable = (x: string) => !isPlaceAbove(x) && !NOT_AN_AREA.test(x) && x.length <= MAX_AREA_NAME && /[a-z]/i.test(x)

    let name: string | undefined
    const cityIndex = city ? parts.findIndex((x) => x.toLowerCase() === city.name.toLowerCase()) : -1
    if (cityIndex > 0 && usable(parts[cityIndex - 1])) name = parts[cityIndex - 1]
    if (!name) name = parts.find(usable)
    if (!name) return undefined
    const pretty = name === name.toLowerCase() || name === name.toUpperCase() ? titleCase(name) : name
    const slug = slugify(pretty)
    if (!slug) return undefined
    return { name: pretty, slug, countryCode: country.code, countrySlug: slugify(country.name), countryName: country.name, city: city?.name }
}

export const areaPath = (a: Pick<AreaRef, 'countrySlug' | 'slug'>) => `/areas/${a.countrySlug}/${a.slug}`

function median(sorted: number[]): number {
    const mid = Math.floor(sorted.length / 2)
    return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

function countBy(values: string[]): Array<{ name: string; count: number }> {
    const m = new Map<string, number>()
    for (const v of values) m.set(v, (m.get(v) ?? 0) + 1)
    return Array.from(m.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/** Price ranges per category and currency: currencies are never mixed or converted. */
export function priceRanges(listings: AreaListing[]): PriceRange[] {
    const groups = new Map<string, number[]>()
    for (const p of listings) {
        if (typeof p.price !== 'number' || !Number.isFinite(p.price) || p.price <= 0) continue
        const key = `${p.category ?? 'other'}|${(p.currency || 'UGX').toUpperCase()}`
        groups.set(key, [...(groups.get(key) ?? []), p.price])
    }
    return Array.from(groups.entries())
        .map(([key, values]) => {
            const [category, currency] = key.split('|')
            const sorted = [...values].sort((a, b) => a - b)
            return { category, currency, count: sorted.length, min: sorted[0], median: median(sorted), max: sorted[sorted.length - 1] }
        })
        .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))
}

/** One area's facts, counted from its listings only. */
export function summarizeArea(ref: AreaRef, listings: AreaListing[]): AreaSummary {
    const pins = listings.filter(hasPin)
    const beds = listings.map((p) => p.bedrooms).filter((b): b is number => typeof b === 'number' && b >= 0)
    const categories: Record<string, number> = {}
    for (const p of listings) if (p.category) categories[p.category] = (categories[p.category] ?? 0) + 1
    const amenityMin = listings.length > 1 ? 2 : 1
    return {
        ...ref,
        path: areaPath(ref),
        count: listings.length,
        pinned: pins.length,
        withTour: listings.filter((p) => p.hasTour !== false && !!p.tourUrl).length,
        categories,
        propertyTypes: countBy(listings.map((p) => String(p.propertyType ?? '').trim().toLowerCase()).filter(Boolean)),
        bedrooms: beds.length ? { min: Math.min(...beds), max: Math.max(...beds) } : null,
        prices: priceRanges(listings),
        amenities: countBy(
            listings.flatMap((p) => Array.from(new Set((p.amenities ?? []).map((a) => String(a).trim().toLowerCase()).filter(Boolean)))),
        )
            .filter((a) => a.count >= amenityMin)
            .slice(0, 12),
        center: pins.length
            ? {
                  lat: pins.reduce((s, p) => s + p.latitude, 0) / pins.length,
                  lng: pins.reduce((s, p) => s + p.longitude, 0) / pins.length,
              }
            : null,
    }
}

/** Every area that has at least one listing, most listings first. */
export function buildAreas(listings: AreaListing[]): AreaSummary[] {
    const groups = new Map<string, { ref: AreaRef; listings: AreaListing[] }>()
    for (const p of listings) {
        const ref = listingArea(p)
        if (!ref) continue
        const key = `${ref.countryCode}|${ref.slug}`
        const g = groups.get(key) ?? { ref, listings: [] }
        g.listings.push(p)
        if (!g.ref.city && ref.city) g.ref = { ...g.ref, city: ref.city }
        groups.set(key, g)
    }
    return Array.from(groups.values())
        .map((g) => summarizeArea(g.ref, g.listings))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/** The listings in one area, found by its address. */
export function listingsInArea<T extends AreaListing>(listings: T[], countrySlug: string, areaSlug: string): T[] {
    return listings.filter((p) => {
        const ref = listingArea(p)
        return !!ref && ref.countrySlug === countrySlug.toLowerCase() && ref.slug === areaSlug.toLowerCase()
    })
}

/** Paths for the sitemap: one guide per area with homes listed. */
export const areaPagePaths = (areas: AreaSummary[]) => areas.map((a) => a.path)

export interface Bounds {
    south: number
    west: number
    north: number
    east: number
}

/** Listings whose own pin is inside the visible map. */
export function listingsInBounds<T extends AreaListing>(listings: T[], b: Bounds): T[] {
    return listings.filter((p) => hasPin(p) && p.latitude >= b.south && p.latitude <= b.north && p.longitude >= b.west && p.longitude <= b.east)
}
