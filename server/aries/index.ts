/**
 * ARIES entry point for the server: loads the listings once per request (from the existing storage layer, which is
 * DynamoDB in production) and runs the pure engine. See docs/ARIES.md.
 */
import { storage } from '../storage'
import { recommend } from './engine'
import type { AriesListing, AriesOptions, AriesQuery, AriesResult } from './types'

export { recommend, RELAX_STEPS, cleanQuery } from './engine'
export { explainListing, formatMoney, asSentence } from './explain'
export { meetsRequirements, checkRequirements, isAvailable } from './match'
export { rankListings, scoreListing, WEIGHTS } from './rank'
export type { AriesListing, AriesOptions, AriesQuery, AriesRecommendation, AriesResult, RelaxStep } from './types'

export interface AriesRunOptions extends AriesOptions {
    /** Listing rows already loaded for this request; when absent ARIES reads them from storage once. */
    listings?: AriesListing[]
}

export async function ariesRecommend(query: AriesQuery, options: AriesRunOptions = {}): Promise<AriesResult> {
    const listings = options.listings ?? ((await storage.getAllProperties()) as unknown as AriesListing[])
    return recommend(listings, query, options)
}
