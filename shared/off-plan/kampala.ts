import type { OffPlanProject } from './types'

const BRIGHT = { name: 'Bright Properties', url: 'https://shinebebright.com/portfolio/icon-180' }
const MUSBON = { name: 'Musbon Real Estate', url: 'https://www.musbonrealestate.com/listings/apartments/' }
const usd = (amount: number) => ({ amount, currency: 'USD' as const })
const ugx = (millions: number) => ({ amount: millions * 1_000_000, currency: 'UGX' as const })

export const KAMPALA_PROJECTS: OffPlanProject[] = [
    {
        slug: 'diamond-court', name: 'Diamond Court', city: 'kampala', area: 'Kira', road: 'Mulawa', kind: 'apartment', developer: 'Knightsbridge Avenues',
        priceFrom: ugx(145), beds: [1, 2, 3], floors: 4, units: 32, depositPct: 40,
        homeTypes: [
            { name: 'One bedroom, type A', beds: 1, size: 63.6, price: 170_000_000 }, { name: 'One bedroom, type B', beds: 1, size: 52, price: 155_000_000 },
            { name: 'One bedroom, type C', beds: 1, size: 49.1, price: 145_000_000 }, { name: 'Two bedrooms, type A', beds: 2, size: 111.9, price: 320_000_000 },
            { name: 'Two bedrooms, type B', beds: 2, size: 73.9, price: 255_000_000 }, { name: 'Two bedrooms, type C', beds: 2, size: 82.4, price: 265_000_000 },
            { name: 'Three bedrooms, type A', beds: 3, size: 134, price: 380_000_000 }, { name: 'Three bedrooms, type B', beds: 3, size: 106, price: 345_000_000 },
        ],
        amenities: ['Gym', 'Rooftop running track', 'Lift', 'Barbecue area', 'Games room', 'Children’s play area', 'Covered parking'],
        note: 'The brochure estimated completion in April 2026, so ask how far the building has got. The balance is advertised over 12 months, interest free.',
        sources: [
            { name: 'Knightsbridge Avenues, prices', url: 'https://knightsbridgeavenues.com/apartments/' },
            { name: 'Knightsbridge Avenues, brochure', url: 'https://knightsbridgeavenues.com/wp-content/uploads/2025/01/knightsbridge-Brochure_FINAL2-2025-1.pdf' },
        ],
    },
    {
        slug: 'cadenza-residence', name: 'Cadenza Residence', city: 'kampala', area: 'Nakasero', road: 'Plot 1 Katonga Road', kind: 'apartment',
        developer: 'VAAL Real Estate', priceFrom: usd(107_000), prices: { 0: 107_000, 1: 144_000, 2: 267_000 }, beds: [0, 1, 2], sizes: { 1: 63 },
        completion: { label: 'December 2027', year: 2027, month: 12 }, floors: 24, units: 306, depositPct: 30,
        amenities: ['Heated swimming pool', 'Gym', 'Running track', 'Sauna and steam rooms', 'Children’s play area', 'Concierge'],
        note: 'The developer describes the tower as 24 storeys on some pages and 25 on others. The number of homes was reported at launch in 2024.',
        sources: [
            { name: 'VAAL Real Estate, project page', url: 'https://vaal.co.ug/cadenza/' },
            { name: 'VAAL Real Estate, buyer guide', url: 'https://vaal.co.ug/cadenza-residence-what-you-need-to-know/' },
            { name: 'VAAL Real Estate, home sizes', url: 'https://vaal.co.ug/the-best-life-in-cadenza-residence/' },
            { name: 'Daily Monitor', url: 'https://www.monitor.co.ug/uganda/magazines/homes-and-property/tallest-residential-property-in-kampala-underway-4562506' },
        ],
    },
    {
        slug: 'the-bridge-kololo', name: 'The Bridge Kololo', city: 'kampala', area: 'Kololo', road: 'Impala Avenue', kind: 'apartment',
        developer: 'VAAL Real Estate', priceFrom: usd(86_000), prices: { 0: 86_000, 1: 125_000, 2: 254_000 }, beds: [0, 1, 2],
        completion: { label: 'December 2028', year: 2028, month: 12 }, floors: 12, towers: 2, skybridge: true,
        amenities: ['Skybridge café and lounge', 'Heated pool', 'Private cinema', 'Rooftop sunset deck', 'Co-working space', 'Gym'],
        note: 'The developer’s own pages give slightly different starting prices, so confirm the current one.',
        sources: [
            { name: 'VAAL Real Estate, prices', url: 'https://vaal.co.ug/bridge-the-gap-find-both-luxury-and-simplicity-at-the-bridge-studio-apartments/' },
            { name: 'VAAL Real Estate, project comparison', url: 'https://vaal.co.ug/cadenza-residence-vs-the-bridge-kololo/' },
        ],
    },
    {
        slug: 'skyrise-apartments', name: 'Skyrise Apartments', city: 'kampala', area: 'Kololo', kind: 'apartment', developer: 'RF Developers',
        beds: [2, 3], units: 72, sizes: { 2: 125, 3: 200 }, note: 'Three-bedroom homes come in 200 and 241 m². Reservation fee advertised at US$5,000.',
        sources: [{ name: 'RF Developers', url: 'https://rfdevelopers.ug/project/skyrise-apartments' }],
    },
    {
        slug: 'vantage-rise-kololo', name: 'Vantage Rise', city: 'kampala', area: 'Kololo', kind: 'apartment', developer: 'Vantage Property Developers',
        priceFrom: ugx(1200), beds: [3], sizes: { 3: 169 }, note: 'Advertised as launching in 2027. No handover date is published.',
        sources: [{ name: 'Vantage Property Developers', url: 'https://vantagepropertydevelopers.com/' }],
    },
    {
        slug: 'vanta-house', name: 'Vanta House', city: 'kampala', area: 'Naguru', road: 'Plot 3 Naguru Vale Road', kind: 'apartment', developer: 'Blackstone Real Estate',
        priceFrom: usd(53_800), beds: [1, 2, 3], sizes: { 1: 52 }, completion: { label: 'October 2027', year: 2027, month: 10 }, floors: 12, depositPct: 30,
        amenities: ['Swimming pool', 'Gym', 'Rooftop lounge bar', 'Courtyard gardens', 'Basement parking', 'Back-up generators'],
        note: 'Ten of the 12 storeys are homes. The balance is advertised over 20 months.',
        sources: [{ name: 'Bright Properties, listing agent', url: 'https://shinebebright.com/properties/vanta-house-one-bedroom/' }],
    },
    {
        slug: 'naguru-tower-facing-kololo', name: 'Naguru tower facing Kololo', city: 'kampala', area: 'Naguru', kind: 'apartment', priceFrom: usd(91_245),
        beds: [2, 3], completion: { label: '2028', year: 2028 }, depositPct: 20, note: 'The agent does not publish the project’s name.',
        sources: [{ name: 'Kawe Realtors', url: 'https://kawe.ug/property/apartments-for-sale-in-naguru-kampala-facing-kololo-high-rise-investment-opportunity/' }],
    },
    {
        slug: 'naguru-condos-three-year-plan', name: 'Naguru condos, three-year plan', city: 'kampala', area: 'Naguru', kind: 'apartment', priceFrom: usd(82_000),
        beds: [1, 2, 3], sizes: { 1: 73, 2: 95, 3: 170 },
        note: 'Advertised prices: one bedroom US$82,000, two US$107,000, three US$171,000. The agent does not publish the project’s name.', sources: [MUSBON],
    },
    {
        slug: 'golf-residence', name: 'Golf Residence', city: 'kampala', area: 'Bugolobi', kind: 'apartment', priceFrom: usd(175_000), beds: [2, 3],
        completion: { label: 'September 2027', year: 2027, month: 9 }, sizes: { 3: 160 },
        sources: [{ name: 'Rehani', url: 'https://www.rehanisoko.com/projects/golf-residence-UG-00089' }],
    },
    {
        slug: 'bugolobi-one-bed-condos', name: 'Bugolobi one-bedroom condos', city: 'kampala', area: 'Bugolobi', road: 'Industrial area', kind: 'apartment',
        priceFrom: ugx(185), beds: [1], note: 'Part of a mixed-use building. The agent does not publish the project’s name.', sources: [MUSBON],
    },
    {
        slug: 'bugolobi-office-condos', name: 'Bugolobi office condos', city: 'kampala', area: 'Bugolobi', kind: 'office', priceFrom: ugx(289), beds: [],
        note: 'Offices, advertised with a two-year payment plan. The agent does not publish the project’s name.', sources: [MUSBON],
    },
    {
        slug: 'aquamarine-heights', name: 'Aquamarine Heights', city: 'kampala', area: 'Munyonyo', road: '5a Angella Ssemukutu Close', kind: 'apartment',
        developer: 'HK Properties', priceFrom: usd(155_700), beds: [3], completion: { label: 'August 2027', year: 2027, month: 8 }, sizes: { 3: 205 },
        amenities: ['Swimming pool', 'Fitness centre', 'Business centre', 'Rooftop', 'Lifts', 'Backup generator'], note: 'Reported 68% built.',
        sources: [{ name: 'Rehani', url: 'https://www.rehanisoko.com/projects/aquamarine-heights-munyonyo-UG-00012' }],
    },
    {
        slug: 'bukasa-muyenga-road-apartments', name: 'Bukasa–Muyenga Road apartments', city: 'kampala', area: 'Muyenga', road: 'Bukasa–Muyenga Road', kind: 'apartment',
        beds: [], completion: { label: '2026', year: 2026 }, note: 'Apartments and penthouses. The advert is over a year old, so ask whether the building is finished.',
        sources: [{ name: 'Kawe Realtors', url: 'https://kawe.ug/property/new-luxury-apartments-penthouses-for-sale-in-muyenga-kampala/' }],
    },
    {
        slug: 'muyenga-condominiums', name: 'Muyenga condominiums', city: 'kampala', area: 'Muyenga', kind: 'apartment', priceFrom: usd(77_550), beds: [2, 3],
        note: 'The agent does not publish the project’s name.',
        sources: [{ name: 'Spectrum Real Estate Solutions', url: 'https://spectrumproperties.co.ug/property-type/off-plan/' }],
    },
]
