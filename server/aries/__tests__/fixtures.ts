/** Synthetic listings for ARIES tests. Not real properties; never written anywhere. */
export const L = (over: Record<string, unknown>) => ({
    id: 0,
    title: 'Test home',
    location: 'Kampala',
    category: 'rental_units',
    propertyType: 'apartment',
    price: 1_000_000,
    currency: 'UGX',
    bedrooms: 2,
    bathrooms: 1,
    amenities: [] as string[],
    isAvailable: true,
    isFeatured: false,
    imageUrl: '/img/test.jpg',
    ...over,
})

export const LISTINGS = [
    L({ id: 1, title: 'Kyanja Two-Bed Apartment', location: 'Kyanja, Kampala', price: 1_800_000, bedrooms: 2, amenities: ['Covered parking', 'Internet'] }),
    L({ id: 2, title: 'Kyanja Budget Flat', location: 'Kyanja, Kampala', price: 2_000_000, bedrooms: 2, amenities: [] }),
    L({ id: 3, title: 'Kyanja Big Apartment', location: 'Kyanja, Kampala', price: 2_400_000, bedrooms: 3 }),
    L({ id: 4, title: 'Ntinda Apartment', location: 'Ntinda, Kampala', price: 1_500_000, bedrooms: 2, amenities: ['Parking'] }),
    L({ id: 5, title: 'Nakasero Villa', location: 'Nakasero, Kampala', category: 'for_sale', propertyType: 'house', price: 900_000_000, bedrooms: 5, isFeatured: true }),
    L({ id: 6, title: 'Nakasero Office Block', location: 'Nakasero, Kampala', category: 'for_sale', propertyType: 'commercial', price: 2_000_000_000, bedrooms: 0 }),
    L({ id: 7, title: 'Kololo Furnished BnB', location: 'Kololo, Kampala', category: 'furnished_houses', price: 250_000, bedrooms: 1, amenities: ['WiFi'] }),
    L({ id: 8, title: 'Muyenga BnB', location: 'Muyenga, Kampala', category: 'furnished_houses', price: 300_000, bedrooms: 2, isFeatured: true }),
    L({ id: 9, title: 'Kyanja Dollar Apartment', location: 'Kyanja, Kampala', price: 500, currency: 'USD', bedrooms: 2 }),
    L({ id: 10, title: 'Kyanja Let Apartment', location: 'Kyanja, Kampala', price: 1_200_000, bedrooms: 2, isAvailable: false }),
    L({ id: 11, title: 'Kyanja Price On Request', location: 'Kyanja, Kampala', price: 0, bedrooms: 2 }),
]
