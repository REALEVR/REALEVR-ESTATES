import { Link } from 'wouter'
import { Heart } from 'lucide-react'
import PropertyCard from '@/components/home/PropertyCard'
import EmptyState from '@/components/ui/empty-state'
import { PageSeo } from '@/components/seo/PageSeo'
import { useProperties } from '@/hooks/usePropertyData'
import { useSavedHomes } from '@/lib/saved-homes'

/**
 * /saved: the homes someone tapped the heart on, newest first. Kept on this device with no
 * sign-in (lib/saved-homes.ts), so a first-time visitor can shortlist homes and come back.
 */
export default function SavedHomesPage() {
    const { ids } = useSavedHomes()
    const { data: properties, isLoading } = useProperties()
    const byId = new Map((properties ?? []).map((p) => [String(p.id), p]))
    // Keep the order they were saved in; skip a home that has since been taken down.
    const saved = ids.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p)

    return (
        <section className="mx-auto max-w-[1500px] px-4 py-8 md:px-8 md:py-12">
            <PageSeo title="Saved homes | RealEVR Estates" description="The homes you saved on RealEVR Estates." canonicalPath="/saved" />
            <h1 className="font-display text-3xl font-bold tracking-tight text-foreground md:text-4xl">Your saved homes</h1>
            <p className="mt-1 text-sm text-muted-foreground">
                The homes you liked, all in one place. They stay on this phone, and you don't need an account.
            </p>

            <div className="mt-8">
                {isLoading ? (
                    <p className="text-sm text-muted-foreground">Loading your homes…</p>
                ) : saved.length === 0 ? (
                    <EmptyState title="Nothing saved yet" actions={[{ label: 'Browse homes', href: '/properties' }]}>
                        <span className="inline-flex items-center gap-1">
                            Tap the <Heart className="inline h-4 w-4" aria-hidden="true" /> on any home you like and it will wait for you here.
                        </span>
                    </EmptyState>
                ) : (
                    <>
                        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                            {saved.map((p) => (
                                <PropertyCard key={p.id} property={p} />
                            ))}
                        </div>
                        <div className="mt-10 text-center">
                            <Link href="/properties" className="font-semibold text-foreground underline underline-offset-4">
                                Keep looking
                            </Link>
                        </div>
                    </>
                )}
            </div>
        </section>
    )
}
