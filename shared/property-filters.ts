/**
 * Showing homes by what someone asked for ("two bedrooms in Kololo under three million"): the same filters travel in
 * the address of the page (/properties?loc=Kololo&max=3000000&beds=2) so the page can show exactly those homes, and the
 * same test decides which ones match. Pure functions, used by the browser (the page and Kevin) alike.
 */

export interface PropertyFilters {
  location?: string
  minPrice?: number
  maxPrice?: number
  bedrooms?: number
  /** rental_units | for_sale | furnished_houses | bank_sales */
  category?: string
  /** apartment | house | land | commercial | hostel */
  propertyType?: string
  /** The currency the prices are in (default UGX). */
  currency?: string
  /** Amenity words the listing must list ("parking", "wifi"). Matched loosely against the listing's own amenities. */
  amenities?: string[]
  /** At least this many bathrooms. */
  bathrooms?: number
}

export const TYPE_SYNONYMS: Record<string, string[]> = {
  apartment: ['apartment', 'flat', 'condo', 'studio'],
  house: ['house', 'home', 'bungalow', 'villa', 'mansion', 'maisonette', 'townhouse'],
  land: ['land', 'plot'],
  commercial: ['office', 'shop', 'commercial', 'warehouse', 'store'],
  hostel: ['hostel'],
}

export const FILTER_CATEGORIES = ['rental_units', 'for_sale', 'furnished_houses', 'bank_sales']

/**
 * Amenity words people say, and the words listings use for them. A listing counts as having an amenity only when its
 * own amenities list says so: descriptions are not mined, so nothing is claimed that the owner did not tick.
 */
export const AMENITY_SYNONYMS: Record<string, string[]> = {
  parking: ['parking', 'garage', 'car park', 'carport', 'driveway'],
  wifi: ['wifi', 'wi-fi', 'internet', 'broadband', 'fibre', 'fiber'],
  pool: ['pool', 'swimming'],
  gym: ['gym', 'fitness'],
  security: ['security', 'guard', 'cctv', 'gated', 'askari'],
  furnished: ['furnished', 'furniture'],
  water: ['water tank', 'borehole', 'running water', 'water'],
  generator: ['generator', 'backup power', 'standby power', 'solar', 'inverter'],
  garden: ['garden', 'compound', 'yard', 'lawn'],
  balcony: ['balcony', 'terrace', 'veranda'],
  'air conditioning': ['air conditioning', 'air conditioner', 'aircon', 'a/c', 'ac'],
  pets: ['pet', 'pets'],
  elevator: ['elevator', 'lift'],
}

/** The amenities offered as ticks in the search form: the key that travels in the address, and the word people see. */
export const COMMON_AMENITIES: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'parking', label: 'Parking' },
  { key: 'security', label: 'Security' },
  { key: 'wifi', label: 'Wi-Fi' },
  { key: 'furnished', label: 'Furnished' },
  { key: 'water', label: 'Water' },
  { key: 'generator', label: 'Backup power' },
  { key: 'garden', label: 'Garden' },
  { key: 'balcony', label: 'Balcony' },
  { key: 'pool', label: 'Pool' },
  { key: 'gym', label: 'Gym' },
  { key: 'air conditioning', label: 'Air conditioning' },
]

const escapeRegExp = (s: string) => s.replace(/[.*+?^$()|[\]{}\\/]/g, '\\$&')
/** A whole word (optionally plural), so "ac" does not match "back" and "pool" does not match "Liverpool". */
const wordPattern = (w: string, plural: boolean) => new RegExp(`(^|[^a-z])${escapeRegExp(w)}${plural ? 's?' : ''}([^a-z]|$)`)

/** "Parking " -> "parking", "wi-fi" -> "wifi": the key in AMENITY_SYNONYMS when the word is one we know, else the cleaned word. */
export function normalizeAmenity(value: string): string {
  const word = String(value ?? '').toLowerCase().replace(/[^a-z0-9/ -]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)
  if (!word) return ''
  for (const [key, synonyms] of Object.entries(AMENITY_SYNONYMS)) {
    if (word === key || synonyms.includes(word)) return key
  }
  return word
}

/** Amenity words found in what someone said or typed ("rentals with parking and wifi" -> ["parking", "wifi"]). */
export function detectAmenities(text: string): string[] {
  const t = ` ${String(text ?? '').toLowerCase()} `
  const found: string[] = []
  for (const [key, synonyms] of Object.entries(AMENITY_SYNONYMS)) {
    // "furnished" is a category word here (BnB stays); short ambiguous words ("ac", "water", "lift", "pet") need the amenity sense, so only the clearer phrases count.
    if (key === 'furnished') continue
    const words = synonyms.filter((w) => w.length > 3 && !['water', 'lift', 'pets', 'yard', 'guard', 'solar', 'compound'].includes(w))
    if (words.some((w) => wordPattern(w, true).test(t))) found.push(key)
  }
  return found
}

/** Which of the wanted amenities this listing's own amenities list has, and which it does not. */
export function amenityMatches(p: Record<string, any>, wanted: string[] | undefined): { matched: string[]; missing: string[] } {
  const listed: string[] = Array.isArray(p.amenities)
    ? p.amenities.filter((a: unknown): a is string => typeof a === 'string').map((a: string) => a.toLowerCase())
    : []
  const matched: string[] = []
  const missing: string[] = []
  for (const raw of wanted ?? []) {
    const key = normalizeAmenity(raw)
    if (!key) continue
    const synonyms = AMENITY_SYNONYMS[key] ?? [key]
    const has = listed.some((a) => synonyms.some((w) => (w.length <= 3 ? wordPattern(w, false).test(a) : a.includes(w))))
    ;(has ? matched : missing).push(key)
  }
  return { matched, missing }
}

const cleanAmenityList = (list: unknown): string[] | undefined => {
  if (!Array.isArray(list)) return undefined
  const out = Array.from(new Set(list.map((a) => normalizeAmenity(String(a))).filter(Boolean))).slice(0, 5)
  return out.length ? out : undefined
}

const num = (v: string | null): number | undefined => {
  if (!v) return undefined
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

export function hasFilters(f: PropertyFilters): boolean {
  return !!(f.location || f.minPrice || f.maxPrice || f.bedrooms || f.bathrooms || f.category || f.propertyType || f.amenities?.length)
}

/** The part after "?" of the page address for these filters ("" when there are none). */
export function filtersToSearch(f: PropertyFilters): string {
  const p = new URLSearchParams()
  if (f.location) p.set('loc', f.location)
  if (f.minPrice) p.set('min', String(f.minPrice))
  if (f.maxPrice) p.set('max', String(f.maxPrice))
  if (f.bedrooms) p.set('beds', String(f.bedrooms))
  if (f.bathrooms) p.set('baths', String(f.bathrooms))
  if (f.category && FILTER_CATEGORIES.includes(f.category)) p.set('cat', f.category)
  if (f.propertyType && TYPE_SYNONYMS[f.propertyType]) p.set('type', f.propertyType)
  if (f.currency && f.currency !== 'UGX' && /^[A-Z]{3}$/.test(f.currency)) p.set('cur', f.currency)
  const amenities = cleanAmenityList(f.amenities)
  if (amenities) p.set('amen', amenities.join(','))
  return p.toString()
}

export function filtersFromSearch(p: URLSearchParams): PropertyFilters {
  const cat = p.get('cat') ?? ''
  const type = p.get('type') ?? ''
  const cur = (p.get('cur') ?? '').toUpperCase()
  return {
    location: (p.get('loc') ?? '').trim().slice(0, 60) || undefined,
    minPrice: num(p.get('min')),
    maxPrice: num(p.get('max')),
    bedrooms: num(p.get('beds')),
    bathrooms: num(p.get('baths')),
    category: FILTER_CATEGORIES.includes(cat) ? cat : undefined,
    propertyType: TYPE_SYNONYMS[type] ? type : undefined,
    currency: /^[A-Z]{3}$/.test(cur) ? cur : undefined,
    amenities: cleanAmenityList((p.get('amen') ?? '').split(',')),
  }
}

/** Does a listing fit? Same rules Kevin's search uses on the server: every location word in the place or title, price in the asked currency, at least that many bedrooms. */
export function matchesFilters(p: Record<string, any>, f: PropertyFilters): boolean {
  if (f.category && p.category !== f.category) return false
  const words = (f.location ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length) {
    const haystack = `${p.location ?? ''} ${p.title ?? ''}`.toLowerCase()
    if (!words.every((w) => haystack.includes(w))) return false
  }
  if (f.minPrice || f.maxPrice) {
    if ((p.currency || 'UGX') !== (f.currency || 'UGX')) return false
    if (f.maxPrice && !(Number(p.price) <= f.maxPrice)) return false
    if (f.minPrice && !(Number(p.price) >= f.minPrice)) return false
  }
  if (f.bedrooms && (Number(p.bedrooms) || 0) < f.bedrooms) return false
  if (f.bathrooms && (Number(p.bathrooms) || 0) < f.bathrooms) return false
  if (f.propertyType) {
    const text = `${p.propertyType ?? ''} ${p.title ?? ''}`.toLowerCase()
    if (!(TYPE_SYNONYMS[f.propertyType] ?? [f.propertyType]).some((w) => text.includes(w))) return false
  }
  if (f.amenities?.length && amenityMatches(p, f.amenities).missing.length) return false
  return true
}

const CATEGORY_WORDS: Record<string, string> = {
  rental_units: 'for rent',
  for_sale: 'for sale',
  furnished_houses: 'BnB stays',
  bank_sales: 'bank sales',
}

const money = (n: number, cur: string) => `${cur} ${n.toLocaleString('en-US')}`

/** "2+ bedroom homes for rent in Kololo, up to UGX 3,000,000" */
export function describeFilters(f: PropertyFilters): string {
  const cur = f.currency || 'UGX'
  const parts: string[] = []
  parts.push(`${f.bedrooms ? `${f.bedrooms}+ bedroom ` : ''}${f.propertyType === 'land' ? 'land' : f.propertyType === 'apartment' ? 'apartments' : f.propertyType === 'commercial' ? 'commercial places' : f.propertyType === 'hostel' ? 'hostels' : 'homes'}`)
  if (f.category) parts.push(CATEGORY_WORDS[f.category] ?? '')
  if (f.location) parts.push(`in ${f.location}`)
  let s = parts.filter(Boolean).join(' ')
  if (f.minPrice && f.maxPrice) s += `, ${money(f.minPrice, cur)} to ${money(f.maxPrice, cur)}`
  else if (f.maxPrice) s += `, up to ${money(f.maxPrice, cur)}`
  else if (f.minPrice) s += `, from ${money(f.minPrice, cur)}`
  if (f.bathrooms) s += `, ${f.bathrooms}+ bathrooms`
  if (f.amenities?.length) s += ` with ${f.amenities.join(' and ')}`
  return s
}
