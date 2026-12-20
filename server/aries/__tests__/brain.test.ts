/**
 * Kevin's deterministic flow (no AI provider) end to end through ARIES, with storage swapped for synthetic listings
 * in memory. Nothing here reaches DynamoDB: getAllProperties is replaced before anything calls it.
 */
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { storage } from '../../storage'
import { LISTINGS } from './fixtures'

let reads = 0
before(() => {
    ;(storage as any).getAllProperties = async () => {
        reads++
        return LISTINGS
    }
})

async function ask(message: string, shown: { id: number; title: string }[] = []) {
    const { converse } = await import('../../gene/kevin-brain')
    return converse({ message, lead: null, account: null, intaking: false, shown, turn: 1 })
}

test('two-bedroom apartment in Kyanja under UGX 2 million: exact, explained, within budget', async () => {
    const r = await ask('Find a two-bedroom apartment in Kyanja under UGX 2 million.')
    assert.equal(r.action?.type, 'results')
    assert.ok(r.results.length >= 1 && r.results.length <= 3)
    for (const c of r.results) {
        assert.equal(c.match, 'exact')
        assert.ok(c.price <= 2_000_000 && c.price > 0 && c.currency === 'UGX')
        assert.ok(c.bedrooms >= 2)
        assert.match(c.location, /Kyanja/)
    }
    assert.match(r.results[0].why ?? '', /two-bedroom requirement.*UGX 2,000,000 budget in Kyanja/)
    assert.match(r.reply, /I found/)
})

test('furnished BnBs in Kampala', async () => {
    const r = await ask('Show me furnished BnBs in Kampala.')
    assert.ok(r.results.length > 0)
    assert.ok(r.results.every((c) => c.category === 'furnished_houses' && c.match === 'exact'))
})

test('houses for sale in Nakasero', async () => {
    const r = await ask('Find houses for sale in Nakasero.')
    assert.deepEqual(r.results.map((c) => c.id), [5])
})

test('rentals with parking only shows listings whose amenities list parking', async () => {
    const r = await ask('Show me rentals with parking.')
    assert.deepEqual(r.results.map((c) => c.id).sort(), [1, 4])
    assert.ok(r.results.every((c) => /parking/i.test(c.why ?? '')))
    if (r.action?.type === 'results') assert.deepEqual(r.action.query.amenities, ['parking'])
})

test('open the second property uses what is on screen', async () => {
    const r = await ask('Open the second property.', [{ id: 1, title: 'A' }, { id: 4, title: 'B' }])
    assert.deepEqual(r.action, { type: 'open', propertyId: 4 })
})

test('an area with no listings gives labelled alternatives, never exact', async () => {
    const r = await ask('Find a rental in Gulu.')
    assert.ok(r.results.length > 0)
    assert.ok(r.results.every((c) => c.match === 'alternative'))
    assert.match(r.reply, /do not have anything in Gulu/)
    assert.equal(r.search?.total, 0) // recorded as unmet demand, as before
})

test('one recommendation request reads the listings once', async () => {
    const { searchWithRelaxing } = await import('../../gene/kevin-brain')
    const before = reads
    await searchWithRelaxing({ location: 'Nowhere', bedrooms: 9, maxPrice: 1, category: 'bank_sales', propertyType: 'land' })
    assert.equal(reads - before, 1)
})
