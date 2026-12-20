/**
 * The recommendation run: exact matches first; when there are none, loosen one requirement at a time (cumulatively,
 * in the same order Kevin's search has always used, with amenities first) and label what comes back as alternatives.
 * Pure: takes the listing rows, so one request loads the collection once however many steps it tries.
 */
import { explainListing } from './explain'
import { isAvailable, meetsRequirements } from './match'
import { rankListings } from './rank'
import type { AriesListing, AriesOptions, AriesQuery, AriesRecommendation, AriesResult, RelaxStep } from './types'

export const DEFAULT_LIMIT = 3
/** How far an alternative may go past a stated budget: 30% above a maximum, 30% below a minimum. */
export const BUDGET_STRETCH = 0.3

/**
 * Change the area before the kind of home: someone who wants a 2-bedroom apartment is better served by one in the
 * next suburb than by a house in the one they named. Amenities go first because they are the softest ask.
 */
export const RELAX_STEPS: Array<[RelaxStep, (q: AriesQuery) => AriesQuery]> = [
    ['amenities', (q) => ({ ...q, amenities: undefined })],
    [
        'budget',
        (q) => ({
            ...q,
            maxPrice: q.maxPrice ? Math.round(q.maxPrice * (1 + BUDGET_STRETCH)) : undefined,
            minPrice: q.minPrice ? Math.round(q.minPrice * (1 - BUDGET_STRETCH)) : undefined,
        }),
    ],
    ['area', (q) => ({ ...q, location: undefined })],
    ['type', (q) => ({ ...q, propertyType: undefined })],
    ['bedrooms', (q) => ({ ...q, bedrooms: q.bedrooms && q.bedrooms > 1 ? q.bedrooms - 1 : undefined })],
    ['category', (q) => ({ ...q, category: undefined })],
]

/** Drop empty fields so two queries that ask the same thing compare equal. */
export function cleanQuery(q: AriesQuery): AriesQuery {
    const out: AriesQuery = {}
    for (const [key, value] of Object.entries(q) as Array<[keyof AriesQuery, unknown]>) {
        if (value === undefined || value === null || value === '' || value === false) continue
        if (Array.isArray(value) && !value.length) continue
        ;(out as Record<string, unknown>)[key] = value
    }
    return out
}

const same = (a: AriesQuery, b: AriesQuery) => JSON.stringify(cleanQuery(a)) === JSON.stringify(cleanQuery(b))

function build(matches: AriesListing[], original: AriesQuery, options: AriesOptions, exact: boolean): AriesRecommendation[] {
    return rankListings(matches, original, options.near)
        .slice(0, options.limit ?? DEFAULT_LIMIT)
        .map(({ listing, score }) => {
            const why = explainListing(listing, original)
            return { listing, score, exact: exact && !why.differences.length, ...why }
        })
}

export function recommend(listings: AriesListing[], query: AriesQuery, options: AriesOptions = {}): AriesResult {
    const original = cleanQuery(query)
    const pool = listings.filter(isAvailable)
    const exactMatches = pool.filter((p) => meetsRequirements(p, original))
    if (exactMatches.length || options.relax === false) {
        return {
            query: original,
            used: original,
            exact: exactMatches.length > 0,
            relaxed: null,
            relaxedSteps: [],
            total: exactMatches.length,
            recommendations: build(exactMatches, original, options, true),
        }
    }
    let current = original
    const steps: RelaxStep[] = []
    for (const [name, loosen] of RELAX_STEPS) {
        const next = cleanQuery(loosen(current))
        if (same(next, current)) continue
        current = next
        steps.push(name)
        const matches = pool.filter((p) => meetsRequirements(p, current))
        if (matches.length) {
            return {
                query: original,
                used: current,
                exact: false,
                relaxed: name,
                relaxedSteps: steps,
                total: matches.length,
                // Ranked and explained against what they originally asked for, so the closest alternative comes first.
                recommendations: build(matches, original, options, false),
            }
        }
    }
    return { query: original, used: current, exact: false, relaxed: null, relaxedSteps: steps, total: 0, recommendations: [] }
}
