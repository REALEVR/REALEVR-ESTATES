/**
 * Pages that exist for everyone but are too empty to ask search engines to index: a partner-programme page
 * for a country where nothing is happening yet, and the bank-sales list while it has no auctions. They stay
 * reachable (people can still apply or look), but they are left out of the sitemap and sent with
 * "noindex, follow", so a couple of hundred near-identical pages do not drag down how the site ranks.
 */

export const NOINDEX_HEADER_VALUE = 'noindex, follow'

const PARTNER_COUNTRY_PATH = /^\/become-a-partner\/([^/]+)\/?$/

/** The country part of /become-a-partner/<country>, or null for any other path. */
export function partnerCountryParam(path: string): string | null {
    const m = PARTNER_COUNTRY_PATH.exec(path)
    return m ? decodeURIComponent(m[1]).toLowerCase() : null
}

/**
 * A partner country page has real content when the country has a public partner, or homes listed on the site
 * (the page then links to them and the partner offer is relevant there).
 */
export function partnerCountryHasContent(code: string, partnerCountries: ReadonlySet<string>, countriesWithHomes: ReadonlySet<string>): boolean {
    return partnerCountries.has(code) || countriesWithHomes.has(code)
}

/** Is there at least one bank sale people can see? */
export function hasLiveBankSales(listings: ReadonlyArray<{ category?: string | null; isAvailable?: boolean | null }>): boolean {
    return listings.some((p) => p.category === 'bank_sales' && p.isAvailable !== false)
}
