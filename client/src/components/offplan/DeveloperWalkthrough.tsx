import { useEffect, useState } from 'react'
import { DoorOpen } from 'lucide-react'
import type { OffPlanMedia } from '@shared/off-plan/media'
import { Button } from '@/components/ui/button'

const STEP_MS = 420

interface Props { media: OffPlanMedia; projectName: string }

/** Moves through the developer's own images: a door on the picture leads to the next room. */
export default function DeveloperWalkthrough({ media, projectName }: Props) {
    const { stops, permission } = media
    const [here, setHere] = useState(stops[0].id)
    const [step, setStep] = useState<{ to: string; x: number; y: number } | null>(null)
    const stop = stops.find((s) => s.id === here) ?? stops[0]
    const nameOf = (id: string) => stops.find((s) => s.id === id)?.name ?? ''

    useEffect(() => {
        if (!step) return
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        const timer = setTimeout(() => { setHere(step.to); setStep(null) }, still ? 0 : STEP_MS)
        return () => clearTimeout(timer)
    }, [step])

    // Fetch the rooms next door early, so walking in feels immediate.
    useEffect(() => {
        for (const d of stop.doors) {
            const next = stops.find((s) => s.id === d.to)
            if (next) new Image().src = next.src
        }
    }, [stop, stops])

    return (
        <section aria-label={`Walk through ${projectName}`} className="mb-10 overflow-hidden rounded-xl border border-border bg-card">
            <div className="overflow-hidden bg-[#0f172a]">
                <div className="relative transition-[transform,opacity] ease-in motion-reduce:transition-none" style={{ transitionDuration: step ? `${STEP_MS}ms` : '0ms', transformOrigin: step ? `${step.x}% ${step.y}%` : 'center', transform: step ? 'scale(1.7)' : 'none', opacity: step ? 0 : 1 }}>
                    {/* The whole picture always shows, so no door is ever cropped off a small screen. */}
                    <img src={stop.src} alt={`${stop.name}, ${projectName}`} className="block h-auto w-full" />
                    {stop.doors.map((d) => (
                        <button key={d.to} type="button" onClick={() => setStep(d)} style={{ left: `${d.x}%`, top: `${d.y}%` }} className="absolute flex min-h-11 -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-4 text-sm font-semibold text-[#0f172a] shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5be47]">
                            <DoorOpen className="h-4 w-4" aria-hidden="true" />{nameOf(d.to)}
                        </button>
                    ))}
                </div>
            </div>
            <div className="p-5">
                <h2 className="font-display text-xl font-semibold" aria-live="polite">{stop.name}</h2>
                <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Rooms">
                    {stops.map((s) => <Button key={s.id} size="sm" variant={s.id === here ? 'default' : 'outline'} aria-pressed={s.id === here} onClick={() => setHere(s.id)}>{s.name}</Button>)}
                </div>
                <p className="mt-4 text-sm text-muted-foreground">Images from {permission.grantedBy}, used with permission. Light and sharpness adjusted; the finished homes may differ.</p>
            </div>
        </section>
    )
}
