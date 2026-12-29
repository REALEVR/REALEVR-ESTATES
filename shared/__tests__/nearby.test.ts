import { test } from 'node:test'
import assert from 'node:assert/strict'
import { distanceKm, distanceLabel, listingPoint, nearestFirst } from '../nearby'

test('a pin wins over the neighbourhood name', () => {
    const p = listingPoint({ latitude: 0.37, longitude: 32.6, location: 'Muyenga' })
    assert.equal(p?.exact, true)
})

test('the neighbourhood in the location text stands in when there is no pin', () => {
    assert.equal(listingPoint({ location: 'Kungu Road, Kyanja – near Kids World Park' })?.exact, false)
    assert.equal(listingPoint({ location: 'Somewhere unknown' }), null)
    assert.equal(listingPoint({ latitude: 0, longitude: 0, location: 'Nowhere' }), null)
})

test('nearest first, unknown places last in their original order', () => {
    const list = [
        { id: 'far', location: 'Muyenga' },
        { id: 'unknown1', location: 'Gulu Road' },
        { id: 'near', location: 'Kyanja' },
        { id: 'unknown2', location: '' },
    ]
    const out = nearestFirst(list, { lat: 0.394, lng: 32.602 }).map((r) => r.item.id)
    assert.deepEqual(out, ['near', 'far', 'unknown1', 'unknown2'])
})

test('distances are rounded in words', () => {
    assert.equal(distanceLabel(0.4), 'Under 1 km from you')
    assert.equal(distanceLabel(3.4), 'About 3 km from you')
    assert.equal(distanceLabel(23), 'About 25 km from you')
    const km = distanceKm({ lat: 0.3136, lng: 32.5811 }, { lat: 0.0512, lng: 32.4637 })
    assert.ok(km > 28 && km < 36)
})
