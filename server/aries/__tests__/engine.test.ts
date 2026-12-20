import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recommend } from '../engine'
import { explainListing } from '../explain'
import { LISTINGS, L } from './fixtures'

const ids = (r: ReturnType<typeof recommend>) => r.recommendations.map((x) => Number(x.listing.id))

test('exact location match only returns listings in that area', () => {
    const r = recommend(LISTINGS, { location: 'Ntinda' })
    assert.equal(r.exact, true)
    assert.deepEqual(ids(r), [4])
})

test('maximum budget is a hard ceiling for exact matches, inclusive at the boundary', () => {
    const r = recommend(LISTINGS, { location: 'Kyanja', maxPrice: 2_000_000, bedrooms: 2 }, { limit: 10 })
    assert.equal(r.exact, true)
    assert.deepEqual(ids(r).sort(), [1, 2]) // 2,000,000 is in; 2,400,000, unavailable, USD and price-on-request are out
    assert.ok(r.recommendations.every((x) => Number(x.listing.price) <= 2_000_000))
})

test('minimum budget boundary is inclusive', () => {
    const r = recommend(LISTINGS, { location: 'Kyanja', minPrice: 2_000_000 }, { limit: 10, relax: false })
    assert.deepEqual(ids(r).sort(), [2, 3])
})

test('listings in another currency never match a budget', () => {
    const ugx = recommend(LISTINGS, { location: 'Kyanja', maxPrice: 1_000_000 }, { relax: false })
    assert.ok(!ids(ugx).includes(9))
    const usd = recommend(LISTINGS, { location: 'Kyanja', maxPrice: 600, currency: 'USD' })
    assert.deepEqual(ids(usd), [9])
    assert.match(usd.recommendations[0].explanation, /USD 600 budget/)
})

test('without a budget, listings in any currency can match', () => {
    const r = recommend(LISTINGS, { location: 'Kyanja', bedrooms: 2 }, { limit: 10 })
    assert.ok(ids(r).includes(9))
})

test('bedrooms means at least that many, exact count ranks first', () => {
    const r = recommend(LISTINGS, { location: 'Kyanja', bedrooms: 3 })
    assert.deepEqual(ids(r), [3])
    const two = recommend(LISTINGS, { location: 'Kyanja', bedrooms: 2, currency: 'UGX', maxPrice: 3_000_000 }, { limit: 10 })
    assert.equal(ids(two).at(-1), 3) // the 3-bed is a match but ranks below the exact 2-beds
})

test('category filter', () => {
    const r = recommend(LISTINGS, { category: 'furnished_houses', location: 'Kampala' }, { limit: 10 })
    assert.deepEqual(ids(r).sort(), [7, 8])
})

test('property type filter: houses for sale in Nakasero', () => {
    const r = recommend(LISTINGS, { category: 'for_sale', propertyType: 'house', location: 'Nakasero' })
    assert.deepEqual(ids(r), [5])
    assert.equal(r.exact, true)
})

test('amenities must be listed by the listing itself', () => {
    const r = recommend(LISTINGS, { category: 'rental_units', amenities: ['parking'] }, { limit: 10 })
    assert.equal(r.exact, true)
    assert.deepEqual(ids(r).sort(), [1, 4])
    for (const rec of r.recommendations) assert.match(rec.explanation, /lists parking/i)
})

test('unavailable listings are never recommended, even as alternatives', () => {
    for (const q of [{}, { location: 'Kyanja' }, { location: 'Kyanja', maxPrice: 1_300_000 }]) {
        const r = recommend(LISTINGS, q, { limit: 20 })
        assert.ok(!ids(r).includes(10), JSON.stringify(q))
    }
})

test('empty listing collection returns nothing, not an error', () => {
    const r = recommend([], { location: 'Kyanja' })
    assert.equal(r.total, 0)
    assert.equal(r.exact, false)
    assert.deepEqual(r.recommendations, [])
})

test('ranking is deterministic regardless of input order', () => {
    const q = { location: 'Kampala', category: 'rental_units' }
    const a = ids(recommend(LISTINGS, q, { limit: 10 }))
    const b = ids(recommend([...LISTINGS].reverse(), q, { limit: 10 }))
    assert.deepEqual(a, b)
})

test('no exact match: relaxed results are labelled alternatives, never exact', () => {
    const r = recommend(LISTINGS, { location: 'Kyanja', maxPrice: 1_600_000, bedrooms: 2 })
    assert.equal(r.exact, false)
    assert.equal(r.relaxed, 'budget')
    assert.ok(r.recommendations.length > 0)
    for (const rec of r.recommendations) {
        assert.equal(rec.exact, false)
        assert.ok(rec.differences.length > 0)
        assert.match(rec.explanation, /above your UGX 1,600,000 budget/)
    }
    assert.equal(r.used.maxPrice, 2_080_000)
    assert.deepEqual(ids(r), [1, 2]) // closest to the budget first
})

test('area with no listings falls back to other areas, clearly marked', () => {
    const r = recommend(LISTINGS, { location: 'Gulu', category: 'rental_units' })
    assert.equal(r.exact, false)
    assert.equal(r.relaxed, 'area')
    assert.match(r.recommendations[0].explanation, /not Gulu/)
})

test('missing amenity is relaxed first and said plainly', () => {
    const r = recommend(LISTINGS, { category: 'furnished_houses', amenities: ['pool'] })
    assert.equal(r.relaxed, 'amenities')
    assert.ok(r.recommendations.every((x) => /does not list pool/i.test(x.explanation)))
})

test('relax: false returns only exact matches', () => {
    const r = recommend(LISTINGS, { location: 'Gulu' }, { relax: false })
    assert.equal(r.total, 0)
    assert.equal(r.relaxed, null)
})

test('explanation uses only real listing attributes', () => {
    const r = recommend(LISTINGS, { location: 'Kyanja', maxPrice: 2_000_000, bedrooms: 2, propertyType: 'apartment' })
    assert.equal(
        r.recommendations[0].explanation,
        'Matches your two-bedroom requirement, is an apartment and is within your UGX 2,000,000 budget in Kyanja.'
    )
    // A listing without bathrooms recorded never claims bathrooms.
    const e = explainListing(L({ id: 99, bathrooms: 0 }), { bathrooms: 2 })
    assert.match(e.explanation, /fewer bathrooms/)
})

test('a listing with no price is not presented as inside a budget', () => {
    const r = recommend([L({ id: 1, price: 0 })], { maxPrice: 5_000_000 }, { relax: false })
    assert.equal(r.total, 0)
})

test('limit defaults to three', () => {
    const r = recommend(LISTINGS, {})
    assert.equal(r.recommendations.length, 3)
})

test('within budget, the cheaper of two otherwise equal listings ranks first', () => {
    const r = recommend(LISTINGS, { location: 'Kyanja', maxPrice: 2_000_000, bedrooms: 2 })
    assert.deepEqual(ids(r), [1, 2])
})

test('explanations start with a verb so Kevin can say "It ..."', async () => {
    const { asSentence } = await import('../explain')
    const r = recommend(LISTINGS, { location: 'Gulu' })
    for (const rec of r.recommendations) assert.match(rec.explanation, /^(Is|Has|Matches|Lists|Does) /)
    assert.equal(asSentence('Lists parking.'), 'It lists parking.')
})
