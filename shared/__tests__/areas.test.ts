import { test } from 'node:test'
import assert from 'node:assert/strict'
import { areaPath, buildAreas, hasPin, listingArea, listingsInArea, listingsInBounds, priceRanges } from '../areas'

const L = (over: Record<string, unknown>) => ({ title: 'Home', country: 'UG', currency: 'UGX', category: 'rental_units', ...over })

test('takes the neighbourhood named just before the city', () => {
    const a = listingArea(L({ location: 'Kyanja, Kampala, Uganda' }))
    assert.equal(a?.name, 'Kyanja')
    assert.equal(a?.slug, 'kyanja')
    assert.equal(a?.city, 'Kampala')
    assert.equal(areaPath(a!), '/areas/uganda/kyanja')
})

test('skips plots and roads in the address', () => {
    assert.equal(listingArea(L({ location: 'Plot 12, Kyanja Road, Kyanja, Kampala' }))?.name, 'Kyanja')
    assert.equal(listingArea(L({ location: 'Plot 4, Nakasero' }))?.name, 'Nakasero')
})

test('never guesses an area when the text names only a city or country', () => {
    assert.equal(listingArea(L({ location: 'Kampala, Uganda' })), undefined)
    assert.equal(listingArea(L({ location: 'Uganda' })), undefined)
    assert.equal(listingArea(L({ location: '' })), undefined)
})

test('tidies all-lowercase names so the same place groups together', () => {
    const areas = buildAreas([L({ id: 1, location: 'kyanja, Kampala' }), L({ id: 2, location: 'Kyanja' })])
    assert.equal(areas.length, 1)
    assert.equal(areas[0].name, 'Kyanja')
    assert.equal(areas[0].count, 2)
})

test('pins are only real coordinates', () => {
    assert.equal(hasPin({ latitude: 0.37, longitude: 32.6 }), true)
    assert.equal(hasPin({ latitude: null, longitude: 32.6 }), false)
    assert.equal(hasPin({ latitude: 0, longitude: 0 }), false)
    assert.equal(hasPin({ latitude: 95, longitude: 32 }), false)
})

test('area centre comes from listing pins only, and is null without any', () => {
    const [withPins] = buildAreas([
        L({ id: 1, location: 'Kyanja, Kampala', latitude: 0.4, longitude: 32.6 }),
        L({ id: 2, location: 'Kyanja, Kampala', latitude: 0.42, longitude: 32.62 }),
        L({ id: 3, location: 'Kyanja, Kampala' }),
    ])
    assert.equal(withPins.pinned, 2)
    assert.ok(Math.abs(withPins.center!.lat - 0.41) < 1e-9)
    const [noPins] = buildAreas([L({ id: 4, location: 'Nakasero, Kampala' })])
    assert.equal(noPins.center, null)
})

test('price ranges never mix currencies or categories', () => {
    const r = priceRanges([
        L({ price: 1_000_000 }),
        L({ price: 3_000_000 }),
        L({ price: 2_000_000 }),
        L({ price: 900, currency: 'USD' }),
        L({ price: 300_000_000, category: 'for_sale' }),
        L({ price: null }),
    ])
    const ugxRent = r.find((x) => x.category === 'rental_units' && x.currency === 'UGX')!
    assert.deepEqual([ugxRent.min, ugxRent.median, ugxRent.max, ugxRent.count], [1_000_000, 2_000_000, 3_000_000, 3])
    assert.equal(r.find((x) => x.currency === 'USD')?.count, 1)
    assert.equal(r.find((x) => x.category === 'for_sale')?.count, 1)
})

test('amenities need two listings to count as typical of an area', () => {
    const [a] = buildAreas([
        L({ id: 1, location: 'Kyanja', amenities: ['Parking', 'Pool'] }),
        L({ id: 2, location: 'Kyanja', amenities: ['parking'] }),
    ])
    assert.deepEqual(a.amenities, [{ name: 'parking', count: 2 }])
})

test('finds the listings of one area by its address', () => {
    const list = [L({ id: 1, location: 'Kyanja, Kampala' }), L({ id: 2, location: 'Nakasero, Kampala' })]
    assert.deepEqual(listingsInArea(list, 'uganda', 'kyanja').map((p) => p.id), [1])
    assert.deepEqual(listingsInArea(list, 'kenya', 'kyanja'), [])
})

test('map bounds keep only pinned listings inside them', () => {
    const list = [L({ id: 1, latitude: 0.35, longitude: 32.6 }), L({ id: 2, latitude: 1.5, longitude: 32.6 }), L({ id: 3 })]
    assert.deepEqual(listingsInBounds(list, { south: 0.3, west: 32.5, north: 0.4, east: 32.7 }).map((p) => p.id), [1])
})

test('area editorial hides anything still marked as a placeholder', async () => {
    const { AREA_EDITORIAL, areaEditorial } = await import('../area-editorial')
    assert.equal(areaEditorial('uganda', 'nowhere'), null)
    AREA_EDITORIAL['test/only-placeholders'] = { intro: '[PLACEHOLDER: write me]', goodFor: ['[PLACEHOLDER]'] }
    assert.equal(areaEditorial('test', 'only-placeholders'), null)
    AREA_EDITORIAL['test/mixed'] = { intro: 'Quiet streets.', nearby: ['[PLACEHOLDER]', 'A market'] }
    assert.deepEqual(areaEditorial('test', 'mixed')?.nearby, ['A market'])
    delete AREA_EDITORIAL['test/only-placeholders']
    delete AREA_EDITORIAL['test/mixed']
})
