/**
 * "Homes near me": how far each listing is from the visitor.
 *
 * A listing with its own map pin uses it. Most listings have no pin yet, so the
 * neighbourhood its location names ("Kungu Road, Kyanja") stands in, using the rough
 * centre of that neighbourhood below. Those centres are approximate (a few hundred
 * metres either way), which is why distances are shown rounded ("about 3 km").
 * A listing whose place is not known here gets no distance and keeps its place in the
 * list after the ones that do. Add a pin in the admin to make a listing exact.
 */

export interface LatLng {
    lat: number
    lng: number
}

/** Approximate neighbourhood centres. Names are matched as whole words in the listing's location, longest first. */
export const NEIGHBOURHOOD_CENTRES: Record<string, LatLng> = {
    // Kampala, north
    kyanja: { lat: 0.394, lng: 32.602 },
    kungu: { lat: 0.4, lng: 32.603 },
    kisaasi: { lat: 0.3705, lng: 32.6025 },
    kisasi: { lat: 0.3705, lng: 32.6025 },
    kiwatule: { lat: 0.3712, lng: 32.6282 },
    najjera: { lat: 0.38, lng: 32.637 },
    komamboga: { lat: 0.411, lng: 32.59 },
    komaboga: { lat: 0.411, lng: 32.59 },
    kitukutwe: { lat: 0.43, lng: 32.65 },
    kyebando: { lat: 0.361, lng: 32.579 },
    bahai: { lat: 0.359, lng: 32.586 },
    kulambiro: { lat: 0.385, lng: 32.615 },
    buwate: { lat: 0.398, lng: 32.647 },
    kira: { lat: 0.397, lng: 32.64 },
    bulindo: { lat: 0.415, lng: 32.645 },
    ntinda: { lat: 0.355, lng: 32.614 },
    naalya: { lat: 0.372, lng: 32.642 },
    bukoto: { lat: 0.348, lng: 32.594 },
    kamwokya: { lat: 0.342, lng: 32.585 },
    mpererwe: { lat: 0.383, lng: 32.574 },
    kawempe: { lat: 0.375, lng: 32.557 },
    // Kampala, central and south
    kololo: { lat: 0.335, lng: 32.595 },
    lugogo: { lat: 0.328, lng: 32.605 },
    nakasero: { lat: 0.324, lng: 32.58 },
    naguru: { lat: 0.344, lng: 32.61 },
    bugolobi: { lat: 0.317, lng: 32.62 },
    muyenga: { lat: 0.296, lng: 32.61 },
    bukasa: { lat: 0.287, lng: 32.615 },
    kansanga: { lat: 0.292, lng: 32.6 },
    munyonyo: { lat: 0.26, lng: 32.625 },
    // Wider
    entebbe: { lat: 0.0512, lng: 32.4637 },
    mukono: { lat: 0.3533, lng: 32.7553 },
    wakiso: { lat: 0.4045, lng: 32.4594 },
}

const NAMES = Object.keys(NEIGHBOURHOOD_CENTRES).sort((a, b) => b.length - a.length)

interface ListingPlace {
    latitude?: number | null
    longitude?: number | null
    location?: string | null
}

function validPin(p: ListingPlace): LatLng | null {
    const lat = p.latitude
    const lng = p.longitude
    if (typeof lat !== 'number' || typeof lng !== 'number') return null
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
    if (lat === 0 && lng === 0) return null
    return { lat, lng }
}

/** Where a listing is: its own pin, else the centre of the first neighbourhood its location names, else null. */
export function listingPoint(p: ListingPlace): { point: LatLng; exact: boolean } | null {
    const pin = validPin(p)
    if (pin) return { point: pin, exact: true }
    const words = ` ${String(p.location ?? '').toLowerCase().replace(/[^a-z]+/g, ' ')} `
    for (const name of NAMES) {
        if (words.includes(` ${name} `)) return { point: NEIGHBOURHOOD_CENTRES[name], exact: false }
    }
    return null
}

/** Great-circle distance in km. */
export function distanceKm(a: LatLng, b: LatLng): number {
    const rad = (d: number) => (d * Math.PI) / 180
    const dLat = rad(b.lat - a.lat)
    const dLng = rad(b.lng - a.lng)
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** "Under 1 km", "About 3 km", "About 25 km" — never more precise than the data. */
export function distanceLabel(km: number): string {
    if (km < 1) return 'Under 1 km from you'
    if (km < 10) return `About ${Math.round(km)} km from you`
    return `About ${Math.round(km / 5) * 5} km from you`
}

/**
 * Listings nearest first, each with its distance (or none when its place is unknown). Listings with no distance keep
 * their original order, after the rest. The input order breaks ties, so paid and newest order still counts.
 */
export function nearestFirst<T extends ListingPlace>(list: T[], from: LatLng): Array<{ item: T; km: number | null }> {
    return list
        .map((item, i) => {
            const where = listingPoint(item)
            return { item, i, km: where ? distanceKm(from, where.point) : null }
        })
        .sort((a, b) => {
            if (a.km === null && b.km === null) return a.i - b.i
            if (a.km === null) return 1
            if (b.km === null) return -1
            // Distances in the same half kilometre count as equal, so the original order decides.
            const da = Math.round(a.km * 2)
            const db = Math.round(b.km * 2)
            return da === db ? a.i - b.i : da - db
        })
        .map(({ item, km }) => ({ item, km }))
}
