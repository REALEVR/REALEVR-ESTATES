/**
 * Request limits for the open listings API and the MCP server.
 *
 * Claude and ChatGPT call the MCP server from their own servers, so every Claude user's searches arrive from a handful
 * of Anthropic addresses and every ChatGPT user's from a handful of OpenAI ones. One limit per address, sized for one
 * person or script, would block all of them at once. So the assistants' published outbound ranges get a far higher
 * limit than everyone else:
 *
 *   - Anthropic: 160.79.104.0/21 (https://claude.com/docs/connectors/building/authentication, "reachable from")
 *   - OpenAI: the prefixes in https://openai.com/chatgpt-connectors.json, fetched once a day; they change over time
 *   - AI_ASSISTANT_CIDRS: extra comma-separated IPv4 ranges, for another assistant or if a published list moves
 *
 * The address comes from clientIp (CF-Connecting-IP, else the first X-Forwarded-For entry). Someone could forge that
 * header to get the higher limit; everything here is public, read-only and cheap, so that is an acceptable cost.
 * Held in memory per server copy, like the site's other limits (server/lib/security.ts).
 */
import type { Request, Response } from 'express'
import { clientIp } from '../lib/security'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

export const LIMITS = {
    /** A person or a script calling the REST API. */
    api: 60,
    /** A person's own MCP client (Cursor, Claude Code, the MCP Inspector) from their own address. */
    mcp: 120,
    /** All of one assistant's users together, through its few outbound addresses. */
    assistant: 3000,
} as const

const ANTHROPIC_CIDRS = ['160.79.104.0/21']
const OPENAI_RANGES_URL = 'https://openai.com/chatgpt-connectors.json'

// ---------------------------------------------------------------------------
// IPv4 ranges
// ---------------------------------------------------------------------------

type Range = { base: number; mask: number }

function ipv4ToInt(ip: string): number | null {
    const m = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i.exec(ip.trim())
    if (!m) return null
    const parts = m.slice(1).map(Number)
    if (parts.some((n) => n > 255)) return null
    return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0
}

export function parseCidr(cidr: string): Range | null {
    const [ip, bitsText] = cidr.trim().split('/')
    const base = ipv4ToInt(ip ?? '')
    const bits = bitsText === undefined ? 32 : Number(bitsText)
    if (base === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return null
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
    return { base: (base & mask) >>> 0, mask }
}

function inRanges(ip: string, ranges: Range[]): boolean {
    const n = ipv4ToInt(ip)
    if (n === null) return false
    return ranges.some((r) => ((n & r.mask) >>> 0) === r.base)
}

/** Every IPv4 CIDR anywhere in a JSON document. The OpenAI file's exact layout isn't documented, only that it lists prefixes. */
export function cidrsInJson(doc: unknown): string[] {
    const found: string[] = []
    const walk = (v: unknown): void => {
        if (typeof v === 'string') {
            if (/^\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2}$/.test(v.trim())) found.push(v.trim())
        } else if (Array.isArray(v)) v.forEach(walk)
        else if (v && typeof v === 'object') Object.values(v).forEach(walk)
    }
    walk(doc)
    return found
}

const fixedRanges = (): Range[] =>
    [...ANTHROPIC_CIDRS, ...(process.env.AI_ASSISTANT_CIDRS ?? '').split(',')].map(parseCidr).filter((r): r is Range => r !== null)

let openAiRanges: Range[] = []
let openAiFetchedAt = 0
let openAiFetching = false

/** Refresh OpenAI's list in the background when it's a day old. A failure keeps the last list (or none) and tries again later. */
function refreshOpenAiRanges(now: number): void {
    if (openAiFetching || now - openAiFetchedAt < DAY || process.env.NODE_ENV === 'test') return
    openAiFetching = true
    openAiFetchedAt = now
    fetch(OPENAI_RANGES_URL, { signal: AbortSignal.timeout(5000) })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((doc) => {
            const ranges = cidrsInJson(doc).map(parseCidr).filter((r): r is Range => r !== null)
            if (ranges.length) openAiRanges = ranges
        })
        .catch((err) => {
            console.warn('[public-api] could not refresh ChatGPT address ranges:', err instanceof Error ? err.message : err)
            openAiFetchedAt = now - DAY + 60 * MINUTE // try again in an hour
        })
        .finally(() => {
            openAiFetching = false
        })
}

export function isAssistantAddress(ip: string, now = Date.now()): boolean {
    refreshOpenAiRanges(now)
    return inRanges(ip, fixedRanges()) || inRanges(ip, openAiRanges)
}

// ---------------------------------------------------------------------------
// The limiter
// ---------------------------------------------------------------------------

const hits = new Map<string, { count: number; resetAt: number }>()

/** Count this request. Returns true (and has already answered 429) when the caller is over its limit. */
export function limited(req: Request, res: Response, kind: 'api' | 'mcp'): boolean {
    const ip = clientIp(req)
    const now = Date.now()
    const assistant = isAssistantAddress(ip, now)
    const limit = assistant ? LIMITS.assistant : LIMITS[kind]
    const key = `${assistant ? 'assistant' : kind}:${ip}`
    const row = hits.get(key)
    if (!row || row.resetAt < now) {
        hits.set(key, { count: 1, resetAt: now + MINUTE })
        if (hits.size > 5000) hits.forEach((v, k) => v.resetAt < now && hits.delete(k))
        return false
    }
    row.count++
    if (row.count <= limit) return false
    const retry = Math.max(1, Math.ceil((row.resetAt - now) / 1000))
    res.status(429).set('Retry-After', String(retry)).json({ error: `Too many requests: up to ${limit} a minute from one address. Try again in ${retry} seconds.` })
    return true
}

/** For tests. */
export function resetLimits(): void {
    hits.clear()
}
