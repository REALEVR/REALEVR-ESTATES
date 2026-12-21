/**
 * The open listings API and the MCP server end to end over HTTP, with synthetic listings in memory (nothing reaches
 * DynamoDB). Checks what the Claude and ChatGPT directory reviews check: tool titles and annotations, outputSchema
 * matching structuredContent, actionable errors, paging, Origin checks, the 2026-07-28 stateless protocol and the
 * older initialize handshake, and the higher request limit for the assistants' own addresses.
 */
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import express from 'express'
import { registerAiDiscoveryRoutes } from '../../ai-discovery'
import { LIMITS, cidrsInJson, isAssistantAddress, parseCidr, resetLimits } from '../rate-limit'
import { originAllowed } from '../mcp'

const LISTINGS = [
    ...Array.from({ length: 25 }, (_, i) => ({
        id: i + 1,
        title: `Two bedroom apartment ${i + 1} in Kololo`,
        category: 'rental_units',
        propertyType: 'apartment',
        location: 'Kololo, Kampala',
        bedrooms: 2,
        bathrooms: 1,
        price: 2_000_000 + i * 10_000,
        currency: 'UGX',
        description: `Bright flat. Call 0702 742 333 or owner${i}@example.com`,
        amenities: ['parking'],
        tourUrl: 'https://tours.example/x',
        isAvailable: true,
    })),
    { id: 99, title: 'Let already', category: 'rental_units', propertyType: 'house', location: 'Ntinda', price: 1, currency: 'UGX', isAvailable: false },
]

let server: Server
let base = ''

before(async () => {
    process.env.NODE_ENV = 'test'
    const app = express()
    app.use(express.json())
    registerAiDiscoveryRoutes(app, { getAllProperties: async () => LISTINGS })
    server = app.listen(0)
    await new Promise((r) => server.once('listening', r))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
after(() => server.close())
beforeEach(() => resetLimits())

const NEW = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} }

async function rpc(method: string, params: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
    const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
    return { status: r.status, body: (await r.json()) as any }
}

test('every tool has a title and explicit read-only annotations, as both directories require', async () => {
    const { body } = await rpc('tools/list', { _meta: NEW })
    assert.equal(body.result.tools.length, 4)
    for (const t of body.result.tools) {
        assert.ok(t.name.length <= 64, t.name)
        assert.ok(t.title && t.annotations.title, `${t.name} has a title`)
        assert.equal(t.annotations.readOnlyHint, true)
        assert.equal(t.annotations.destructiveHint, false)
        assert.equal(t.annotations.openWorldHint, false)
        assert.doesNotMatch(t.description, /\b(always|never|you must|give (it|them) to)\b/i, `${t.name} describes, it does not instruct`)
    }
    assert.equal(body.result.resultType, 'complete')
    assert.equal(body.result.cacheScope, 'public')
    assert.ok(body.result.ttlMs > 0)
})

test('server/discover advertises versions for 2026-07-28 clients', async () => {
    const { body } = await rpc('server/discover', { _meta: NEW })
    assert.ok(body.result.supportedVersions.includes('2026-07-28'))
    assert.ok(body.result.supportedVersions.includes('2025-06-18'))
    assert.equal(body.result.capabilities.tools.listChanged, false)
})

test('older clients still get the initialize handshake with a version they know', async () => {
    const { body } = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } })
    assert.equal(body.result.protocolVersion, '2025-06-18')
    const unknown = await rpc('initialize', { protocolVersion: '2099-01-01' })
    assert.equal(unknown.body.result.protocolVersion, '2025-11-25')
})

test('an unsupported version in _meta is refused with the supported list', async () => {
    const { status, body } = await rpc('tools/list', { _meta: { ...NEW, 'io.modelcontextprotocol/protocolVersion': '1900-01-01' } })
    assert.equal(status, 400)
    assert.equal(body.error.code, -32022)
    assert.equal(body.error.data.requested, '1900-01-01')
})

test('search pages through results and structuredContent matches the declared shape', async () => {
    const first = await rpc('tools/call', { name: 'search_properties', arguments: { location: 'Kololo', limit: 10 }, _meta: NEW })
    const page = first.body.result.structuredContent
    assert.equal(first.body.result.isError, false)
    assert.equal(page.total, 25)
    assert.equal(page.results.length, 10)
    assert.equal(page.nextOffset, 10)
    const last = await rpc('tools/call', { name: 'search_properties', arguments: { location: 'Kololo', limit: 10, offset: 20 } })
    assert.equal(last.body.result.structuredContent.results.length, 5)
    assert.equal(last.body.result.structuredContent.nextOffset, null)
    for (const l of page.results) {
        for (const k of ['id', 'title', 'category', 'location', 'price', 'currency', 'url']) assert.ok(k in l, k)
        assert.doesNotMatch(l.description, /0702|@example\.com/, 'contacts stripped')
    }
})

test('unavailable listings never appear', async () => {
    const r = await rpc('tools/call', { name: 'get_property', arguments: { id: 99 } })
    assert.equal(r.body.result.isError, true)
    assert.match(r.body.result.content[0].text, /search_properties/)
})

test('bad input gets an error that says what to change', async () => {
    const r = await rpc('tools/call', { name: 'get_property', arguments: { id: 'abc' } })
    assert.equal(r.body.result.isError, true)
    assert.match(r.body.result.content[0].text, /whole number/)
    const unknown = await rpc('tools/call', { name: 'delete_everything', arguments: {} })
    assert.equal(unknown.body.error.code, -32602)
    assert.match(unknown.body.error.message, /search_properties/)
})

test('Mcp-Method header that disagrees with the body is refused', async () => {
    const r = await rpc('tools/list', { _meta: NEW }, { 'mcp-method': 'tools/call' })
    assert.equal(r.status, 400)
    assert.equal(r.body.error.code, -32020)
})

test('Origin: none, the site, assistants and local tools pass; other web pages get 403', async () => {
    const site = new Set(['https://estates.realevr.com'])
    assert.equal(originAllowed(undefined, site), true)
    assert.equal(originAllowed('https://estates.realevr.com', site), true)
    assert.equal(originAllowed('https://claude.ai', site), true)
    assert.equal(originAllowed('http://localhost:6274', site), true)
    assert.equal(originAllowed('https://evil.example', site), false)
    const r = await rpc('tools/list', {}, { origin: 'https://evil.example' })
    assert.equal(r.status, 403)
})

test("Claude's published range gets the assistant limit; others the normal one", async () => {
    assert.equal(isAssistantAddress('160.79.105.12'), true)
    assert.equal(isAssistantAddress('::ffff:160.79.111.255'), true)
    assert.equal(isAssistantAddress('160.79.112.1'), false)
    assert.equal(isAssistantAddress('41.210.1.1'), false)
    const call = (ip: string) => fetch(`${base}/public-api/v1/places`, { headers: { 'x-forwarded-for': ip } })
    for (let i = 0; i < LIMITS.api; i++) assert.equal((await call('41.210.1.1')).status, 200)
    assert.equal((await call('41.210.1.1')).status, 429)
    for (let i = 0; i < LIMITS.api + 5; i++) assert.equal((await call('160.79.104.7')).status, 200)
})

test('CIDR helpers read the OpenAI ranges file whatever its layout', () => {
    assert.deepEqual(cidrsInJson({ creationTime: 'x', prefixes: [{ ipv4Prefix: '20.1.2.0/24' }, '52.0.0.0/8', { other: 1 }] }), ['20.1.2.0/24', '52.0.0.0/8'])
    assert.equal(parseCidr('300.1.1.1/8'), null)
    assert.deepEqual(parseCidr('10.0.0.9/8'), { base: 0x0a000000, mask: 0xff000000 })
})

test('REST search pages too, and the domain check page serves the configured token', async () => {
    const r = (await (await fetch(`${base}/public-api/v1/search?location=Kololo&limit=20&offset=20`)).json()) as any
    assert.equal(r.results.length, 5)
    assert.equal(r.nextOffset, null)
    assert.equal((await fetch(`${base}/.well-known/openai-apps-challenge`)).status, 404)
    process.env.OPENAI_APPS_CHALLENGE = 'tok_123'
    const c = await fetch(`${base}/.well-known/openai-apps-challenge`)
    assert.equal(await c.text(), 'tok_123')
    assert.match(c.headers.get('content-type') ?? '', /text\/plain/)
})
