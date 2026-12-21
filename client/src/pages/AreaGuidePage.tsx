import { useMemo } from 'react'
import { Link, useRoute } from 'wouter'
import { useQuery } from '@tanstack/react-query'
import { BedDouble, Home as HomeIcon, Loader2, Map as MapIcon, MapPin, Video } from 'lucide-react'
import type { Property } from '@shared/schema'
import { listingArea, listingsInArea, summarizeArea, type AreaSummary } from '@shared/areas'
import { areaEditorial } from '@shared/area-editorial'
import { buildBreadcrumbJsonLd } from '@shared/seo'
import { Button } from '@/components/ui/button'
import PropertyCard from '@/components/home/PropertyCard'
import ListingsMap from '@/components/maps/ListingsMap'
import { PageSeo } from '@/components/seo/PageSeo'
import { getSiteUrl } from '@/lib/siteUrl'
import { categoryName, describeRange } from '@/components/areas/areaFormat'

function Fact({ icon: Icon, label, value }: { icon: typeof HomeIcon; label: string; value: string }) {
    return (
        <div className="rounded-xl border bg-card p-4">
            <div className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-muted-foreground">
                <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
            </div>
            <div className="mt-1 text-xl font-semibold">{value}</div>
        </div>
    )
}

/**
 * "Homes in Kyanja": a guide to one neighbourhood, built from the listings there. Every fact on it is counted from
 * those listings. Written words about the area come from shared/area-editorial.ts and only show once a person has
 * written them.
 */
export default function AreaGuidePage() {
    const [, params] = useRoute<{ country: string; area: string }>('/areas/:country/:area')
    const countrySlug = (params?.country ?? '').toLowerCase()
    const areaSlug = (params?.area ?? '').toLowerCase()

    const listings = useQuery<Property[]>({ queryKey: ['/api/properties'] })
    const areas = useQuery<AreaSummary[]>({ queryKey: ['/api/areas'] })

    const homes = useMemo(
        () => listingsInArea((listings.data ?? []).filter((p) => p.title?.trim() && p.isAvailable !== false), countrySlug, areaSlug),
        [listings.data, countrySlug, areaSlug],
    )
    const ref = homes.length ? listingArea(homes[0]) : undefined
    const summary = ref ? summarizeArea(ref, homes) : null
    const editorial = areaEditorial(countrySlug, areaSlug)

    if (listings.isLoading) {
        return (
            <div className="container mx-auto flex min-h-[50vh] items-center justify-center px-6 py-16">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        )
    }
    if (listings.error) {
        return <p className="container mx-auto px-6 py-16 text-center text-red-600">We couldn't load the homes. Please try again in a moment.</p>
    }
    if (!summary || !ref) {
        return (
            <div className="container mx-auto px-6 py-16 text-center">
                <PageSeo title="Area not found | RealEVR Estates" description="No homes are listed in this area yet." canonicalPath="/areas" />
                <h1 className="mb-2 text-2xl font-semibold">No homes are listed in this area yet</h1>
                <p className="mb-6 text-muted-foreground">Try another neighbourhood, or search on the map.</p>
                <div className="flex justify-center gap-3">
                    <Button asChild>
                        <Link href="/areas">All areas</Link>
                    </Button>
                    <Button asChild variant="outline">
                        <Link href="/map">Map search</Link>
                    </Button>
                </div>
            </div>
        )
    }

    const where = summary.city ? `${summary.name}, ${summary.city}` : `${summary.name}, ${summary.countryName}`
    const title = `Homes in ${where}: rent, BnBs and for sale | RealEVR Estates`
    const description = `${summary.count} ${summary.count === 1 ? 'home' : 'homes'} listed in ${summary.name}, with prices, a map and virtual tours.`
    const site = getSiteUrl()
    const nearby = (areas.data ?? []).filter((a) => a.path !== summary.path && a.countryCode === summary.countryCode && (!summary.city || a.city === summary.city)).slice(0, 12)
    const categoryOrder = Object.entries(summary.categories).sort((a, b) => b[1] - a[1])

    const jsonLd = [
        {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: `Homes in ${where}`,
            description,
            url: `${site}${summary.path}`,
            about: {
                '@type': 'Place',
                name: summary.name,
                ...(summary.center ? { geo: { '@type': 'GeoCoordinates', latitude: summary.center.lat, longitude: summary.center.lng } } : {}),
                containedInPlace: { '@type': 'Place', name: summary.city ?? summary.countryName },
            },
            mainEntity: {
                '@type': 'ItemList',
                numberOfItems: homes.length,
                itemListElement: homes.slice(0, 20).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${site}/property/${p.id}`, name: p.title })),
            },
        },
        buildBreadcrumbJsonLd(site, [
            { name: 'Home', path: '/' },
            { name: 'Areas', path: '/areas' },
            { name: summary.name, path: summary.path },
        ]),
    ]

    return (
        <div className="container mx-auto px-6 py-10">
            <PageSeo title={title} description={description} canonicalPath={summary.path} jsonLd={jsonLd} />
            <nav aria-label="Breadcrumb" className="mb-3 text-sm text-muted-foreground">
                <Link href="/areas" className="hover:underline">
                    Areas
                </Link>
                {' / '}
                <span>{summary.name}</span>
            </nav>
            <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="flex items-center gap-2 text-3xl font-bold">
                        <MapPin className="h-7 w-7 text-accent" aria-hidden="true" /> Homes in {where}
                    </h1>
                    {editorial?.intro && <p className="mt-2 max-w-2xl text-muted-foreground">{editorial.intro}</p>}
                </div>
                <Button asChild variant="outline" size="sm">
                    <Link href="/map">
                        <MapIcon className="mr-1.5 h-4 w-4" /> Search on the map
                    </Link>
                </Button>
            </div>

            <section aria-label="At a glance" className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
                <Fact icon={HomeIcon} label="Homes listed" value={String(summary.count)} />
                <Fact icon={BedDouble} label="Bedrooms" value={summary.bedrooms ? (summary.bedrooms.min === summary.bedrooms.max ? String(summary.bedrooms.min) : `${summary.bedrooms.min} – ${summary.bedrooms.max}`) : '—'} />
                <Fact icon={Video} label="With a virtual tour" value={String(summary.withTour)} />
                <Fact icon={MapPin} label="On the map" value={String(summary.pinned)} />
            </section>

            <div className="mb-10 grid gap-6 lg:grid-cols-2">
                <section aria-labelledby="prices-heading" className="rounded-xl border p-5">
                    <h2 id="prices-heading" className="mb-3 text-lg font-semibold">
                        Prices listed here
                    </h2>
                    {summary.prices.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No prices listed yet.</p>
                    ) : (
                        <dl className="space-y-2 text-sm">
                            {summary.prices.map((r) => (
                                <div key={`${r.category}-${r.currency}`} className="flex flex-wrap justify-between gap-x-4">
                                    <dt className="font-medium">
                                        {categoryName(r.category)} <span className="text-muted-foreground">({r.count})</span>
                                    </dt>
                                    <dd className="text-muted-foreground">{describeRange(r)}</dd>
                                </div>
                            ))}
                        </dl>
                    )}
                    <p className="mt-3 text-xs text-muted-foreground">From the asking prices of the homes listed on RealEVR today, not a market valuation.</p>
                    {(summary.propertyTypes.length > 0 || summary.amenities.length > 0) && (
                        <div className="mt-4 space-y-2 text-sm">
                            {summary.propertyTypes.length > 0 && (
                                <p>
                                    <span className="font-medium">Types: </span>
                                    {summary.propertyTypes.map((t) => `${t.name} (${t.count})`).join(', ')}
                                </p>
                            )}
                            {summary.amenities.length > 0 && (
                                <p>
                                    <span className="font-medium">Often listed with: </span>
                                    {summary.amenities.map((a) => a.name).join(', ')}
                                </p>
                            )}
                        </div>
                    )}
                </section>

                <section aria-label={`Map of homes in ${summary.name}`}>
                    {summary.pinned > 0 ? (
                        <ListingsMap listings={homes} height={340} />
                    ) : (
                        <div className="flex h-full min-h-[200px] items-center justify-center rounded-xl border p-6 text-center text-sm text-muted-foreground">
                            None of the homes here has a map pin yet.
                        </div>
                    )}
                </section>
            </div>

            {editorial && (editorial.goodFor?.length || editorial.gettingAround || editorial.nearby?.length) ? (
                <section aria-labelledby="about-heading" className="mb-10 rounded-xl border p-5">
                    <h2 id="about-heading" className="mb-3 text-lg font-semibold">
                        About {summary.name}
                    </h2>
                    <div className="space-y-2 text-sm">
                        {editorial.goodFor?.length ? <p><span className="font-medium">Good for: </span>{editorial.goodFor.join(', ')}</p> : null}
                        {editorial.gettingAround && <p><span className="font-medium">Getting around: </span>{editorial.gettingAround}</p>}
                        {editorial.nearby?.length ? <p><span className="font-medium">Nearby: </span>{editorial.nearby.join(', ')}</p> : null}
                        {editorial.updated && <p className="text-xs text-muted-foreground">Checked {editorial.updated}</p>}
                    </div>
                </section>
            ) : null}

            <section aria-labelledby="homes-heading">
                <h2 id="homes-heading" className="mb-1 text-xl font-semibold">
                    Homes in {summary.name}
                </h2>
                <p className="mb-4 text-sm text-muted-foreground">{categoryOrder.map(([c, n]) => `${n} ${categoryName(c).toLowerCase()}`).join(' · ')}</p>
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {homes.map((p) => (
                        <PropertyCard key={p.id} property={p} />
                    ))}
                </div>
            </section>

            {nearby.length > 0 && (
                <section className="mt-12" aria-label="More areas">
                    <h2 className="mb-3 text-lg font-semibold">More areas{summary.city ? ` in ${summary.city}` : ''}</h2>
                    <div className="flex flex-wrap gap-2">
                        {nearby.map((a) => (
                            <Link key={a.path} href={a.path} className="rounded-full border px-4 py-1.5 text-sm hover:bg-secondary">
                                {a.name} ({a.count})
                            </Link>
                        ))}
                    </div>
                </section>
            )}
        </div>
    )
}
