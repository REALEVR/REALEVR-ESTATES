import test from 'node:test'
import assert from 'node:assert/strict'
import { searchFromMessage } from '../kevin-brain'

const PLACES = ['Kira', 'Kisaasi', 'Kitukutwe', 'Kampala']

test('a plainly described home becomes a search, holding only what was said', () => {
    const q = searchFromMessage('2 bedroom apartment for rent in Kampala', PLACES)
    assert.equal(q?.bedrooms, 2)
    assert.equal(q?.propertyType, 'apartment')
    assert.equal(q?.category, 'rental_units')
    assert.match(String(q?.location), /kampala/i)
    assert.equal(q?.maxPrice, undefined)
    assert.equal(searchFromMessage('I am John, looking for a 3 bedroom house in Kira', PLACES)?.bedrooms, 3)
    assert.equal(searchFromMessage('2 bedroom apartment in Kira under 2 million', PLACES)?.maxPrice, 2_000_000)
})

for (const message of [
    'Can I bring my dog if I rent a home?',
    'How much does it cost to list my house?',
    'I want to list my 2 bedroom house in Kira',
    'I have a 3 bedroom apartment in Kira, how do I sell my apartment?',
    'My name is Sarah',
    'I want to speak to a real person about a house in Kira',
    'Is it safe to rent a house in Kira?',
    'thank you',
]) {
    test(`no search for: ${message}`, () => assert.equal(searchFromMessage(message, PLACES), null))
}
