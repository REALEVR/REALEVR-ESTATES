import { useState, useEffect } from 'react'
import { useSavedHomes } from '@/lib/saved-homes'
import BitcoinPriceStrip from '@/components/crypto/BitcoinPriceStrip'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { useLocation } from 'wouter'
import { useAuth } from '@/hooks/use-auth'
import { usePropertyViews } from '@/hooks/usePropertyViews'
import OwnerContactDetails from './OwnerContactDetails'
import ListingTrust, { VerifiedBadge, useTrustFacts } from './ListingTrust'
import ListingKeyTerms from './ListingKeyTerms'
import ListingWhatsAppButton, { useListingWhatsApp } from './ListingWhatsAppButton'
import ReviewsSection from './ReviewsSection'
import BookingCalendarModal from './BookingCalendarModal'
import VirtualTourModal from './VirtualTourModal'
import AuctionPanel from '@/components/auction/AuctionPanel'
import TourPaymentModal from './TourPaymentModal'
import PropertyVideoWalkthrough from './PropertyVideoWalkthrough'
import SharePropertyModal from './SharePropertyModal'
import MessageAgentModal from './MessageAgentModal'
import SimilarProperties from './SimilarProperties'
import RentPaymentPrompt from './RentPaymentPrompt'
import HomeFacts from './HomeFacts'
import BnbAvailabilityCalendar from './BnbAvailabilityCalendar'
import type { Property, User } from '@shared/schema'
import { displayLocation, displaySquareMeters, displayTitle } from '@shared/listing-display'
import { getSafeAmenities } from '@/lib/property-utils'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Phone, User as UserIcon, Share2 } from 'lucide-react'
import { Icon } from '@/components/ui/icon'
import { UsdPrice } from './UsdPrice'

interface PropertyDescriptionProps {
    description: string
}

function PropertyDescription({ description }: PropertyDescriptionProps) {
    const [isExpanded, setIsExpanded] = useState(false)

    // Split description into sentences using a simpler approach
    const sentences = description.split(/[.!?]+\s+/).filter((s) => s.trim().length > 0)

    // Show first 3 sentences by default
    const previewSentences = sentences.slice(0, 3)
    const remainingSentences = sentences.slice(3)

    const hasMoreContent = remainingSentences.length > 0
    // Reconstruct the preview text with proper punctuation
    const previewText = previewSentences
        .map((sentence, index) => {
            // Add back punctuation if it's missing
            if (index < previewSentences.length - 1 && !sentence.match(/[.!?]$/)) {
                return sentence + '.'
            }
            return sentence
        })
        .join(' ')
    const fullText = description

    return (
        <div className="text-muted-foreground">
            <p className="leading-relaxed">
                {isExpanded ? fullText : previewText}
                {!isExpanded && hasMoreContent && '...'}
            </p>
            {hasMoreContent && (
                <button
                    onClick={() => setIsExpanded(!isExpanded)}
                    className="mt-2 text-accent hover:text-accent/70 font-medium text-sm transition-colors"
                >
                    {isExpanded ? 'Show less' : 'Read more'}
                </button>
            )}
        </div>
    )
}

interface PropertyDetailsProps {
    property: Property
}

export default function PropertyDetails({ property }: PropertyDetailsProps) {
    const { isSaved, toggle: toggleSaved } = useSavedHomes()
    const isFavorite = isSaved(property.id)
    const [isShareModalOpen, setIsShareModalOpen] = useState(false)
    const [isBookingModalOpen, setIsBookingModalOpen] = useState(false)
    const [isTourModalOpen, setIsTourModalOpen] = useState(false)
    const [isTourPaymentModalOpen, setIsTourPaymentModalOpen] = useState(false)
    const [isMessageAgentModalOpen, setIsMessageAgentModalOpen] = useState(false)
    const [bookingConfirmed, setBookingConfirmed] = useState(false)
    const [propertyOwner, setPropertyOwner] = useState<User | null>(null)
    const [location] = useLocation()
    const { toast } = useToast()
    const { user } = useAuth()
    const { hasValidPayment, registerPayment } = usePropertyViews()

    // Check if this is a BnB property — a property explicitly tagged as a
    // furnished/serviced rental reads the same "tour + host contact gated
    // behind the 20% deposit" policy as a category="furnished_houses"/"BnB"
    // listing (see handleViewTour and OwnerContactDetails), even if its
    // category field happens to be "rental_units".
    const isBnB =
        property.category === 'BnB' ||
        property.category === 'furnished_houses' ||
        property.propertyType === 'Furnished Rental'

    // PAYMENTS ROUND 3: a plain rental unit pays to *view* the tour AND the
    // rest of the listing's details (amenities, description, extra info —
    // see the gate wrapping the Tabs below), after a free tour preview —
    // see handleViewTour and the previewSeconds prop passed to
    // VirtualTourModal below. BnBs (isBnB above) never pay to view; their
    // gate is booking (the 20% deposit), which now covers both the tour
    // and host contact details together (see handleViewTour and
    // OwnerContactDetails). For-sale and bank-sales remain always free.
    // Viewing is free for everyone: no tour fee. Rentals instead offer safe rent payment through RealEVR.
    const isRental = property.category === 'rental_units' && !isBnB
    const requiresTourPayment = false
    const trustFacts = useTrustFacts(property.id)
    const whatsapp = useListingWhatsApp({ property, owner: propertyOwner, isBnB, bookingConfirmed })

    // Tells the floating buttons (Kevin, sound) to sit above the phone booking bar below.
    useEffect(() => {
        document.body.classList.add('has-bottom-bar')
        return () => document.body.classList.remove('has-bottom-bar')
    }, [])

    // Fetch property owner details
    useEffect(() => {
        const fetchPropertyOwner = async () => {
            if (property.ownerId) {
                try {
                    const response = await fetch(`/api/users/${property.ownerId}`)
                    if (response.ok) {
                        const owner = await response.json()
                        setPropertyOwner(owner)
                    }
                } catch (error) {
                    console.error('Error fetching property owner:', error)
                }
            }
        }

        fetchPropertyOwner()
    }, [property.ownerId])

    // Check for booking confirmation in URL
    useEffect(() => {
        if (location.includes('booking=confirmed')) {
            setBookingConfirmed(true)
            toast({
                title: 'Booking Confirmed!',
                description: 'Your booking has been confirmed. Owner contact details are now available.',
                duration: 5000,
            })
        }
    }, [location, toast])

    const handleFavoriteClick = () => {
        toggleSaved(property.id)
        toast({
            title: isFavorite ? 'Removed from saved homes' : 'Saved',
            description: isFavorite
                ? `${property.title} is no longer in your saved homes.`
                : `${property.title} is in your saved homes. Open Saved at the bottom of the screen to see it again.`,
            duration: 3000,
        })
    }

    const handleViewTour = () => {
        // PAYMENTS ROUND 3: BnBs now gate the tour itself behind the same
        // 20% booking deposit that already gated host contact details
        // (OwnerContactDetails) — a reversal of PAYMENTS ROUND 2, which had
        // deliberately made BnB tours free to view. Everything else about
        // the flow is unchanged: a rental unit without a valid pass still
        // gets its 5-second free preview (previewSeconds on
        // VirtualTourModal below, handled by handleTourPreviewExpired);
        // for-sale/bank-sale tours are still always free.
        if (isBnB && !bookingConfirmed) {
            toast({
                title: 'Book this property to view the tour',
                description: 'The virtual tour unlocks once your 20% deposit is confirmed. Click "Book Now" to get started.',
                variant: 'destructive',
                duration: 5000,
            })
            setIsBookingModalOpen(true)
            return
        }
        setIsTourModalOpen(true)
    }

    const handleTourPreviewExpired = () => {
        // Only ever fires for a rental unit without a valid pass — see
        // requiresTourPayment, which is the only thing that puts a
        // previewSeconds limit on VirtualTourModal in the first place.
        setIsTourModalOpen(false)
        setIsTourPaymentModalOpen(true)
    }

    const handleContactAgent = () => {
        if (isBnB && !bookingConfirmed) {
            toast({
                title: 'Contact Information Hidden',
                description: 'You need to book this property with a deposit to view owner contact details.',
                variant: 'destructive',
                duration: 4000,
            })
            return
        }

        toast({
            title: 'Agent contacted',
            description: 'An agent will reach out to you shortly regarding this property.',
            duration: 3000,
        })
    }

    const handleScheduleVisit = () => {
        setIsBookingModalOpen(true)
    }

    const handleBookingSuccess = () => {
        setBookingConfirmed(true)
        toast({
            title: 'Booking Successful!',
            description:
                "Your booking has been confirmed and deposit received. You can now view the owner's contact details.",
            duration: 5000,
        })
    }

    const handleTourPaymentSuccess = () => {
        // Same fix as PropertyCard.tsx's handleTourPaymentSuccess: actually
        // register the payment so hasValidPayment is true for the rest of
        // this session — previously a successful payment here was forgotten
        // immediately, so re-opening the tour (or viewing another gated
        // property) would ask again.
        registerPayment()
        setIsTourPaymentModalOpen(false)
        setIsTourModalOpen(true)
    }

    return (
        <div className="p-6 lg:p-8">
            <div className="flex justify-between items-start">
                <div>
                    <h1 className="text-2xl font-display font-medium text-foreground">{displayTitle(property.title)}</h1>
                    {trustFacts?.listing?.verifiedAt && (
                        <div className="mt-1.5">
                            <VerifiedBadge verifiedAt={trustFacts.listing.verifiedAt} />
                        </div>
                    )}
                    <p className="text-muted-foreground mb-2">{displayLocation(property.location)}</p>
                    {/* No reviews yet is not worth announcing as "0 reviews": show the stars only once there is something to show. */}
                    {Number(property.reviewCount) > 0 ? (
                        <div className="flex items-center mb-4">
                            <Icon name="star" className="text-accent" />
                            <span className="ml-1 font-medium">{property.rating}</span>
                            <span className="mx-1">·</span>
                            <span className="text-muted-foreground underline">{property.reviewCount} reviews</span>
                        </div>
                    ) : (
                        <div className="mb-4 inline-flex items-center rounded-full bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent">New on RealEVR</div>
                    )}
                </div>
                <div className="flex gap-1">
                    <Button
                        variant="ghost"
                        size="icon"
                        className="p-2 hover:bg-secondary rounded-full"
                        onClick={() => setIsShareModalOpen(true)}
                        aria-label="Share this property"
                        title="Share this property"
                    >
                        <Share2 className="h-5 w-5" />
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="p-2 hover:bg-secondary rounded-full"
                        onClick={handleFavoriteClick}
                    >
                        <Icon name="heart" filled={isFavorite} className={`${isFavorite ? 'text-accent' : ''} text-xl`} />
                    </Button>
                </div>
            </div>

            {/* Phone: the Bitcoin price and button sit up here, where the first screen is; the price bar below is already full. */}
            <BitcoinPriceStrip property={property} only="phone" />

            <SharePropertyModal
                isOpen={isShareModalOpen}
                onClose={() => setIsShareModalOpen(false)}
                propertyId={property.id}
                propertyTitle={property.title}
            />

            {/* PAYMENTS ROUND 3: a plain rental unit's details - amenities,
                description, extra info, everything the Tabs below hold -
                are now gated behind the same pay-to-view pass that already
                gated the tour (requiresTourPayment/hasValidPayment). Before
                this, only the tour itself was gated; the rest of the page
                was fully visible regardless, which undercut the point of
                paying to view in the first place. */}
            {/* A bank sale is a live auction: price so far, countdown, bids and the bank's provisions. */}
            {property.category === 'bank_sales' && <AuctionPanel propertyId={property.id} />}

            {requiresTourPayment && !hasValidPayment ? (
                <div className="border border-dashed border-border rounded-lg p-8 text-center my-6">
                    <h4 className="font-semibold mb-1">Full details are locked</h4>
                    <p className="text-muted-foreground text-sm mb-4">
                        Amenities, extra property information, and reviews unlock once you pay to view this listing —
                        the same pass that unlocks the virtual tour.
                    </p>
                    <Button variant="default" className="bg-accent hover:bg-accent/90" onClick={handleViewTour}>
                        Unlock full details
                    </Button>
                </div>
            ) : (
            <Tabs defaultValue="overview" className="w-full">
                <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="overview">Overview</TabsTrigger>
                    <TabsTrigger value="details">Extra Details</TabsTrigger>
                    <TabsTrigger value="reviews">
                        Reviews{property.reviewCount ? ` (${property.reviewCount})` : ''}
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="overview" className="space-y-6">
                    <div className="border-t border-b border-border py-6 my-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div>
                                <h4 className="font-semibold mb-1">Property Details</h4>
                                <ul className="space-y-2 text-muted-foreground">
                                    <li className="flex items-center">
                                        <Icon name="bed" className="w-6" />
                                        <span>{property.bedrooms} Bedrooms</span>
                                    </li>
                                    <li className="flex items-center">
                                        <Icon name="bath" className="w-6" />
                                        <span>{property.bathrooms} Bathrooms</span>
                                    </li>
                                    {/* Floor area, when the listing has a real one, sits in the key terms
                                        strip by the price (ListingKeyTerms), never a fabricated "0 sq m". */}
                                    <li className="flex items-center">
                                        <Icon name="building" className="w-6" />
                                        <span>{property.propertyType}</span>
                                    </li>
                                    {isBnB && (
                                        <>
                                        <li className="flex items-start text-accent font-medium">
                                            <Icon name="calendar-check" className="mt-1 w-6 shrink-0" />
                                            <span>20% deposit to book (non-refundable) — unlocks the tour and host contact</span>
                                        </li>
                                        <li className="ml-6 text-xs leading-relaxed text-muted-foreground">
                                            The deposit holds your dates with the host and counts toward your stay. It is not returned if you cancel, because the host turns
                                            other guests away while your dates are held. See the{' '}
                                            <a href="/refund-policy" className="text-accent hover:underline">
                                                refund policy
                                            </a>
                                            .
                                        </li>
                                        </>
                                    )}
                                </ul>
                            </div>
                            <div>
                                <h4 className="font-semibold mb-1">Amenities</h4>
                                <ul className="space-y-2 text-muted-foreground">
                                    {/* Design-review fix (round 2): `array.map(...) || fallback`
                                        never actually falls back — `.map()` on an empty array
                                        returns `[]`, which is truthy in JS, so the "No amenities
                                        listed" text could never render; a property with zero
                                        amenities just showed a silently blank column instead
                                        (confirmed via the design-review panel's screenshot).
                                        Checking `.length` explicitly fixes the real bug. */}
                                    {(() => {
                                        const amenities = getSafeAmenities(property) ?? []
                                        if (amenities.length === 0) {
                                            return (
                                                <li className="text-muted-foreground/70">
                                                    The host has not listed amenities.
                                                    {property.ownerId && user?.id !== property.ownerId && (
                                                        <>
                                                            {' '}
                                                            <button
                                                                type="button"
                                                                onClick={() => setIsMessageAgentModalOpen(true)}
                                                                className="font-semibold text-foreground underline underline-offset-4"
                                                            >
                                                                Ask what is included
                                                            </button>
                                                        </>
                                                    )}
                                                </li>
                                            )
                                        }
                                        return amenities.map((amenity, index) => (
                                            <li key={index} className="flex items-center">
                                                <Icon
                                                    name={amenity.includes('Pool')
                                                            ? 'swimming-pool'
                                                            : amenity.includes('Fitness')
                                                            ? 'dumbbell'
                                                            : amenity.includes('Pet')
                                                            ? 'paw'
                                                            : amenity.includes('Internet')
                                                            ? 'wifi'
                                                            : amenity.includes('parking')
                                                            ? 'parking'
                                                            : 'check'}
                                                    className="w-6"
                                                />
                                                <span>{amenity}</span>
                                            </li>
                                        ))
                                    })()}
                                </ul>
                            </div>
                        </div>
                    </div>

                    {/* Property Owner Contact Information. Was showing the
                        agent's raw phone number to every visitor regardless
                        of payment status - a real leak against the "only
                        visible to users who have paid" policy the upload
                        form itself documents for this same contact info.
                        Hidden for BnBs (OwnerContactDetails below already
                        covers that, gated on the booking deposit) and for
                        rental units before they've paid to view (this whole
                        block only renders once requiresTourPayment has
                        already resolved to false or hasValidPayment is true,
                        via the wrapping gate above), so the only case left
                        where this shows unconditionally is for-sale/bank-
                        sale listings, which were never gated in the first
                        place. */}
                    {propertyOwner && !isBnB && (
                        <div className="mb-6">
                            <h4 className="font-semibold mb-3">Property Contact</h4>
                            <Card>
                                <CardContent className="p-4">
                                    <div className="flex items-center space-x-3">
                                        <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center">
                                            <UserIcon className="h-6 w-6 text-muted-foreground" />
                                        </div>
                                        <div className="flex-1">
                                            <h5 className="font-medium">{propertyOwner.fullName}</h5>
                                            <p className="text-sm text-muted-foreground">
                                                {propertyOwner.role === 'agent' ? 'Property Agent' : 'Property Manager'}
                                            </p>
                                        </div>
                                        {/* Prefer the property's own dedicated contact
                                            number (set on the upload/edit form - see
                                            ownerContactPhone's comment in shared/schema.ts)
                                            over the agent's account phoneNumber, so an
                                            agent can list a different number for this
                                            specific listing (office line, a colleague,
                                            whoever actually handles it). */}
                                        {(property.ownerContactPhone || propertyOwner.phoneNumber) && (
                                            <div className="flex items-center space-x-2">
                                                <Phone className="h-4 w-4 text-muted-foreground" />
                                                <span className="text-sm font-medium">
                                                    {property.ownerContactPhone || propertyOwner.phoneNumber}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                    {propertyOwner.companyName && (
                                        <div className="mt-3 pt-3 border-t border-border">
                                            <p className="text-sm text-muted-foreground">
                                                <span className="font-medium">Company:</span>{' '}
                                                {propertyOwner.companyName}
                                            </p>
                                        </div>
                                    )}
                                </CardContent>
                            </Card>
                        </div>
                    )}
                </TabsContent>

                <TabsContent value="details" className="space-y-6">
                    {/* Property Description */}
                    <Card>
                        <CardHeader>
                            <CardTitle>About this property</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <PropertyDescription description={property.description} />
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle>Additional Property Information</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div>
                                    <h4 className="font-semibold mb-3">Construction & Age</h4>
                                    <ul className="space-y-2 text-muted-foreground">
                                        {property.yearOfConstruction && (
                                            <li className="flex items-center">
                                                <Icon name="calendar" className="w-6" />
                                                <span>Built in {property.yearOfConstruction}</span>
                                            </li>
                                        )}
                                        {property.buildingAge && (
                                            <li className="flex items-center">
                                                <Icon name="clock" className="w-6" />
                                                <span>{property.buildingAge} years old</span>
                                            </li>
                                        )}
                                        {property.propertyCondition && (
                                            <li className="flex items-center">
                                                <Icon name="star" className="w-6" />
                                                <span>
                                                    Condition:{' '}
                                                    {property.propertyCondition
                                                        .replace('-', ' ')
                                                        .replace(/\b\w/g, (l) => l.toUpperCase())}
                                                </span>
                                            </li>
                                        )}
                                        {!property.yearOfConstruction &&
                                            !property.buildingAge &&
                                            !property.propertyCondition && (
                                                <li className="text-muted-foreground/70 italic">
                                                    No construction details available
                                                </li>
                                            )}
                                    </ul>
                                </div>

                                {property.category === 'bank-sale' && (
                                    <div>
                                        <h4 className="font-semibold mb-3">Auction Information</h4>
                                        <ul className="space-y-2 text-muted-foreground">
                                            {property.auctionStart && (
                                                <li className="flex items-center">
                                                    <Icon name="play" className="w-6" />
                                                    <span>
                                                        Starts: {new Date(property.auctionStart).toLocaleDateString()}
                                                    </span>
                                                </li>
                                            )}
                                            {property.auctionEnd && (
                                                <li className="flex items-center">
                                                    <Icon name="stop" className="w-6" />
                                                    <span>
                                                        Ends: {new Date(property.auctionEnd).toLocaleDateString()}
                                                    </span>
                                                </li>
                                            )}
                                            {property.auctionStatus && (
                                                <li className="flex items-center">
                                                    <Icon name="gavel" className="w-6" />
                                                    <span>
                                                        Status:{' '}
                                                        {property.auctionStatus.replace(/\b\w/g, (l) =>
                                                            l.toUpperCase()
                                                        )}
                                                    </span>
                                                </li>
                                            )}
                                            {!property.auctionStart &&
                                                !property.auctionEnd &&
                                                !property.auctionStatus && (
                                                    <li className="text-muted-foreground/70 italic">
                                                        No auction details available
                                                    </li>
                                                )}
                                        </ul>
                                    </div>
                                )}
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="reviews" className="space-y-6">
                    <ReviewsSection propertyId={property.id} />
                </TabsContent>
            </Tabs>
            )}

            {/* Floor area, deposit, rent upfront, minimum lease and opening date: only the ones this listing has. */}
            <ListingKeyTerms property={property} />

            {/* Display price differently for BnBs (per night) vs other properties (per month) */}
            <div className="flex flex-col md:flex-row md:flex-wrap md:items-center justify-between gap-y-3 mb-3">
                <div className="mb-4 md:mb-0">
                    {/* Design-review fix (round 2): bumped from text-2xl/font-medium
                        to match the same price-hierarchy fix applied to
                        PropertyCard — the price is the most-scanned number on
                        this page and should read as a headline. */}
                    <span className="whitespace-nowrap text-3xl font-display font-bold text-foreground">
                        {property.price !== undefined && property.price !== null
                            ? property.price.toLocaleString()
                            : 'N/A'}{' '}
                        {property.currency || 'UGX'}
                    </span>
                    {property.category === 'rental_units' && <span className="text-muted-foreground"> / month</span>}
                    {(property.category === 'furnished_houses' || property.category === 'BnB') && (
                        <span className="text-muted-foreground"> / night</span>
                    )}
                    <UsdPrice price={property.price} currency={property.currency} className="block text-sm text-muted-foreground" />
                    {/* Optional discounted monthly rate for long-staying BnB
                        guests (PropertyFormNew.tsx) - shown alongside the
                        nightly rate, not instead of it. */}
                    {(property.category === 'furnished_houses' || property.category === 'BnB') &&
                        property.monthlyPrice != null && (
                            <p className="text-muted-foreground text-sm mt-1">
                                or {property.monthlyPrice.toLocaleString()} {property.currency || 'UGX'} / month for long stays
                            </p>
                        )}
                </div>
                <div className="hidden flex-wrap gap-3 md:flex">
                    {whatsapp && <ListingWhatsAppButton property={property} contact={whatsapp} isBnB={isBnB} />}
                    {property.ownerId && user?.id !== property.ownerId && (
                        <Button variant="outline" className="border-foreground/30" onClick={() => setIsMessageAgentModalOpen(true)}>
                            Message Agent
                        </Button>
                    )}
                    <Button variant="outline" className="border-foreground/30" onClick={handleScheduleVisit}>
                        {isBnB ? 'Book Now' : 'Schedule Visit'}
                    </Button>
                    <Button variant="default" className="bg-accent hover:bg-accent/90" onClick={handleViewTour}>
                        {isBnB ? 'View Virtual Tour' : 'View Virtual Tour'}
                    </Button>
                </div>
            </div>

            {/* Homes for sale (and bank sales): the price in Bitcoin and the button to buy with it. */}
            <BitcoinPriceStrip property={property} only="desktop" />

            {/* Phone: the price and the two things you do here stay under your thumb, above the tab
                bar (z-35: over the soft blur strip at z-30, under the tab bar at z-40), like a booking bar in a travel app. The desktop buttons above are hidden here. */}
            <div
                className="fixed inset-x-0 z-[35] flex items-center gap-3 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-xl md:hidden"
                style={{ bottom: 'var(--mobile-tabbar-h)' }}
            >
                <div className="min-w-0 flex-1 leading-tight">
                    <div className="truncate font-display text-base font-bold text-foreground">
                        {property.currency || 'UGX'} {property.price != null ? property.price.toLocaleString() : 'N/A'}
                    </div>
                    <div className="text-xs text-muted-foreground">
                        {property.category === 'rental_units' ? 'per month' : isBnB ? 'per night' : 'asking price'}
                    </div>
                </div>
                {/* WhatsApp is how most visitors here reach a landlord, so it takes this one icon slot when there is a number
                    (the bar has no room for both); "Message Agent" stays in the action row on larger screens. */}
                {whatsapp ? (
                    <ListingWhatsAppButton property={property} contact={whatsapp} isBnB={isBnB} variant="icon" />
                ) : (
                    property.ownerId && user?.id !== property.ownerId && (
                        <Button variant="outline" size="icon" className="h-11 w-11 shrink-0 rounded-full border-foreground/30" onClick={() => setIsMessageAgentModalOpen(true)} aria-label="Message the agent">
                            <Icon name="comment-dots" />
                        </Button>
                    )
                )}
                <Button variant="outline" className="h-11 shrink-0 rounded-full border-foreground/30 px-4" onClick={handleScheduleVisit}>
                    {isBnB ? 'Book' : 'Visit'}
                </Button>
                <Button className="h-11 shrink-0 rounded-full bg-accent px-5 font-semibold hover:bg-accent/90" onClick={handleViewTour}>
                    Tour
                </Button>
            </div>
            <div className="h-[4.5rem] md:hidden" aria-hidden="true" />

            {property.ownerId && (
                <MessageAgentModal
                    isOpen={isMessageAgentModalOpen}
                    onClose={() => setIsMessageAgentModalOpen(false)}
                    propertyId={property.id}
                    propertyTitle={property.title}
                    ownerId={property.ownerId}
                />
            )}

            {/* Design-review fix (round 2): the trust/credibility review
                flagged that "Schedule Visit" / "Book Now" gave no indication
                of what happens next or how to know you're dealing with the
                verified agent — exactly the hesitation point for a
                scam-wary first-time visitor. One honest, real line, linking
                to the platform's actual existing Trust & Safety page rather
                than inventing a new policy. */}
            <p className="text-sm text-muted-foreground mb-8 leading-relaxed">
                <Icon name="shield-halved" className="mr-1.5 text-xs" />
                You'll be contacted by the listing agent to arrange next steps.{' '}
                <a href="/trust-safety" className="text-accent hover:underline">
                    Read our safety guidance
                </a>{' '}
                before paying any deposit outside the platform.
            </p>

            {/* Facts a visitor can check (account age, listing and tour counts) and a visible report button. */}
            <ListingTrust propertyId={property.id} propertyTitle={property.title} ownerId={property.ownerId} isAvailable={property.isAvailable} />

            {/* Show owner contact details section for BnBs */}
            {isBnB && (
                <div className="mt-8 border-t border-border pt-8">
                    <h3 className="text-xl font-display font-medium mb-4 text-foreground">Property Owner</h3>
                    <OwnerContactDetails property={property} bookingConfirmed={bookingConfirmed} owner={propertyOwner} />
                </div>
            )}

            {/* Booking calendar visibility, always shown for BnBs (never
                behind the booking-deposit gate — it's just occupied date
                ranges, no contact info) so a prospective booker can check
                availability before booking, and the host/landlord/manager
                can open this same page to see occupancy for maintenance
                planning. See BnbAvailabilityCalendar's own doc comment. */}
            {isBnB && (
                <div className="mt-8 border-t border-border pt-8">
                    <h3 className="text-xl font-display font-medium mb-4 text-foreground">Availability</h3>
                    <BnbAvailabilityCalendar propertyId={property.id} />
                </div>
            )}

            {/* Rental unit: once they've paid to view (requiresTourPayment
                gate has already resolved above), invite them to pay rent
                via RentRail - a distinct, later intent signal from paying
                to view, and the only thing that reveals the landlord/
                manager's own contact (see RentPaymentPrompt's own comment). */}
            {Array.isArray((property as any).videos) && (property as any).videos.length > 0 && (
                <div className="mt-8 border-t border-border pt-8">
                    <PropertyVideoWalkthrough videos={(property as any).videos} />
                </div>
            )}
            <div className="mt-8">
                <HomeFacts propertyId={property.id} />
            </div>
            {isRental && (
                <div className="mt-8 border-t border-border pt-8">
                    <RentPaymentPrompt property={property} />
                </div>
            )}

            <SimilarProperties property={property} />

            {/* Booking Calendar Modal */}
            <BookingCalendarModal
                isOpen={isBookingModalOpen}
                onClose={() => setIsBookingModalOpen(false)}
                propertyId={property.id}
                propertyTitle={property.title}
                propertyCategory={isBnB ? 'BnB' : property.category || 'rental'}
                propertyPrice={property.price}
                propertyCurrency={property.currency || 'UGX'}
                owner={propertyOwner}
            />

            {/* Virtual Tour Modal */}
            <VirtualTourModal
                isOpen={isTourModalOpen}
                onClose={() => setIsTourModalOpen(false)}
                propertyTitle={property.title}
                propertyId={property.id}
                tourUrl={property.tourUrl || undefined}
                previewSeconds={requiresTourPayment && !hasValidPayment ? 5 : undefined}
                onPreviewExpired={handleTourPreviewExpired}
            />

            {/* Tour Payment Modal */}
            <TourPaymentModal
                isOpen={isTourPaymentModalOpen}
                onClose={() => setIsTourPaymentModalOpen(false)}
                property={property}
                onPaymentSuccess={handleTourPaymentSuccess}
            />
        </div>
    )
}
