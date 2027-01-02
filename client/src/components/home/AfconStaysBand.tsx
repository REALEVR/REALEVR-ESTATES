import { useEffect, useMemo, useState } from 'react'
import { Link } from 'wouter'
import { MapPin } from 'lucide-react'
import { useProperties } from '@/hooks/usePropertyData'
import { AFCON_VENUES } from '@shared/afcon'
import { nearestFirst } from '@shared/nearby'
import Tilt from '@/components/motion/Tilt'
import { displayLocation, displayTitle } from '@shared/listing-display'

/**
 * Home page: AFCON 2027 stays. Facts here are only the ones CAF has announced
 * (shared/afcon.ts: 19 Jun - 17 Jul 2027, Kampala and Hoima in Uganda). The
 * homes are our own listings, nearest first to Mandela National Stadium
 * (Namboole) by their map pins. Nothing here claims a partnership with CAF.
 */
const KICK_OFF = new Date('2027-06-19T00:00:00+03:00')
const NAMBOOLE = AFCON_VENUES.find((v) => v.id === 'namboole')!

function daysToKickOff(now: Date): number {
    return Math.max(0, Math.ceil((KICK_OFF.getTime() - now.getTime()) / 86_400_000))
}

function kmFromStadium(km: number): string {
    if (km < 1) return 'Under 1 km from Namboole'
    return `About ${Math.round(km)} km from Namboole`
}

export default function AfconStaysBand() {
    const { data } = useProperties()
    const [days, setDays] = useState(() => daysToKickOff(new Date()))
    useEffect(() => {
        const t = setInterval(() => setDays(daysToKickOff(new Date())), 60 * 60 * 1000)
        return () => clearInterval(t)
    }, [])

    const { homes, shortStays } = useMemo(() => {
        const live = (data ?? []).filter((p) => p.title && p.title.trim() !== '' && p.isAvailable !== false)
        const stays = live.filter((p) => p.category === 'furnished_houses')
        const pool = stays.length > 0 ? stays : live
        const ranked = nearestFirst(pool, { lat: NAMBOOLE.lat, lng: NAMBOOLE.lng }).filter((r) => r.km !== null)
        return { homes: ranked.slice(0, 3), shortStays: stays.length > 0 }
    }, [data])

    const digits = String(days).padStart(3, '0').split('')
    const tourStarted = days === 0

    return (
        <section className="px-4 py-6 md:px-8 md:py-10" aria-labelledby="afcon-stays-title">
            <div className="afcon-band mx-auto max-w-[1500px] overflow-hidden rounded-[1.75rem] bg-black px-6 py-8 text-white md:px-12 md:py-12">
                <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center">
                    <div>
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[hsl(var(--gold))]">
                            AFCON 2027 · Kenya, Tanzania, Uganda
                        </p>
                        <h2 id="afcon-stays-title" className="font-display text-3xl font-bold leading-tight tracking-[-0.02em] md:text-5xl">
                            Coming for AFCON? Stay close to the game.
                        </h2>
                        <p className="mt-4 max-w-xl text-base leading-relaxed text-white/80">
                            The Africa Cup of Nations runs from 19 June to 17 July 2027, with matches in Kampala and Hoima. Tour a home
                            in 360° before you travel, then message the host on WhatsApp.
                        </p>
                        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                            <Link
                                href="/bnbs"
                                className="inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-[hsl(var(--gold))] px-7 py-3 text-base font-bold text-[hsl(var(--gold-foreground))] transition hover:brightness-105"
                            >
                                See short stays
                            </Link>
                            <Link
                                href="/afcon-hosts"
                                className="inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-white/30 px-7 py-3 text-base font-semibold text-white transition hover:bg-white/10"
                            >
                                Host AFCON visitors, free
                            </Link>
                        </div>
                    </div>

                    <div className="flex flex-col items-start gap-3 lg:items-end">
                        {tourStarted ? (
                            <p className="font-display text-3xl font-bold text-[hsl(var(--gold))]">The tournament is on</p>
                        ) : (
                            <>
                                <div className="afcon-countdown" role="img" aria-label={`${days} days to kick-off`}>
                                    {digits.map((d, i) => (
                                        <span key={i} className="afcon-countdown__tile" aria-hidden="true">
                                            <span className="afcon-countdown__face">{d}</span>
                                        </span>
                                    ))}
                                </div>
                                <p className="text-sm font-semibold uppercase tracking-[0.14em] text-white/70">days to kick-off</p>
                            </>
                        )}
                    </div>
                </div>

                {homes.length > 0 && (
                    <div className="mt-8">
                        <p className="mb-3 text-sm font-semibold text-white/80">
                            {shortStays ? 'Short stays' : 'Homes'} closest to Mandela National Stadium (Namboole)
                        </p>
                        <ul className="grid gap-4 md:grid-cols-3">
                            {homes.map(({ item: p, km }) => (
                                <li key={p.id}>
                                    <Tilt max={5} className="rounded-2xl">
                                        <Link href={`/property/${p.id}`} className="afcon-home block overflow-hidden rounded-2xl bg-white/[0.06]">
                                            <img src={p.imageUrl} alt="" loading="lazy" className="h-40 w-full object-cover" />
                                            <div className="p-4">
                                                <p className="line-clamp-1 font-semibold">{displayTitle(p.title)}</p>
                                                <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-[hsl(var(--gold))]">
                                                    <MapPin className="h-4 w-4" aria-hidden="true" />
                                                    {kmFromStadium(km as number)}
                                                </p>
                                                <p className="mt-1 text-sm text-white/70">{displayLocation(p.location)}</p>
                                                {p.price != null && (
                                                    <p className="mt-1 text-sm text-white/85">
                                                        {`${p.currency || 'UGX'} ${p.price.toLocaleString()}`}
                                                        {p.category === 'furnished_houses' ? ' / night' : p.category === 'rental_units' ? ' / month' : ''}
                                                    </p>
                                                )}
                                            </div>
                                        </Link>
                                    </Tilt>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </div>
        </section>
    )
}
