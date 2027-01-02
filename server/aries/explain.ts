/**
 * Why a listing was recommended, in words built only from its own fields. If the listing does not record something
 * (bathrooms, amenities, a price), the explanation does not mention it.
 */
import { checkRequirements, currencyOf, queryCurrency } from './match'
import type { AriesListing, AriesQuery } from './types'
import { displayListingLocation } from '../../shared/listing-display'

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const count = (n: number) => NUMBER_WORDS[n] ?? String(n)
export const formatMoney = (n: number, currency: string) => `${currency} ${Math.round(n).toLocaleString('en-US')}`

const CATEGORY_NAMES: Record<string, string> = {
    rental_units: 'a rental',
    for_sale: 'for sale',
    furnished_houses: 'a furnished BnB stay',
    bank_sales: 'a bank sale',
}

/** "Kyanja, Kampala" -> the part of the listing's location the visitor named, or the whole location. */
function placeName(p: AriesListing, q: AriesQuery): string {
    const location = displayListingLocation(p.location)
    const wanted = (q.location ?? '').trim()
    if (!wanted) return location
    const part = location.split(',').map((x) => x.trim()).find((x) => x.toLowerCase().includes(wanted.toLowerCase()))
    return part || location || wanted
}

function joinPhrases(parts: string[]): string {
    if (parts.length <= 1) return parts[0] ?? ''
    return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/**
 * Every explanation starts with a verb ("Matches...", "Is...", "Lists...", "Has..."), so it works on a card as it
 * stands and Kevin can say it as "It matches..." (see asSentence).
 */
export function explainListing(p: AriesListing, q: AriesQuery): { reasons: string[]; differences: string[]; explanation: string } {
    const c = checkRequirements(p, q)
    const reasons: string[] = []
    const differences: string[] = []
    const beds = Number(p.bedrooms) || 0
    const price = Number(p.price) || 0
    const cur = currencyOf(p)

    if (c.bedrooms === 'exact') reasons.push(`matches your ${count(q.bedrooms!)}-bedroom requirement`)
    else if (c.bedrooms === 'more') reasons.push(`has ${count(beds)} bedrooms (you asked for at least ${count(q.bedrooms!)})`)
    else if (c.bedrooms === 'fewer') differences.push(`has ${count(beds)} bedroom${beds === 1 ? '' : 's'}, fewer than the ${count(q.bedrooms!)} you asked for`)

    if (c.propertyType === 'field' || c.propertyType === 'title') reasons.push(`is ${/^[aeiou]/i.test(q.propertyType!) ? 'an' : 'a'} ${q.propertyType}`)
    else if (c.propertyType === 'no') differences.push(`is ${p.propertyType ? `listed as ${String(p.propertyType).toLowerCase()}` : 'a different type'}, not ${q.propertyType}`)

    if (c.category === false) differences.push(`is ${CATEGORY_NAMES[p.category] ?? 'in another category'}, not ${CATEGORY_NAMES[q.category!] ?? q.category}`)

    if (c.amenities.matched.length) reasons.push(`lists ${joinPhrases(c.amenities.matched)}`)
    if (c.amenities.missing.length) differences.push(`does not list ${joinPhrases(c.amenities.missing)}`)

    if (c.bathrooms) reasons.push(`has ${count(Number(p.bathrooms))} bathroom${Number(p.bathrooms) === 1 ? '' : 's'}`)
    else if (c.bathrooms === false) differences.push(`has fewer bathrooms than you asked for`)

    const qc = queryCurrency(q)
    if (c.budget === 'within') {
        if (q.maxPrice && q.minPrice) reasons.push(`is ${formatMoney(price, cur)}, within your ${formatMoney(q.minPrice, qc)} to ${formatMoney(q.maxPrice, qc)} range`)
        else if (q.maxPrice) reasons.push(`is within your ${formatMoney(q.maxPrice, qc)} budget`)
        else reasons.push(`is ${formatMoney(price, cur)}, above your ${formatMoney(q.minPrice!, qc)} minimum`)
    } else if (c.budget === 'above') differences.push(`is ${formatMoney(price, cur)}, above your ${formatMoney(q.maxPrice!, qc)} budget`)
    else if (c.budget === 'below') differences.push(`is ${formatMoney(price, cur)}, below your ${formatMoney(q.minPrice!, qc)} minimum`)
    else if (c.budget === 'other-currency') differences.push(`is priced in ${cur}, so it cannot be compared with your ${qc} budget`)
    else if (c.budget === 'no-price') differences.push('has no listed price')

    let where = ''
    if (c.location === 'field' || c.location === 'title') where = ` in ${placeName(p, q)}`
    else if (c.location === 'no') differences.push(`is in ${displayListingLocation(p.location) || 'another area'}, not ${q.location}`)

    if (!reasons.length && !where && p.isFeatured) reasons.push('is a featured listing')

    const sentence = (parts: string[]) => parts.length ? joinPhrases(parts) : ''
    const good = sentence(reasons)
    let explanation: string
    if (!differences.length) {
        explanation = good ? `${good}${where}.` : where ? `is${where}.` : 'is available now.'
    } else {
        const lead = good ? `${good}${where}, but it ` : where ? `is${where}, but it ` : ''
        explanation = `${lead}${sentence(differences)}.`
    }
    explanation = explanation.charAt(0).toUpperCase() + explanation.slice(1)
    return { reasons, differences, explanation }
}

/** "Matches your..." -> "It matches your...", for Kevin to say out loud. */
export function asSentence(explanation: string): string {
    return explanation ? `It ${explanation.charAt(0).toLowerCase()}${explanation.slice(1)}` : ''
}
