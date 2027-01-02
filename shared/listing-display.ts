/**
 * Display-time tidying for listing text that agents type in by hand.
 *
 * Nothing here changes what is stored: it only decides how a value is shown, so a
 * slip such as "KUNGU ROAD -" or a floor size of 3 m² does not reach visitors or
 * search engines while the listing itself waits to be corrected.
 */
import { tidyListingLocation, tidyListingTitle } from './listing-text'

// No home with a bedroom is smaller than this. Sizes below it (3, 4, 5, 9, 13 m²
// were seen live) are typing slips, so they are hidden rather than shown as fact.
export const MIN_PLAUSIBLE_SQUARE_METERS = 15

/** The floor size to show, or null when it is missing or not believable. */
export function displaySquareMeters(squareMeters: number | null | undefined): number | null {
    const n = Number(squareMeters)
    if (!Number.isFinite(n) || n < MIN_PLAUSIBLE_SQUARE_METERS) return null
    return Math.round(n)
}

// Wrapping quotes, and dashes, pipes, commas or dots left dangling at either end.
const EDGE_JUNK = /^[\s"'“”‘’|,.\-–—]+|[\s"'“”‘’|,.\-–—]+$/g

function trimEdges(text: string): string {
    return text.replace(EDGE_JUNK, '').replace(/\s+/g, ' ').trim()
}

/** A listing title without stray wrapping quotes or a dangling "|" / "-" at the end. */
export function displayTitle(title: string | null | undefined): string {
    const raw = (title ?? '').trim()
    const cleaned = trimEdges(raw)
    return cleaned || raw
}

/**
 * A place name the way people write it: "KUNGU ROAD -" becomes "Kungu Road" and
 * "kyanja- komaboga" becomes "Kyanja - Komaboga". Text already in mixed case is left as typed,
 * apart from dangling punctuation, so a deliberate spelling is never changed.
 */
export function displayLocation(location: string | null | undefined): string {
    const raw = (location ?? '').trim()
    let text = trimEdges(raw)
    if (!text) return raw
    const letters = text.replace(/[^A-Za-z]/g, '')
    const oneCase = letters === letters.toUpperCase() || letters === letters.toLowerCase()
    if (oneCase) {
        text = text
            .toLowerCase()
            .replace(/(^|[\s\-–—,/(])([a-z])/g, (_m, sep: string, ch: string) => sep + ch.toUpperCase())
    }
    // "kyanja- komaboga" and "KISASI - KYANJA , NEAR" read better with even spacing.
    return text
        .replace(/\s*([-–—])\s*/g, ' $1 ')
        .replace(/\s+,/g, ',')
        .replace(/\s+/g, ' ')
        .trim()
}

/** A title as visitors should see it: tidied (case, emoji, stray punctuation), then trimmed for display. */
export function displayListingTitle(title: unknown): string {
    const raw = typeof title === 'string' ? title : ''
    return displayTitle(tidyListingTitle(raw) || raw)
}

/** A place as visitors should see it: "KIWATULE" becomes "Kiwatule", "kyanja- komaboga" becomes "Kyanja - Komaboga". */
export function displayListingLocation(location: unknown): string {
    const raw = typeof location === 'string' ? location : ''
    return displayLocation(tidyListingLocation(raw) || raw)
}
