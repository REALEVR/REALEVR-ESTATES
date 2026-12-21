/**
 * The MCP server (Model Context Protocol, JSON-RPC 2.0 over Streamable HTTP, stateless, no sign-in) over the public
 * listings. Read-only: every tool only looks things up, so each is annotated readOnlyHint true, destructiveHint false.
 *
 * Speaks both generations of the protocol:
 *   - 2024-11-05 to 2025-11-25: the client calls `initialize` first and the server picks a version.
 *   - 2026-07-28: no handshake. Each request carries its version in params._meta, the server answers `server/discover`,
 *     and every result carries `resultType`. List results carry `ttlMs` and `cacheScope`.
 * Older clients ignore the extra fields, so results are the same shape for everyone.
 *
 * Directory rules this follows (Claude: claude.com/docs/connectors/building/review-criteria; ChatGPT:
 * developers.openai.com/apps-sdk/app-developer-guidelines): each tool has a title and explicit readOnlyHint,
 * destructiveHint and openWorldHint; descriptions say what the tool does and never tell the assistant how to behave;
 * errors say what to change; results are paged and structuredContent matches the declared outputSchema.
 */
import { populatedPlaces } from '../place-pages'
import { knowledgeFor } from '../gene/kevin-knowledge'
import {
    FILTER_CATEGORIES,
    LISTING_SCHEMA,
    MAX_LIMIT,
    MAX_OFFSET,
    PLACES_SCHEMA,
    PROPERTY_TYPES,
    SEARCH_RESULT_SCHEMA,
    SITE_NAME,
    isPublic,
    parseSearch,
    positive,
    publicListing,
    searchListings,
    type ListingSource,
    type PublicListing,
} from './listings'

export const MCP_VERSIONS = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
/** The newest version that still uses the initialize handshake: what an old client is offered when it asks for a version we don't know. */
const HANDSHAKE_DEFAULT = '2025-11-25'
const STATELESS_FROM = '2026-07-28'
export const SERVER_INFO = { name: 'realevr-estates', title: SITE_NAME, version: '1.1.0' }
const LIST_TTL_MS = 60 * 60 * 1000

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const

export const TOOLS = [
    {
        name: 'search_properties',
        title: 'Search homes',
        description:
            `Searches the homes currently available on ${SITE_NAME}: long-term rentals, furnished short stays (BnBs), homes for sale and bank sales, ` +
            'in African countries, each with a 360° virtual tour. Filter by place, category, property type, minimum bedrooms and price, or describe what ' +
            `you want in free text. Returns up to ${MAX_LIMIT} listings per call with price, place, key facts and the url of each listing page ` +
            '(tour, photos, map and owner contact). Pass nextOffset as offset to get the next page. Prices are in each listing\'s currency, UGX unless stated.',
        inputSchema: {
            type: 'object',
            properties: {
                q: { type: 'string', description: 'Free text, e.g. "furnished flat near the university".' },
                location: { type: 'string', description: 'Neighbourhood, city or country, e.g. "Kololo", "Nairobi".' },
                category: { type: 'string', enum: FILTER_CATEGORIES, description: 'rental_units, for_sale, furnished_houses (BnB) or bank_sales.' },
                type: { type: 'string', enum: PROPERTY_TYPES },
                bedrooms: { type: 'integer', minimum: 1, description: 'Minimum bedrooms.' },
                min_price: { type: 'number', minimum: 0 },
                max_price: { type: 'number', minimum: 0 },
                currency: { type: 'string', description: 'ISO code the price filters are in (default UGX).' },
                limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT },
                offset: { type: 'integer', minimum: 0, maximum: MAX_OFFSET, description: 'Skip this many results (from nextOffset of the previous page).' },
            },
        },
        outputSchema: SEARCH_RESULT_SCHEMA,
        annotations: { title: 'Search homes', ...READ_ONLY },
    },
    {
        name: 'get_property',
        title: 'Get one listing',
        description:
            `Returns the public details of one available ${SITE_NAME} listing by its id (from search_properties): price, place, rooms, size, amenities, ` +
            'description, whether it has a virtual tour, and the url of its page. Owner phone numbers and emails are not included; the listing page has the way to contact the owner.',
        inputSchema: { type: 'object', properties: { id: { type: 'integer', minimum: 1, description: 'The listing id from search_properties.' } }, required: ['id'] },
        outputSchema: LISTING_SCHEMA,
        annotations: { title: 'Get one listing', ...READ_ONLY },
    },
    {
        name: 'list_places',
        title: 'List places with homes',
        description: `Lists the countries and cities where ${SITE_NAME} currently has available homes, with how many in each and the url of each country page.`,
        inputSchema: { type: 'object', properties: {} },
        outputSchema: PLACES_SCHEMA,
        annotations: { title: 'List places with homes', ...READ_ONLY },
    },
    {
        name: 'real_estate_knowledge',
        title: 'Real estate facts and news',
        description:
            'Answers general questions about renting, buying and property rules in African countries, and recent real estate news, from published reports ' +
            `${SITE_NAME} has collected. Each answer names its sources. It does not search listings.`,
        inputSchema: {
            type: 'object',
            properties: { question: { type: 'string', description: 'e.g. "Can foreigners own land in Kenya?"' }, country: { type: 'string', description: 'Country name or ISO code, optional.' } },
            required: ['question'],
        },
        annotations: { title: 'Real estate facts and news', ...READ_ONLY },
    },
]

export const MCP_INSTRUCTIONS =
    `${SITE_NAME} is a property platform for Africa with a 360° virtual tour on every listing. The tools return only listings that are live on the site. ` +
    "Prices are in each listing's own currency. Each listing's url opens its page, where the tour, photos, map and the way to contact the owner are."

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

type ToolOutput = { text: string; data?: unknown; isError?: boolean }

function listingSummary(l: PublicListing): string {
    const beds = l.bedrooms ? `${l.bedrooms} bed` : ''
    const price = `${l.currency} ${l.price.toLocaleString('en-US')}${l.category === 'rental_units' ? ' per month' : l.category === 'furnished_houses' ? ' per night' : ''}`
    const place = `${l.location}${l.country && !l.location.toLowerCase().includes(l.country.toLowerCase()) ? `, ${l.country}` : ''}`
    return `- [${l.id}] ${l.title} | ${[beds, l.propertyType].filter(Boolean).join(' ')} | ${place} | ${price} | ${l.hasVirtualTour ? '360° tour | ' : ''}${l.url}`
}

async function searchTool(args: Record<string, unknown>, source: ListingSource, base: string): Promise<ToolOutput> {
    const page = searchListings(await source.getAllProperties(), parseSearch(args), base)
    if (!page.results.length) {
        const text = page.total
            ? `There are ${page.total} matches, but none from offset ${page.offset}. Use a smaller offset.`
            : `No available homes match that on ${SITE_NAME}. A wider place, a higher maximum price or fewer filters may find some. All homes: ${base}/properties`
        return { text, data: page }
    }
    const shown = `${page.offset + 1} to ${page.offset + page.results.length} of ${page.total}`
    const more = page.nextOffset !== null ? `\nMore results: call again with offset ${page.nextOffset}.` : ''
    return { text: `${shown} available homes on ${SITE_NAME}:\n${page.results.map(listingSummary).join('\n')}${more}`, data: page }
}

async function getPropertyTool(args: Record<string, unknown>, source: ListingSource, base: string): Promise<ToolOutput> {
    const id = positive(args.id)
    if (!id || !Number.isInteger(id)) return { text: 'id must be a whole number: the id of a listing from search_properties.', isError: true }
    const found = (await source.getAllProperties()).find((p) => Number(p.id) === id && isPublic(p))
    if (!found) return { text: `No available listing has id ${id}. It may have been let or sold; search_properties shows what is available now.`, isError: true }
    const l = publicListing(found, base)
    return { text: `${listingSummary(l)}\n${l.description}\nAmenities: ${l.amenities.join(', ') || 'not listed'}\nTour, photos, map and contact: ${l.url}`, data: l }
}

async function listPlacesTool(source: ListingSource, base: string): Promise<ToolOutput> {
    const places = populatedPlaces((await source.getAllProperties()).filter(isPublic))
    const text = places.length
        ? places.map((c) => `${c.name} (${c.count}): ${c.cities.map((x) => `${x.name} ${x.count}`).join(', ')} - ${base}/homes/${c.slug}`).join('\n')
        : 'No homes are listed yet.'
    return { text, data: { places } }
}

async function knowledgeTool(args: Record<string, unknown>, base: string): Promise<ToolOutput> {
    const question = typeof args.question === 'string' ? args.question.trim().slice(0, 300) : ''
    if (!question) return { text: 'question is required, e.g. "What are the rules for foreigners buying land in Kenya?"', isError: true }
    const country = typeof args.country === 'string' ? `${args.country.trim().slice(0, 60)} ` : ''
    const answer = await knowledgeFor(`${country}${question}`, null, { live: false })
    return { text: answer.trim() || `Nothing reliable on that yet. The guides ${SITE_NAME} has written are at ${base}/guides` }
}

async function callTool(name: string, args: Record<string, unknown>, source: ListingSource, base: string): Promise<ToolOutput> {
    switch (name) {
        case 'search_properties':
            return searchTool(args, source, base)
        case 'get_property':
            return getPropertyTool(args, source, base)
        case 'list_places':
            return listPlacesTool(source, base)
        case 'real_estate_knowledge':
            return knowledgeTool(args, base)
        default:
            throw new RpcError(-32602, `Unknown tool: ${name}. The tools are ${TOOLS.map((t) => t.name).join(', ')}.`)
    }
}

// ---------------------------------------------------------------------------
// JSON-RPC
// ---------------------------------------------------------------------------

export class RpcError extends Error {
    constructor(public code: number, message: string, public data?: unknown, public httpStatus = 200) {
        super(message)
    }
}

type RpcMessage = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: Record<string, any> }

/** The version a 2026-07-28-style request names in its _meta, if any. */
function requestedVersion(msg: RpcMessage): string | undefined {
    const v = msg.params?._meta?.['io.modelcontextprotocol/protocolVersion']
    return typeof v === 'string' ? v : undefined
}

async function toolsCall(params: Record<string, any> | undefined, source: ListingSource, base: string): Promise<object> {
    const name = String(params?.name ?? '')
    const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {}
    try {
        const out = await callTool(name, args, source, base)
        return { content: [{ type: 'text', text: out.text }], ...(out.data !== undefined && !out.isError ? { structuredContent: out.data } : {}), isError: !!out.isError }
    } catch (err) {
        if (err instanceof RpcError) throw err
        console.error('[mcp] tool failed:', name, err)
        return { content: [{ type: 'text', text: `${name} could not read the listings just now. Try again in a minute.` }], isError: true }
    }
}

async function dispatch(msg: RpcMessage, source: ListingSource, base: string): Promise<object> {
    const caps = { tools: { listChanged: false } }
    switch (msg.method) {
        case 'initialize': {
            const asked = String(msg.params?.protocolVersion ?? '')
            const known = MCP_VERSIONS.includes(asked) && asked < STATELESS_FROM
            return { protocolVersion: known ? asked : HANDSHAKE_DEFAULT, capabilities: caps, serverInfo: SERVER_INFO, instructions: MCP_INSTRUCTIONS }
        }
        case 'server/discover':
            return { supportedVersions: MCP_VERSIONS, capabilities: caps, serverInfo: SERVER_INFO, instructions: MCP_INSTRUCTIONS, ttlMs: LIST_TTL_MS, cacheScope: 'public' }
        case 'ping':
            return {}
        case 'tools/list':
            return { tools: TOOLS, ttlMs: LIST_TTL_MS, cacheScope: 'public' }
        case 'tools/call':
            return toolsCall(msg.params, source, base)
        default:
            throw new RpcError(-32601, `Method not found: ${String(msg.method)}`)
    }
}

/** One JSON-RPC message in, its response out (null for a notification, which gets no response). */
export async function handleRpc(msg: RpcMessage, source: ListingSource, base: string): Promise<{ body: object; status: number } | null> {
    const id = msg?.id
    const isNotification = id === undefined || id === null
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
        return { body: { jsonrpc: '2.0', id: id ?? null, error: { code: -32600, message: 'Invalid request: send a JSON-RPC 2.0 object with a method.' } }, status: 400 }
    }
    if (isNotification) return null // notifications/initialized, notifications/cancelled, ...
    try {
        const version = requestedVersion(msg)
        if (version !== undefined && !MCP_VERSIONS.includes(version)) {
            throw new RpcError(-32022, `Unsupported protocol version ${version}.`, { supported: MCP_VERSIONS, requested: version }, 400)
        }
        const result = await dispatch(msg, source, base)
        return { body: { jsonrpc: '2.0', id, result: { resultType: 'complete', ...result, _meta: { 'io.modelcontextprotocol/serverInfo': SERVER_INFO } } }, status: 200 }
    } catch (err) {
        const e = err instanceof RpcError ? err : new RpcError(-32603, 'Internal error')
        if (!(err instanceof RpcError)) console.error('[mcp] request failed:', msg.method, err)
        return { body: { jsonrpc: '2.0', id, error: { code: e.code, message: e.message, ...(e.data !== undefined ? { data: e.data } : {}) } }, status: e.httpStatus }
    }
}

/**
 * 2026-07-28 clients repeat the method (and the tool name) in Mcp-Method / Mcp-Name headers so proxies can route
 * without reading the body. When they are sent they must agree with the body; a mismatch is refused.
 */
export function headerMismatch(headers: Record<string, unknown>, msg: RpcMessage): string | null {
    const method = typeof headers['mcp-method'] === 'string' ? headers['mcp-method'] : undefined
    const name = typeof headers['mcp-name'] === 'string' ? headers['mcp-name'] : undefined
    if (method !== undefined && method !== msg?.method) return `Header mismatch: Mcp-Method header value '${method}' does not match body value '${String(msg?.method)}'`
    const bodyName = msg?.params?.name ?? msg?.params?.uri
    if (name !== undefined && bodyName !== undefined && name !== bodyName) return `Header mismatch: Mcp-Name header value '${name}' does not match body value '${String(bodyName)}'`
    return null
}

// ---------------------------------------------------------------------------
// Origin
// ---------------------------------------------------------------------------

const ASSISTANT_ORIGINS = ['https://claude.ai', 'https://claude.com', 'https://chatgpt.com', 'https://chat.openai.com']
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/

/**
 * The MCP transport rules say a server must check Origin, so a web page in someone's browser can't quietly drive it.
 * Requests with no Origin (Claude's and ChatGPT's servers, MCP clients, curl) pass. So do this site, the assistants' own
 * web apps, local tools such as the MCP Inspector, and anything in MCP_ALLOWED_ORIGINS. Anything else gets 403.
 */
export function originAllowed(origin: string | undefined, siteOrigins: ReadonlySet<string>): boolean {
    if (!origin) return true
    if (LOCAL.test(origin)) return true
    const extra = (process.env.MCP_ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    return siteOrigins.has(origin) || ASSISTANT_ORIGINS.includes(origin) || extra.includes(origin)
}
