import { useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'wouter'
import { useQuery } from '@tanstack/react-query'
import { List, Loader2, MapPin } from 'lucide-react'
import type { Property } from '@shared/schema'
import { hasPin, listingsInBounds, type AreaSummary, type Bounds } from '@shared/areas'
import { FILTER_CATEGORIES, filtersFromSearch, matchesFilters } from '@shared/property-filters'
import { Button } from '@/components/ui/button'
import PropertyCard from '@/components/home/PropertyCard'
import ListingsMap from '@/components/maps/ListingsMap'
import { PageSeo } from '@/components/seo/PageSeo'

const CATEGORY_TABS: Array<{ value: string; label: string }> = [
    { value: '', label: 'All' },
    { value: 'rental_units', label: 'For rent' },
    { value: 'furnished_houses', label: 'BnBs' },
    { value: 'for_sale', label: 'For sale' },
    { value: 'bank_sales', label: 'Bank sales' },
]
const BED_OPTIONS = [0, 1, 2, 3, 4]
const MAX_LIST = 60

/**
 * Search homes on a map: move or zoom the map and the list shows the homes in view. Filters live in the address
 * (/map?cat=rental_units&beds=2&max=3000000) like /properties, so a search can be shared. Only homes whose owner
 * saved a pin are on the map; the rest are counted and linked so none are hidden.
 */
export default function MapSearchPage() {
    const [searchParams] = useSearchParams()
    const [, navigate] = useLocation()
    const filters = useMemo(() => filtersFromSearch(searchParams), [searchParams])
    const [bounds, setBounds] = useState<Bounds | null>(null)
    const [activeId, setActiveId] = useState<number | null>(null)
    const [fitToPins, setFitToPins] = useState(true)

    const listings = useQuery<Property[]>({ queryKey: ['/api/properties'] })
    const areas = useQuery<AreaSummary[]>({ queryKey: ['/api/areas'] })

    const matching = useMemo(
        () => (listings.data ?? []).filter((p) => p.title?.trim() && p.isAvailable !== false && matchesFilters(p, filters)),
        [listings.data, filters],
    )
    const pinned = useMemo(() => matching.filter((p) => hasPin(p)), [matching])
    const inView = bounds ? listingsInBounds(pinned, bounds) : pinned
    const unpinned = matching.length - pinned.length

    const setParam = (key: string, value: string) => {
        const next = new URLSearchParams(searchParams)
        if (value) next.set(key, value)
        else next.delete(key)
        setFitToPins(true)
        navigate(`/map${next.toString() ? `?${next}` : ''}`, { replace: true })
    }
    const listHref = `/properties${searchParams.toString() ? `?${searchParams}` : ''}`

    return (
        <div className="container mx-auto px-4 py-6 md:px-6 md:py-8">
            <PageSeo
                title="Map search: homes for rent and sale in Kampala and beyond | RealEVR Estates"
                description="Find rentals, BnBs and homes for sale on a map. Move the map to see the homes in that neighbourhood, each with a virtual tour."
                canonicalPath="/map"
            />
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="flex items-center gap-2 text-2xl font-bold md:text-3xl">
                        <MapPin className="h-6 w-6 text-accent" aria-hidden="true" /> Search on the map
                    </h1>
                    <p className="mt-1 text-sm text-muted-foreground">Move or zoom the map. The list shows the homes in view.</p>
                </div>
                <Button asChild variant="outline" size="sm">
                    <Link href={listHref}>
                        <List className="mr-1.5 h-4 w-4" /> Show as a list
                    </Link>
                </Button>
            </div>

            <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
                {CATEGORY_TABS.filter((t) => !t.value || FILTER_CATEGORIES.includes(t.value)).map((t) => (
                    <Button
                        key={t.value || 'all'}
                        size="sm"
                        variant={(filters.category ?? '') === t.value ? 'default' : 'outline'}
                        aria-pressed={(filters.category ?? '') === t.value}
                        onClick={() => setParam('cat', t.value)}
                    >
                        {t.label}
                    </Button>
                ))}
                <label className="ml-1 flex items-center gap-1.5 text-sm">
                    <span className="text-muted-foreground">Bedrooms</span>
                    <select
                        className="rounded-md border bg-background px-2 py-1.5 text-sm"
                        value={filters.bedrooms ?? 0}
                        onChange={(e) => setParam('beds', e.target.value === '0' ? '' : e.target.value)}
                    >
                        {BED_OPTIONS.map((b) => (
                            <option key={b} value={b}>
                                {b === 0 ? 'Any' : `${b}+`}
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            {listings.isLoading ? (
                <div className="flex justify-center py-24">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
            ) : listings.error ? (
                <p className="py-12 text-center text-red-600">We couldn't load the homes. Please try again in a moment.</p>
            ) : (
                <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
                    <div className="lg:sticky lg:top-20 lg:self-start">
                        <ListingsMap
                            listings={pinned}
                            height="min(70vh, 560px)"
                            fitToPins={fitToPins}
                            activeId={activeId}
                            onSelect={setActiveId}
                            onBoundsChange={setBounds}
                        />
                        <p className="mt-2 text-xs text-muted-foreground">
                            {pinned.length} of {matching.length} matching {matching.length === 1 ? 'home has' : 'homes have'} a map pin.
                            {unpinned > 0 && (
                                <>
                                    {' '}
                                    <Link href={listHref} className="text-accent underline-offset-2 hover:underline">
                                        See the other {unpinned} in the list
                                    </Link>
                                    .
                                </>
                            )}
                        </p>
                    </div>

                    <section aria-live="polite" aria-label="Homes in view">
                        <h2 className="mb-3 text-lg font-semibold">
                            {inView.length} {inView.length === 1 ? 'home' : 'homes'} in this part of the map
                        </h2>
                        {inView.length === 0 ? (
                            <div className="rounded-xl border p-8 text-center text-sm text-muted-foreground">
                                No pinned homes here. Zoom out, move the map, or{' '}
                                <Link href={listHref} className="text-accent hover:underline">
                                    browse the list
                                </Link>
                                .
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                                {inView.slice(0, MAX_LIST).map((p) => (
                                    <div
                                        key={p.id}
                                        onMouseEnter={() => setActiveId(p.id)}
                                        onFocus={() => setActiveId(p.id)}
                                        className={activeId === p.id ? 'rounded-xl ring-2 ring-accent ring-offset-2' : undefined}
                                    >
                                        <PropertyCard property={p} />
                                    </div>
                                ))}
                            </div>
                        )}
                        {inView.length > MAX_LIST && (
                            <p className="mt-4 text-sm text-muted-foreground">Showing the first {MAX_LIST}. Zoom in to narrow it down.</p>
                        )}
                    </section>
                </div>
            )}

            {(areas.data?.length ?? 0) > 0 && (
                <section className="mt-12" aria-label="Area guides">
                    <h2 className="mb-3 text-lg font-semibold">Browse by neighbourhood</h2>
                    <div className="flex flex-wrap gap-2">
                        {areas.data!.slice(0, 24).map((a) => (
                            <Link key={a.path} href={a.path} className="rounded-full border px-4 py-1.5 text-sm hover:bg-secondary">
                                {a.name} ({a.count})
                            </Link>
                        ))}
                        <Link href="/areas" className="rounded-full px-4 py-1.5 text-sm text-accent hover:underline">
                            All areas
                        </Link>
                    </div>
                </section>
            )}
        </div>
    )
}
