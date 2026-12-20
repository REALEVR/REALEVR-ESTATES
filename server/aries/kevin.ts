/**
 * ARIES as Kevin sees it: the same cards Kevin has always returned (KevinCard), with two optional extras (`why`,
 * `match`), and the same {cards, total, used, dropped} shape his relaxing search returns. If ARIES fails for any
 * reason, Kevin's original search runs instead, so a bug here can never take search away from visitors.
 */
import type { Place } from '../../shared/africa'
import { searchListings, toCard, type KevinCard, type SearchQuery } from '../gene/kevin-actions'
import { ariesRecommend } from './index'
import type { AriesListing, AriesResult, RelaxStep } from './types'

export interface KevinRecommendation {
    cards: KevinCard[]
    total: number
    /** The query that produced the cards (looser than asked when `dropped` is set). */
    used: SearchQuery
    /** The last requirement loosened, null when the cards match exactly. */
    dropped: RelaxStep | null
    /** True when every card meets what was asked. */
    exact: boolean
    /** 'aries' normally; 'fallback' when ARIES failed and the original search answered. */
    engine: 'aries' | 'fallback'
}

export function cardsFrom(result: AriesResult): KevinCard[] {
    return result.recommendations.map((r) => ({ ...toCard(r.listing), why: r.explanation, match: r.exact ? 'exact' : 'alternative' }))
}

export function fromAries(result: AriesResult): KevinRecommendation {
    return {
        cards: cardsFrom(result),
        total: result.total,
        used: result.used as SearchQuery,
        dropped: result.exact ? null : result.relaxed,
        exact: result.exact,
        engine: 'aries',
    }
}

export interface KevinSearchOptions {
    limit?: number
    near?: Place | null
    /** Offer labelled alternatives when nothing matches exactly (default true). */
    relax?: boolean
    /** Rows already loaded for this request. */
    listings?: AriesListing[]
    /** What to run if ARIES throws. Defaults to Kevin's original exact search. */
    fallback?: () => Promise<{ cards: KevinCard[]; total: number; used?: SearchQuery; dropped?: string | null }>
}

/** Kevin's search, through ARIES, with the original search as the safety net. */
export async function kevinRecommend(query: SearchQuery, options: KevinSearchOptions = {}): Promise<KevinRecommendation> {
    const limit = options.limit ?? 3
    try {
        const result = await ariesRecommend(query, { limit, near: options.near, relax: options.relax, listings: options.listings })
        return fromAries(result)
    } catch (err) {
        console.error('[aries] recommendation failed, using the original Kevin search:', err)
        const fallback = options.fallback ?? (() => searchListings(query, limit, options.near))
        const found: { cards: KevinCard[]; total: number; used?: SearchQuery; dropped?: string | null } = await fallback()
        const dropped = (found.dropped ?? null) as RelaxStep | null
        return { cards: found.cards, total: found.total, used: found.used ?? query, dropped, exact: !dropped && found.total > 0, engine: 'fallback' }
    }
}
