/**
 * Hand-written words for the area guides (/areas/uganda/kyanja), keyed by "<country slug>/<area slug>".
 *
 * EVERYTHING HERE IS FOR A PERSON TO WRITE. Every number on a guide page (homes, prices, bedrooms, amenities, map
 * pins) is counted from the listings themselves; these words are the only part that is not, so only add what you
 * know to be true. An area with no entry, or an entry with only empty strings, shows no editorial section at all:
 * nothing placeholder-like ever reaches a visitor.
 *
 * Template, filled with placeholders to replace:
 *
 *   'uganda/kyanja': {
 *       intro: '[PLACEHOLDER: two or three sentences on what Kyanja is like to live in]',
 *       goodFor: ['[PLACEHOLDER: e.g. families]', '[PLACEHOLDER]'],
 *       gettingAround: '[PLACEHOLDER: main roads, taxi/boda stages, typical commute to the city centre]',
 *       nearby: ['[PLACEHOLDER: schools, hospitals, markets, malls you have checked]'],
 *       updated: '[PLACEHOLDER: YYYY-MM-DD you last checked this]',
 *   },
 */
export interface AreaEditorial {
    intro?: string
    goodFor?: string[]
    gettingAround?: string
    nearby?: string[]
    /** ISO date the words were last checked by a person. */
    updated?: string
}

const IS_PLACEHOLDER = /\[PLACEHOLDER/i

export const AREA_EDITORIAL: Record<string, AreaEditorial> = {
    // 'uganda/kyanja': { ... }  <- see the template above
    // 'uganda/nakasero': { ... }
}

/** The written words for one area, with anything still marked [PLACEHOLDER] or empty left out. */
export function areaEditorial(countrySlug: string, areaSlug: string): AreaEditorial | null {
    const raw = AREA_EDITORIAL[`${countrySlug}/${areaSlug}`]
    if (!raw) return null
    const ok = (s: string | undefined) => (s && s.trim() && !IS_PLACEHOLDER.test(s) ? s.trim() : undefined)
    const list = (xs: string[] | undefined) => (xs ?? []).map(ok).filter((x): x is string => !!x)
    const clean: AreaEditorial = {
        intro: ok(raw.intro),
        goodFor: list(raw.goodFor),
        gettingAround: ok(raw.gettingAround),
        nearby: list(raw.nearby),
        updated: ok(raw.updated),
    }
    const hasWords = !!(clean.intro || clean.gettingAround || clean.goodFor?.length || clean.nearby?.length)
    return hasWords ? clean : null
}
