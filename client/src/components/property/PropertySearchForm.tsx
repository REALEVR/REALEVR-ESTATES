import { useMemo, useState } from 'react'
import { useLocation } from 'wouter'
import { Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useProperties, useHasBankSales } from '@/hooks/usePropertyData'
import { usePlace } from '@/lib/place'
import { currencyForCountry } from '@shared/africa'
import { COMMON_AMENITIES, filtersToSearch, normalizeAmenity, type PropertyFilters } from '@shared/property-filters'

const MAX_PLACE_SUGGESTIONS = 40
/** The address carries at most five amenities (see cleanAmenityList in shared/property-filters.ts). */
const MAX_AMENITIES = 5
const SELECT_CLASS =
  'h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring'

const CATEGORY_OPTIONS = [
  { value: '', label: 'Any' },
  { value: 'rental_units', label: 'For rent' },
  { value: 'furnished_houses', label: 'BnB stays' },
  { value: 'for_sale', label: 'For sale' },
  { value: 'bank_sales', label: 'Bank sales' },
]

const TYPE_OPTIONS = [
  { value: '', label: 'Any' },
  { value: 'apartment', label: 'Apartment' },
  { value: 'house', label: 'House' },
  { value: 'land', label: 'Land' },
  { value: 'commercial', label: 'Commercial' },
  { value: 'hostel', label: 'Hostel' },
]

const COUNT_OPTIONS = ['', '1', '2', '3', '4', '5']

const toNumber = (v: string): number | undefined => {
  const n = Number(v.replace(/[^\d.]/g, ''))
  return Number.isFinite(n) && n > 0 ? n : undefined
}

interface PropertySearchFormProps {
  /** What is already being searched for (from the page address), so the form starts there. */
  initial?: PropertyFilters
  /** Called after the search is sent, e.g. to close the dialog the form sits in. */
  onSearch?: () => void
}

/**
 * The one search form for homes: place, kind, type, price, bedrooms, bathrooms and amenities.
 * It sends people to /properties with the filters in the address (see shared/property-filters.ts),
 * so a search can be bookmarked or shared, and the list page filters by exactly the same rules.
 */
export default function PropertySearchForm({ initial = {}, onSearch }: PropertySearchFormProps) {
  const [, setLocation] = useLocation()
  const { place } = usePlace()
  const { data: properties } = useProperties()
  const hasBankSales = useHasBankSales()

  const [location, setPlace] = useState(initial.location ?? '')
  const [category, setCategory] = useState(initial.category ?? '')
  const [propertyType, setPropertyType] = useState(initial.propertyType ?? '')
  const [minPrice, setMinPrice] = useState(initial.minPrice ? String(initial.minPrice) : '')
  const [maxPrice, setMaxPrice] = useState(initial.maxPrice ? String(initial.maxPrice) : '')
  const [currency, setCurrency] = useState(initial.currency ?? currencyForCountry(place.country))
  const [bedrooms, setBedrooms] = useState(initial.bedrooms ? String(initial.bedrooms) : '')
  const [bathrooms, setBathrooms] = useState(initial.bathrooms ? String(initial.bathrooms) : '')
  // Amenities are held by their key ("wifi"), the same form they travel in the address.
  const [amenities, setAmenities] = useState<string[]>((initial.amenities ?? []).map(normalizeAmenity).filter(Boolean))

  const live = useMemo(() => (properties ?? []).filter((p) => p.title?.trim() && p.isAvailable !== false), [properties])

  // Places people can pick from: where the live listings really are.
  const placeSuggestions = useMemo(() => {
    const seen = new Set<string>()
    for (const p of live) {
      const where = (p.location ?? '').split(',')[0].trim()
      if (where) seen.add(where)
      if (seen.size >= MAX_PLACE_SUGGESTIONS) break
    }
    return Array.from(seen).sort()
  }, [live])

  const currencies = useMemo(() => {
    const set = new Set<string>([currency, ...live.map((p) => p.currency || 'UGX')])
    return Array.from(set).filter(Boolean).sort()
  }, [live, currency])

  // The usual amenities, plus any already in the address that are not among them (e.g. from Kevin).
  const amenityOptions = [
    ...COMMON_AMENITIES,
    ...amenities.filter((k) => !COMMON_AMENITIES.some((c) => c.key === k)).map((k) => ({ key: k, label: k.replace(/^./, (c) => c.toUpperCase()) })),
  ]

  const categories = CATEGORY_OPTIONS.filter((c) => c.value !== 'bank_sales' || hasBankSales || category === 'bank_sales')

  const toggleAmenity = (a: string) =>
    setAmenities((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const min = toNumber(minPrice)
    const max = toNumber(maxPrice)
    const filters: PropertyFilters = {
      location: location.trim() || undefined,
      category: category || undefined,
      propertyType: propertyType || undefined,
      // A minimum above the maximum is almost always the two boxes swapped.
      minPrice: min && max && min > max ? max : min,
      maxPrice: min && max && min > max ? min : max,
      currency: min || max ? currency : undefined,
      bedrooms: toNumber(bedrooms),
      bathrooms: toNumber(bathrooms),
      amenities: amenities.length ? amenities : undefined,
    }
    const search = filtersToSearch(filters)
    setLocation(search ? `/properties?${search}` : '/properties')
    onSearch?.()
  }

  const clear = () => {
    setPlace('')
    setCategory('')
    setPropertyType('')
    setMinPrice('')
    setMaxPrice('')
    setBedrooms('')
    setBathrooms('')
    setAmenities([])
  }

  return (
    <form onSubmit={submit} role="search" aria-label="Search homes" className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="psf-location">Where</Label>
          <Input
            id="psf-location"
            list="psf-location-options"
            placeholder="Area, town or city"
            value={location}
            onChange={(e) => setPlace(e.target.value)}
            autoComplete="off"
          />
          <datalist id="psf-location-options">
            {placeSuggestions.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="psf-category">Looking to</Label>
          <select id="psf-category" className={SELECT_CLASS} value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="psf-type">Property type</Label>
          <select id="psf-type" className={SELECT_CLASS} value={propertyType} onChange={(e) => setPropertyType(e.target.value)}>
            {TYPE_OPTIONS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="space-y-1.5">
          <Label htmlFor="psf-min">Min price</Label>
          <Input id="psf-min" inputMode="numeric" placeholder="No min" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="psf-max">Max price</Label>
          <Input id="psf-max" inputMode="numeric" placeholder="No max" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="psf-currency">Currency</Label>
          <select id="psf-currency" className={SELECT_CLASS} value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {currencies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="psf-beds">Bedrooms</Label>
          <select id="psf-beds" className={SELECT_CLASS} value={bedrooms} onChange={(e) => setBedrooms(e.target.value)}>
            {COUNT_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n ? `${n}+` : 'Any'}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="psf-baths">Bathrooms</Label>
          <select id="psf-baths" className={SELECT_CLASS} value={bathrooms} onChange={(e) => setBathrooms(e.target.value)}>
            {COUNT_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n ? `${n}+` : 'Any'}
              </option>
            ))}
          </select>
        </div>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">
          Amenities <span className="font-normal text-muted-foreground">(up to {MAX_AMENITIES})</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {amenityOptions.map(({ key, label }) => {
            const on = amenities.includes(key)
            const full = !on && amenities.length >= MAX_AMENITIES
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                disabled={full}
                onClick={() => toggleAmenity(key)}
                className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                  on ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-foreground hover:border-foreground/50 disabled:cursor-not-allowed disabled:opacity-40'
                }`}
              >
                {label}
              </button>
            )
          })}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="rounded-full px-6">
          <Search className="mr-2 h-4 w-4" aria-hidden="true" />
          Show homes
        </Button>
        <Button type="button" variant="ghost" onClick={clear}>
          Clear all
        </Button>
      </div>
    </form>
  )
}
