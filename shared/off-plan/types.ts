/** Off-plan projects: homes on sale before or during construction. Facts are copied from the named source, never guessed. */
export type OffPlanCity = 'kampala' | 'nairobi'
export type OffPlanKind = 'apartment' | 'villa' | 'office'

/** One home type as the developer sells it. */
export interface HomeType {
    name?: string
    beds: number
    /** Total area in square metres. */
    size?: number
    /** Starting price, in the currency of the project's `priceFrom`. */
    price?: number
}

export interface OffPlanSource {
    name: string
    url: string
}

export interface OffPlanProject {
    slug: string
    name: string
    city: OffPlanCity
    area: string
    road?: string
    kind: OffPlanKind
    developer?: string
    /** The lowest price advertised for the project, in the currency it was advertised in. */
    priceFrom?: { amount: number; currency: 'USD' | 'UGX' | 'KES' }
    /** Bedrooms on offer. 0 is a studio. Empty when the source does not say. */
    beds: number[]
    completion?: { label: string; year: number; month?: number }
    /** Storeys per tower, only when published. */
    floors?: number
    towers?: number
    units?: number
    /** Share of the price asked up front, in percent. */
    depositPct?: number
    /** Published sizes in square metres by number of bedrooms; the smallest when a range is given. */
    sizes?: Record<number, number>
    /** Starting price for each number of bedrooms, in the currency of `priceFrom`. */
    prices?: Record<number, number>
    /** The exact home types on sale, when the developer publishes them. The model then draws these. */
    homeTypes?: HomeType[]
    /** Storeys to draw when no count is published but the kind of building is known. */
    drawnFloors?: number
    skybridge?: boolean
    flatRoof?: boolean
    amenities?: string[]
    /** Anything a buyer should know, such as two sources that disagree. */
    note?: string
    sources: OffPlanSource[]
}
