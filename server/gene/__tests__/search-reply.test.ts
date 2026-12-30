import test from 'node:test'
import assert from 'node:assert/strict'
import { searchReply } from '../chat'
import type { KevinCard } from '../kevin-actions'

const card = { id: 1, title: 'Paradiso', location: 'Buwate', price: 300000, currency: 'UGX', category: 'furnished_houses', bedrooms: 3 } as unknown as KevinCard
const found = { total: 2, exact: true, cards: [card] }

test('an answer that contradicts the homes on the screen is replaced by the plain result', () => {
    for (const wrong of ['Let me search for BnBs in Buwate for you.', "Sure, I'll look for those now.", "I just searched Buwate and didn't find a BnB there right now, but we have six across Kampala.", 'We have no BnBs there.', '']) {
        const said = searchReply(wrong, found, true)
        assert.match(said, /^I found 2, starting with Paradiso in Buwate at .+ a night\.$/, wrong)
    }
})

test('a good answer is kept, and an honest "nothing found" too', () => {
    const good = 'I found two homes in Buwate, starting with Paradiso at three hundred thousand shillings a night.'
    assert.equal(searchReply(good, found, true), good)
    const none = "I couldn't find anything there. Try a wider area?"
    assert.equal(searchReply(none, { total: 0, exact: true, cards: [] }, true), none)
    assert.equal(searchReply(none, { ...found, exact: false }, true), none)
})

test('someone speaking another language keeps the reply written in their language', () => {
    assert.equal(searchReply('', found, false, 'Nzudde amaka abiri.'), 'Nzudde amaka abiri.')
})
