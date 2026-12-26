import { Suspense, lazy, useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import VirtualTour from "@/components/property/VirtualTour";
const BookingCalendarModal = lazy(() => import("../property/BookingCalendarModal"));
const SharePropertyModal = lazy(() => import("../property/SharePropertyModal"));
import BuyWithBitcoinButton from "../crypto/BuyWithBitcoinButton";
import { useQuery } from "@tanstack/react-query";
import type { Property, User } from "@shared/schema";
import { displayLocation, displaySquareMeters, displayTitle } from "@shared/listing-display";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { Phone, User as UserIcon, Building } from "lucide-react";
import { Icon } from '@/components/ui/icon'
import { useSavedHomes } from '@/lib/saved-homes'

interface PropertyDescriptionProps {
  description: string;
}

function PropertyDescription({ description }: PropertyDescriptionProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  // Defensive guard (found during GENE v1.11.2's mobile-redesign
  // verification): `description` is typed as required, but a listing
  // missing/blank description would otherwise throw here on `.split`, and
  // there's no error boundary above this component to contain it — one bad
  // property record would blank out this entire homepage section for every
  // visitor. Real API responses always provide a string; this only guards
  // against the edge case where they don't.
  const safeDescription = description ?? '';

  // Split description into sentences using a simpler approach
  const sentences = safeDescription.split(/[.!?]+\s+/).filter(s => s.trim().length > 0);
  
  // Show first 2 sentences by default
  const previewSentences = sentences.slice(0, 2);
  const remainingSentences = sentences.slice(2);
  
  const hasMoreContent = remainingSentences.length > 0;
  // Reconstruct the preview text with proper punctuation
  const previewText = previewSentences.map((sentence, index) => {
    // Add back punctuation if it's missing
    if (index < previewSentences.length - 1 && !sentence.match(/[.!?]$/)) {
      return sentence + '.';
    }
    return sentence;
  }).join(' ');
  const fullText = safeDescription;
  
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
  );
}

export default function FeaturedTour() {
  // Get all properties and rank by popularity (most viewed, review count as tiebreaker)
  const { data: properties, isLoading, error } = useQuery<Property[]>({
    queryKey: ["/api/properties"],
  });

  const sortedByPopularity = useMemo(() => {
    return [...(properties ?? [])].sort((a, b) => {
      const aViews = a.viewCount || 0;
      const bViews = b.viewCount || 0;
      if (aViews !== bViews) return bViews - aViews;
      return (b.reviewCount || 0) - (a.reviewCount || 0);
    });
  }, [properties]);

  // Rotate through the top tour-ready listings instead of freezing on whichever
  // one happened to have the most views when this component first loaded - a
  // "Featured Virtual Tour" that never changes reads as stale to a repeat
  // visitor. Falls back to the single most-popular listing (the old behavior)
  // when fewer than 2 properties actually have a real tour to rotate through.
  const rotationPool = useMemo(() => {
    const withTours = sortedByPopularity.filter((p) => p.hasTour && p.tourUrl).slice(0, 5);
    // Only homes that really have a tour: a featured *tour* never shows a home without one.
    return withTours;
  }, [sortedByPopularity]);

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (rotationPool.length < 2 || paused || isFullscreen) return;
    // 5 minutes per tour - long enough for someone to actually look around
    // the embedded 360 view before it switches, instead of yanking them into
    // the next property mid-look.
    const timer = setInterval(() => setIndex((i) => (i + 1) % rotationPool.length), 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [rotationPool.length, paused, isFullscreen]);

  useEffect(() => {
    if (index >= rotationPool.length) setIndex(0);
  }, [rotationPool.length, index]);

  const featuredProperty = rotationPool[Math.min(index, rotationPool.length - 1)];
  const savedHomes = useSavedHomes();
  const isWishlisted = !!featuredProperty && savedHomes.isSaved(featuredProperty.id);
  const { toast } = useToast();
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [propertyOwner, setPropertyOwner] = useState<User | null>(null);

  // Fetch property owner details
  useEffect(() => {
    const fetchPropertyOwner = async () => {
      if (featuredProperty?.ownerId) {
        try {
          const response = await fetch(`/api/users/${featuredProperty.ownerId}`);
          if (response.ok) {
            const owner = await response.json();
            setPropertyOwner(owner);
          }
        } catch (error) {
          console.error("Error fetching property owner:", error);
        }
      }
    };

    fetchPropertyOwner();
  }, [featuredProperty?.ownerId]);

  if (isLoading) {
    return (
      <section id="featured" className="py-10 bg-secondary -mx-4 sm:-mx-6 lg:-mx-8">
        <div className="container mx-auto px-4">
          <h2 className="section-title mb-6">Featured Virtual Tour</h2>
          <div className="h-[400px] bg-muted animate-pulse rounded-xl"></div>
        </div>
      </section>
    );
  }

  // Nothing to feature (no home has a tour yet): the section is simply left out.
  if (!error && !featuredProperty) return null;

  if (error || !featuredProperty) {
    return (
      <section id="featured" className="py-10 bg-secondary -mx-4 sm:-mx-6 lg:-mx-8">
        <div className="container mx-auto px-4">
          <h2 className="section-title mb-6">Featured Virtual Tour</h2>
          <div className="bg-card rounded-xl p-8 text-center">
            <p>Unable to load featured tour. Please try again later.</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section id="featured" className="py-10 bg-secondary -mx-4 sm:-mx-6 lg:-mx-8">
      <div className="container mx-auto px-4">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="section-title">Featured Virtual Tour</h2>
          {rotationPool.length > 1 && (
            <div className="flex gap-1.5">
              {rotationPool.map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => setIndex(i)}
                  aria-label={`Show featured tour ${i + 1}`}
                  className={`h-1.5 rounded-full transition-[width,background-color] duration-200 ease-out ${i === index ? "w-6 bg-accent" : "w-1.5 bg-border"}`}
                />
              ))}
            </div>
          )}
        </div>
        <div
          className="bg-card rounded-xl overflow-hidden shadow-lg"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          <div className="lg:flex">
            <div className="lg:w-1/2">
              <div className="h-[400px] lg:h-[600px] tour-container bg-muted relative">
                <VirtualTour
                  tourUrl={featuredProperty.tourUrl as string}
                  isFullscreen={isFullscreen}
                  onExitFullscreen={() => setIsFullscreen(false)}
                  showVrButton
                  coverImage={featuredProperty.imageUrl}
                />
              </div>
              <div className="flex items-center gap-1 border-t border-border bg-card px-3 py-2">
                <button className="grid h-10 w-10 place-items-center rounded-full hover:bg-muted" title="Zoom in" aria-label="Zoom in">
                  <Icon name="plus" />
                </button>
                <button className="grid h-10 w-10 place-items-center rounded-full hover:bg-muted" title="Zoom out" aria-label="Zoom out">
                  <Icon name="minus" />
                </button>
                <button
                  className="grid h-10 w-10 place-items-center rounded-full hover:bg-muted"
                  title="Fullscreen"
                  aria-label="Fullscreen"
                  onClick={() => setIsFullscreen(!isFullscreen)}
                >
                  <Icon name={isFullscreen ? 'compress' : 'expand'} />
                </button>
                <button className="grid h-10 w-10 place-items-center rounded-full hover:bg-muted" title="Floor plan" aria-label="Floor plan">
                  <Icon name="map" />
                </button>
              </div>
            </div>

            <div className="lg:w-1/2 p-6 lg:p-8">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-2xl font-bold">{displayTitle(featuredProperty.title)}</h3>
                  <p className="text-muted-foreground mb-2">{displayLocation(featuredProperty.location)}</p>
                  {/* A "0 · 0 reviews" star line reads as a bad score; show a rating only once a real review exists. */}
                  {(featuredProperty.reviewCount ?? 0) > 0 ? (
                    <div className="flex items-center mb-4">
                      <Icon name="star" className="text-accent" />
                      <span className="ml-1 font-medium">{featuredProperty.rating}</span>
                      <span className="mx-1">·</span>
                      <span className="text-muted-foreground underline">
                        {featuredProperty.reviewCount} {featuredProperty.reviewCount === 1 ? 'review' : 'reviews'}
                      </span>
                    </div>
                  ) : (
                    <p className="mb-4 text-sm text-muted-foreground">New on RealEVR, no reviews yet</p>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    className="p-2 hover:bg-secondary rounded-full"
                    onClick={() => setIsShareModalOpen(true)}
                    title="Share this property"
                  >
                    <Icon name="share-alt" className="text-xl" />
                  </button>
                  <button
                    className={`p-2 hover:bg-secondary rounded-full ${isWishlisted ? 'bg-red-100' : ''}`}
                    title={isWishlisted ? "Remove from saved homes" : "Save this home"}
                    aria-label={isWishlisted ? "Remove from saved homes" : "Save this home"}
                    aria-pressed={isWishlisted}
                    onClick={() => {
                      savedHomes.toggle(featuredProperty.id);
                      toast({
                        title: isWishlisted ? "Removed from your saved homes" : "Nice choice, it's saved",
                        description: isWishlisted
                          ? `${featuredProperty.title} is no longer in your saved homes.`
                          : `${featuredProperty.title} is waiting for you under Saved.`,
                        duration: 3000,
                      });
                    }}
                  >
                    <Icon name="heart" filled={isWishlisted} className={`${isWishlisted ? 'text-accent' : ''} text-xl`} />
                  </button>
                </div>
              </div>

              {/* Tabs for property info */}
              <Tabs defaultValue="main" className="w-full mt-4">
                <TabsList className="grid w-full grid-cols-2 mb-4">
                  <TabsTrigger value="main">Details</TabsTrigger>
                  <TabsTrigger value="extra">Extra Info</TabsTrigger>
                </TabsList>
                <TabsContent value="main">
                  <div className="border-t border-b border-border py-6 my-6">
                    <div className="grid grid-cols-2 gap-6">
                      <div>
                        <h4 className="font-semibold mb-1">Property Details</h4>
                        <ul className="space-y-2 text-muted-foreground">
                          <li className="flex items-center">
                            <Icon name="bed" className="w-6" />
                            <span>{featuredProperty.bedrooms} Bedrooms</span>
                          </li>
                          <li className="flex items-center">
                            <Icon name="bath" className="w-6" />
                            <span>{featuredProperty.bathrooms} Bathrooms</span>
                          </li>
                          {/* No longer collected on the upload form - only shown for
                              older listings that already have a real value. */}
                          {displaySquareMeters(featuredProperty.squareMeters) ? (
                            <li className="flex items-center">
                              <Icon name="vector-square" className="w-6" />
                              <span>{featuredProperty.squareMeters} sq m</span>
                            </li>
                          ) : null}
                        </ul>
                      </div>
                      <div>
                        <h4 className="font-semibold mb-1">Amenities</h4>
                        <ul className="space-y-2 text-muted-foreground">
                          {featuredProperty.amenities && Array.isArray(featuredProperty.amenities)
                           && featuredProperty.amenities.map((amenity, index) => (
                            <li key={index} className="flex items-center">
                              <Icon name={
                                amenity.includes("Pool Access") ? "swimming-pool" :
                                amenity.includes("Fitness Center") ? "dumbbell" :
                                amenity.includes("Parking") ? "parking" : 
                                amenity.includes("Pet Friendly") ? "paw" : "check"
                              } className="w-6" />
                              <span>{amenity}</span>
                            </li>
                          ))}
                          {(!featuredProperty.amenities || !Array.isArray(featuredProperty.amenities) || featuredProperty.amenities.length === 0) && (
                            <li className="text-muted-foreground">The host has not listed amenities. Open the home to ask what is included.</li>
                          )}
                        </ul>
                      </div>
                    </div>
                  </div>
                  <div className="mb-6">
                    <h4 className="font-semibold mb-2">About this property</h4>
                    <PropertyDescription description={featuredProperty.description} />
                  </div>
                </TabsContent>
                <TabsContent value="extra">
                  {/* Action buttons at the top of Extra Info tab */}
                  <div className="flex flex-wrap gap-3 mb-6">
                    <Button
                      variant="outline"
                      className="border-foreground"
                      onClick={() => setIsBookingModalOpen(true)}
                    >
                      <Icon name="calendar-alt" className="mr-2" />
                      Schedule Visit
                    </Button>
                    {/* <Button asChild className="bg-accent hover:bg-accent/90">
                      <a
                        href="tel:+256771891323"
                        className="flex items-center"
                      >
                        <Icon name="phone" className="mr-2" /> Call Agent
                      </a>
                    </Button> */}

                  </div>

                  {/* Property Manager/Agent Contact Information — a BnB shows
                      its real host (featuredProperty.hostName/hostPhone, the
                      same fields OwnerContactDetails.tsx already prefers over
                      the uploading agent's own account), falling back to the
                      agent only when no host contact was captured. Same
                      isBnB test as PropertyDetails.tsx. */}
                  {propertyOwner && (() => {
                    const isBnB =
                      featuredProperty?.category === 'BnB' ||
                      featuredProperty?.category === 'furnished_houses' ||
                      featuredProperty?.propertyType === 'Furnished Rental'
                    const contactName = isBnB ? featuredProperty?.hostName || propertyOwner.fullName : propertyOwner.fullName
                    const contactPhone = isBnB ? featuredProperty?.hostPhone || propertyOwner.phoneNumber : propertyOwner.phoneNumber
                    return (
                    <div className="rounded-lg p-6 mb-6 border border-blue-100">
                      <h4 className="font-semibold mb-4 text-foreground flex items-center">
                        <UserIcon className="mr-2 h-5 w-5 text-blue-600" />
                        Property Contact
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <div className="flex items-center mb-3">
                            <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center mr-4">
                              <span className="text-lg font-bold text-blue-600">
                                {contactName?.charAt(0)?.toUpperCase() || 'A'}
                              </span>
                            </div>
                            <div>
                              <h5 className="font-semibold text-foreground">{contactName}</h5>
                              <p className="text-blue-600 font-medium">
                                {isBnB ? 'Host' : propertyOwner.role === 'agent' ? 'Property Agent' : 'Property Manager'}
                              </p>
                            </div>
                          </div>
                          {!isBnB && propertyOwner.companyName && (
                            <div className="flex items-center mb-2">
                              <Building className="h-4 w-4 text-muted-foreground mr-2" />
                              <span className="text-foreground">{propertyOwner.companyName}</span>
                            </div>
                          )}
                        </div>
                        <div>
                          {contactPhone && (
                            <div className="flex items-center mb-3">
                              <Phone className="h-4 w-4 text-green-600 mr-2" />
                              <span className="text-green-700 font-medium">{contactPhone}</span>
                            </div>
                          )}
                          <div className="flex flex-col gap-2">
                            {contactPhone && (
                              <Button asChild size="sm" className="bg-green-600 hover:bg-green-700">
                                <a href={`tel:${contactPhone}`} className="flex items-center">
                                  <Phone className="mr-2 h-4 w-4" />
                                  Call Now
                                </a>
                              </Button>
                            )}
                            {contactPhone && (
                              <Button asChild size="sm" variant="outline" className="border-green-500 text-green-600 hover:bg-green-50">
                                <a
                                  href={`https://wa.me/${contactPhone.replace(/[^0-9]/g, '')}?text=Hello%2C%20I'm%20interested%20in%20the%20property%20${encodeURIComponent(featuredProperty?.title || '')}%20I%20saw%20on%20RealEVR%20Estates.%20Can%20you%20provide%20more%20details%3F`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center"
                                >
                                  <Icon name="whatsapp" className="mr-2" />
                                  WhatsApp
                                </a>
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                    )
                  })()}

                  <div className="border-t border-b border-border py-6 my-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <h4 className="font-semibold mb-3">Construction & Age</h4>
                        <ul className="space-y-2 text-muted-foreground">
                          {featuredProperty.yearOfConstruction && (
                            <li className="flex items-center">
                              <Icon name="calendar" className="w-6" />
                              <span>Built in {featuredProperty.yearOfConstruction}</span>
                            </li>
                          )}
                          {featuredProperty.buildingAge && (
                            <li className="flex items-center">
                              <Icon name="clock" className="w-6" />
                              <span>{featuredProperty.buildingAge} years old</span>
                            </li>
                          )}
                          {featuredProperty.propertyCondition && (
                            <li className="flex items-center">
                              <Icon name="star" className="w-6" />
                              <span>Condition: {featuredProperty.propertyCondition.replace('-', ' ').replace(/\b\w/g, l => l.toUpperCase())}</span>
                            </li>
                          )}
                          {!featuredProperty.yearOfConstruction && !featuredProperty.buildingAge && !featuredProperty.propertyCondition && (
                            <li className="text-muted-foreground italic">No construction details available</li>
                          )}
                        </ul>
                      </div>
                      {featuredProperty.category === 'bank_sales' && (
                        <div>
                          <h4 className="font-semibold mb-3">Auction Information</h4>
                          <ul className="space-y-2 text-muted-foreground">
                            {featuredProperty.auctionStart && (
                              <li className="flex items-center">
                                <Icon name="play" className="w-6" />
                                <span>Starts: {new Date(featuredProperty.auctionStart).toLocaleDateString()}</span>
                              </li>
                            )}
                            {featuredProperty.auctionEnd && (
                              <li className="flex items-center">
                                <Icon name="stop" className="w-6" />
                                <span>Ends: {new Date(featuredProperty.auctionEnd).toLocaleDateString()}</span>
                              </li>
                            )}
                            {featuredProperty.auctionStatus && (
                              <li className="flex items-center">
                                <Icon name="gavel" className="w-6" />
                                <span>Status: {featuredProperty.auctionStatus.replace(/\b\w/g, l => l.toUpperCase())}</span>
                              </li>
                            )}
                            {!featuredProperty.auctionStart && !featuredProperty.auctionEnd && !featuredProperty.auctionStatus && (
                              <li className="text-muted-foreground italic">No auction details available</li>
                            )}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                </TabsContent>
              </Tabs>

              <div className="flex flex-col md:flex-row md:items-center justify-between">
                <div className="mb-4 md:mb-0">
                  <span className="text-2xl font-bold">
                    {featuredProperty.price != null ? featuredProperty.price.toLocaleString() : <span className="text-muted-foreground">N/A</span>} {featuredProperty.currency || 'UGX'}
                  </span>
                  {featuredProperty.category === 'rental_units' && (
                    <span className="text-muted-foreground"> / month</span>
                  )}
                  {(featuredProperty.category === 'furnished_houses' || featuredProperty.category === 'BnB') && (
                    <span className="text-muted-foreground"> / night</span>
                  )}
                  {(featuredProperty.category === 'for_sale' || featuredProperty.category === 'bank_sales') && (
                    <span className="text-muted-foreground"> / sale</span>
                  )}
                  {(featuredProperty.category === 'furnished_houses' || featuredProperty.category === 'BnB') &&
                      featuredProperty.monthlyPrice != null && (
                          <p className="text-muted-foreground text-sm mt-1">
                              or {featuredProperty.monthlyPrice.toLocaleString()} {featuredProperty.currency || 'UGX'} / month for long stays
                          </p>
                      )}
                </div>
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap gap-3">
                    <BuyWithBitcoinButton property={featuredProperty} variant="page" />
                    {/* <Button
                      variant="outline"
                      className="border-foreground"
                      onClick={() => setIsBookingModalOpen(true)}
                    >
                      <Icon name="calendar-alt" className="mr-2" />
                      Schedule Visit
                    </Button> */}
                    {/* <Button asChild className="bg-accent hover:bg-accent/90">
                      <a
                        href="tel:+256771891323"
                        className="flex items-center"
                      >
                        <Icon name="phone" className="mr-2" /> Call Agent
                      </a>
                    </Button> */}
                  </div>
{/* 
                  <div className="flex flex-wrap gap-3">
                    <Button asChild variant="outline" className="border-foreground border-green-500 text-green-500 hover:bg-green-50">
                      <a
                        href="https://wa.me/256771891323?text=Hello%2C%20I'm%20interested%20in%20the%20property%20I%20saw%20on%20RealEVR%20Estates.%20Can%20you%20provide%20more%20details%3F"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center"
                      >
                        <Icon name="whatsapp" className="mr-2" /> WhatsApp Agent 1
                      </a>
                    </Button>
                    <Button asChild variant="outline" className="border-foreground border-green-500 text-green-500 hover:bg-green-50">
                      <a
                        href="https://wa.me/256702742333?text=Hello%2C%20I'm%20interested%20in%20the%20property%20I%20saw%20on%20RealEVR%20Estates.%20Can%20you%20provide%20more%20details%3F"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center"
                      >
                        <Icon name="whatsapp" className="mr-2" /> WhatsApp Agent 2
                      </a>
                    </Button>
                  </div> */}


                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modals */}
      {isBookingModalOpen && (
      <Suspense fallback={null}>
      <BookingCalendarModal
        isOpen={isBookingModalOpen}
        onClose={() => setIsBookingModalOpen(false)}
        propertyId={featuredProperty.id}
        propertyTitle={featuredProperty.title}
        propertyPrice={featuredProperty.price}
        propertyCurrency={featuredProperty.currency || "UGX"}
      />
      </Suspense>
      )}

      {isShareModalOpen && (
      <Suspense fallback={null}>
      <SharePropertyModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        propertyId={featuredProperty.id}
        propertyTitle={featuredProperty.title}
      />
      </Suspense>
      )}
    </section>
  );
}
