import { useAssistantName } from '@/components/kevin/assistantName'
import { useState, useEffect, useMemo } from "react";
import { useRoute } from "wouter";
import VirtualTour from "@/components/property/VirtualTour";
import VRBadge from "@/components/property/VRBadge";
import { Headset, ImageOff, MapPin, Orbit } from "lucide-react";
import { openKevin } from "@/components/kevin/kevinEvents";
import GoogleMapFrame from "@/components/maps/GoogleMapFrame";
import { directionsUrl, hasPin, openUrl } from "@/lib/googleMaps";
import PropertyDetails from "@/components/property/PropertyDetails";
import PhotoGallery from "@/components/property/PhotoGallery";
import { Button } from "@/components/ui/button";
import { isNotFound, useProperty, trackPropertyView } from "@/hooks/usePropertyData";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { logAgentSignal } from "@/hooks/useAgent";
import type { Property } from "@shared/schema";
import { PageSeo } from "@/components/seo/PageSeo";
import {
  absolutePropertyImageUrl,
  buildBreadcrumbJsonLd,
  buildPropertyJsonLd,
  buildPropertyMetaDescription,
  buildPropertyPageTitle,
} from "@/lib/propertySeo";
import { CATEGORY_PAGE_META } from "@shared/seo";
import { Icon } from '@/components/ui/icon'

const CATEGORY_BREADCRUMB: Record<string, { name: string; path: string }> = {
  rental_units: { name: "Rental Units", path: CATEGORY_PAGE_META.rentalUnits.path },
  rental: { name: "Rental Units", path: CATEGORY_PAGE_META.rentalUnits.path },
  furnished_houses: { name: "BnBs", path: CATEGORY_PAGE_META.bnbs.path },
  for_sale: { name: "For Sale", path: CATEGORY_PAGE_META.forSale.path },
  bank_sales: { name: "Bank Sales", path: CATEGORY_PAGE_META.bankSales.path },
};

export default function PropertyPage() {
  const assistant = useAssistantName()
  const [, params] = useRoute<{ id: string }>("/property/:id");
  const propertyId = params?.id ? parseInt(params.id) : 0;
  const [isFullscreen, setIsFullscreen] = useState(false);
  // The pin button swaps the tour window for the property's place on Google Maps (the tour stays loaded underneath).
  const [showMap, setShowMap] = useState(false);
  useEffect(() => setShowMap(false), [propertyId]);
  const { user } = useAuth();

  // Force refetch on mount to ensure fresh data
  useEffect(() => {
    if (propertyId) {
      queryClient.invalidateQueries({ queryKey: [`/api/properties/${propertyId}`] });
      queryClient.refetchQueries({ queryKey: [`/api/properties/${propertyId}`] });
      
      // Track property view with detailed analytics
      const trackView = async () => {
        try {
          // First increment the basic view count
          const viewCountResponse = await trackPropertyView(propertyId);
          console.log(`Property ${propertyId} view tracked, new count: ${viewCountResponse}`);
          
          // Then track detailed analytics
          const analyticsResponse = await fetch('/api/analytics/track-view', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              propertyId,
              userAgent: navigator.userAgent,
              referrer: document.referrer,
              // Note: We don't send userId here as it's not available in the frontend
              // The backend will handle user identification from the session
            })
          });
          
          if (analyticsResponse.ok) {
            console.log('Detailed analytics tracked successfully');
          }
          
          // Invalidate popular properties query to update the list when view counts change
          queryClient.invalidateQueries({ queryKey: ["/api/properties/popular"] });
        } catch (error) {
          console.error('Error tracking property view:', error);
        }
      };
      
      trackView();
      // Record this tour as viewed by the user
      const recordUserTour = async () => {
        try {
          await fetch('/api/user/tours', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              tourId: propertyId,
              propertyId: propertyId,
              price: 0,
            })
          });
        } catch (e) {
          console.error('Failed to record user tour:', e);
        }
      };
      recordUserTour();

      // Log this view for the user's personal agent (signed-in users only;
      // best-effort, never blocks or throws — see hooks/useAgent.ts).
      if (user) {
        logAgentSignal(propertyId, "viewed");
      }
    }
  }, [propertyId, user]);
  
  const { data: property, isLoading, isFetching, error, refetch } = useProperty(propertyId);

  const propertyPath = `/property/${propertyId}`;
  // A tour is shown only when this home really has one. A home without a tour shows its own photo and says so, never another building's tour.
  const hasRealTour = !!(property as Property | undefined)?.tourUrl && (property as Property | undefined)?.hasTour !== false;

  const propertySeo = useMemo(() => {
    if (!property) return null;
    const p = property as Property;
    const category = CATEGORY_BREADCRUMB[p.category];
    const breadcrumbTrail = [
      { name: "Home", path: "/" },
      ...(category ? [category] : []),
      { name: p.title, path: propertyPath },
    ];
    return {
      title: buildPropertyPageTitle(p),
      description: buildPropertyMetaDescription(p),
      image: absolutePropertyImageUrl(p) || undefined,
      jsonLd: [buildPropertyJsonLd(p, propertyPath), buildBreadcrumbJsonLd(breadcrumbTrail)],
    };
  }, [property, propertyPath]);

  const mapTarget = useMemo(() => {
    const p = property as Property | undefined;
    return { latitude: p?.latitude, longitude: p?.longitude, query: p ? [p.title, p.location].filter(Boolean).join(', ') : null };
  }, [property]);

  if (isLoading) {
    return (
      <div className="container mx-auto px-6 py-8">
        <PageSeo title="Property | RealEVR Estates" canonicalPath={propertyPath} />
        <div className="bg-card rounded-xl overflow-hidden shadow-lg animate-pulse">
          <div className="h-[400px] lg:h-[600px] bg-muted"></div>
          <div className="p-6">
            <div className="h-8 bg-muted rounded w-3/4 mb-4"></div>
            <div className="h-4 bg-muted rounded w-1/2 mb-4"></div>
            <div className="h-4 bg-muted rounded w-3/4 mb-4"></div>
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div className="h-20 bg-muted rounded"></div>
              <div className="h-20 bg-muted rounded"></div>
            </div>
            <div className="h-24 bg-muted rounded mb-4"></div>
            <div className="flex justify-between">
              <div className="h-8 bg-muted rounded w-1/4"></div>
              <div className="h-8 bg-muted rounded w-1/3"></div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // The connection dropped or the server had a fault: the home may well exist, so never say it does not.
  if (!property && error && !isNotFound(error)) {
    return (
      <div className="container mx-auto px-6 py-8 text-center" role="alert">
        <PageSeo title="Property | RealEVR Estates" canonicalPath={propertyPath} />
        <h1 className="text-2xl font-display font-medium mb-4">We couldn't load this home</h1>
        <p className="mb-4">Check your internet connection and try again.</p>
        <Button onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? "Trying again..." : "Try again"}
        </Button>
      </div>
    );
  }

  if (!property) {
    return (
      <div className="container mx-auto px-6 py-8 text-center">
        <PageSeo
          title="Property not found | RealEVR Estates"
          description="This listing may have been removed or the link is incorrect."
          canonicalPath={propertyPath}
        />
        <h1 className="text-2xl font-display font-medium text-destructive mb-4">Property Not Found</h1>
        <p className="mb-4">The property you're looking for doesn't exist or has been removed.</p>
        <Button asChild>
          <a href="/">Return to Home</a>
        </Button>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-6 py-8">
      {propertySeo ? (
        <PageSeo
          title={propertySeo.title}
          description={propertySeo.description}
          canonicalPath={propertyPath}
          image={propertySeo.image}
          imageAlt={(property as Property).title}
          jsonLd={propertySeo.jsonLd}
        />
      ) : null}
      <div className="bg-card rounded-xl overflow-hidden shadow-lg">
        <div className="lg:flex">
          <div className="lg:w-1/2">
            {hasRealTour && (
              <div className="flex items-center justify-between gap-2 bg-background px-4 py-2.5 border-b border-border">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <Headset className="h-4 w-4" />
                  Experience this home in VR
                </div>
                <VRBadge size="sm" />
              </div>
            )}
            <div className="h-[400px] lg:h-[600px] tour-container bg-muted relative vr-glow-ring">
              {hasRealTour ? (
                <VirtualTour
                  tourUrl={(property as Property).tourUrl as string}
                  isFullscreen={isFullscreen}
                  onExitFullscreen={() => setIsFullscreen(false)}
                  showVrButton
                  coverImage={(property as Property).imageUrl}
                />
              ) : (
                <div className="relative h-full w-full overflow-hidden bg-muted">
                  {(property as Property).imageUrl && (
                    <img src={(property as Property).imageUrl} alt={(property as Property).title} className="h-full w-full object-cover" />
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-5 text-white">
                    <p className="flex items-center gap-2 text-sm font-semibold">
                      <ImageOff className="h-4 w-4" aria-hidden="true" />
                      No 360° tour for this home yet
                    </p>
                    <p className="mt-1 text-sm text-white/80">Ask the owner for a viewing, or ask {assistant} about this home.</p>
                    <button
                      type="button"
                      onClick={() => openKevin()}
                      className="mt-3 inline-flex min-h-10 items-center rounded-full bg-white px-4 text-sm font-semibold text-black hover:bg-white/90"
                    >
                      Ask Kevin
                    </button>
                  </div>
                </div>
              )}

              {showMap && (
                <div className="absolute inset-0 z-20 bg-background">
                  <GoogleMapFrame
                    target={mapTarget}
                    title={`${(property as Property).title} on Google Maps`}
                    zoom={hasPin(mapTarget) ? 17 : 14}
                  />
                  <div className="absolute left-3 top-3 flex flex-wrap gap-2">
                    <a
                      href={openUrl(mapTarget) ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold text-foreground shadow-md backdrop-blur hover:bg-white"
                    >
                      Open in Google Maps
                    </a>
                    <a
                      href={directionsUrl(mapTarget) ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold text-foreground shadow-md backdrop-blur hover:bg-white"
                    >
                      Directions
                    </a>
                  </div>
                </div>
              )}
            </div>
            {/* The tour's controls sit directly under it, never over the picture. */}
            <div className="flex items-center justify-between gap-2 border-t border-border bg-card px-3 py-2">
              <div className="flex items-center gap-1">
                {!showMap && hasRealTour && (
                  <>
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
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowMap((v) => !v)}
                aria-pressed={showMap}
                aria-label={showMap ? "Back to the 360° tour" : "Show this property on the map"}
                title={showMap ? "Back to the 360° tour" : "Show on map"}
                className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition ${showMap ? "bg-foreground text-background" : "border border-border hover:bg-muted"}`}
              >
                {showMap ? <Orbit className="h-4 w-4" aria-hidden="true" /> : <MapPin className="h-4 w-4 text-[#EA4335]" aria-hidden="true" />}
                {showMap ? "360° tour" : "Map"}
              </button>
            </div>
            {/* Every photo of the home (cover plus the room photos its tour holds), when there is more than one. */}
            <PhotoGallery propertyId={propertyId} title={(property as Property).title} />
          </div>
          
          <div className="lg:w-1/2">
            <PropertyDetails property={property as Property} />
          </div>
        </div>
      </div>
    </div>
  );
}
