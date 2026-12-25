import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { GoogleGenAI } from '@google/genai'
import { GEMINI_CHAT_MODELS, callGeminiWith, isProviderResting, resetGeminiState, resetProviderRest } from '../ai-provider'

type Step = { status: number } | { text: string }
function fake(steps: Record<string, Step>, fallback: Step) {
    const asked: string[] = []
    const ai = {
        models: {
            generateContent: async ({ model }: { model: string }) => {
                asked.push(model)
                const step = steps[model] ?? fallback
                if ('status' in step) throw Object.assign(new Error('refused'), { status: step.status })
                return { text: step.text }
            },
            list: async () => (async function* () {})(),
        },
    }
    return { ai: ai as unknown as GoogleGenAI, asked }
}

beforeEach(() => {
    resetGeminiState()
    resetProviderRest()
})

test('a chat reply asks a quick model first', async () => {
    const { ai, asked } = fake({}, { text: 'Hello' })
    assert.equal(await callGeminiWith(ai, 'sys', [], 'hi'), 'Hello')
    assert.deepEqual(asked, [GEMINI_CHAT_MODELS[0]])
    assert.match(asked[0], /lite/)
})

for (const status of [404, 429, 503]) {
    test(`a ${status} moves straight on to the next model, which is then kept`, async () => {
        const { ai, asked } = fake({ [GEMINI_CHAT_MODELS[0]]: { status } }, { text: 'Hello' })
        assert.equal(await callGeminiWith(ai, 'sys', [], 'hi'), 'Hello')
        assert.deepEqual(asked, GEMINI_CHAT_MODELS.slice(0, 2))
        await callGeminiWith(ai, 'sys', [], 'again')
        assert.equal(asked[2], GEMINI_CHAT_MODELS[1])
    })
}

test('a bad key stops at once and Gemini is rested', async () => {
    const { ai, asked } = fake({}, { status: 403 })
    assert.equal(await callGeminiWith(ai, 'sys', [], 'hi'), null)
    assert.equal(asked.length, 1)
    assert.ok(isProviderResting('gemini'))
})

test('an empty answer does not rest Gemini', async () => {
    const { ai } = fake({}, { text: '' })
    assert.equal(await callGeminiWith(ai, 'sys', [], 'hi'), null)
    assert.equal(isProviderResting('gemini'), false)
})

test('a service that never answers is given up on, then rested for a minute (real Google client)', async () => {
    const server = http.createServer(() => {})
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    try {
        const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
        const ai = new GoogleGenAI({ apiKey: 'placeholder', httpOptions: { baseUrl } })
        const start = Date.now()
        assert.equal(await callGeminiWith(ai, 'sys', [], 'hi', 500, 600), null)
        assert.ok(Date.now() - start < 8_000, `took ${Date.now() - start} ms`)
        assert.ok(isProviderResting('gemini'))
        assert.equal(isProviderResting('gemini', Date.now() + 61_000), false)
    } finally {
        server.closeAllConnections()
        server.close()
    }
})
