/**
 * The questions RealEVR asks an owner or agent about a home. The answers feed the promo videos and captions
 * (server/promo-video.ts) and the monthly promo content (server/promo-delivery.ts). Shared by client and server.
 */

export type QuestionKind = 'choice' | 'multi' | 'text' | 'number'

export interface ListingQuestion {
    id: string
    section: string
    label: string
    kind: QuestionKind
    options?: string[]
    placeholder?: string
    /** Short phrase used in promo videos and captions for an answer, e.g. "Solar backup". */
    highlight?: (answer: string | string[]) => string | null
}

const yes = (label: string) => (a: string | string[]) => (a === 'Yes' ? label : null)

export const LISTING_QUESTIONS: ListingQuestion[] = [
    // The home
    { id: 'furnishing', section: 'The home', label: 'Is it furnished?', kind: 'choice', options: ['Fully furnished', 'Partly furnished', 'Not furnished'],
        highlight: (a) => (a === 'Fully furnished' ? 'Fully furnished' : a === 'Partly furnished' ? 'Partly furnished' : null) },
    { id: 'condition', section: 'The home', label: 'What condition is it in?', kind: 'choice', options: ['Brand new', 'Newly renovated', 'Good', 'Needs some work'],
        highlight: (a) => (a === 'Brand new' ? 'Brand new' : a === 'Newly renovated' ? 'Newly renovated' : null) },
    { id: 'floor', section: 'The home', label: 'Which floor is it on?', kind: 'choice', options: ['Ground floor', '1st floor', '2nd floor', '3rd floor or higher', 'Whole house'] },
    { id: 'kitchen', section: 'The home', label: 'Kitchen', kind: 'choice', options: ['Fitted kitchen with cabinets', 'Open kitchen', 'Kitchenette', 'Outside kitchen'],
        highlight: (a) => (a === 'Fitted kitchen with cabinets' ? 'Fitted kitchen' : a === 'Open kitchen' ? 'Open-plan kitchen' : null) },
    { id: 'selfContained', section: 'The home', label: 'Are the bedrooms self-contained?', kind: 'choice', options: ['All', 'Master only', 'None'],
        highlight: (a) => (a === 'All' ? 'All rooms self-contained' : a === 'Master only' ? 'Self-contained master' : null) },
    { id: 'extras', section: 'The home', label: 'What else does it have?', kind: 'multi',
        options: ['Balcony', 'Garden', 'Wardrobes', 'Hot shower', 'Tiled floors', 'Ceiling fans', 'Air conditioning', 'Store room', "Workers' quarters", 'Swimming pool', 'Gym'],
        highlight: (a) => {
            const pick = ['Swimming pool', 'Balcony', 'Garden', 'Air conditioning', 'Gym', 'Hot shower'].find((x) => Array.isArray(a) && a.includes(x))
            return pick || null
        } },

    // Services
    { id: 'water', section: 'Water and power', label: 'Water supply', kind: 'multi', options: ['Piped water (NWSC)', 'Water tank / reserve', 'Borehole', 'Water included in rent'],
        highlight: (a) => (Array.isArray(a) && a.includes('Water tank / reserve') ? 'Reserve water tank' : null) },
    { id: 'power', section: 'Water and power', label: 'Power', kind: 'multi', options: ['Yaka (prepaid)', 'Postpaid meter', 'Own meter', 'Shared meter', 'Solar backup', 'Generator backup'],
        highlight: (a) => (Array.isArray(a) && a.includes('Solar backup') ? 'Solar backup' : Array.isArray(a) && a.includes('Generator backup') ? 'Generator backup' : Array.isArray(a) && a.includes('Own meter') ? 'Own Yaka meter' : null) },
    { id: 'internet', section: 'Water and power', label: 'Internet', kind: 'choice', options: ['Fibre available', 'Wi-Fi included', 'Mobile data only'],
        highlight: (a) => (a === 'Wi-Fi included' ? 'Wi-Fi included' : a === 'Fibre available' ? 'Fibre internet' : null) },

    // Security and outside
    { id: 'security', section: 'Security and outside', label: 'Security', kind: 'multi', options: ['Walled and gated', 'Security guard', 'CCTV', 'Electric fence', 'Burglar-proof windows'],
        highlight: (a) => (Array.isArray(a) && a.includes('Security guard') ? '24/7 security' : Array.isArray(a) && a.includes('Walled and gated') ? 'Walled and gated' : null) },
    { id: 'parking', section: 'Security and outside', label: 'Parking', kind: 'choice', options: ['Private parking', 'Shared parking', 'Street parking', 'No parking'],
        highlight: (a) => (a === 'Private parking' ? 'Private parking' : a === 'Shared parking' ? 'Parking' : null) },
    { id: 'compound', section: 'Security and outside', label: 'Compound', kind: 'choice', options: ['Private compound', 'Shared compound', 'No compound'],
        highlight: (a) => (a === 'Private compound' ? 'Private compound' : null) },
    { id: 'road', section: 'Security and outside', label: 'Road to the home', kind: 'choice', options: ['Tarmac to the gate', 'Murram, good in all weather', 'Murram, hard when it rains'],
        highlight: (a) => (a === 'Tarmac to the gate' ? 'Tarmac to the gate' : null) },
    { id: 'distanceMainRoad', section: 'Security and outside', label: 'How far from the main road?', kind: 'choice', options: ['On the main road', 'Under 5 minutes walk', '5 to 15 minutes walk', 'Over 15 minutes walk'],
        highlight: (a) => (a === 'Under 5 minutes walk' || a === 'On the main road' ? 'Near the main road' : null) },

    // Area
    { id: 'nearby', section: 'The area', label: "What's close by?", kind: 'multi',
        options: ['Schools', 'Hospital or clinic', 'Supermarket', 'Market', 'Taxi or boda stage', 'Shopping mall', 'Church', 'Mosque', 'University', 'Restaurants'],
        highlight: (a) => (Array.isArray(a) && a.includes('Supermarket') ? 'Supermarket nearby' : Array.isArray(a) && a.includes('Schools') ? 'Near schools' : null) },
    { id: 'landmark', section: 'The area', label: 'Nearest landmark people know', kind: 'text', placeholder: 'e.g. 300m from Kiwatule Shell' },
    { id: 'neighbourhood', section: 'The area', label: 'Describe the neighbourhood in a line', kind: 'text', placeholder: 'e.g. Quiet, family area with a cool breeze' },

    // Terms
    { id: 'monthsUpfront', section: 'Rent and terms', label: 'Months of rent paid upfront', kind: 'choice', options: ['1 month', '2 months', '3 months', '6 months', '12 months'],
        highlight: (a) => (a === '1 month' ? 'Only 1 month upfront' : null) },
    { id: 'deposit', section: 'Rent and terms', label: 'Security deposit', kind: 'choice', options: ['No deposit', '1 month', '2 months', 'Other'],
        highlight: (a) => (a === 'No deposit' ? 'No deposit' : null) },
    { id: 'utilitiesIncluded', section: 'Rent and terms', label: 'Is anything included in the rent?', kind: 'multi', options: ['Water', 'Electricity', 'Garbage collection', 'Security', 'Internet', 'Cleaning'],
        highlight: (a) => (Array.isArray(a) && a.includes('Water') ? 'Water included' : Array.isArray(a) && a.includes('Garbage collection') ? 'Garbage collection included' : null) },
    { id: 'minStay', section: 'Rent and terms', label: 'Shortest stay', kind: 'choice', options: ['1 night', '1 week', '1 month', '6 months', '1 year'] },
    { id: 'pets', section: 'Rent and terms', label: 'Pets allowed?', kind: 'choice', options: ['Yes', 'No', 'Ask first'], highlight: yes('Pet friendly') },
    { id: 'idealTenant', section: 'Rent and terms', label: 'Who is it best for?', kind: 'multi', options: ['Families', 'Couples', 'Single professionals', 'Students', 'Expats', 'Short stays'] },

    // Selling points
    { id: 'bestThing', section: 'Why people will love it', label: 'The best thing about this home', kind: 'text', placeholder: 'e.g. Big windows, lots of light and a view of the city',
        highlight: (a) => (typeof a === 'string' && a.trim().length > 3 && a.trim().length <= 40 ? a.trim() : null) },
    { id: 'viewingTimes', section: 'Why people will love it', label: 'When can people view it?', kind: 'text', placeholder: 'e.g. Weekdays after 4pm, Saturday morning' },
]

export type ListingAnswers = Record<string, string | string[]>

/** Keep only known question ids, allowed options and short text. Safe to run on anything a browser sends. */
/**
 * Answers are public (listing page, captions), and contact details are only revealed to paying viewers, so phone
 * numbers, emails, links and @handles typed into free-text answers are removed.
 */
export function stripContacts(s: string): string {
    return s
        .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, ' ')
        .replace(/\b(?:https?:\/\/|www\.)\S+/gi, ' ')
        .replace(/\b[\w-]+\.(?:com|ug|co|me|net|org|link|ly)\b\S*/gi, ' ')
        .replace(/@\w{3,}/g, ' ')
        .replace(/\+?\d[\d\s().-]{6,}\d/g, ' ')
        .replace(/\s{2,}/g, ' ')
}

export function cleanAnswers(input: unknown): ListingAnswers {
    const out: ListingAnswers = {}
    if (!input || typeof input !== 'object') return out
    const raw = input as Record<string, unknown>
    for (const q of LISTING_QUESTIONS) {
        const v = raw[q.id]
        if (v == null || v === '') continue
        if (q.kind === 'multi') {
            if (!Array.isArray(v)) continue
            const picked = v.filter((x) => typeof x === 'string' && q.options!.includes(x)) as string[]
            if (picked.length) out[q.id] = Array.from(new Set(picked))
        } else if (q.kind === 'choice') {
            if (typeof v === 'string' && q.options!.includes(v)) out[q.id] = v
        } else {
            const s = stripContacts(String(v).replace(/[\u0000-\u001f]/g, ' ')).trim().slice(0, 160)
            if (s) out[q.id] = s
        }
    }
    return out
}

/** Short selling points for promo videos and captions, best first. */
export function answerHighlights(answers: ListingAnswers, max = 4): string[] {
    const out: string[] = []
    for (const q of LISTING_QUESTIONS) {
        const a = answers[q.id]
        if (a == null || !q.highlight) continue
        const h = q.highlight(a)
        if (h && !out.includes(h)) out.push(h)
    }
    // The owner's own words lead.
    const best = typeof answers.bestThing === 'string' ? answers.bestThing.trim() : ''
    const ordered = best && out.includes(best) ? [best, ...out.filter((x) => x !== best)] : out
    return ordered.slice(0, max)
}

/** How much of the questionnaire is answered, 0-100. */
export function answersComplete(answers: ListingAnswers): number {
    const n = LISTING_QUESTIONS.filter((q) => answers[q.id] != null).length
    return Math.round((n / LISTING_QUESTIONS.length) * 100)
}

/** The rooms to record, built from the listing's bedroom and bathroom counts. */
export function roomShotList(bedrooms?: number | null, bathrooms?: number | null): { label: string; tip: string }[] {
    const beds = Math.max(0, Math.min(8, Number(bedrooms) || 0))
    const baths = Math.max(0, Math.min(8, Number(bathrooms) || 0))
    const list = [
        { label: 'Outside and gate', tip: 'Start at the gate. Walk slowly towards the front door so people see the approach.' },
        { label: 'Compound and parking', tip: 'Turn slowly to show the compound, parking and any garden.' },
        { label: 'Living room', tip: 'Stand in a corner, then turn slowly from one side to the other. Open the curtains first.' },
        { label: 'Kitchen', tip: 'Show the cabinets, sink and space. Open one cupboard if it helps.' },
    ]
    for (let i = 1; i <= Math.max(1, beds); i++) {
        list.push({ label: beds > 1 ? `Bedroom ${i}` : 'Bedroom', tip: 'From the door, turn slowly. Show the wardrobe and window.' })
    }
    for (let i = 1; i <= Math.max(1, baths); i++) {
        list.push({ label: baths > 1 ? `Bathroom ${i}` : 'Bathroom', tip: 'Show the shower, toilet and sink. Turn the light on.' })
    }
    list.push({ label: 'View and surroundings', tip: 'From a window, balcony or the gate, show the view and the street.' })
    return list
}
