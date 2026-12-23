import type { OffPlanCity, OffPlanKind, OffPlanProject } from './types'
import { KAMPALA_PROJECTS } from './kampala'
import { NAIROBI_PROJECTS } from './nairobi'

import { bedsName, offPlanMoney } from './format'

export * from './types'
export * from './format'

/** The day the facts below were last read from their sources. Shown on every project. */
export const OFF_PLAN_CHECKED = '2026-12-23'

export const OFF_PLAN_CITIES: Record<OffPlanCity, { name: string; country: string }> = {
    kampala: { name: 'Kampala', country: 'Uganda' },
    nairobi: { name: 'Nairobi', country: 'Kenya' },
}

export const OFF_PLAN_KINDS: Record<OffPlanKind, string> = { apartment: 'Apartments', villa: 'Villas', office: 'Offices' }

export const OFF_PLAN_PROJECTS: readonly OffPlanProject[] = [...KAMPALA_PROJECTS, ...NAIROBI_PROJECTS]

/** Rough rates used only to put prices in different currencies in order. Never shown to anyone. */
const UNITS_PER_USD = { USD: 1, UGX: 3600, KES: 129 } as const

export const isOffPlanCity = (v: unknown): v is OffPlanCity => typeof v === 'string' && Object.hasOwn(OFF_PLAN_CITIES, v)

export const offPlanPath = (p: Pick<OffPlanProject, 'city' | 'slug'>) => `/off-plan/${p.city}/${p.slug}`

export const findOffPlanProject = (city?: string, slug?: string) => OFF_PLAN_PROJECTS.find((p) => p.city === city && p.slug === slug)

export interface OffPlanFilters {
    city?: OffPlanCity
    area?: string
    kind?: OffPlanKind
    beds?: number
    /** Handover year; 2029 means 2029 or later. */
    year?: number
    sort?: 'soonest' | 'price'
}

const LAST_YEAR = 2029
const NO_DATE = 999_999
const whenReady = (p: OffPlanProject) => (p.completion ? p.completion.year * 100 + (p.completion.month ?? 12) : NO_DATE)
const orderPrice = (p: OffPlanProject) => (p.priceFrom ? p.priceFrom.amount / UNITS_PER_USD[p.priceFrom.currency] : Infinity)

export function filterOffPlan(f: OffPlanFilters, projects: readonly OffPlanProject[] = OFF_PLAN_PROJECTS): OffPlanProject[] {
    const rank = f.sort === 'price' ? orderPrice : whenReady
    return projects
        .filter((p) => !f.city || p.city === f.city)
        .filter((p) => !f.area || p.area === f.area)
        .filter((p) => !f.kind || p.kind === f.kind)
        .filter((p) => f.beds === undefined || p.beds.includes(f.beds))
        .filter((p) => !f.year || (p.completion && (f.year >= LAST_YEAR ? p.completion.year >= LAST_YEAR : p.completion.year === f.year)))
        .sort((a, b) => {
            const [x, y] = [rank(a), rank(b)]
            return x === y ? a.name.localeCompare(b.name) : x < y ? -1 : 1
        })
}

/** Areas with projects in a city, busiest first. */
export function offPlanAreas(city?: OffPlanCity): Array<{ area: string; count: number }> {
    const counts = new Map<string, number>()
    for (const p of OFF_PLAN_PROJECTS) if (!city || p.city === city) counts.set(p.area, (counts.get(p.area) ?? 0) + 1)
    return Array.from(counts, ([area, count]) => ({ area, count })).sort((a, b) => b.count - a.count || a.area.localeCompare(b.area))
}

export const offPlanPrice = (p: Pick<OffPlanProject, 'priceFrom'>) => (p.priceFrom ? `From ${offPlanMoney(p.priceFrom.amount, p.priceFrom.currency)}` : 'Price on request')

/** The published starting price for one size of home, if there is one. */
export function offPlanTypePrice(p: Pick<OffPlanProject, 'priceFrom' | 'prices'>, beds: number): string | undefined {
    const amount = p.prices?.[beds]
    return amount && p.priceFrom ? `From ${offPlanMoney(amount, p.priceFrom.currency)}` : undefined
}

export function offPlanBeds(p: Pick<OffPlanProject, 'beds' | 'kind'>): string {
    if (p.kind === 'office') return 'Offices'
    if (!p.beds.length) return 'Home sizes not published'
    const min = Math.min(...p.beds)
    const max = Math.max(...p.beds)
    if (min === max) return bedsName(min)
    return min === 0 ? `Studio to ${bedsName(max)}` : `${min} to ${max} bedrooms`
}
