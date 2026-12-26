import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { KEVIN_FEES_PROMPT } from '../chat'
import { KEVIN_QUIET_MS, kevinHoldMs, noteKevinUsed } from '../../../client/src/components/kevin/kevinEvents'

test('Kevin is told the same fees as the Fees page', () => {
    const page = readFileSync('client/src/pages/FeesPage.tsx', 'utf8')
    const told = KEVIN_FEES_PROMPT.join(' ')
    assert.match(told, /listing a home is free/)
    assert.match(told, /no commission/)
    assert.match(told, /US\$1,000/)
    for (const price of ['UGX 10,000 for 7 days', 'UGX 25,000 for 14 days', 'UGX 50,000 for 30 days']) {
        assert.ok(page.includes(price), `the page changed: ${price}`)
        assert.ok(told.includes(price), `Kevin was not told: ${price}`)
    }
})

test('pop-ups wait while Kevin is in use, and only then', () => {
    assert.equal(kevinHoldMs(1_000), 0)
    noteKevinUsed(1_000)
    assert.equal(kevinHoldMs(1_000), KEVIN_QUIET_MS)
    assert.equal(kevinHoldMs(1_000 + KEVIN_QUIET_MS), 0)
})
