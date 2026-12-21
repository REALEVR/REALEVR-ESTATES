import { useMemo } from 'react'
import { Link } from 'wouter'
import { useQuery } from '@tanstack/react-query'
import { Loader2, Map as MapIcon, MapPin } from 'lucide-react'
import type { AreaSummary } from '@shared/areas'
import { Button } from '@/components/ui/button'
import { PageSeo } from '@/components/seo/PageSeo'
import { getSiteUrl } from '@/lib/siteUrl'
import { categoryName } from '@/components/areas/areaFormat'

/** Every neighbourhood with homes listed, grouped by country and city, each linking to its guide. */
export default function AreasIndexPage() {
    const { data, isLoading, error } = useQuery<AreaSummary[]>({ queryKey: ['/api/areas'] })

    const groups = useMemo(() => {
        const m = new Map<string, AreaSummary[]>()
        for (const a of data ?? []) {
            const key = a.city ? `${a.city}, ${a.countryName}` : a.countryName
            m.set(key, [...(m.get(key) ?? []), a])
        }
        return Array.from(m.entries()).sort((x, y) => y[1].length - x[1].length)
    }, [data])

    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Neighbourhood guides',
        url: `${getSiteUrl()}/areas`,
        hasPart: (data ?? []).slice(0, 50).map((a) => ({ '@type': 'WebPage', name: `Homes in ${a.name}`, url: `${getSiteUrl()}${a.path}` })),
    }

    return (
        <div className="container mx-auto px-6 py-10">
            <PageSeo
                title="Neighbourhood guides: homes by area | RealEVR Estates"
                description="Pick a neighbourhood first. See how many homes are listed in each area, their price ranges and where they are on the map."
                canonicalPath="/areas"
                jsonLd={jsonLd}
            />
            <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-3xl font-bold">Neighbourhood guides</h1>
                    <p className="mt-1 max-w-2xl text-muted-foreground">
                        People choose an area before a house. Each guide shows the homes listed there, their prices and where they are.
                    </p>
                </div>
                <Button asChild variant="outline" size="sm">
                    <Link href="/map">
                        <MapIcon className="mr-1.5 h-4 w-4" /> Search on the map
                    </Link>
                </Button>
            </div>

            {isLoading ? (
                <div className="flex justify-center py-16">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
            ) : error ? (
                <p className="text-red-600">We couldn't load the areas. Please try again in a moment.</p>
            ) : groups.length === 0 ? (
                <p className="text-muted-foreground">No neighbourhoods yet. They appear here as homes are listed with their area named.</p>
            ) : (
                groups.map(([where, areas]) => (
                    <section key={where} className="mb-10" aria-label={where}>
                        <h2 className="mb-3 text-lg font-semibold">{where}</h2>
                        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {areas.map((a) => (
                                <li key={a.path}>
                                    <Link
                                        href={a.path}
                                        className="flex h-full flex-col rounded-xl border p-4 transition-colors hover:border-accent hover:bg-secondary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                                    >
                                        <span className="flex items-center gap-1.5 font-semibold">
                                            <MapPin className="h-4 w-4 text-accent" aria-hidden="true" /> {a.name}
                                        </span>
                                        <span className="mt-1 text-sm text-muted-foreground">
                                            {a.count} {a.count === 1 ? 'home' : 'homes'}
                                            {' · '}
                                            {Object.entries(a.categories)
                                                .sort((x, y) => y[1] - x[1])
                                                .map(([c, n]) => `${n} ${categoryName(c).toLowerCase()}`)
                                                .join(', ')}
                                        </span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </section>
                ))
            )}
        </div>
    )
}
