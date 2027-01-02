import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listingProblems, splitListingLocation, stripEmoji, tidyListing, tidyListingLocation, tidyListingTitle } from '../listing-text'
import { buildPropertyJsonLd } from '../seo'

test('removes emoji and decoration from titles', () => {
    assert.equal(tidyListingTitle('🏡 Lovely 3 bedroom house in Kyanja 🔥🔥'), 'Lovely 3 bedroom house in Kyanja')
    assert.equal(tidyListingTitle('★ Modern apartment ✔'), 'Modern apartment')
    assert.equal(stripEmoji('🇺🇬Kampala').trim(), 'Kampala')
})

test('puts shouted titles in title case and keeps fixed words', () => {
    assert.equal(tidyListingTitle('3BR APARTMENT FOR RENT IN NAKASERO!!!'), '3BR Apartment for Rent in Nakasero')
    assert.equal(tidyListingTitle('cosy bnb near the lake'), 'Cosy BnB near the Lake')
})

test('leaves well-written titles alone apart from fixed words and spacing', () => {
    assert.equal(tidyListingTitle('  Lake Victoria   Skies  '), 'Lake Victoria Skies')
    assert.equal(tidyListingTitle('Charming Bnb in Kololo'), 'Charming BnB in Kololo')
    assert.equal(tidyListingTitle('McDonald Court , Muyenga'), 'McDonald Court, Muyenga')
})

test('returns empty text for missing titles', () => {
    assert.equal(tidyListingTitle(undefined), '')
    assert.equal(tidyListingTitle('🔥🔥'), '')
})

test('tidies places into consistent comma-separated parts', () => {
    assert.equal(tidyListingLocation('KYANJA kampala'), 'Kyanja, Kampala')
    assert.equal(tidyListingLocation('kyanja,kampala ,uganda'), 'Kyanja, Kampala, Uganda')
    assert.equal(tidyListingLocation('Najeera - Kla 📍'), 'Najjera, Kampala')
    assert.equal(tidyListingLocation('Kampala, kampala'), 'Kampala')
    assert.equal(tidyListingLocation('Munyonyo, Kampala, Uganda'), 'Munyonyo, Kampala, Uganda')
})

test('splits a place into area, city and country', () => {
    assert.deepEqual(splitListingLocation('plot 4 kira road, kamwokya, kampala, uganda'), {
        area: 'Plot 4 Kira Road, Kamwokya',
        city: 'Kampala',
        country: 'Uganda',
    })
})

test('tidyListing returns a new object and keeps other fields', () => {
    const original = { id: 1, title: 'NICE HOUSE', location: 'ntinda', price: 5 }
    const tidy = tidyListing(original)
    assert.notEqual(tidy, original)
    assert.deepEqual(tidy, { id: 1, title: 'Nice House', location: 'Ntinda', price: 5 })
    assert.equal(original.title, 'NICE HOUSE')
})

test('flags new listings with unusable fields', () => {
    const problems = listingProblems({ title: '🔥', location: '', price: -5, currency: 'shillings', bedrooms: 2.5 })
    assert.deepEqual(
        problems.map((p) => p.field),
        ['title', 'location', 'price', 'currency', 'bedrooms']
    )
    assert.deepEqual(listingProblems({ title: '2-bedroom apartment', location: 'Kyanja, Kampala', price: 1_500_000, currency: 'UGX', bedrooms: 2, bathrooms: 1, squareMeters: 80 }), [])
})

test('partial checks only look at the fields being changed', () => {
    assert.deepEqual(listingProblems({ price: 900_000 }, { partial: true }), [])
    assert.equal(listingProblems({ title: 'ab' }, { partial: true })[0].field, 'title')
})

test('listing JSON-LD carries price, place, rooms and rent period', () => {
    const ld = buildPropertyJsonLd(
        'https://estates.realevr.com',
        {
            title: 'CosY 2 BEDROOM APARTMENT 🏡',
            description: 'Near the mall.',
            price: 1_500_000,
            currency: 'UGX',
            isAvailable: true,
            location: 'kyanja kampala',
            imageUrl: '/uploads/a.jpg',
            bedrooms: 2,
            bathrooms: 1,
            squareMeters: 80,
            rating: '0',
            reviewCount: 0,
            latitude: 0.39,
            longitude: 32.6,
            category: 'rental_units',
            propertyType: 'Apartment',
            country: 'UG',
        },
        '/property/7'
    ) as any
    assert.equal(ld['@type'], 'RealEstateListing')
    assert.equal(ld.name, 'Cosy 2 Bedroom Apartment')
    assert.equal(ld.offers.price, 1_500_000)
    assert.equal(ld.offers.priceCurrency, 'UGX')
    assert.equal(ld.offers.priceSpecification.unitCode, 'MON')
    assert.equal(ld.offers.businessFunction, 'http://purl.org/goodrelations/v1#LeaseOut')
    assert.equal(ld.about.numberOfBedrooms, 2)
    assert.equal(ld.about.address.addressLocality, 'Kampala')
    assert.equal(ld.about.address.addressCountry, 'UG')
    assert.equal(ld.about.address.streetAddress, 'Kyanja')
    assert.equal(ld.about.geo.latitude, 0.39)
    assert.equal(ld.inLanguage, 'en')
})

test('API listings and read-only storage come back tidy without touching stored records', async () => {
    const { presentListings, withTidyListings } = await import('../../server/place-listings')
    const stored = { id: 3, title: '🔥 HOUSE FOR SALE 🔥', location: 'kololo kampala', currency: 'UGX' }
    const [shown] = presentListings({ headers: {} }, [stored])
    assert.equal(shown.title, 'House for Sale')
    assert.equal(shown.location, 'Kololo, Kampala')
    const storage = withTidyListings({ getProperty: async () => stored, getAllProperties: async () => [stored] })
    assert.equal((await storage.getProperty(3)).location, 'Kololo, Kampala')
    assert.equal((await storage.getAllProperties())[0].title, 'House for Sale')
    assert.equal(stored.title, '🔥 HOUSE FOR SALE 🔥')
})

import { displayListingLocation, displayListingTitle } from '../listing-display'

test('Kevin shows places and titles the way listing pages do', () => {
    assert.equal(displayListingLocation('KIWATULE'), 'Kiwatule')
    assert.equal(displayListingLocation('kyanja- komaboga'), 'Kyanja - Komaboga')
    assert.equal(displayListingLocation('KUNGU ROAD -'), 'Kungu Road')
    assert.equal(displayListingTitle('2 BEDROOM APARTMENTS'), '2 Bedroom Apartments')
    assert.equal(displayListingTitle('"Nice house" |'), 'Nice house')
    assert.equal(displayListingLocation(undefined), '')
})
