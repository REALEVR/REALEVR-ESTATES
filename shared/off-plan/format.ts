import type { OffPlanProject } from './types'

type Currency = NonNullable<OffPlanProject['priceFrom']>['currency']

export function offPlanMoney(amount: number, currency: Currency): string {
    if (currency === 'USD') return `US$${amount.toLocaleString('en-GB')}`
    const symbol = currency === 'KES' ? 'KSh' : 'USh'
    const text = amount >= 1e9 ? `${+(amount / 1e9).toFixed(2)}B` : `${+(amount / 1e6).toFixed(2)}M`
    return `${symbol} ${text}`
}

export const bedsName = (n: number) => (n === 0 ? 'Studio' : n === 1 ? '1 bedroom' : `${n} bedrooms`)
