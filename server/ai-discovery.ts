/**
 * Letting AI assistants search RealEVR Estates: an open, read-only listings API and an MCP server (Model Context
 * Protocol) over the same data, so ChatGPT / Claude / Perplexity-style agents and any developer can answer
 * "2 bedroom flats in Kololo under 3 million" with real homes and a link back to the page.
 *
 * Public by design, so it only ever exposes what the website already shows to anyone: no owner phone numbers or
 * emails (the property page is where a person contacts the owner), no unavailable listings, no private fields.
 * Read-only, rate limited per address (server/assistants/rate-limit.ts), nothing here calls a paid AI service.
 *
 *   GET  /public-api/v1/search      ?q= &location= &category= &type= &bedrooms= &min_price= &max_price= &currency= &limit= &offset=
 *   GET  /public-api/v1/properties/:id
 *   GET  /public-api/v1/places
 *   GET  /public-api/v1/knowledge   ?q=
 *   GET  /openapi.json              the description of the above
 *   POST /mcp                       MCP (Streamable HTTP, stateless): server/assistants/mcp.ts
 *   GET  /.well-known/mcp.json      where to find the MCP server
 *   GET  /.well-known/openai-apps-challenge   ChatGPT app directory domain check (OPENAI_APPS_CHALLENGE)
 *
 * The listing shape and search are in server/assistants/listings.ts. People read how to use all this at
 * /ai-assistants (client/src/pages/AiAssistantsPage.tsx). (Not under /api/ because robots.txt keeps crawlers out of /api/.)
 */
import type { Express, Request, Response } from 'express'
import { getCanonicalBaseUrl } from './sitemap'
import { populatedPlaces } from './place-pages'
import { knowledgeFor } from './gene/kevin-knowledge'
import { allowedOrigins } from './lib/security'
import {
    DEFAULT_LIMIT,
    FILTER_CATEGORIES,
    LISTING_SCHEMA,
    MAX_LIMIT,
    MAX_OFFSET,
    PROPERTY_TYPES,
    SEARCH_RESULT_SCHEMA,
    SITE_NAME,
    isPublic,
    parseSearch,
    publicListing,
    searchListings,
    type ListingSource,
} from './assistants/listings'
import { MCP_VERSIONS, SERVER_INFO, TOOLS, handleRpc, headerMismatch, originAllowed } from './assistants/mcp'
import { limited } from './assistants/rate-limit'

export { publicListing, searchListings, parseSearch, stripContacts } from './assistants/listings'

// ---------------------------------------------------------------------------
// OpenAPI description
// ---------------------------------------------------------------------------

export function openApiSpec(base: string): object {
    const listing = LISTING_SCHEMA
    const q = (name: string, description: string, schema: object = { type: 'string' }) => ({ name, in: 'query', required: false, description, schema })
    return {
        openapi: '3.1.0',
        info: {
            title: `${SITE_NAME} public listings API`,
            version: '1.0.0',
            description: `Search real, available homes in Africa (rentals, BnBs, sales, bank sales), each with a 360° virtual tour. Read only, free, up to 60 requests a minute per address. Each result's \`url\` is its listing page (tour, photos, map, owner contact). Also available as an MCP server at ${base}/mcp. Documentation: ${base}/ai-assistants`,
        },
        servers: [{ url: base }],
        paths: {
            '/public-api/v1/search': {
                get: {
                    operationId: 'searchProperties',
                    summary: 'Search available homes',
                    parameters: [
                        q('q', 'Free text, e.g. "furnished flat near the university"'),
                        q('location', 'Neighbourhood, city or country'),
                        q('category', 'rental_units | for_sale | furnished_houses | bank_sales', { type: 'string', enum: FILTER_CATEGORIES }),
                        q('type', 'Property type', { type: 'string', enum: PROPERTY_TYPES }),
                        q('bedrooms', 'Minimum bedrooms', { type: 'integer' }),
                        q('min_price', 'Minimum price', { type: 'number' }),
                        q('max_price', 'Maximum price', { type: 'number' }),
                        q('currency', 'ISO currency the prices are in (default UGX)'),
                        q('limit', `1 to ${MAX_LIMIT} (default ${DEFAULT_LIMIT})`, { type: 'integer' }),
                        q('offset', `Skip this many results, up to ${MAX_OFFSET}: pass nextOffset from the previous page`, { type: 'integer' }),
                    ],
                    responses: { '200': { description: 'Matching homes', content: { 'application/json': { schema: SEARCH_RESULT_SCHEMA } } } },
                },
            },
            '/public-api/v1/properties/{id}': {
                get: {
                    operationId: 'getProperty',
                    summary: 'One listing',
                    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
                    responses: { '200': { description: 'The listing', content: { 'application/json': { schema: listing } } }, '404': { description: 'Not found or not available' } },
                },
            },
            '/public-api/v1/places': { get: { operationId: 'listPlaces', summary: 'Countries and cities with homes', responses: { '200': { description: 'Places with counts' } } } },
            '/public-api/v1/knowledge': {
                get: { operationId: 'realEstateKnowledge', summary: 'Recent news and facts for a real estate question', parameters: [q('q', 'The question')], responses: { '200': { description: 'Answer text with sources' } } },
            },
        },
    }
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

const MCP_HEADERS = 'Content-Type, Accept, Authorization, Mcp-Method, Mcp-Name, MCP-Protocol-Version'

export function registerAiDiscoveryRoutes(app: Express, source: ListingSource): void {
    const open = (req: Request, res: Response): boolean => {
        res.set('Cache-Control', 'public, max-age=60')
        return !limited(req, res, 'api')
    }

    app.get('/public-api/v1/search', async (req, res) => {
        if (!open(req, res)) return
        try {
            res.json(searchListings(await source.getAllProperties(), parseSearch(req.query as Record<string, unknown>), getCanonicalBaseUrl()))
        } catch (err) {
            console.error('[public-api] search failed:', err)
            res.status(500).json({ error: 'Search is temporarily unavailable. Try again in a minute.' })
        }
    })

    app.get('/public-api/v1/properties/:id', async (req, res) => {
        if (!open(req, res)) return
        try {
            const id = Number(req.params.id)
            if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'The id must be a whole number, from a search result.' })
            const found = (await source.getAllProperties()).find((p) => Number(p.id) === id && isPublic(p))
            if (!found) return res.status(404).json({ error: 'No available listing has that id. It may have been let or sold.' })
            res.json(publicListing(found, getCanonicalBaseUrl()))
        } catch (err) {
            console.error('[public-api] property failed:', err)
            res.status(500).json({ error: 'Temporarily unavailable. Try again in a minute.' })
        }
    })

    app.get('/public-api/v1/places', async (req, res) => {
        if (!open(req, res)) return
        try {
            res.json(populatedPlaces((await source.getAllProperties()).filter(isPublic)))
        } catch (err) {
            console.error('[public-api] places failed:', err)
            res.status(500).json({ error: 'Temporarily unavailable. Try again in a minute.' })
        }
    })

    app.get('/public-api/v1/knowledge', async (req, res) => {
        if (!open(req, res)) return
        const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 300) : ''
        if (!q) return res.status(400).json({ error: 'Add ?q= with your question.' })
        try {
            res.json({ question: q, answer: (await knowledgeFor(q, null, { live: false })).trim() || null })
        } catch (err) {
            console.error('[public-api] knowledge failed:', err)
            res.status(500).json({ error: 'Temporarily unavailable. Try again in a minute.' })
        }
    })

    app.get('/openapi.json', (_req, res) => {
        res.set('Cache-Control', 'public, max-age=3600').json(openApiSpec(getCanonicalBaseUrl()))
    })

    app.get('/.well-known/mcp.json', (_req, res) => {
        const base = getCanonicalBaseUrl()
        res.set('Cache-Control', 'public, max-age=3600').json({
            name: SERVER_INFO.name,
            title: SITE_NAME,
            description: 'Search real, available homes in Africa with 360° virtual tours.',
            version: SERVER_INFO.version,
            protocolVersions: MCP_VERSIONS,
            transport: { type: 'streamable-http', url: `${base}/mcp` },
            authentication: 'none',
            tools: TOOLS.map((t) => t.name),
            documentation: `${base}/ai-assistants`,
            privacyPolicy: `${base}/privacy`,
            termsOfService: `${base}/terms`,
            openapi: `${base}/openapi.json`,
        })
    })

    // Proof that this domain's owner publishes the MCP server to the official MCP Registry (HTTP authentication,
    // https://github.com/modelcontextprotocol/registry). It is the PUBLIC half of a key pair; the private half is not in the repo.
    app.get('/.well-known/mcp-registry-auth', (_req, res) => {
        res.type('text/plain; charset=utf-8').set('Cache-Control', 'public, max-age=3600').send('v=MCPv1; k=ed25519; p=dDPntUqj6p/AMlBM7X+r4cDTLkVnBNr5bcwtTvP2aNE=\n')
    })

    // ChatGPT app directory domain check: OpenAI shows a token when the MCP server is connected in the developer
    // dashboard, and checks that this page returns exactly that token as plain text. Set OPENAI_APPS_CHALLENGE to it.
    // The token only proves who owns the domain; it is not a secret.
    app.get('/.well-known/openai-apps-challenge', (_req, res) => {
        const token = (process.env.OPENAI_APPS_CHALLENGE ?? '').trim()
        if (!token) return res.status(404).type('text/plain').send('Not configured')
        res.type('text/plain; charset=utf-8').set('Cache-Control', 'no-store').send(token)
    })

    const siteOrigins = allowedOrigins()

    app.post('/mcp', async (req, res) => {
        res.set('Access-Control-Allow-Headers', MCP_HEADERS)
        if (!originAllowed(req.headers.origin, siteOrigins)) {
            return res.status(403).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: `Origin ${String(req.headers.origin)} may not call this server.` } })
        }
        if (limited(req, res, 'mcp')) return
        const base = getCanonicalBaseUrl()
        const body = req.body
        if (Array.isArray(body)) {
            const out = (await Promise.all(body.slice(0, 20).map((m) => handleRpc(m, source, base)))).filter((r) => r !== null)
            return out.length ? res.json(out.map((r) => r!.body)) : res.status(202).end()
        }
        const mismatch = headerMismatch(req.headers, body)
        if (mismatch) return res.status(400).json({ jsonrpc: '2.0', id: body?.id ?? null, error: { code: -32020, message: mismatch } })
        const out = await handleRpc(body, source, base)
        return out ? res.status(out.status).json(out.body) : res.status(202).end()
    })

    // Stateless server: there is no event stream to open, which the protocol allows a server to say with 405.
    app.get('/mcp', (_req, res) => {
        res.set('Allow', 'POST').status(405).json({ error: `This is an MCP server. POST JSON-RPC to ${getCanonicalBaseUrl()}/mcp. How to add it to Claude or ChatGPT: ${getCanonicalBaseUrl()}/ai-assistants` })
    })
}
