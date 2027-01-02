/**
 * Dynamic sitemap generation (sitemaps.org + Google image extension).
 */

import { OFF_PLAN_CHECKED, OFF_PLAN_PROJECTS, offPlanPath } from '../shared/off-plan'
import { GUIDES } from '../shared/guides'
import { COMPARE_REVIEWED, COMPARISONS } from '../shared/compare'

export type SitemapUrlEntry = {
    loc: string
    changefreq?: string
    priority?: string
    lastmod?: string
    images?: Array<{ loc: string; title: string }>
}

/** Minimal property shape for sitemap (avoids tight coupling to ORM types). */
export type PropertyForSitemap = {
    id: number | string
    title: string
    imageUrl: string
}

export function getCanonicalBaseUrl(): string {
    const raw = (process.env.BASE_URL || 'http://localhost:5000').trim()
    if (!raw.startsWith('http://') && !raw.startsWith('https://')) {
        console.warn('[sitemap] BASE_URL should include scheme (https://). Using as-is.')
    }
    return raw.replace(/\/$/, '')
}

export function escapeXml(s: string): string {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
}

export function toAbsoluteUrl(base: string, urlOrPath: string): string {
    if (!urlOrPath) return ''
    if (/^https?:\/\//i.test(urlOrPath)) return urlOrPath
    const p = urlOrPath.startsWith('/') ? urlOrPath : `/${urlOrPath}`
    return `${base}${p}`
}

function pathToLoc(base: string, path: string): string {
    if (path === '/') return `${base}/`
    return `${base}${path.startsWith('/') ? path : `/${path}`}`
}

const STATIC_PATHS: Array<{ path: string; changefreq: string; priority: string }> = [
    { path: '/', changefreq: 'weekly', priority: '1.0' },
    { path: '/bnbs', changefreq: 'daily', priority: '0.9' },
    { path: '/rental-units', changefreq: 'daily', priority: '0.9' },
    { path: '/for-sale', changefreq: 'daily', priority: '0.9' },
    { path: '/off-plan', changefreq: 'weekly', priority: '0.9' },
    { path: '/off-plan/kampala', changefreq: 'weekly', priority: '0.8' },
    { path: '/off-plan/nairobi', changefreq: 'weekly', priority: '0.8' },
    { path: '/bank-sales', changefreq: 'daily', priority: '0.9' },
    { path: '/featured-properties', changefreq: 'daily', priority: '0.9' },
    { path: '/membership', changefreq: 'weekly', priority: '0.6' },
    { path: '/privacy', changefreq: 'monthly', priority: '0.3' },
    { path: '/terms', changefreq: 'monthly', priority: '0.3' },
    { path: '/auction-terms', changefreq: 'monthly', priority: '0.3' },
    { path: '/bidder-vetting', changefreq: 'monthly', priority: '0.3' },
    { path: '/legal', changefreq: 'monthly', priority: '0.3' },
    { path: '/partners', changefreq: 'monthly', priority: '0.5' },
    { path: '/become-a-partner', changefreq: 'weekly', priority: '0.6' },
    { path: '/careers', changefreq: 'weekly', priority: '0.5' },
    { path: '/fees', changefreq: 'monthly', priority: '0.4' },
    { path: '/partner-terms', changefreq: 'monthly', priority: '0.3' },
    { path: '/acceptable-use', changefreq: 'monthly', priority: '0.3' },
    { path: '/aml-sanctions', changefreq: 'monthly', priority: '0.3' },
    { path: '/data-rights', changefreq: 'monthly', priority: '0.3' },
    { path: '/legal/regions', changefreq: 'monthly', priority: '0.3' },
    { path: '/host-responsibly', changefreq: 'monthly', priority: '0.4' },
    { path: '/afcon-hosts', changefreq: 'weekly', priority: '0.7' },
    { path: '/about', changefreq: 'monthly', priority: '0.5' },
    { path: '/how-it-works', changefreq: 'monthly', priority: '0.5' },
    { path: '/help', changefreq: 'monthly', priority: '0.4' },
    { path: '/contact', changefreq: 'monthly', priority: '0.5' },
    { path: '/ai-assistants', changefreq: 'monthly', priority: '0.5' },
    { path: '/trust-safety', changefreq: 'monthly', priority: '0.4' },
    { path: '/agent/register', changefreq: 'monthly', priority: '0.5' },
    { path: '/cookies', changefreq: 'monthly', priority: '0.3' },
    { path: '/refund-policy', changefreq: 'monthly', priority: '0.3' },
    { path: '/properties', changefreq: 'daily', priority: '0.7' },
    { path: '/map', changefreq: 'daily', priority: '0.6' },
    { path: '/areas', changefreq: 'daily', priority: '0.6' },
    { path: '/guides', changefreq: 'weekly', priority: '0.7' },
    { path: '/compare', changefreq: 'monthly', priority: '0.6' },
]

export function getStaticSitemapEntries(base: string): SitemapUrlEntry[] {
    const pages = STATIC_PATHS.map(({ path, changefreq, priority }) => ({
        loc: pathToLoc(base, path),
        changefreq,
        priority,
    }))
    // Guides carry their own last-updated date, which search engines use to decide when to come back.
    const guides = GUIDES.map((g) => ({ loc: pathToLoc(base, `/guides/${g.slug}`), lastmod: g.updated, changefreq: 'monthly', priority: '0.7' }))
    const compares = COMPARISONS.map((c) => ({ loc: pathToLoc(base, `/compare/${c.slug}`), lastmod: COMPARE_REVIEWED, changefreq: 'monthly', priority: '0.6' }))
    const offPlan = OFF_PLAN_PROJECTS.map((p) => ({ loc: pathToLoc(base, offPlanPath(p)), lastmod: OFF_PLAN_CHECKED, changefreq: 'monthly', priority: '0.6' }))
    return [...pages, ...guides, ...compares, ...offPlan]
}

/** Rejects ids that would produce broken URLs such as /property/NaN. */
export function isValidSitemapPropertyId(id: unknown): boolean {
    if (id === null || id === undefined) return false
    const str = String(id).trim()
    return str !== '' && str !== 'NaN' && str !== 'undefined' && str !== 'null'
}

export function propertyToSitemapEntry(base: string, property: PropertyForSitemap): SitemapUrlEntry {
    const id = String(property.id)
    const loc = pathToLoc(base, `/property/${id}`)
    const imgLoc = toAbsoluteUrl(base, property.imageUrl)
    const images =
        imgLoc.length > 0
            ? [
                  {
                      loc: imgLoc,
                      title: property.title.slice(0, 200),
                  },
              ]
            : undefined

    return {
        loc,
        changefreq: 'weekly',
        priority: '0.8',
        images,
    }
}

export function buildSitemapXml(entries: SitemapUrlEntry[]): string {
    const lines: string[] = [
        `<?xml version="1.0" encoding="UTF-8"?>`,
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"`,
        `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">`,
    ]

    for (const e of entries) {
        lines.push('  <url>')
        lines.push(`    <loc>${escapeXml(e.loc)}</loc>`)
        if (e.lastmod) lines.push(`    <lastmod>${escapeXml(e.lastmod)}</lastmod>`)
        if (e.changefreq) lines.push(`    <changefreq>${escapeXml(e.changefreq)}</changefreq>`)
        if (e.priority) lines.push(`    <priority>${escapeXml(e.priority)}</priority>`)
        if (e.images?.length) {
            for (const img of e.images) {
                lines.push('    <image:image>')
                lines.push(`      <image:loc>${escapeXml(img.loc)}</image:loc>`)
                lines.push(`      <image:title>${escapeXml(img.title)}</image:title>`)
                lines.push('    </image:image>')
            }
        }
        lines.push('  </url>')
    }

    lines.push('</urlset>')
    return lines.join('\n')
}

/**
 * AI crawlers / answer-engine bots (ChatGPT, Claude, Perplexity, Google's AI
 * features, common-crawl-derived training sets) that a site owner might
 * plausibly want to allow or block by name, rather than relying only on the
 * generic `User-agent: *` block. Listed explicitly and set to Allow: / here
 * — the goal of the AEO pass this ships with (see llms.txt) is to be findable
 * and citable by these systems, not blocked from them. Functionally this is
 * no different from the `*` block below (nothing here is disallowed there
 * either), but naming them explicitly is the documented best practice for
 * signaling intent, since a future change to the `*` block won't silently
 * start blocking a bot this file was written to welcome.
 */
const AI_CRAWLER_USER_AGENTS = [
    'GPTBot', // OpenAI
    'ChatGPT-User', // OpenAI, on-demand browsing
    'OAI-SearchBot', // OpenAI search
    'ClaudeBot', // Anthropic
    'anthropic-ai', // Anthropic
    'Claude-Web', // Anthropic, on-demand browsing
    'PerplexityBot', // Perplexity
    'Perplexity-User', // Perplexity, on-demand browsing
    'Google-Extended', // Google's AI training/features opt-in signal
    'CCBot', // Common Crawl (feeds many LLM training sets)
    'Bytespider', // ByteDance
    'Amazonbot', // Amazon
    'cohere-ai', // Cohere
    'Claude-SearchBot', // Anthropic search
    'Claude-User', // Anthropic, on-demand browsing
    'Applebot-Extended', // Apple's AI opt-in signal
    'Meta-ExternalAgent', // Meta
    'Meta-ExternalFetcher', // Meta, on-demand
    'DuckAssistBot', // DuckDuckGo AI answers
    'MistralAI-User', // Mistral, on-demand
    'YouBot', // You.com
    'Diffbot', // Diffbot
]

export function buildRobotsTxt(base: string): string {
    const lines = [
        'User-agent: *',
        'Disallow: /api/',
        'Disallow: /admin',
        'Disallow: /auth',
        'Disallow: /dashboard',
        'Disallow: /profile',
        'Disallow: /agent/dashboard',
        'Disallow: /test-page',
        'Disallow: /verify-email',
        '',
    ]

    // AI / answer-engine crawlers — explicitly welcomed, same disallow list
    // as everyone else (no /api, /admin, /dashboard, etc.), so listings and
    // content pages are crawlable but private/functional routes are not.
    for (const ua of AI_CRAWLER_USER_AGENTS) {
        lines.push(`User-agent: ${ua}`)
        lines.push('Disallow: /api/')
        lines.push('Disallow: /admin')
        lines.push('Disallow: /dashboard')
        lines.push('Disallow: /agent/dashboard')
        lines.push('Allow: /')
        lines.push('')
    }

    lines.push(`Sitemap: ${base}/sitemap.xml`)
    lines.push('')

    return lines.join('\n')
}
