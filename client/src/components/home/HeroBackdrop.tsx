import { useRef } from 'react'
import type { HeroSlide } from '@/hooks/useHeroSlides'

/**
 * Stacked background photos for the hero: the built-in photo at the bottom, and every listing photo shown so far on
 * top of it, with only the current one visible. Keeping the ones already shown mounted means a cross-fade never waits
 * for a download. Styles in index.css under `.hero-slide`.
 */
export default function HeroBackdrop({
    slides,
    index,
    fades,
    fallback,
    fallbackSrcSet,
    className = '',
}: {
    slides: HeroSlide[]
    index: number
    fades: boolean
    fallback: string
    fallbackSrcSet?: string
    className?: string
}) {
    // Once a photo has been shown it stays mounted, also after the loop starts again.
    const shownUpTo = useRef(-1)
    shownUpTo.current = Math.max(shownUpTo.current, index)
    return (
        <div className={`hero-backdrop ${fades ? 'hero-backdrop--fade' : ''}`} aria-hidden="true">
            <img
                src={fallback}
                srcSet={fallbackSrcSet}
                sizes="100vw"
                alt=""
                fetchPriority="high"
                decoding="async"
                className={`hero-slide ${index < 0 ? 'is-on' : ''} ${className}`}
            />
            {slides.slice(0, shownUpTo.current + 1).map((s, i) => (
                <img key={s.src} src={s.src} alt="" decoding="async" className={`hero-slide hero-slide--listing ${i === index ? 'is-on' : ''}`} />
            ))}
        </div>
    )
}
