import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alertEmail, alertsConfirmation, planAlerts, queryForLead, runKevinAlertsWith, stopsAlerts, wantsAlerts, withAlerts, type AlertDeps } from '../kevin-alerts'
import { mergeLead, type KevinLead } from '../kevin-leads'
import { L } from '../../aries/__tests__/fixtures'

const lead = (over: Partial<KevinLead> = {}): KevinLead => ({
    id: 'kevin-lead:s1',
    sessionId: 's1',
    consentNotice: 'kevin-intake-v1',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    location: 'Kyanja',
    category: 'rental_units',
    bedrooms: 2,
    maxBudget: 2_000_000,
    email: 'visitor@example.com',
    ...over,
})

test('alert requests are understood, and stopping wins', () => {
    for (const m of ['Alert me when one comes up', 'please let me know when something is listed in Kyanja', 'Can you email me new listings?', 'notify me']) assert.ok(wantsAlerts(m), m)
    for (const m of ['Show me rentals in Kyanja', 'Tell me about Kololo', 'let me know the price']) assert.ok(!wantsAlerts(m), m)
    for (const m of ['stop the alerts', 'Unsubscribe', 'no more emails please']) {
        assert.ok(stopsAlerts(m), m)
        assert.ok(!wantsAlerts(m), m)
    }
})

test('alerts are switched on only by the visitor, with a random stop token', () => {
    const on = mergeLead(lead(), { alerts: true })
    assert.equal(on.alerts?.on, true)
    assert.match(on.alerts!.token, /^[a-f0-9]{32}$/)
    const off = mergeLead(on, { alerts: false })
    assert.equal(off.alerts?.on, false)
    assert.equal(off.alerts?.token, on.alerts!.token)
    assert.equal(mergeLead(lead(), { location: 'Ntinda' }).alerts, undefined)
})

test('a vague lead is not alerted (it would match everything)', () => {
    assert.equal(queryForLead({}), null)
    assert.deepEqual(queryForLead({ location: 'Kyanja', maxBudget: 1_000_000 }), { location: 'Kyanja', maxPrice: 1_000_000, currency: 'UGX' })
    assert.equal(queryForLead({ category: 'for_sale', maxBudget: 500, country: 'KE' })?.currency, 'KES')
})

test('only exact matches that were not sent before', () => {
    const subscribed = withAlerts(lead(), true)
    const listings = [
        L({ id: 20, location: 'Kyanja, Kampala', price: 1_900_000 }),
        L({ id: 21, location: 'Kyanja, Kampala', price: 2_500_000 }), // over budget
        L({ id: 22, location: 'Ntinda, Kampala', price: 1_000_000 }), // wrong area
        L({ id: 23, location: 'Kyanja, Kampala', price: 900, currency: 'USD' }), // other currency
        L({ id: 24, location: 'Kyanja, Kampala', price: 1_500_000, isAvailable: false }),
    ]
    const plans = planAlerts([subscribed, lead(), withAlerts(lead({ sessionId: 's2', location: undefined, category: undefined }), true)], listings)
    assert.equal(plans.length, 1)
    assert.deepEqual(plans[0].listings.map((p) => p.id), [20])
    const already = { ...subscribed, alerts: { ...subscribed.alerts!, sent: [20] } }
    assert.equal(planAlerts([already], listings).length, 0)
})

test('the email has the listing, a data-backed reason and a stop link', () => {
    const subscribed = withAlerts(lead({ name: 'Amina Nakato' }), true)
    const m = alertEmail({ lead: subscribed, listings: [L({ id: 20, title: 'Kyanja <Flat>', location: 'Kyanja, Kampala', price: 1_900_000 })] }, 'https://example.test')
    assert.match(m.html, /Hello Amina/)
    assert.match(m.html, /Kyanja &lt;Flat&gt;/)
    assert.match(m.html, /https:\/\/example\.test\/property\/20/)
    assert.match(m.text, /within your UGX 2,000,000 budget/)
    assert.ok(m.html.includes(`/api/kevin/alerts/stop?token=${subscribed.alerts!.token}`))
})

test('confirmation says where alerts go, or asks for an address', () => {
    assert.match(alertsConfirmation(withAlerts(lead(), true), false), /email visitor@example\.com/)
    assert.match(alertsConfirmation(withAlerts(lead({ email: undefined }), true), false), /What email address/)
    assert.match(alertsConfirmation(withAlerts(lead({ email: undefined }), true), true), /send you a notification/)
    assert.match(alertsConfirmation(withAlerts(lead(), false), false), /switched off/)
})

function deps(over: Partial<AlertDeps> & { state?: { lastSeenId: number } | null; leadsList?: KevinLead[] }) {
    let state = over.state === undefined ? { lastSeenId: 10 } : over.state
    const sent: string[] = []
    const saved: KevinLead[] = []
    const d: AlertDeps = {
        listings: async () => [L({ id: 9, location: 'Kyanja' }), L({ id: 11, location: 'Kyanja, Kampala', price: 1_800_000 })],
        leads: async () => over.leadsList ?? [withAlerts(lead(), true)],
        saveLead: async (l) => void saved.push(l),
        sendEmail: async (to) => (sent.push(to), true),
        sendPush: async () => 0,
        readState: () => state,
        writeState: (s) => void (state = s),
        base: 'https://example.test',
        ...over,
    }
    return { d, sent, saved, state: () => state }
}

test('first run only records where to start: existing listings are never sent', async () => {
    const t = deps({ state: null })
    const r = await runKevinAlertsWith(t.d)
    assert.equal(r.started, true)
    assert.deepEqual(t.sent, [])
    assert.deepEqual(t.state(), { lastSeenId: 11 })
})

test('a new matching listing is emailed once and remembered', async () => {
    const t = deps({})
    const r = await runKevinAlertsWith(t.d)
    assert.equal(r.alerted, 1)
    assert.deepEqual(t.sent, ['visitor@example.com'])
    assert.deepEqual(t.saved[0].alerts?.sent, [11])
    assert.deepEqual(t.state(), { lastSeenId: 11 })
    const again = await runKevinAlertsWith(t.d)
    assert.equal(again.newListings, 0)
})

test('a failed send is not marked as sent', async () => {
    const t = deps({ sendEmail: async () => false })
    const r = await runKevinAlertsWith(t.d)
    assert.equal(r.failed, 1)
    assert.equal(t.saved.length, 0)
})
