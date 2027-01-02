import { useRef, useState } from 'react'
import { Play } from 'lucide-react'

/**
 * A 30-second, silent walk through the site near the bottom of the home page: choose rent / short stay / buy, browse,
 * save, open a home, look around in 360°, message or book, list free. It is made from real screens of this site and
 * real tour photos (see scripts in the PR), so it shows nothing the site does not do. The file only downloads when
 * someone presses play, so it costs nothing on a phone that never watches it.
 */
// Kept in the site's media bucket with the listings' promo videos (git leaves out .mp4 and .jpg files).
const SRC = 'https://realevr-tours.s3.eu-north-1.amazonaws.com/promos/site/how-realevr-estates-works.mp4'
const POSTER = 'https://realevr-tours.s3.eu-north-1.amazonaws.com/promos/site/how-realevr-estates-works-poster.jpg'

export default function PlatformVideo() {
    const ref = useRef<HTMLVideoElement>(null)
    const [started, setStarted] = useState(false)

    const start = () => {
        setStarted(true)
        requestAnimationFrame(() => ref.current?.play().catch(() => {}))
    }

    return (
        <section className="px-4 py-12 sm:px-6 md:py-16" aria-labelledby="platform-video-title">
            <div className="mx-auto max-w-4xl">
                <p className="text-center text-xs font-semibold uppercase tracking-[0.2em] text-accent">30 seconds</p>
                <h2 id="platform-video-title" className="mt-2 text-center font-display text-3xl font-bold text-foreground md:text-4xl">
                    See how RealEVR Estates works
                </h2>
                <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">
                    Find a home, look around it in 360°, then message the host or book. Listing your own home is free.
                </p>
                <div className="relative mt-8 overflow-hidden rounded-3xl border border-[hsl(40_70%_55%/0.45)] bg-[#0b0b0f] shadow-[0_20px_60px_-20px_rgba(0,0,0,0.45)]">
                    <video
                        ref={ref}
                        className="block aspect-video w-full"
                        src={started ? SRC : undefined}
                        poster={POSTER}
                        controls={started}
                        muted
                        playsInline
                        preload="none"
                        aria-label="How RealEVR Estates works, a short video with captions and no sound"
                    />
                    {!started && (
                        <button
                            type="button"
                            onClick={start}
                            className="absolute inset-0 flex items-center justify-center bg-black/20 transition hover:bg-black/10"
                            aria-label="Play the video: how RealEVR Estates works"
                        >
                            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[hsl(40_80%_58%)] text-black shadow-xl">
                                <Play className="ml-1 h-9 w-9" fill="currentColor" aria-hidden="true" />
                            </span>
                        </button>
                    )}
                </div>
            </div>
        </section>
    )
}
