import type { Request } from 'express'
import { inferListingCountry, placeFromCookieHeader, rankByPlace } from '../shared/africa'
import { tidyListing } from '../shared/listing-text'

/**
 * Listings as a visitor should see them: each carries its country, and they come
 * nearest-first by the place the browser told us about (the realevr_place cookie,
 * set from the visitor's time zone, a place they chose, or a location they shared):
 * their city first, then the rest of their country, then everywhere else, with the
 * original order (newest, most viewed, paid priority) kept inside each group. With no
 * cookie the order is unchanged. Titles and places are tidied for display (shared/listing-text.ts); stored records are
 * left as they are.
 */
export function presentListings<T extends Record<string, any>>(req: Pick<Request, 'headers'>, list: T[]): Array<T & { country: string }> {
    const withCountry = list.map((p) => ({ ...tidyListing(p), country: inferListingCountry(p) }))
    return rankByPlace(withCountry, placeFromCookieHeader(req.headers.cookie))
}

type ListingReader = {
    getProperty(id: number): Promise<any>
    getAllProperties(): Promise<any[]>
}

/**
 * The same storage, but every listing it reads comes back with a tidy title and place. For read-only pages such as
 * the crawler pages and the AI discovery API, so search engines and assistants see what visitors see.
 */
export function withTidyListings<S extends ListingReader>(storage: S): S {
    return new Proxy(storage, {
        get(target, prop, receiver) {
            if (prop === 'getProperty') {
                return async (id: number) => {
                    const p = await target.getProperty(id)
                    return p ? tidyListing(p) : p
                }
            }
            if (prop === 'getAllProperties') {
                return async () => (await target.getAllProperties()).map(tidyListing)
            }
            const value = Reflect.get(target, prop, receiver)
            return typeof value === 'function' ? value.bind(target) : value
        },
    })
}
