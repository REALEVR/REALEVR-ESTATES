/**
 * GENE Platform — shared multi-provider AI reply helper.
 *
 * Every conversational surface in this app (the public floating assistant,
 * GENE's public chat, and the signed-in personal agent) used to each carry
 * its own copy of "call Anthropic" — three near-identical implementations,
 * and only one provider, so a single missing/invalid/rate-limited
 * ANTHROPIC_API_KEY silently degraded all of them to canned replies at
 * once. This module replaces all three: one place that knows how to get a
 * real AI reply, tries multiple providers in order, and never throws.
 *
 * Order: Anthropic Claude -> OpenAI (ChatGPT) -> Google Gemini -> null.
 * Each of the three env vars below is independently optional; whichever
 * are actually set get tried, in that order, and the first one to return a
 * real reply wins. Callers get back either `{ reply, provider }` or `null`
 * (meaning: none configured, or all failed) - null means "fall back to
 * your own canned/templated response," never "show a broken/unconfigured
 * error to a visitor." That graceful-degrade contract is unchanged from
 * before; what's new is three chances to avoid needing it instead of one.
 */

import { getGeminiClient } from '../lib/gemini'

export interface AiChatMessage {
    role: 'user' | 'assistant'
    text: string
}

export type AiProvider = 'anthropic' | 'openai' | 'gemini'

// A provider that says "bad key", "no credits" or "that model is gone" will say the same thing on the next request, so it is
// left alone for a while instead of being tried (and waited for) on every message. Other failures are tried again at once.
const RESTING = new Map<AiProvider, number>()
const REST_MS: Record<'bad' | 'limit', number> = { bad: 60 * 60_000, limit: 60_000 } // a new key restarts the site, which clears this

export function isProviderResting(provider: AiProvider, now = Date.now()): boolean {
    const until = RESTING.get(provider)
    if (until === undefined) return false
    if (until <= now) {
        RESTING.delete(provider)
        return false
    }
    return true
}

/** Rest a provider after a failure that will repeat. Returns how it was classified (for the log). */
export function noteProviderFailure(provider: AiProvider, status: number | undefined, body = '', now = Date.now()): 'bad' | 'limit' | null {
    const text = body.toLowerCase()
    let kind: 'bad' | 'limit' | null = null
    if (status === 401 || status === 403 || status === 404) kind = 'bad'
    else if (status === 429) kind = /insufficient_quota|no credits|credit_balance|billing/.test(text) ? 'bad' : 'limit'
    if (kind) RESTING.set(provider, now + REST_MS[kind])
    return kind
}

export function resetProviderRest(): void {
    RESTING.clear()
}

// Nobody waits a minute for a chat reply. A service that takes longer than this is skipped and rested for a minute, and
// Kevin answers from the listings himself if none is quick enough.
const REPLY_TIMEOUT_MS = 10_000
const GEMINI_BUDGET_MS = 14_000
const isTimeout = (err: unknown) => /^(TimeoutError|AbortError)$/.test(String((err as Error)?.name)) || /aborted|timed? ?out/i.test(String((err as Error)?.message))

async function callAnthropic(systemPrompt: string, history: AiChatMessage[], message: string, maxTokens = 500): Promise<string | null> {
    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey?.startsWith('sk-ant-')) return null // unset, or a placeholder: nothing to ask

    try {
        const messages = [
            ...history.slice(-8).map((m) => ({ role: m.role, content: m.text })),
            { role: 'user' as const, content: message },
        ]
        const response = await fetch('https://api.anthropic.com/v1/messages', {
            signal: AbortSignal.timeout(REPLY_TIMEOUT_MS),
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-api-key': apiKey,
                'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
                // Set ANTHROPIC_MODEL to change it (e.g. a larger model for richer answers).
                model: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5-20251001',
                max_tokens: maxTokens,
                system: systemPrompt,
                messages,
            }),
        })
        if (!response.ok) {
            const body = await response.text()
            noteProviderFailure('anthropic', response.status, body)
            console.error('[gene/ai-provider] Anthropic error', response.status, body)
            return null
        }
        const data: any = await response.json()
        const textBlocks: string[] = Array.isArray(data?.content)
            ? data.content.filter((b: any) => b?.type === 'text').map((b: any) => b.text)
            : []
        const reply = textBlocks.join('\n').trim()
        return reply.length > 0 ? reply : null
    } catch (err) {
        if (isTimeout(err)) noteProviderFailure('anthropic', 429)
        console.error('[gene/ai-provider] Anthropic call failed:', err)
        return null
    }
}

async function callOpenAi(systemPrompt: string, history: AiChatMessage[], message: string, maxTokens = 500): Promise<string | null> {
    const apiKey = process.env.OPENAI_API_KEY
    if (!apiKey) return null

    try {
        const messages = [
            { role: 'system', content: systemPrompt },
            ...history.slice(-8).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.text })),
            { role: 'user', content: message },
        ]
        const response = await fetch('https://api.openai.com/v1/chat/completions', {
            signal: AbortSignal.timeout(REPLY_TIMEOUT_MS),
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
                model: 'gpt-4o-mini',
                max_tokens: maxTokens,
                messages,
            }),
        })
        if (!response.ok) {
            const body = await response.text()
            noteProviderFailure('openai', response.status, body)
            console.error('[gene/ai-provider] OpenAI error', response.status, body)
            return null
        }
        const data: any = await response.json()
        const reply = typeof data?.choices?.[0]?.message?.content === 'string' ? data.choices[0].message.content.trim() : ''
        return reply.length > 0 ? reply : null
    } catch (err) {
        if (isTimeout(err)) noteProviderFailure('openai', 429)
        console.error('[gene/ai-provider] OpenAI call failed:', err)
        return null
    }
}

// Google retires Gemini models without much warning ("no longer available to new users"). GEMINI_MODEL picks one; otherwise these
// are tried in order, then whatever flash models Google lists as current, and the first that works is kept until the server restarts.
const GEMINI_MODELS = ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.0-flash']
// For conversation: 3.1 light answers in about a second every time; 3.5 light sometimes stalls for five; the full flash models took 20 or more
// (measured December 2026).
export const GEMINI_CHAT_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest']
// A model that stalled, was busy or is gone goes to the back of the line for a while; then the quickest one is asked first again.
const modelRest = new Map<string, number>()
const restModel = (model: string, ms: number) => void modelRest.set(model, Date.now() + ms)
let discovered: { at: number; names: string[] } | null = null

/** The Gemini models the photo check tries, best first. */
export function geminiModelCandidates(): string[] {
    const wanted = (process.env.GEMINI_MODEL || '').trim()
    return Array.from(new Set([...(wanted ? [wanted] : []), ...GEMINI_MODELS]))
}

/** The Gemini models a chat reply tries, quickest first. */
export function geminiChatModels(): string[] {
    const all = Array.from(new Set([...GEMINI_CHAT_MODELS, ...geminiModelCandidates()]))
    const resting = (m: string) => (modelRest.get(m) ?? 0) > Date.now()
    return [...all.filter((m) => !resting(m)), ...all.filter(resting)]
}

const versionOf = (name: string) => parseFloat(name.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? '0')

/** The plain "flash" models Google lists right now, newest first (asked at most once an hour). */
export async function discoverGeminiModels(ai: { models: { list: (params?: object) => Promise<AsyncIterable<{ name?: string; supportedActions?: string[] }>> } }): Promise<string[]> {
    if (discovered && Date.now() - discovered.at < 3_600_000) return discovered.names
    try {
        const names: string[] = []
        for await (const m of await ai.models.list({ config: { pageSize: 100 } })) {
            const name = String(m.name ?? '').replace(/^models\//, '')
            const can = !m.supportedActions || m.supportedActions.includes('generateContent')
            if (/^gemini-\d+(\.\d+)?-flash$/.test(name) && can) names.push(name)
        }
        names.sort((x, y) => versionOf(y) - versionOf(x))
        discovered = { at: Date.now(), names }
        return names
    } catch (err) {
        console.error('[gene/ai-provider] Could not ask Google which Gemini models exist:', err)
        return []
    }
}

/** How long one model may keep a person waiting before a second is asked as well. */
const HEDGE_MS = 1_800

/**
 * Ask the models in order, but never sit waiting for one that has stalled: after a moment the next is asked too and the
 * first good answer wins (the other is cancelled). `stop` means no other model would do better.
 */
export async function firstToAnswer<T>(
    models: string[],
    attempt: (model: string, cancelled: AbortSignal) => Promise<{ value?: T; stop?: boolean }>,
    hedgeMs = HEDGE_MS
): Promise<{ value?: T; stop?: boolean }> {
    const running = new Map<string, { answer: Promise<{ model: string; value?: T; stop?: boolean }>; cancel: AbortController }>()
    const queue = [...models]
    let stopped = false
    const start = () => {
        const model = queue.shift()!
        const cancel = new AbortController()
        running.set(model, { cancel, answer: attempt(model, cancel.signal).then((r) => ({ model, ...r })) })
    }
    while (running.size > 0 || (queue.length > 0 && !stopped)) {
        if (running.size === 0) start()
        const mayAsk = queue.length > 0 && !stopped && running.size < 2
        let timer: ReturnType<typeof setTimeout> | undefined
        const answers: Promise<{ model: string; value?: T; stop?: boolean } | null>[] = Array.from(running.values(), (r) => r.answer)
        const got = await Promise.race(mayAsk ? [...answers, new Promise<null>((done) => (timer = setTimeout(() => done(null), hedgeMs)))] : answers)
        clearTimeout(timer)
        if (!got) {
            start()
            continue
        }
        running.delete(got.model)
        if (got.value !== undefined) {
            running.forEach((r) => r.cancel.abort())
            return { value: got.value }
        }
        if (got.stop) stopped = true
    }
    return { stop: stopped }
}

export function resetGeminiState(): void {
    modelRest.clear()
    discovered = null
}

type GeminiClient = NonNullable<ReturnType<typeof getGeminiClient>>

export async function callGeminiWith(ai: GeminiClient, systemPrompt: string, history: AiChatMessage[], message: string, maxTokens = 500, timeoutMs = 8_000): Promise<string | null> {
    const deadline = Date.now() + GEMINI_BUDGET_MS
    const prompt = [
        ...history.slice(-8).map((m) => `${m.role === 'user' ? 'Visitor' : 'You'}: ${m.text}`),
        `Visitor: ${message}`,
    ].join('\n')
    const tried = new Set<string>()
    let busy = false
    let gone = false

    const attemptModel = async (model: string, cancelled?: AbortSignal): Promise<{ value?: string; stop?: boolean }> => {
        tried.add(model)
        const left = Math.min(timeoutMs, deadline - Date.now())
        if (left < 500) return { stop: true }
        try {
            const response = await ai.models.generateContent({
                model,
                contents: prompt,
                config: { systemInstruction: systemPrompt, maxOutputTokens: Math.max(maxTokens, 256), abortSignal: cancelled ? AbortSignal.any([cancelled, AbortSignal.timeout(left)]) : AbortSignal.timeout(left) },
            })
            const reply = (response.text || '').trim()
            return reply.length > 0 ? { value: reply } : { stop: true }
        } catch (err) {
            if (cancelled?.aborted) return {} // another model answered first
            const status = Number((err as { status?: number })?.status) || undefined
            // Busy, slow or at its own limit (Google counts each model separately): try another model, not the same one again.
            if (status === 429 || status === 500 || status === 503 || (!status && isTimeout(err))) {
                busy = true
                restModel(model, 60_000)
                console.error(`[gene/ai-provider] Gemini ${model} is ${status ? `busy (${status})` : 'too slow'}; trying the next one`)
                return {}
            }
            if (status === 404) {
                gone = true
                restModel(model, 6 * 60 * 60_000)
                console.error(`[gene/ai-provider] Gemini model ${model} is not available; trying the next one`)
                return {}
            }
            // Bad key, no quota, anything else: no other model will do better.
            noteProviderFailure('gemini', status, String((err as Error)?.message ?? ''))
            console.error('[gene/ai-provider] Gemini call failed:', err)
            return { stop: true }
        }
    }

    const r = await firstToAnswer(geminiChatModels(), attemptModel)
    if (r.value) return r.value
    if (r.stop && !busy) return null
    // None of the models we know worked. If any was simply gone, ask Google what exists now.
    if (gone && !busy && !isProviderResting('gemini')) {
        for (const model of await discoverGeminiModels(ai as never)) {
            if (tried.has(model)) continue
            const found = await attemptModel(model)
            if (found.value) return found.value
            if (found.stop) return null
        }
    }
    // Busy is not broken: leave it alone for a minute, not ten.
    noteProviderFailure('gemini', busy ? 429 : 404)
    console.error(busy ? '[gene/ai-provider] Gemini is too busy right now' : '[gene/ai-provider] Gemini has none of the models we know or list; set GEMINI_MODEL to a current one')
    return null
}

async function callGemini(systemPrompt: string, history: AiChatMessage[], message: string, maxTokens = 500): Promise<string | null> {
    const ai = getGeminiClient()
    if (!ai) return null
    return callGeminiWith(ai, systemPrompt, history, message, maxTokens)
}

/**
 * Tries Claude, then ChatGPT, then Gemini - first one actually configured
 * AND successful wins. `history` is recent conversation turns (both AI
 * providers get up to the last 8; Gemini has no separate "system" message
 * concept in this SDK call shape, so its history is folded into the prompt
 * text instead of a system field, same effect).
 */
export async function getAiReply(
    systemPrompt: string,
    message: string,
    history: AiChatMessage[] = [],
    /** A spoken answer is a sentence or two: asking for fewer tokens makes it arrive sooner. */
    maxTokens = 500
): Promise<{ reply: string; provider: AiProvider } | null> {
    if (!isProviderResting('anthropic')) {
        const anthropicReply = await callAnthropic(systemPrompt, history, message, maxTokens)
        if (anthropicReply) return { reply: anthropicReply, provider: 'anthropic' }
    }

    if (!isProviderResting('openai')) {
        const openAiReply = await callOpenAi(systemPrompt, history, message, maxTokens)
        if (openAiReply) return { reply: openAiReply, provider: 'openai' }
    }

    if (!isProviderResting('gemini')) {
        const geminiReply = await callGemini(systemPrompt, history, message, maxTokens)
        if (geminiReply) return { reply: geminiReply, provider: 'gemini' }
    }

    return null
}
