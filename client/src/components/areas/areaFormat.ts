import type { PriceRange } from '@shared/areas'

export const CATEGORY_NAMES: Record<string, string> = {
    rental_units: 'For rent',
    furnished_houses: 'BnB stays',
    for_sale: 'For sale',
    bank_sales: 'Bank sales',
}

/** What a price is per, so a rent is never read as a sale price. */
const PER: Record<string, string> = {
    rental_units: ' / month',
    furnished_houses: ' / night',
}

export const categoryName = (c: string): string => CATEGORY_NAMES[c] ?? c.replace(/_/g, ' ')

export function money(n: number, currency: string): string {
    return `${currency} ${n.toLocaleString('en-US')}`
}

/** "UGX 1,200,000 – 3,000,000 / month (typical 2,000,000)", or one price when there is only one listing. */
export function describeRange(r: PriceRange): string {
    const per = PER[r.category] ?? ''
    if (r.count === 1 || r.min === r.max) return `${money(r.min, r.currency)}${per}`
    return `${money(r.min, r.currency)} – ${r.max.toLocaleString('en-US')}${per}, middle ${r.median.toLocaleString('en-US')}`
}
