import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'wouter'
import { LocateFixed, Map as MapIcon, Search } from 'lucide-react'
import { useNearMe } from '@/hooks/useNearMe'
import LiquidGlass from '@/components/fx/LiquidGlass'

/**
 * The first thing a phone visitor can use: pick Rent, Short stay or Buy, type a place, press
 * Search. Idea taken from the two home-finding apps Eugene shared (a Rent/Buy switch over one
 * search box, map one tap away). It only builds an address the listings page already
 * understands (/properties?cat=...&q=...), so every filter, the map and Kevin still work
 * exactly as before.
 */
const MODES = [
    { key: 'rental_units', label: 'Rent' },
    { key: 'furnished_houses', label: 'Short stay' },
    { key: 'for_sale', label: 'Buy' },
] as const

type Mode = (typeof MODES)[number]['key']

export default function QuickFind({ className = '' }: { className?: string }) {
    const [, setLocation] = useLocation()
    const [mode, setMode] = useState<Mode>('rental_units')
    const [text, setText] = useState('')
    const nearMe = useNearMe()

    // Asks for the position only on this tap. Shared: the listings open nearest first. Declined: the area box is right here.
    const findNearMe = async () => {
        const result = await nearMe.ask()
        if (result === 'ok') setLocation(`/properties?${params()}`)
    }

    const params = (extra?: string) => {
        const p = new URLSearchParams({ cat: mode })
        if (extra) p.set('q', extra)
        return p.toString()
    }

    const submit = (e: FormEvent) => {
        e.preventDefault()
        setLocation(`/properties?${params(text.trim())}`)
    }

    return (
        <LiquidGlass
            as="form"
            radius={24}
            distortion={-80}
            onSubmit={submit}
            role="search"
            aria-label="Find a home"
            className={`rounded-3xl border border-border bg-card p-3 shadow-[var(--elev-3)] ${className}`}
        >
            <p className="mb-2 px-1 text-[15px] font-semibold text-foreground">Hi there, what are you looking for?</p>
            <div role="radiogroup" aria-label="What are you looking for?" className="grid grid-cols-3 gap-1 rounded-full bg-muted p-1">
                {MODES.map((m) => {
                    const on = m.key === mode
                    return (
                        <button
                            key={m.key}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => setMode(m.key)}
                            className={`min-h-[44px] rounded-full text-[15px] font-semibold transition-colors ${
                                on ? 'bg-[hsl(var(--gold))] text-[hsl(var(--gold-foreground))] shadow-sm' : 'text-muted-foreground'
                            }`}
                        >
                            {m.label}
                        </button>
                    )
                })}
            </div>

            <label htmlFor="quickfind-q" className="sr-only">
                Area or name of the place
            </label>
            <div className="mt-3 flex items-center gap-2 rounded-full border border-border bg-background px-4">
                <Search className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <input
                    id="quickfind-q"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Which area? Try Kyanja or Ntinda"
                    enterKeyHint="search"
                    autoComplete="off"
                    className="min-h-[48px] w-full bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
                />
            </div>

            <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
                <button type="submit" className="shine min-h-[48px] rounded-full text-base font-bold">
                    Find my home
                </button>
                <Link
                    href={`/map?${params()}`}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-border px-5 text-base font-semibold text-foreground"
                >
                    <MapIcon className="h-5 w-5" aria-hidden="true" />
                    Map
                </Link>
            </div>

            <button
                type="button"
                onClick={() => void findNearMe()}
                disabled={nearMe.status === 'asking'}
                className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full text-[15px] font-semibold text-foreground underline decoration-foreground/30 underline-offset-4 disabled:opacity-60"
            >
                <LocateFixed className="h-4 w-4 text-accent" aria-hidden="true" />
                {nearMe.status === 'asking' ? 'Finding you…' : 'Or show homes near me'}
            </button>
            {(nearMe.status === 'denied' || nearMe.status === 'unavailable') && (
                <p className="mt-1 text-center text-sm text-muted-foreground" role="status">
                    {nearMe.status === 'denied'
                        ? "No problem. Type your area above and we'll show homes there."
                        : "We couldn't find your location just now. Type your area above instead."}
                </p>
            )}
        </LiquidGlass>
    )
}
