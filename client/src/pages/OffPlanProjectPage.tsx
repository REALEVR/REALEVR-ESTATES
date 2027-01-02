import { useRoute } from 'wouter'
import { ExternalLink } from 'lucide-react'
import {
    OFF_PLAN_CHECKED, OFF_PLAN_CITIES, OFF_PLAN_KINDS, bedsName, filterOffPlan, findOffPlanProject, offPlanBeds, offPlanPath, offPlanPrice, offPlanTypePrice,
    type OffPlanProject,
} from '@shared/off-plan'
import Breadcrumbs from '@/components/seo/Breadcrumbs'
import { PageSeo } from '@/components/seo/PageSeo'
import OffPlanCard from '@/components/offplan/OffPlanCard'
import DeveloperWalkthrough from '@/components/offplan/DeveloperWalkthrough'
import OffPlanExplorer from '@/components/offplan/OffPlanExplorer'
import { OFF_PLAN_MEDIA } from '@shared/off-plan/media'
import { getSiteUrl } from '@/lib/siteUrl'
import NotFound from '@/pages/not-found'

const SIMILAR = 4
const checked = new Date(OFF_PLAN_CHECKED).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** Only facts the source gives; anything unpublished is left out rather than guessed. */
function facts(p: OffPlanProject): Array<[string, string]> {
    const sizes = Object.entries(p.sizes ?? {}).map(([beds, m2]) => `${bedsName(Number(beds))} ${m2} m²`).join(', ')
    const rows: Array<[string, string | undefined]> = [
        ['Developer', p.developer],
        ['Address', p.road && `${p.road}, ${p.area}`],
        ['Type', OFF_PLAN_KINDS[p.kind]],
        ['Homes on offer', p.kind === 'office' ? undefined : offPlanBeds(p)],
        ['Handover', p.completion?.label ?? 'Not published'],
        ['Deposit', p.depositPct ? `${p.depositPct}%` : undefined],
        ['Storeys', p.floors && `${p.floors}`],
        ['Towers', p.towers && `${p.towers}`],
        ['Total homes', p.units && `${p.units}`],
        ['Prices', Object.keys(p.prices ?? {}).map((b) => `${bedsName(Number(b))} ${offPlanTypePrice(p, Number(b))?.replace('From', 'from')}`).join('; ') || undefined],
        ['Smallest sizes', sizes || undefined],
        ['Amenities', p.amenities?.join(', ')],
    ].map(([k, v]) => [k as string, v ? String(v) : undefined])
    return rows.filter((r): r is [string, string] => Boolean(r[1]))
}

const similarTo = (p: OffPlanProject) => {
    const others = filterOffPlan({ city: p.city }).filter((o) => o.slug !== p.slug)
    return [...others.filter((o) => o.area === p.area), ...others.filter((o) => o.area !== p.area)].slice(0, SIMILAR)
}

export default function OffPlanProjectPage() {
    const [, params] = useRoute<{ city: string; slug: string }>('/off-plan/:city/:slug')
    const p = findOffPlanProject(params?.city, params?.slug)
    if (!p) return <NotFound />
    const place = OFF_PLAN_CITIES[p.city]
    const media = OFF_PLAN_MEDIA[p.slug]
    const url = `${getSiteUrl()}${offPlanPath(p)}`
    return (
        <div className="container mx-auto px-4 py-10 sm:px-6">
            <PageSeo
                title={`${p.name}, ${p.area}: off-plan in ${place.name} | RealEVR Estates`}
                description={`${p.name} in ${p.area}, ${place.name}. ${offPlanBeds(p)}. ${offPlanPrice(p)}. Explore an example of the building in 3D.`}
                canonicalPath={offPlanPath(p)}
                jsonLd={{ '@context': 'https://schema.org', '@type': 'Place', name: p.name, url, address: { '@type': 'PostalAddress', ...(p.road ? { streetAddress: p.road } : {}), addressLocality: `${p.area}, ${place.name}`, addressCountry: place.country } }}
            />
            <Breadcrumbs trail={[{ label: 'Home', path: '/' }, { label: 'Off-plan', path: '/off-plan' }, { label: place.name, path: `/off-plan/${p.city}` }, { label: p.name }]} />
            <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
                <div>
                    <h1 className="font-display text-3xl font-bold md:text-4xl">{p.name}</h1>
                    <p className="mt-1 text-muted-foreground">{p.area}, {place.name}</p>
                </div>
                <p className="font-display text-2xl font-semibold">{offPlanPrice(p)}</p>
            </div>

            {media && <DeveloperWalkthrough key={`walk-${p.slug}`} media={media} projectName={p.name} />}
            <OffPlanExplorer key={p.slug} project={p} />

            <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
                <section>
                    <h2 className="font-display text-2xl font-semibold">What is published</h2>
                    <dl className="mt-4 divide-y divide-border border-y border-border">
                        {facts(p).map(([k, v]) => <div key={k} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-4 py-3"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}
                    </dl>
                    {p.note && <p className="mt-4">{p.note}</p>}
                </section>
                <section>
                    <h2 className="font-display text-2xl font-semibold">Where this comes from</h2>
                    <ul className="mt-4 space-y-2">
                        {p.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-11 items-center gap-1.5 font-medium underline underline-offset-4">{s.name}<ExternalLink className="h-4 w-4" aria-hidden="true" /></a></li>)}
                    </ul>
                    <p className="mt-3 text-sm text-muted-foreground">Read on {checked}. Prices and dates change, and RealEVR has not inspected this project. Have a lawyer check the land title and the developer’s approvals before you pay.</p>
                </section>
            </div>

            <section className="mt-14">
                <h2 className="mb-4 font-display text-2xl font-semibold">More off-plan in {place.name}</h2>
                <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">{similarTo(p).map((o) => <li key={o.slug}><OffPlanCard project={o} /></li>)}</ul>
            </section>
        </div>
    )
}
