/**
 * "about US$400" beside a local price, from per-dollar rates (server/fx/usd-rates.ts). Pure, so the server and the
 * page give the same answer. Gives nothing whenever a dollar figure would be misleading.
 */
export interface UsdRatesLike {
    perUsd: Record<string, number>
}

/** The dollar value of a price, rounded so it reads as an estimate, or null when it cannot be worked out. */
export function usdValue(price: unknown, currency: unknown, rates: UsdRatesLike | null | undefined): number | null {
    if (!rates || typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null
    const code = typeof currency === 'string' && currency.trim() ? currency.trim().toUpperCase() : 'UGX'
    if (code === 'USD') return null // already in dollars: nothing to add
    const per = rates.perUsd[code]
    if (!per || !Number.isFinite(per) || per <= 0) return null
    const usd = price / per
    const step = usd >= 100_000 ? 1000 : usd >= 1000 ? 10 : 1
    return Math.max(1, Math.round(usd / step) * step)
}

/** "about US$400", or '' when the price is already in dollars or no rate is known. */
export function usdLabel(price: unknown, currency: unknown, rates: UsdRatesLike | null | undefined): string {
    const usd = usdValue(price, currency, rates)
    return usd == null ? '' : `about US$${usd.toLocaleString('en-US')}`
}
