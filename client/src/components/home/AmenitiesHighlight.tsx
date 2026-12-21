import { useQuery } from "@tanstack/react-query";
import type { Amenity } from "@shared/schema";
import { Icon } from '@/components/ui/icon'
import { useProperties } from "@/hooks/usePropertyData";

// "Wine cellar" or "basketball court" in a list headed Popular Amenities reads as a promise.
// Show only amenities that at least one live listing actually offers, matched loosely by name.
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export default function AmenitiesHighlight() {
  const { data: amenities, isLoading, error } = useQuery<Amenity[]>({
    queryKey: ["/api/amenities"],
  });
  const { data: properties, isLoading: propertiesLoading } = useProperties();

  if (isLoading || propertiesLoading) {
    return (
      <section className="py-10 bg-secondary -mx-4 sm:-mx-6 lg:-mx-8">
        <div className="container mx-auto px-6 ann">
          <h2 className="section-title mb-8">Popular Amenities</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
            {[...Array(12)].map((_, index) => (
              <div key={index} className="bg-card p-6 rounded-xl shadow-md animate-pulse">
                <div className="h-16 bg-muted rounded-full w-16 mx-auto mb-4"></div>
                <div className="h-5 bg-muted rounded w-3/4 mx-auto mb-4"></div>
                <div className="h-4 bg-muted rounded w-full mx-auto"></div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (error || !amenities || !properties) {
    return null;
  }

  const offered = new Set<string>();
  for (const property of properties) {
    if (property.isAvailable === false || !Array.isArray(property.amenities)) continue;
    for (const name of property.amenities) if (typeof name === "string" && name.trim()) offered.add(norm(name));
  }
  const offeredAmenities = amenities.filter((a) => {
    const key = norm(a.name);
    if (!key) return false;
    for (const o of Array.from(offered)) if (o === key || o.includes(key) || key.includes(o)) return true;
    return false;
  });

  // Nothing real to show yet: leave the section out rather than list amenities no home has.
  if (offeredAmenities.length === 0) {
    return null;
  }

  // Limit to 12 amenities for display
  const limitedAmenities = offeredAmenities.slice(0, 12);

  return (
    <section className="py-10 bg-secondary -mx-4 sm:-mx-6 lg:-mx-8">
      <div className="container mx-auto px-6 ann">
        <h2 className="section-title mb-8">Popular Amenities</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {limitedAmenities.map((amenity) => (
            <div key={amenity.id} className="bg-card p-6 rounded-xl shadow-md text-center">
              <div className="flex justify-center mb-4">
                <span className="p-3 bg-accent/10 text-accent rounded-full">
                  <Icon name={amenity.icon} className="text-2xl" />
                </span>
              </div>
              <h3 className="font-bold mb-2">{amenity.name}</h3>
              <p className="text-muted-foreground text-sm">{amenity.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
