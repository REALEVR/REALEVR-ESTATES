import { useEffect, useMemo, useState } from 'react'
import EmptyState from '@/components/ui/empty-state'
import { Link } from 'wouter'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import Hero from '@/components/home/Hero'
import ListFreeHero from '@/components/home/ListFreeHero'
import FreeListingBand from '@/components/home/FreeListingBand'
import AfconStaysBand from '@/components/home/AfconStaysBand'
import { usePlace } from '@/lib/place'
import Reveal from '@/components/motion/Reveal'
import FilterBar from '@/components/home/FilterBar'
import FeaturedTour from '@/components/home/FeaturedTour'
import FeaturedProperties from '@/components/home/FeaturedProperties'
import PropertyCard from '@/components/home/PropertyCard'
import CountrySpotsStrip from '@/components/home/CountrySpotsStrip'
import HowItWorks from '@/components/home/HowItWorks'
import PlatformVideo from '@/components/home/PlatformVideo'
import DownloadApp from '@/components/home/DownloadApp'
import { useHasBankSales, useProperties } from '@/hooks/usePropertyData'
import type { Property } from '@shared/schema'
import { PageSeo } from '@/components/seo/PageSeo'
import { getSiteUrl } from '@/lib/siteUrl'
import { CATEGORY_PAGE_META, SITE_NAME } from '@shared/seo'
import FaqSection from "@/components/seo/FaqSection";
import { useNearMe } from '@/hooks/useNearMe'
import { LocateFixed } from 'lucide-react'

// Property category labels for display
const categoryLabels = {
    rental_units: 'Rental Units',
    rental: 'Rental Units',
    furnished_houses: 'Furnished Houses (BnBs)',
    for_sale: 'Properties For Sale',
    bank_sales: 'Bank Sales',
}

const FIRST_SCREEN_CARDS = 6

export default function Home() {
    const [activeTab, setActiveTab] = useState('all')
    const hasBankSales = useHasBankSales()
    // Defaults to the house background image; an admin-configured video (set via
    // /admin/properties) overrides it once /api/video-settings resolves.
    const [heroVideoUrl, setHeroVideoUrl] = useState('')

    const { data: properties, isLoading, error } = useProperties()
    const { abroad, place } = usePlace()
    const nearMe = useNearMe()

    // Fetch video settings
    useEffect(() => {
        const fetchVideoSettings = async () => {
            try {
                const response = await fetch('/api/video-settings')
                if (response.ok) {
                    const data = await response.json()
                    setHeroVideoUrl(data.heroVideoUrl)
                    console.log('Video URL updated:', data.heroVideoUrl)
                }
            } catch (error) {
                console.log('Using default video URL', error)
            }
        }

        fetchVideoSettings()
    }, [])

    // Debug logging for properties
   

    const homeJsonLd = useMemo(() => {
        const site = getSiteUrl()
        return [
            {
                '@context': 'https://schema.org',
                '@type': 'WebSite',
                name: SITE_NAME,
                url: `${site}/`,
                description: CATEGORY_PAGE_META.home.description,
                // Points at the Hero's location filter (Hero.tsx), which opens the rental results for that place.
                potentialAction: {
                    '@type': 'SearchAction',
                    target: {
                        '@type': 'EntryPoint',
                        urlTemplate: `${site}/rental-units?location={search_term_string}`,
                    },
                    'query-input': 'required name=search_term_string',
                },
            },
            {
                '@context': 'https://schema.org',
                '@type': 'Organization',
                name: SITE_NAME,
                url: `${site}/`,
                logo: `${site}/favicon.png`,
                areaServed: 'UG',
                contactPoint: {
                    '@type': 'ContactPoint',
                    email: 'support@realevr.com',
                    contactType: 'customer support',
                    areaServed: 'UG',
                },
            },
        ]
        // Note: no `sameAs` social profile URLs here — Footer.tsx's social
        // icons are still placeholder `#` links (no real accounts connected
        // yet), and inventing URLs for schema.org would be a fabricated
        // claim search engines and answer engines could pick up as fact.
        // Add real profile URLs here the moment real accounts exist — see
        // the AI employee agent system's "content agents" section in
        // GENE_PLATFORM.md for the same gap noted from the other direction.
    }, [])

    // Group properties by category, filtering out those with no name/title
    const filteredProperties = (properties || []).filter((p) => p.title && p.title.trim() !== '')
    const propertyCategories = {
        all: filteredProperties,
        rental_units: filteredProperties.filter((p) => p.category === 'rental_units' || p.category === 'rental'),
        furnished_houses: filteredProperties.filter((p) => p.category === 'furnished_houses'),
        for_sale: filteredProperties.filter((p) => p.category === 'for_sale'),
        bank_sales: filteredProperties.filter((p) => p.category === 'bank_sales'),
    }

    return (
        <>
            <PageSeo
                title={CATEGORY_PAGE_META.home.title}
                description={CATEGORY_PAGE_META.home.description}
                canonicalPath="/"
                jsonLd={homeJsonLd}
            />
            {/* The Africa real estate news/live-listings panel (real Africa
                property news when NEWS_API_KEY is configured, plus this
                platform's own live listing photos) now lives *inside* Hero
                itself, as the second of 2 slides sharing the tour video's
                container — see Hero.tsx's heroSlide state and
                HeroNewsSlide.tsx. Used to be its own section rendered here,
                below the hero. */}
            {abroad ? <ListFreeHero /> : <Hero videoUrl={heroVideoUrl} />}

            {/* Design-review fix (round 2): the agent/broker recruitment CTA
                used to sit here, immediately after the hero — the very next
                thing a demand-side visitor (a renter/buyer, the large
                majority of homepage traffic) saw was a supply-side "become
                an agent" pitch, ahead of a single property. Moved below the
                Browse Properties grid (see near the bottom of this file) so
                property content keeps the momentum coming out of the hero's
                search bar, and agent recruitment reaches the audience it's
                actually for without blocking everyone else's path first. */}

            <Reveal><FeaturedProperties /></Reveal>

            {/* Property Listings — "All Properties", the 3rd of the 3
                top-level browsing destinations (see FilterBar.tsx). Popular
                Properties (sorted by view count) used to be its own section
                here too, but that's the same "most viewed" idea this
                section's own "Newest" sort option already covers — removed
                as redundant rather than kept as a 4th thing to maintain. */}
            {!abroad && <Reveal><CountrySpotsStrip country={place.country} /></Reveal>}
            <Reveal><section className="py-8 md:py-12">
                <div className="mx-auto max-w-[1500px] px-0 md:px-8">
                    {/* Design pass: a small uppercase "kicker" label above each
                        major homepage heading — a section now visually
                        announces itself before the headline lands, the same
                        editorial hierarchy pattern the Hero's VR badge already
                        establishes at the top of the page. Purely a Home.tsx
                        presentation change — FeaturedTour/FeaturedProperties/
                        RecentProperties and every other shared component are
                        untouched, so nothing outside the front page moves. */}
                    <div id="homes-near-you" className="mb-4 scroll-mt-28 md:mb-6">
                        <h2 className="section-title">Homes near you</h2>
                        {nearMe.active ? (
                            <p className="mt-1 text-sm text-muted-foreground">
                                Sorted by how far each home is from you right now. Tap the heart to keep any you like.
                            </p>
                        ) : (
                            <>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    Want the closest homes first? Share where you are and we'll sort them for you.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => void nearMe.ask()}
                                    disabled={nearMe.status === 'asking'}
                                    className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground shadow-sm transition hover:shadow-md disabled:opacity-60"
                                >
                                    <LocateFixed className="h-4 w-4 text-accent" aria-hidden="true" />
                                    {nearMe.status === 'asking' ? 'Finding you…' : 'Show homes near me'}
                                </button>
                                {nearMe.status === 'denied' && (
                                    <p className="mt-2 text-sm text-muted-foreground" role="status">
                                        No problem. Type your area in the search box above and we'll show homes there.
                                    </p>
                                )}
                                {nearMe.status === 'unavailable' && (
                                    <p className="mt-2 text-sm text-muted-foreground" role="status">
                                        We couldn't find your location just now. Type your area in the search box above instead.
                                    </p>
                                )}
                            </>
                        )}
                    </div>

                    {isLoading ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                            {[...Array(8)].map((_, index) => (
                                <div
                                    key={index}
                                    className="bg-card rounded-xl overflow-hidden shadow-md animate-pulse"
                                >
                                    <div className="h-52 bg-muted"></div>
                                    <div className="p-4">
                                        <div className="h-5 bg-muted rounded w-3/4 mb-2"></div>
                                        <div className="h-4 bg-muted rounded w-1/2 mb-2"></div>
                                        <div className="h-4 bg-muted rounded w-3/4 mb-4"></div>
                                        <div className="flex justify-between">
                                            <div className="h-6 bg-muted rounded w-1/4"></div>
                                            <div className="h-6 bg-muted rounded w-1/4"></div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : error ? (
                        <div className="text-center py-8">
                            <p className="text-red-500">Error loading properties. Please try again later.</p>
                        </div>
                    ) : (
                        <>
                            <Tabs defaultValue="all" className="w-full" onValueChange={setActiveTab}>
                                {/* Mobile: a horizontally-scrollable pill row (Airbnb's category-filter
                                    pattern, same hide-scrollbar utility FilterBar already uses) instead
                                    of 5 equal-width grid columns squeezing "Furnished Houses" into ~70px.
                                    md+: reverts to the original centered grid. */}
                                {/* Design-review fix (round 2): labels now match FilterBar's
                                    "Browse by" row exactly ("For Rent" / "BnBs", not "Rental
                                    Units" / "Furnished Houses") — a visitor filtering by icon
                                    in the hero and then scrolling to this tab bar was seeing
                                    two different label sets for the same four categories. */}
                                <TabsList className={`flex md:grid ${hasBankSales ? 'md:grid-cols-5' : 'md:grid-cols-4'} w-full mb-8 overflow-x-auto hide-scrollbar justify-start md:justify-center gap-1 md:gap-0`}>
                                    <TabsTrigger value="all" className="flex-shrink-0">All Properties</TabsTrigger>
                                    <TabsTrigger value="rental_units" className="flex-shrink-0">For Rent</TabsTrigger>
                                    <TabsTrigger value="furnished_houses" className="flex-shrink-0">BnBs</TabsTrigger>
                                    <TabsTrigger value="for_sale" className="flex-shrink-0">For Sale</TabsTrigger>
                                    {hasBankSales && <TabsTrigger value="bank_sales" className="flex-shrink-0">Bank Sales</TabsTrigger>}
                                </TabsList>

                                {Object.entries(propertyCategories).map(([category, categoryProperties]) => (
                                    <TabsContent value={category} key={category}>
                                        {categoryProperties.length === 0 ? (
                                            <EmptyState title="Nothing in this category yet" actions={[{ label: 'See all homes', href: '/properties' }]}>
                                                Try another tab, or ask Kevin to look for you.
                                            </EmptyState>
                                        ) : (
                                            <div className="rail">
                                                {/* Six cards are what a phone shows before scrolling; the rest are one tap away. */}
                                                {nearMe.sort(categoryProperties).slice(0, FIRST_SCREEN_CARDS).map(({ item: property, km }) => (
                                                    <PropertyCard key={property.id} property={property} distanceKm={km} />
                                                ))}
                                                {categoryProperties.length > FIRST_SCREEN_CARDS && (
                                                    <Link
                                                        href="/properties"
                                                        className="grid min-h-[12rem] place-items-center rounded-2xl border border-dashed border-border px-6 text-center text-sm font-semibold text-foreground hover:bg-muted"
                                                    >
                                                        Show all {categoryProperties.length} homes
                                                    </Link>
                                                )}
                                            </div>
                                        )}
                                    </TabsContent>
                                ))}
                            </Tabs>

                            <div className="mt-8 text-center md:mt-12">
                                <Button asChild variant="outline" className="h-12 rounded-full px-8 font-semibold hover:shadow-md">
                                    <Link href="/properties">Show all homes</Link>
                                </Button>
                            </div>
                        </>
                    )}
                </div>
            </section></Reveal>

            {/* AFCON 2027 stays, right after the homes: nearest short stays to Namboole, by their map pins. */}
            <Reveal><AfconStaysBand /></Reveal>
            {/* The long-form featured tour sits after the feed: on a phone the homes come first. */}
            <Reveal className="defer-render"><FeaturedTour /></Reveal>
            {/* Simple mode: one owners' band (free listing, agents, partners) after the homes,
                in place of two separate pitches. The agent sign-up lives in it now. */}
            {!abroad && <Reveal><FreeListingBand /></Reveal>}
            <Reveal className="defer-render"><HowItWorks /></Reveal>
            <Reveal><FaqSection page="home" className="px-4 sm:px-6" /></Reveal>
            <Reveal className="defer-render"><PlatformVideo /></Reveal>
            <Reveal className="defer-render"><DownloadApp /></Reveal>
        </>
    )
}
