/**
 * Framework-agnostic SEO metadata — shared between the client (dynamic,
 * post-hydration tags via PageSeo) and the server (static tags served to
 * link-preview / search bots that don't execute JavaScript, see
 * server/social-preview.ts). Keeping this in one place means a bot and a
 * browser never see different titles/descriptions for the same URL.
 */
import type { Property } from './schema'
import { inferListingCountry, isAfricanCountry, listingCity } from './africa'
import { splitListingLocation, tidyListing } from './listing-text'
import { displayLocation, displaySquareMeters, displayTitle } from './listing-display'

export const SITE_NAME = 'RealEVR Estates'
/**
 * Open Graph locale for every page. The site is written in British English for visitors across Africa, so en_GB,
 * which Facebook and other preview bots recognise (en_UG is not on their list and made previews fall back).
 */
export const OG_LOCALE = 'en_GB'
export const DEFAULT_OG_IMAGE_PATH = '/og-default.jpg'
const MAX_META_DESC = 160

export function truncatePlainText(text: string, max: number): string {
    const plain = text.replace(/\s+/g, ' ').trim()
    if (plain.length <= max) return plain
    return `${plain.slice(0, max - 1).trim()}…`
}

function toAbsoluteUrl(base: string, urlOrPath: string): string {
    if (!urlOrPath) return ''
    if (/^https?:\/\//i.test(urlOrPath)) return urlOrPath
    const path = urlOrPath.startsWith('/') ? urlOrPath : `/${urlOrPath}`
    return `${base}${path}`
}

/** Static, hand-written metadata for the handful of high-traffic, shareable routes. */
export type CategoryPageKey =
    | 'home'
    | 'bnbs'
    | 'bankSales'
    | 'forSale'
    | 'rentalUnits'
    | 'featuredProperties'
    | 'allProperties'
    | 'newListings'

export const CATEGORY_PAGE_META: Record<CategoryPageKey, { path: string; title: string; description: string }> = {
    home: {
        path: '/',
        title: 'RealEVR Estates | Virtual Tours for Rentals, BnBs, For Sale & Bank Properties',
        description:
            'Discover rental units, vacation BnBs, properties for sale, and bank sales with virtual tours. Search by location, price, and amenities on RealEVR Estates.',
    },
    bnbs: {
        path: '/bnbs',
        title: 'BnBs & Vacation Rentals | RealEVR Estates',
        description:
            'Browse furnished BnBs and short-term rentals with virtual tours. Search by area, price, and amenities on RealEVR Estates.',
    },
    bankSales: {
        path: '/bank-sales',
        title: 'Bank Sales & Property Auctions | RealEVR Estates',
        description:
            'Browse bank auction and distressed properties with virtual tours. View schedules, bids, and bank details on RealEVR Estates.',
    },
    forSale: {
        path: '/for-sale',
        title: 'Properties For Sale | RealEVR Estates',
        description:
            'Explore homes and land for sale with virtual tours. Filter by price, area, and property type on RealEVR Estates.',
    },
    rentalUnits: {
        path: '/rental-units',
        title: 'Rental Units | RealEVR Estates',
        description:
            'Find apartments and houses for rent with virtual tours. Filter by bedrooms, bathrooms, area, and monthly rent on RealEVR Estates.',
    },
    featuredProperties: {
        path: '/featured-properties',
        title: 'Featured Properties | RealEVR Estates',
        description: 'Explore curated featured homes, rentals, and bank listings with immersive virtual tours on RealEVR Estates.',
    },
    allProperties: {
        path: '/properties',
        title: 'All Properties | RealEVR Estates',
        description:
            'Browse every rental, BnB, sale, and bank-sale listing on RealEVR Estates in one place — filter by type, area, and price.',
    },
    newListings: {
        path: '/new-listings',
        title: 'New Listings | RealEVR Estates',
        description: 'The newest rentals, BnBs, sale, and bank-sale listings added to RealEVR Estates.',
    },
}

export function buildPropertyPageTitle(raw: Pick<Property, 'title' | 'location'>): string {
    const p = tidyListing(raw)
    const title = displayTitle(p.title)
    const full = `${title} in ${displayLocation(p.location)} | ${SITE_NAME}`
    if (full.length <= 72) return full
    return `${truncatePlainText(title, 48)} | ${SITE_NAME}`
}

export function buildPropertyMetaDescription(
    raw: Pick<Property, 'propertyType' | 'bedrooms' | 'bathrooms' | 'location' | 'description'>
): string {
    const p = tidyListing(raw)
    const snippet = truncatePlainText(p.description, 100)
    const parts = [p.propertyType, `${p.bedrooms} bed, ${p.bathrooms} bath`, displayLocation(p.location), snippet].filter(Boolean)
    return truncatePlainText(parts.join(' · '), MAX_META_DESC)
}

export function absolutePropertyImageUrl(base: string, p: Pick<Property, 'imageUrl'>): string {
    return toAbsoluteUrl(base, p.imageUrl || '')
}

type PropertyJsonLdInput = Pick<
    Property,
    | 'title'
    | 'description'
    | 'price'
    | 'currency'
    | 'isAvailable'
    | 'location'
    | 'imageUrl'
    | 'bedrooms'
    | 'bathrooms'
    | 'squareMeters'
    | 'rating'
    | 'reviewCount'
    | 'latitude'
    | 'longitude'
> &
    Partial<Pick<Property, 'category' | 'propertyType' | 'country' | 'monthlyPrice'>>

/** What the price buys: a sale, a monthly rent, or a night's stay (UN/CEFACT unit codes MON and DAY). */
function offerTerms(p: PropertyJsonLdInput): Record<string, unknown> {
    const currency = p.currency || 'UGX'
    if (p.category === 'rental_units') {
        return {
            businessFunction: 'http://purl.org/goodrelations/v1#LeaseOut',
            priceSpecification: { '@type': 'UnitPriceSpecification', price: p.price, priceCurrency: currency, unitCode: 'MON', unitText: 'month' },
        }
    }
    if (p.category === 'furnished_houses') {
        return {
            businessFunction: 'http://purl.org/goodrelations/v1#LeaseOut',
            priceSpecification: { '@type': 'UnitPriceSpecification', price: p.price, priceCurrency: currency, unitCode: 'DAY', unitText: 'night' },
        }
    }
    if (p.category === 'for_sale' || p.category === 'bank_sales') {
        return { businessFunction: 'http://purl.org/goodrelations/v1#Sell' }
    }
    return {}
}

/** A postal address from the tidy place: neighbourhood as the street address, city as the locality, ISO country. */
function listingAddress(p: PropertyJsonLdInput): Record<string, unknown> {
    const { area, city } = splitListingLocation(p.location)
    const countryCode = isAfricanCountry(p.country) ? String(p.country).toUpperCase() : inferListingCountry(p)
    const locality = city || listingCity(p)?.name || ''
    return {
        '@type': 'PostalAddress',
        ...(area ? { streetAddress: area } : {}),
        ...(locality ? { addressLocality: locality } : {}),
        addressCountry: countryCode,
    }
}

/**
 * schema.org markup for a listing page. The page is a RealEstateListing (a WebPage); the home itself is the
 * Accommodation it is about, which is where its rooms, floor area, address and map pin belong.
 */
export function buildPropertyJsonLd(base: string, raw: PropertyJsonLdInput, propertyPath: string): Record<string, unknown> {
    const p = tidyListing(raw)
    const url = toAbsoluteUrl(base, propertyPath)
    const image = absolutePropertyImageUrl(base, p)
    const reviewCount = p.reviewCount ?? 0
    const ratingValue = Number(p.rating)
    const hasPin = p.latitude != null && p.longitude != null

    return {
        '@context': 'https://schema.org',
        '@type': 'RealEstateListing',
        name: displayTitle(p.title),
        description: truncatePlainText(p.description, 5000),
        url,
        inLanguage: 'en',
        ...(image ? { image } : {}),
        about: {
            '@type': 'Accommodation',
            name: displayTitle(p.title),
            ...(p.propertyType ? { accommodationCategory: p.propertyType } : {}),
            numberOfBedrooms: p.bedrooms,
            numberOfBathroomsTotal: p.bathrooms,
            ...(displaySquareMeters(p.squareMeters)
                ? { floorSize: { '@type': 'QuantitativeValue', value: displaySquareMeters(p.squareMeters), unitCode: 'MTK' } }
                : {}),
            address: listingAddress(p),
            ...(hasPin ? { geo: { '@type': 'GeoCoordinates', latitude: p.latitude, longitude: p.longitude } } : {}),
            // Place.aggregateRating — only when a real review exists, never a placeholder.
            ...(reviewCount > 0 && Number.isFinite(ratingValue)
                ? { aggregateRating: { '@type': 'AggregateRating', ratingValue, reviewCount } }
                : {}),
        },
        offers: {
            '@type': 'Offer',
            url,
            price: p.price,
            priceCurrency: p.currency || 'UGX',
            availability: p.isAvailable !== false ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
            ...offerTerms(p),
        },
    }
}

/** Reused on every category page and the property page for the category → listing trail. */
export function buildBreadcrumbJsonLd(
    base: string,
    trail: Array<{ name: string; path: string }>
): Record<string, unknown> {
    return {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: trail.map((step, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: step.name,
            item: toAbsoluteUrl(base, step.path),
        })),
    }
}

export function defaultOgImageUrl(base: string): string {
    return toAbsoluteUrl(base, DEFAULT_OG_IMAGE_PATH)
}

// --- Agent portfolio (server/gene/agent-portfolio.ts) ---------------------

export type AgentPortfolioSeoInput = {
    fullName: string
    tagline?: string | null
    companyName?: string | null
    totalProperties: number
    avgRating: number
    totalReviews: number
}

export function buildAgentPortfolioTitle(agent: Pick<AgentPortfolioSeoInput, 'fullName' | 'companyName'>): string {
    const suffix = agent.companyName ? ` (${agent.companyName})` : ''
    return `${agent.fullName}${suffix} | ${SITE_NAME}`
}

export function buildAgentPortfolioDescription(agent: AgentPortfolioSeoInput): string {
    const parts = [
        agent.tagline || `${agent.fullName}'s real estate portfolio on ${SITE_NAME}`,
        agent.totalProperties > 0 ? `${agent.totalProperties} listing${agent.totalProperties === 1 ? '' : 's'}` : '',
        agent.totalReviews > 0 ? `${agent.avgRating}★ from ${agent.totalReviews} tenant review${agent.totalReviews === 1 ? '' : 's'}` : '',
    ].filter(Boolean)
    return truncatePlainText(parts.join(' · '), MAX_META_DESC)
}

export function absoluteAgentImageUrl(base: string, avatarUrl?: string | null): string {
    return avatarUrl ? toAbsoluteUrl(base, avatarUrl) : ''
}

export function buildAgentPortfolioJsonLd(
    base: string,
    agent: { fullName: string; bio?: string | null; avatarUrl?: string | null },
    agentPath: string
): Record<string, unknown> {
    const url = toAbsoluteUrl(base, agentPath)
    const image = absoluteAgentImageUrl(base, agent.avatarUrl)
    return {
        '@context': 'https://schema.org',
        '@type': 'ProfilePage',
        url,
        mainEntity: {
            '@type': 'RealEstateAgent',
            name: agent.fullName,
            ...(agent.bio ? { description: truncatePlainText(agent.bio, 5000) } : {}),
            ...(image ? { image } : {}),
            url,
        },
    }
}


/** Title and description for the "homes in <city/country>" pages, from real counts. */
export function buildPlaceHomesMeta(args: { country: string; city?: string; count: number }): { title: string; description: string } {
    const where = args.city ? `${args.city}, ${args.country}` : args.country
    const count = args.count > 0 ? `${args.count} ${args.count === 1 ? 'home' : 'homes'} with` : 'Homes with'
    return {
        title: `Homes in ${where}: Rentals, BnBs & For Sale | ${SITE_NAME}`,
        description: truncatePlainText(
            `${count} virtual tours in ${where}: rentals, BnBs and homes for sale. Tour on your phone, then message the owner on WhatsApp.`,
            MAX_META_DESC,
        ),
    }
}
