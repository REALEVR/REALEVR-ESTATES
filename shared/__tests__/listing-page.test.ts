import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    averageRating,
    buildGallery,
    buildKeyTerms,
    isAvailabilityStale,
    listingEnquiryText,
    MAX_GALLERY_PHOTOS,
    pickWhatsAppContact,
    timeAgo,
    waNumberFrom,
} from '../listing-page'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-12-20T12:00:00Z')

test('gallery puts the cover first and drops repeats and empty addresses', () => {
    const photos = buildGallery('/uploads/images/a.jpg', [
        { url: '/uploads/images/a.jpg', caption: 'Lounge' },
        { url: '', caption: 'Empty' },
        { url: 'https://x/b.jpg', caption: 'Kitchen' },
    ])
    assert.deepEqual(photos, [
        { url: '/uploads/images/a.jpg', caption: 'Cover photo' },
        { url: 'https://x/b.jpg', caption: 'Kitchen' },
    ])
})

test('gallery is capped', () => {
    const extra = Array.from({ length: 100 }, (_, i) => ({ url: `https://x/${i}.jpg`, caption: 'Room' }))
    assert.equal(buildGallery(null, extra).length, MAX_GALLERY_PHOTOS)
})

test('local Ugandan numbers get the country code; international ones are kept', () => {
    assert.equal(waNumberFrom('0772 123 456'), '256772123456')
    assert.equal(waNumberFrom('+256 772-123-456'), '256772123456')
    assert.equal(waNumberFrom('00254712345678'), '254712345678')
    assert.equal(waNumberFrom('0712345678', '254'), '254712345678')
})

test('free text and short numbers are not treated as WhatsApp numbers', () => {
    assert.equal(waNumberFrom('Name: Sam, Phone: 0772123456'), null)
    assert.equal(waNumberFrom('12345'), null)
    assert.equal(waNumberFrom(''), null)
    assert.equal(waNumberFrom(null), null)
})

test('a BnB host is only reached directly after booking; before that the chat goes to RealEVR', () => {
    const base = { isBnB: true, hostPhone: '0772123456', realevrNumber: '256700000000' }
    assert.deepEqual(pickWhatsAppContact({ ...base, bookingConfirmed: false }), { number: '256700000000', who: 'realevr' })
    assert.deepEqual(pickWhatsAppContact({ ...base, bookingConfirmed: true }), { number: '256772123456', who: 'listing' })
})

test('rentals and sales use the listing contact number before the account phone', () => {
    const contact = pickWhatsAppContact({ isBnB: false, bookingConfirmed: false, ownerContactPhone: '0701111111', ownerPhone: '0702222222' })
    assert.deepEqual(contact, { number: '256701111111', who: 'listing' })
})

test('no WhatsApp contact at all when there is no usable number', () => {
    assert.equal(pickWhatsAppContact({ isBnB: false, bookingConfirmed: false, ownerPhone: 'call the office', realevrNumber: null }), null)
})

test('the enquiry message names the home and links back to it', () => {
    const text = listingEnquiryText({ title: '2 bed in Kyanja', location: 'Kyanja' }, 'https://estates.realevr.com/property/7', 'Amina')
    assert.match(text, /^Hi, I'm Amina\./)
    assert.match(text, /"2 bed in Kyanja" in Kyanja/)
    assert.match(text, /https:\/\/estates\.realevr\.com\/property\/7$/)
})

test('key terms show only what the listing has', () => {
    assert.deepEqual(buildKeyTerms({ squareMeters: 0, category: 'rental_units' }, {}, '2026-12-20'), [])
    const terms = buildKeyTerms(
        { squareMeters: 120, category: 'rental_units', availableFrom: '2027-01-15' },
        { deposit: 'No deposit', monthsUpfront: '3 months', minStay: '1 year' },
        '2026-12-20'
    )
    assert.deepEqual(
        terms.map((t) => [t.label, t.value]),
        [
            ['Floor area', '120 m² (1,292 sq ft)'],
            ['Security deposit', 'None'],
            ['Rent paid upfront', '3 months'],
            ['Minimum lease', '1 year'],
            ['Available from', '15 Jan 2027'],
        ]
    )
})

test('a BnB says "shortest stay" and a past opening date is left out', () => {
    const terms = buildKeyTerms({ category: 'furnished_houses', availableFrom: '2026-01-01' }, { minStay: '1 night' }, '2026-12-20')
    assert.deepEqual(terms.map((t) => t.label), ['Shortest stay'])
})

test('time ago reads naturally', () => {
    assert.equal(timeAgo(new Date(NOW - 2 * 60 * 60 * 1000).toISOString(), NOW), 'today')
    assert.equal(timeAgo(new Date(NOW - 1 * DAY).toISOString(), NOW), 'yesterday')
    assert.equal(timeAgo(new Date(NOW - 5 * DAY).toISOString(), NOW), '5 days ago')
    assert.equal(timeAgo(new Date(NOW - 21 * DAY).toISOString(), NOW), '3 weeks ago')
    assert.equal(timeAgo(new Date(NOW - 90 * DAY).toISOString(), NOW), '3 months ago')
    assert.equal(timeAgo('not a date', NOW), null)
})

test('availability goes stale after 30 days, and is stale when never confirmed', () => {
    assert.equal(isAvailabilityStale(new Date(NOW - 10 * DAY).toISOString(), NOW), false)
    assert.equal(isAvailabilityStale(new Date(NOW - 31 * DAY).toISOString(), NOW), true)
    assert.equal(isAvailabilityStale(null, NOW), true)
})

test('rating averages valid stars to one decimal, and is null with no reviews', () => {
    assert.deepEqual(averageRating([5, 4, 4, 0, 9]), { average: 4.3, count: 3 })
    assert.equal(averageRating([]), null)
})
