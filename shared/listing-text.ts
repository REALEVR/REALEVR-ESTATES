/**
 * Tidy listing text for display, and check new listings before they are saved.
 *
 * Listings arrive from the upload form, the self-serve flow, WhatsApp and partners, so the same place can be written
 * "KYANJA kampala", "Kyanja, Kampala 🏡" or "kyanja,kampala". Nothing here rewrites stored records: the API and the
 * crawler pages pass listings through tidyListing() on the way out, and new listings are tidied and checked once, as
 * they are created. Every function is pure and returns a new value.
 */
import { AFRICAN_COUNTRIES } from './africa'

// Emoji, flags, skin tones, joiners and variation selectors, plus the bullets, stars, arrows and ticks used as decoration.
const EMOJI_RE = new RegExp(String.raw`[\p{Extended_Pictographic}\p{Regional_Indicator}\u{1F3FB}-\u{1F3FF}\u{FE0E}\u{FE0F}\u{200D}\u{20E3}]`, 'gu')
const DECORATION_RE = new RegExp(String.raw`[★☆✦✧✪✫✯✰➤➢►▶◀◆◇■□●○•▪▫✓✔✗✘→←⇒⇨]`, 'gu')
// Built with RegExp so the Unicode flag works whatever the TypeScript target.
const NON_LETTER_RE = new RegExp(String.raw`[^\p{L}]`, 'gu')
const NON_CAPITAL_RE = new RegExp(String.raw`[^\p{Lu}]`, 'gu')
const FIRST_LETTER_RE = new RegExp(String.raw`^(\P{L}*)(\p{L})(.*)$`, 'u')
const NON_WORD_RE = new RegExp(String.raw`[^\p{L}\p{N}]`, 'gu')
const STARTS_LOWER_RE = new RegExp(String.raw`^\p{Ll}`, 'u')

/** Words that are always written one way, whatever case the uploader used. */
const FIXED_WORDS: Record<string, string> = {
    bnb: 'BnB',
    bnbs: 'BnBs',
    airbnb: 'Airbnb',
    ugx: 'UGX',
    usd: 'USD',
    kes: 'KES',
    tzs: 'TZS',
    rwf: 'RWF',
    cbd: 'CBD',
    dstv: 'DStv',
    wifi: 'WiFi',
    ac: 'AC',
    sqm: 'sqm',
}

/** Short words kept lower case inside a title ("House for Rent in Kyanja"). */
const SMALL_WORDS = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'from', 'in', 'into', 'near', 'of', 'off', 'on', 'or', 'per', 'the', 'to', 'with', 'via'])

/**
 * Spellings of East African neighbourhoods that differ only in how they were typed. The key is the lower-case spelling
 * seen in listings, the value the usual one. Only unambiguous variants belong here.
 */
const PLACE_SPELLINGS: Record<string, string> = {
    kla: 'Kampala',
    najeera: 'Najjera',
    kisasi: 'Kisaasi',
    gaba: 'Ggaba',
    kiwaatule: 'Kiwatule',
    kyaliwajala: 'Kyaliwajjala',
    kyaliwajalla: 'Kyaliwajjala',
    bugoloobi: 'Bugolobi',
    munyono: 'Munyonyo',
    nakaseero: 'Nakasero',
    kansaga: 'Kansanga',
    lubaga: 'Lubaga',
    'old kampala': 'Old Kampala',
    'akright city': 'Akright',
}

const COUNTRY_NAMES = new Map(AFRICAN_COUNTRIES.map((c) => [c.name.toLowerCase(), c.name]))
const CITY_NAMES = new Map(AFRICAN_COUNTRIES.flatMap((c) => c.cities.map((city) => [city.name.toLowerCase(), city.name] as const)))

export const TITLE_MIN = 5
export const TITLE_MAX = 120
export const LOCATION_MIN = 3
export const LOCATION_MAX = 160
const MAX_PRICE = 1_000_000_000_000_000 // a quadrillion: above any real price in any African currency
const MAX_ROOMS = 200

/** Removes emoji and decorative symbols, keeping the words around them apart. */
export function stripEmoji(text: string): string {
    return text.replace(EMOJI_RE, ' ').replace(DECORATION_RE, ' ')
}

function collapseSpaces(text: string): string {
    return text
        .replace(/\s+/g, ' ')
        .replace(/\s+([,.;:!?)])/g, '$1')
        .replace(/([(])\s+/g, '$1')
        .replace(/,(?=\S)/g, ', ')
        .trim()
}

function letters(text: string): string {
    return text.replace(NON_LETTER_RE, '')
}

/** True when a run of text is shouted (mostly capitals) or all lower case, the two cases worth re-casing. */
function needsRecase(text: string): boolean {
    const all = letters(text)
    if (all.length < 3) return false
    const upper = letters(text.replace(NON_CAPITAL_RE, '')).length
    const lower = all.length - upper
    return lower === 0 ? all.length >= 4 : upper === 0 || upper / all.length > 0.7
}

function capitalise(word: string): string {
    return word.replace(FIRST_LETTER_RE, (_m, lead: string, first: string, rest: string) => `${lead}${first.toUpperCase()}${rest.toLowerCase()}`)
}

/** One word in a re-cased title: fixed words, room codes ("3BR") and ordinals ("1st") keep their usual form. */
function recaseWord(word: string, isFirst: boolean, small: boolean): string {
    const bare = word.toLowerCase().replace(NON_WORD_RE, '')
    if (FIXED_WORDS[bare]) return word.toLowerCase().replace(bare, FIXED_WORDS[bare])
    if (/^\d+(st|nd|rd|th)$/i.test(bare)) return word.toLowerCase()
    if (/\d/.test(bare)) return word.toUpperCase()
    if (small && !isFirst && SMALL_WORDS.has(bare)) return word.toLowerCase()
    return word.split('-').map(capitalise).join('-')
}

function recase(text: string, small: boolean): string {
    return text
        .split(' ')
        .map((w, i) => recaseWord(w, i === 0, small))
        .join(' ')
}

/** Fixed words ("bnb" → "BnB") in text that is otherwise left as the uploader wrote it. */
function fixWords(text: string): string {
    return text
        .split(' ')
        .map((w) => {
            const bare = w.toLowerCase().replace(NON_WORD_RE, '')
            return FIXED_WORDS[bare] && w.replace(NON_WORD_RE, '') !== FIXED_WORDS[bare] ? w.toLowerCase().replace(bare, FIXED_WORDS[bare]) : w
        })
        .join(' ')
}

/**
 * A listing title as it should be shown: no emoji or decoration, single spaces, no "!!!" or trailing "!",
 * and shouted or all lower case titles put in title case.
 */
export function tidyListingTitle(raw: unknown): string {
    if (typeof raw !== 'string') return ''
    let text = collapseSpaces(stripEmoji(raw))
        .replace(/([!?.,])\1+/g, '$1')
        .replace(/^[\s\-|,.:;~*_]+|[\s\-|,:;~*_!]+$/g, '')
    if (!text) return ''
    text = needsRecase(text) ? recase(text, true) : fixWords(text)
    return text.charAt(0).toUpperCase() + text.slice(1)
}

function tidyPlacePart(part: string): string {
    const lower = part.toLowerCase()
    if (PLACE_SPELLINGS[lower]) return PLACE_SPELLINGS[lower]
    const words = part.split(' ').map((w) => PLACE_SPELLINGS[w.toLowerCase()] ?? w)
    const joined = words.join(' ')
    return needsRecase(joined) || STARTS_LOWER_RE.test(joined) ? recase(joined, false) : fixWords(joined)
}

/** "Kyanja Kampala Uganda" → ["Kyanja", "Kampala", "Uganda"] when the trailing words are a known city or country. */
function splitTrailingPlaces(part: string): string[] {
    const words = part.split(' ')
    const tail: string[] = []
    while (words.length > 1) {
        const last = words[words.length - 1].toLowerCase()
        const lastTwo = words.length > 2 ? `${words[words.length - 2]} ${words[words.length - 1]}`.toLowerCase() : ''
        if (lastTwo && (COUNTRY_NAMES.has(lastTwo) || CITY_NAMES.has(lastTwo))) {
            tail.unshift(words.splice(-2).join(' '))
        } else if (COUNTRY_NAMES.has(last) || CITY_NAMES.has(last)) {
            tail.unshift(words.splice(-1)[0])
        } else {
            break
        }
    }
    return [words.join(' '), ...tail]
}

/**
 * A listing's place as it should be shown: "Area, City, Country" with consistent capitals and spelling, no emoji,
 * and no part repeated ("Kampala, kampala").
 */
export function tidyListingLocation(raw: unknown): string {
    if (typeof raw !== 'string') return ''
    const cleaned = collapseSpaces(stripEmoji(raw).replace(/\s*[;|]\s*/g, ', ').replace(/\s+-\s+/g, ', '))
    const rawParts = cleaned
        .split(',')
        .map((p) => p.replace(/^[\s.\-:]+|[\s.\-:]+$/g, ''))
        .filter(Boolean)
    const parts = (rawParts.length === 1 ? splitTrailingPlaces(rawParts[0]) : rawParts).map(tidyPlacePart)
    const seen = new Set<string>()
    return parts
        .filter((p) => {
            const key = p.toLowerCase()
            if (seen.has(key)) return false
            seen.add(key)
            return true
        })
        .join(', ')
}

/** The parts of a tidy place: the neighbourhood (first part), and the city and country when they are known names. */
export function splitListingLocation(location: string): { area: string; city: string; country: string } {
    const parts = tidyListingLocation(location).split(', ').filter(Boolean)
    const country = parts.find((p) => COUNTRY_NAMES.has(p.toLowerCase())) ?? ''
    const city = parts.find((p) => CITY_NAMES.has(p.toLowerCase())) ?? ''
    const area = parts.filter((p) => p !== country && p !== city).join(', ')
    return { area, city, country }
}

/** A copy of a listing with its title and place tidied for display. Other fields are untouched. */
export function tidyListing<T extends { title?: unknown; location?: unknown }>(listing: T): T {
    if (!listing || typeof listing !== 'object') return listing
    const title = tidyListingTitle(listing.title)
    const location = tidyListingLocation(listing.location)
    return {
        ...listing,
        ...(typeof listing.title === 'string' && title ? { title } : {}),
        ...(typeof listing.location === 'string' && location ? { location } : {}),
    }
}

export interface ListingProblem {
    field: 'title' | 'location' | 'price' | 'currency' | 'bedrooms' | 'bathrooms' | 'squareMeters'
    message: string
}

type ListingInput = Partial<Record<ListingProblem['field'], unknown>>

const isWhole = (n: unknown, min: number, max: number): boolean => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max

/**
 * What is wrong with a new or edited listing, in words an uploader can act on. Only the fields present are checked,
 * so an edit that changes the price alone is not held up by an old title. Run it on tidied text.
 */
export function listingProblems(input: ListingInput, { partial = false }: { partial?: boolean } = {}): ListingProblem[] {
    const problems: ListingProblem[] = []
    const has = (f: keyof ListingInput) => !partial || input[f] !== undefined

    if (has('title')) {
        const title = typeof input.title === 'string' ? input.title : ''
        if (letters(title).length < 3 || title.length < TITLE_MIN) {
            problems.push({ field: 'title', message: `Give the listing a title of at least ${TITLE_MIN} characters, in words, such as "2-bedroom apartment in Kyanja".` })
        } else if (title.length > TITLE_MAX) {
            problems.push({ field: 'title', message: `Keep the title under ${TITLE_MAX} characters. Put the details in the description.` })
        }
    }
    if (has('location')) {
        const location = typeof input.location === 'string' ? input.location : ''
        if (letters(location).length < LOCATION_MIN) {
            problems.push({ field: 'location', message: 'Add where the home is: the neighbourhood and city, such as "Kyanja, Kampala".' })
        } else if (location.length > LOCATION_MAX) {
            problems.push({ field: 'location', message: `Keep the location under ${LOCATION_MAX} characters: neighbourhood, city and country.` })
        }
    }
    if (has('price') && !isWhole(input.price, 1, MAX_PRICE)) {
        problems.push({ field: 'price', message: 'Enter the price as a whole number above zero, without commas or a currency sign.' })
    }
    if (input.currency !== undefined && input.currency !== null && !(typeof input.currency === 'string' && /^[A-Za-z]{3}$/.test(input.currency.trim()))) {
        problems.push({ field: 'currency', message: 'Use a three-letter currency code, such as UGX or USD.' })
    }
    for (const field of ['bedrooms', 'bathrooms'] as const) {
        if (input[field] !== undefined && input[field] !== null && !isWhole(input[field], 0, MAX_ROOMS)) {
            problems.push({ field, message: `Enter the number of ${field} as a whole number from 0 to ${MAX_ROOMS}.` })
        }
    }
    if (input.squareMeters !== undefined && input.squareMeters !== null && !isWhole(input.squareMeters, 0, 10_000_000)) {
        problems.push({ field: 'squareMeters', message: 'Enter the floor area in square metres as a whole number, or 0 if you do not know it.' })
    }
    return problems
}
