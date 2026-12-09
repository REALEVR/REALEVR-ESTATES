import { useRef, useState } from 'react'

export interface ListingVideo {
    id: string
    url: string
    posterUrl: string
    durationSec: number
    chapters: { t: number; thumbUrl: string; label?: string }[]
}

/**
 * A listing's video walk-through: the steadied video plus a strip of room stops (found automatically from scene
 * changes in server/property-video.ts). Tapping a stop jumps straight to that room.
 */
export default function PropertyVideoWalkthrough({ videos }: { videos: ListingVideo[] }) {
    const [index, setIndex] = useState(0)
    const [active, setActive] = useState(0)
    const ref = useRef<HTMLVideoElement>(null)
    const video = videos[Math.min(index, videos.length - 1)]
    if (!video) return null

    const jump = (t: number, i: number) => {
        const el = ref.current
        if (!el) return
        el.currentTime = t
        setActive(i)
        void el.play().catch(() => {})
    }
    const onTime = () => {
        const t = ref.current?.currentTime ?? 0
        let i = 0
        video.chapters.forEach((c, k) => {
            if (t >= c.t) i = k
        })
        if (i !== active) setActive(i)
    }

    return (
        <section className="space-y-3">
            <h2 className="text-xl font-display font-semibold">Video walk-through</h2>
            <video
                key={video.id}
                ref={ref}
                src={video.url}
                poster={video.posterUrl}
                controls
                playsInline
                preload="metadata"
                onTimeUpdate={onTime}
                className="w-full rounded-lg bg-black aspect-video"
            />
            {video.chapters.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-1" role="list" aria-label="Rooms in this video">
                    {video.chapters.map((c, i) => (
                        <button
                            key={i}
                            type="button"
                            role="listitem"
                            onClick={() => jump(c.t, i)}
                            className={`shrink-0 overflow-hidden rounded-md border-2 transition ${i === active ? 'border-accent' : 'border-transparent opacity-80 hover:opacity-100'}`}
                            aria-label={c.label ? `Jump to ${c.label}` : `Jump to stop ${i + 1}`}
                        >
                            <img src={c.thumbUrl} alt="" loading="lazy" className="h-16 w-28 object-cover" />
                            {c.label && <span className="block max-w-28 truncate px-1 py-0.5 text-[11px] font-medium">{c.label}</span>}
                        </button>
                    ))}
                </div>
            )}
            {videos.length > 1 && (
                <div className="flex gap-2 text-sm">
                    {videos.map((v, i) => (
                        <button key={v.id} type="button" onClick={() => setIndex(i)} className={`underline-offset-2 ${i === index ? 'font-semibold underline' : 'text-muted-foreground'}`}>
                            Video {i + 1}
                        </button>
                    ))}
                </div>
            )}
        </section>
    )
}
