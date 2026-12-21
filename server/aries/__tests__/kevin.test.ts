import { test } from 'node:test'
import assert from 'node:assert/strict'
import { kevinRecommend } from '../kevin'
import { extractKevinAction, GO_PAGES } from '../../gene/kevin-actions'
import { detectAmenities, filtersFromSearch, filtersToSearch, matchesFilters } from '../../../shared/property-filters'
import { LISTINGS } from './fixtures'

const CARD_KEYS = ['id', 'title', 'location', 'price', 'currency', 'bedrooms', 'category', 'imageUrl']

test('Kevin cards keep every field the existing frontend reads, plus optional why/match', async () => {
    const r = await kevinRecommend({ location: 'Kyanja', maxPrice: 2_000_000, bedrooms: 2 }, { listings: LISTINGS })
    assert.equal(r.engine, 'aries')
    assert.equal(r.exact, true)
    assert.ok(r.cards.length > 0 && r.cards.length <= 3)
    for (const card of r.cards) {
        for (const key of CARD_KEYS) assert.ok(key in card, key)
        assert.equal(typeof card.id, 'number')
        assert.equal(typeof card.price, 'number')
        assert.equal(card.match, 'exact')
        assert.equal(typeof card.why, 'string')
    }
})

test('alternatives come back with dropped set and match=alternative', async () => {
    const r = await kevinRecommend({ location: 'Gulu', category: 'rental_units' }, { listings: LISTINGS })
    assert.equal(r.exact, false)
    assert.equal(r.dropped, 'area')
    assert.ok(r.cards.every((c) => c.match === 'alternative'))
})

test('falls back to the original search when ARIES throws', async () => {
    const broken = { filter() { throw new Error('boom') } } as unknown as any[]
    const original = console.error
    console.error = () => {}
    try {
        const r = await kevinRecommend({ location: 'Kyanja' }, {
            listings: broken,
            fallback: async () => ({ cards: [{ id: 42, title: 'Legacy', location: 'Kyanja', price: 1, currency: 'UGX', bedrooms: 1, category: 'rental_units', imageUrl: '' }], total: 1 }),
        })
        assert.equal(r.engine, 'fallback')
        assert.deepEqual(r.cards.map((c) => c.id), [42])
        assert.equal(r.exact, true)
    } finally {
        console.error = original
    }
})

test('SEARCH token: existing syntax still parses, new keys are optional and cleaned', () => {
    const old = extractKevinAction('Here you go [[SEARCH {"location":"Kololo","maxPrice":3000000,"bedrooms":2,"category":"rentals"}]]')
    assert.equal(old.text, 'Here you go')
    assert.deepEqual(old.action, { kind: 'search', query: { location: 'Kololo', maxPrice: 3000000, bedrooms: 2, category: 'rental_units' } })

    const extra = extractKevinAction('[[SEARCH {"category":"rent","propertyType":"Apartment","amenities":"Parking, wi-fi,,<script>","bathrooms":2}]]')
    assert.deepEqual(extra.action, { kind: 'search', query: { category: 'rental_units', propertyType: 'apartment', bathrooms: 2, amenities: ['parking', 'wifi', 'script'] } })

    const bad = extractKevinAction('[[SEARCH {"propertyType":"castle"}]]')
    assert.deepEqual(bad.action, { kind: 'search', query: {} })
})

test('OPEN and GO tokens are unchanged', () => {
    assert.deepEqual(extractKevinAction('Opening it [[OPEN 12]]').action, { kind: 'open', propertyId: 12 })
    assert.equal(extractKevinAction('[[OPEN -3]]').action, null)
    assert.deepEqual(extractKevinAction('[[GO payrent]]').action, { kind: 'go', page: 'payrent' })
    assert.equal(extractKevinAction('[[GO https://evil.example]]').action, null)
    assert.equal(GO_PAGES.payrent, '/rentrail')
    const two = extractKevinAction('a [[OPEN 1]] b [[GO home]]')
    assert.deepEqual(two.action, { kind: 'open', propertyId: 1 })
    assert.equal(two.text, 'a b')
})

test('property search URLs: old addresses unchanged, amenities round-trip', () => {
    assert.equal(filtersToSearch({ location: 'Kololo', maxPrice: 3000000, bedrooms: 2 }), 'loc=Kololo&max=3000000&beds=2')
    const withAmen = filtersToSearch({ category: 'rental_units', amenities: ['parking'] })
    assert.equal(withAmen, 'cat=rental_units&amen=parking')
    const back = filtersFromSearch(new URLSearchParams(withAmen))
    assert.deepEqual(back.amenities, ['parking'])
    assert.equal(filtersFromSearch(new URLSearchParams('loc=Kololo')).amenities, undefined)
    assert.ok(matchesFilters(LISTINGS[0], back))
    assert.ok(!matchesFilters(LISTINGS[1], back))
})

test('amenity words are detected from what visitors say', () => {
    assert.deepEqual(detectAmenities('Show me rentals with parking.'), ['parking'])
    assert.deepEqual(detectAmenities('a flat with wifi and a swimming pool'), ['wifi', 'pool'])
    assert.deepEqual(detectAmenities('Show me furnished BnBs in Kampala.'), [])
    assert.deepEqual(detectAmenities('find me a house in Liverpool'), [])
})
