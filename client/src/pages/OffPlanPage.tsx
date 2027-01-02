import type { ReactNode } from 'react'
import { Link, useRoute, useSearchParams } from 'wouter'
import {
    OFF_PLAN_CITIES, OFF_PLAN_KINDS, bedsName, filterOffPlan, isOffPlanCity, offPlanAreas, offPlanPath,
    type OffPlanCity, type OffPlanFilters, type OffPlanKind,
} from '@shared/off-plan'
import { REALEVR_WHATSAPP, waLink } from '@shared/whatsapp-contacts'
import { Button } from '@/components/ui/button'
import EmptyState from '@/components/ui/empty-state'
import Breadcrumbs from '@/components/seo/Breadcrumbs'
import { PageSeo } from '@/components/seo/PageSeo'
import OffPlanCard from '@/components/offplan/OffPlanCard'
import { getSiteUrl } from '@/lib/siteUrl'
import NotFound from '@/pages/not-found'

const BEDS = [0, 1, 2, 3, 4, 5]
const YEARS = [2026, 2027, 2028, 2029]
const DEVELOPER_MESSAGE = 'Hi RealEVR, I have an off-plan project. I’d like to send you the plans so buyers can walk through it.'

/** A whole number from the address bar, only when it is one of the choices on offer. */
const choice = (raw: string | null, allowed: number[]) => (raw !== null && raw !== '' && allowed.includes(Number(raw)) ? Number(raw) : undefined)

function readFilters(search: URLSearchParams, city?: OffPlanCity): OffPlanFilters {
    const kind = search.get('kind')
    const area = search.get('area') ?? undefined
    return {
        city,
        area: offPlanAreas(city).some((a) => a.area === area) ? area : undefined,
        kind: kind && Object.hasOwn(OFF_PLAN_KINDS, kind) ? (kind as OffPlanKind) : undefined,
        beds: choice(search.get('beds'), BEDS),
        year: choice(search.get('year'), YEARS),
        sort: search.get('sort') === 'price' ? 'price' : 'soonest',
    }
}

function Pick({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
    return (
        <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
            {label}
            <select value={value} onChange={(e) => onChange(e.target.value)} className="h-11 w-full rounded-lg border border-input bg-card px-3 text-base font-normal">{children}</select>
        </label>
    )
}

export default function OffPlanPage() {
    const [, params] = useRoute<{ city: string }>('/off-plan/:city')
    const cityParam = params?.city
    const [search, setSearch] = useSearchParams()
    if (cityParam && !isOffPlanCity(cityParam)) return <NotFound />
    const city = isOffPlanCity(cityParam) ? cityParam : undefined
    const filters = readFilters(search, city)
    const projects = filterOffPlan(filters)
    const cityName = city && OFF_PLAN_CITIES[city].name
    const path = city ? `/off-plan/${city}` : '/off-plan'
    const where = cityName ?? 'Kampala and Nairobi'
    const title = `Off-plan homes in ${where}`

    const set = (key: string, value: string) => {
        const next = new URLSearchParams(search)
        if (value) next.set(key, value)
        else next.delete(key)
        setSearch(next, { replace: true })
    }
    const tab = (active: boolean) => `flex min-h-11 items-center rounded-full border px-5 font-semibold transition-colors ${active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:border-foreground/40'}`

    return (
        <div className="container mx-auto px-4 py-10 sm:px-6">
            <PageSeo
                title={`${title} | RealEVR Estates`}
                description={`Compare off-plan projects in ${where} by area, price, bedrooms and handover date, then explore each building in 3D.`}
                canonicalPath={path}
                jsonLd={{
                    '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, url: `${getSiteUrl()}${path}`,
                    mainEntity: { '@type': 'ItemList', itemListElement: filterOffPlan({ city }).map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.name, url: `${getSiteUrl()}${offPlanPath(p)}` })) },
                }}
            />
            <Breadcrumbs trail={cityName ? [{ label: 'Home', path: '/' }, { label: 'Off-plan', path: '/off-plan' }, { label: cityName }] : [{ label: 'Home', path: '/' }, { label: 'Off-plan' }]} />
            <h1 className="font-display text-3xl font-bold md:text-4xl">{title}</h1>
            <p className="mt-2 max-w-2xl text-muted-foreground">Homes you can buy before they are finished. Turn each building around, open a level and step inside an example home.</p>

            <nav aria-label="City" className="mt-6 flex flex-wrap gap-2">
                <Link href="/off-plan" className={tab(!city)} aria-current={!city ? 'page' : undefined}>Both cities</Link>
                {(Object.keys(OFF_PLAN_CITIES) as OffPlanCity[]).map((c) => <Link key={c} href={`/off-plan/${c}`} className={tab(c === city)} aria-current={c === city ? 'page' : undefined}>{OFF_PLAN_CITIES[c].name}</Link>)}
            </nav>

            <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-5">
                <Pick label="Area" value={filters.area ?? ''} onChange={(v) => set('area', v)}>
                    <option value="">All areas</option>
                    {offPlanAreas(city).map((a) => <option key={a.area} value={a.area}>{a.area} ({a.count})</option>)}
                </Pick>
                <Pick label="Bedrooms" value={filters.beds?.toString() ?? ''} onChange={(v) => set('beds', v)}>
                    <option value="">Any</option>
                    {BEDS.map((b) => <option key={b} value={b}>{bedsName(b)}</option>)}
                </Pick>
                <Pick label="Handover" value={filters.year?.toString() ?? ''} onChange={(v) => set('year', v)}>
                    <option value="">Any year</option>
                    {YEARS.map((y) => <option key={y} value={y}>{y === 2029 ? '2029 or later' : y}</option>)}
                </Pick>
                <Pick label="Type" value={filters.kind ?? ''} onChange={(v) => set('kind', v)}>
                    <option value="">All types</option>
                    {Object.entries(OFF_PLAN_KINDS).map(([k, name]) => <option key={k} value={k}>{name}</option>)}
                </Pick>
                <Pick label="Sort by" value={filters.sort ?? 'soonest'} onChange={(v) => set('sort', v === 'price' ? v : '')}>
                    <option value="soonest">Soonest handover</option>
                    <option value="price">Lowest price</option>
                </Pick>
            </div>

            <p className="mb-4 mt-8 text-muted-foreground" aria-live="polite">{projects.length} {projects.length === 1 ? 'project' : 'projects'}</p>
            {projects.length ? (
                <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {projects.map((p) => <li key={p.slug} style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 380px' }}><OffPlanCard project={p} /></li>)}
                </ul>
            ) : (
                <EmptyState title="No projects match" actions={[{ label: 'Clear filters', href: path }, { label: 'Homes for sale', href: '/for-sale' }]}>Try another area, or allow a later handover.</EmptyState>
            )}

            <section className="mt-14 rounded-xl bg-primary p-6 text-primary-foreground md:p-10">
                <h2 className="font-display text-2xl font-bold">Selling off-plan?</h2>
                <p className="mt-2 max-w-2xl">Send us your drawings and we’ll replace the example model with your real building, homes and finishes.</p>
                <Button asChild variant="secondary" className="mt-5 h-12"><a href={waLink(REALEVR_WHATSAPP[0], DEVELOPER_MESSAGE)} target="_blank" rel="noopener noreferrer">Send your plans on WhatsApp</a></Button>
            </section>
        </div>
    )
}
