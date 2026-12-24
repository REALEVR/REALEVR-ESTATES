import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AFCON_TOWNS, AFCON_VENUES, afconMediaProblem, inAfconZone, nearestVenue, parseLatLng } from '../afcon'

test('Kampala town centre is a few km from Namboole', () => {
    const n = nearestVenue(0.3476, 32.5825)
    assert.equal(n.venue.id, 'namboole')
    assert.ok(n.km < 15)
})

test('Hoima, Masindi and Jinja are in the zone; Mbarara and Dodoma are not', () => {
    assert.ok(inAfconZone(1.4331, 31.3524))
    assert.ok(inAfconZone(1.6744, 31.715))
    assert.ok(inAfconZone(0.4244, 33.2042))
    assert.equal(inAfconZone(-0.6072, 30.6545), false)
    assert.equal(inAfconZone(-6.163, 35.7516), false)
})

test('every venue is inside its own zone and has a country', () => {
    for (const v of AFCON_VENUES) {
        assert.ok(nearestVenue(v.lat, v.lng).km < 1)
        assert.ok(['UG', 'KE', 'TZ'].includes(v.country))
    }
    assert.ok(AFCON_TOWNS.length > 50)
})

test('reads coordinates from Google Maps links and plain text', () => {
    assert.deepEqual(parseLatLng('https://www.google.com/maps/place/X/@0.3507,32.6608,17z'), { lat: 0.3507, lng: 32.6608 })
    assert.deepEqual(parseLatLng('https://www.google.com/maps/place/X/data=!3d-1.2219!4d36.8917'), { lat: -1.2219, lng: 36.8917 })
    assert.deepEqual(parseLatLng('https://maps.google.com/?q=-6.853,39.273'), { lat: -6.853, lng: 39.273 })
    assert.deepEqual(parseLatLng(' 1.43, 31.35 '), { lat: 1.43, lng: 31.35 })
    assert.equal(parseLatLng('https://maps.app.goo.gl/abc123'), null)
    assert.equal(parseLatLng('200, 400'), null)
})

test('file checks', () => {
    assert.equal(afconMediaProblem('pano', 'image/jpeg', 10_000_000), null)
    assert.match(afconMediaProblem('pano', 'video/mp4', 10) || '', /type/)
    assert.match(afconMediaProblem('photo', 'image/jpeg', 200 * 1024 * 1024) || '', /MB/)
    assert.equal(afconMediaProblem('video', 'video/quicktime', 500 * 1024 * 1024), null)
})
