import { test } from 'node:test'
import assert from 'node:assert/strict'
import { usdLabel, usdValue } from '../usd-price'
import { getUsdRates, resetUsdRateCache } from '../../server/fx/usd-rates'

const rates = { perUsd: { USD: 1, UGX: 3700, KES: 129 } }

test('converts local prices to a rounded dollar estimate', () => {
    assert.equal(usdValue(1_500_000, 'UGX', rates), 405)
    assert.equal(usdLabel(380_000_000, 'ugx', rates), 'about US$103,000')
    assert.equal(usdLabel(645_000_000, 'UGX', rates), 'about US$174,000')
})

test('shows nothing when a dollar figure would mislead', () => {
    assert.equal(usdLabel(500, 'USD', rates), '')
    assert.equal(usdLabel(1000, 'XYZ', rates), '')
    assert.equal(usdLabel(0, 'UGX', rates), '')
    assert.equal(usdLabel(1000, 'UGX', null), '')
})

function feed(body: unknown, ok = true): typeof fetch {
    return (async () => ({ ok, status: ok ? 200 : 500, json: async () => body })) as unknown as typeof fetch
}

test('reads the exchange-rate feed and keeps only sane rates', async () => {
    resetUsdRateCache()
    const now = Math.floor(Date.now() / 1000)
    const got = await getUsdRates(feed({ result: 'success', time_last_update_unix: now, rates: { USD: 1, UGX: 3700, KES: 129, TZS: 2600, RWF: 1400, EUR: 0.92, BAD: -1 } }))
    assert.equal(got?.perUsd.UGX, 3700)
    assert.equal(got?.perUsd.BAD, undefined)
    assert.equal(got?.source, 'open.er-api.com')
})

test('refuses a reading older than two days', async () => {
    resetUsdRateCache()
    const old = Math.floor(Date.now() / 1000) - 3 * 24 * 3600
    const got = await getUsdRates(feed({ result: 'success', time_last_update_unix: old, rates: { USD: 1, UGX: 3700, KES: 129, TZS: 2600, RWF: 1400, EUR: 0.92 } }))
    // With no rate set by hand in Admin → Payments there is nothing trustworthy left.
    assert.ok(got === null || got.source === 'admin')
})
