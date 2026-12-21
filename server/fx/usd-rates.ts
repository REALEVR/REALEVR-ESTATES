/**
 * US dollar prices beside local ones ("UGX 1,500,000 · about US$400").
 *
 * Source: open.er-api.com, the free daily feed the Bitcoin button already uses (server/gene/crypto-rates.ts), read on
 * its own here so a coin-price outage never hides dollar prices. When the feed is down, Uganda shillings fall back to
 * the rate set by hand in Admin → Payments. A reading older than two days is not shown at all: the page then shows the
 * local price alone rather than a dollar figure that may be wrong.
 */
import type { Express, Request, Response } from 'express'
import { getPaymentSettings } from '../gene/payment-settings'

type Fetch = typeof fetch

export interface UsdRates {
    /** Units of each currency per one US dollar. */
    perUsd: Record<string, number>
    asOf: string
    source: 'open.er-api.com' | 'admin'
}

const FEED_URL = 'https://open.er-api.com/v6/latest/USD'
const FRESH_MS = 6 * 3_600_000 // the feed itself updates once a day
const MAX_AGE_MS = 48 * 3_600_000
const TIMEOUT_MS = 4_500
const MIN_RATE = 0.0000001
const MAX_RATE = 10_000_000
const MIN_CURRENCIES = 5

interface Reading {
    perUsd: Record<string, number>
    at: number
}

let cache: Reading | null = null
let inflight: Promise<Reading | null> | null = null

export function resetUsdRateCache(): void {
    cache = null
    inflight = null
}

async function readFeed(f: Fetch): Promise<Reading | null> {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
    try {
        const res = await f(FEED_URL, { signal: ctl.signal, headers: { Accept: 'application/json' } })
        if (!res.ok) throw new Error(`exchange-rate feed answered ${res.status}`)
        const body = (await res.json()) as { result?: string; rates?: Record<string, unknown>; time_last_update_unix?: number }
        if (body?.result && body.result !== 'success') throw new Error(`exchange-rate feed said ${body.result}`)
        const perUsd: Record<string, number> = { USD: 1 }
        for (const [code, value] of Object.entries(body?.rates ?? {})) {
            const n = typeof value === 'number' ? value : Number(value)
            if (Number.isFinite(n) && n >= MIN_RATE && n <= MAX_RATE) perUsd[code.toUpperCase()] = n
        }
        if (Object.keys(perUsd).length <= MIN_CURRENCIES) throw new Error('exchange-rate feed returned too few rates')
        const published = Number(body?.time_last_update_unix) * 1000
        return { perUsd, at: Number.isFinite(published) && published > 0 ? Math.min(published, Date.now()) : Date.now() }
    } finally {
        clearTimeout(timer)
    }
}

function manualRates(): UsdRates | null {
    const ugx = getPaymentSettings().ugxPerUsd
    return ugx > 0 ? { perUsd: { USD: 1, UGX: ugx }, asOf: new Date().toISOString(), source: 'admin' } : null
}

function refresh(f: Fetch): Promise<Reading | null> {
    if (!inflight) {
        inflight = readFeed(f)
            .then((reading) => {
                if (reading) cache = reading
                return reading
            })
            .catch((err: unknown) => {
                console.warn('[fx] exchange-rate feed failed:', err instanceof Error ? err.message : err)
                return null
            })
            .finally(() => {
                inflight = null
            })
    }
    return inflight
}

/** The latest dollar rates, or null when there is nothing trustworthy to show. */
export async function getUsdRates(f: Fetch = fetch): Promise<UsdRates | null> {
    if (!cache || Date.now() - cache.at > FRESH_MS) await refresh(f)
    if (cache && Date.now() - cache.at <= MAX_AGE_MS) {
        return { perUsd: cache.perUsd, asOf: new Date(cache.at).toISOString(), source: 'open.er-api.com' }
    }
    return manualRates()
}

/** GET /api/fx/usd: units of each currency per US dollar, or 204 when no rate can be trusted. */
export function registerUsdRateRoutes(app: Express): void {
    app.get('/api/fx/usd', async (_req: Request, res: Response) => {
        try {
            const rates = await getUsdRates()
            if (!rates) return res.status(204).end()
            res.set('Cache-Control', 'public, max-age=3600').json(rates)
        } catch (err) {
            console.error('[fx] /api/fx/usd failed:', err)
            res.status(500).json({ message: 'Could not load exchange rates.' })
        }
    })
}
