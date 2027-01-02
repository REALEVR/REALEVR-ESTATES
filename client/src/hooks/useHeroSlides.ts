import { useEffect, useMemo, useState } from 'react'
import { useProperties } from '@/hooks/usePropertyData'
import { useFxMode } from '@/components/fx/fxMode'
import { isResizable, resizedSrc } from '@/lib/img'
import type { Property } from '@shared/schema'

/**
 * The home page's background: it starts on the built-in house photo (it paints first, so the page is quick), then
 * turns through the cover photos of our own live listings. Only photos the server can shrink are used (our S3
 * bucket), so a phone downloads a 720 px copy, not the 2-3 MB original. Each next photo is loaded before it is shown,
 * and nothing turns while the tab is hidden. Lite devices turn more slowly; with Animations off it still changes, with
 * no fade, every 15 seconds.
 */
export interface HeroSlide {
    property: Property
    src: string
}

const MAX_SLIDES = 8
const FIRST_DELAY_MS = 3500

export function useHeroSlides(width: number) {
    const { data } = useProperties()
    const mode = useFxMode()
    const slides = useMemo<HeroSlide[]>(() => {
        const seen = new Set<string>()
        const out: HeroSlide[] = []
        for (const p of data ?? []) {
            if (!p.title?.trim() || p.isAvailable === false || !isResizable(p.imageUrl) || seen.has(p.imageUrl)) continue
            seen.add(p.imageUrl)
            out.push({ property: p, src: resizedSrc(p.imageUrl, width) })
            if (out.length >= MAX_SLIDES) break
        }
        return out
    }, [data, width])

    // -1 = the built-in photo, before the first listing photo has loaded.
    const [index, setIndex] = useState(-1)
    const interval = mode === 'full' ? 7000 : mode === 'lite' ? 12000 : 15000

    useEffect(() => {
        if (slides.length === 0) return
        let cancelled = false
        let timer: number | undefined
        const show = (i: number, delay: number) => {
            timer = window.setTimeout(() => {
                const next = slides[i % slides.length]
                const img = new Image()
                const go = () => {
                    if (cancelled) return
                    if (document.hidden) return show(i, 2000)
                    setIndex(i % slides.length)
                    show(i + 1, interval)
                }
                img.onload = go
                img.onerror = () => !cancelled && show(i + 1, 500)
                img.src = next.src
            }, delay)
        }
        show(index < 0 ? 0 : index + 1, index < 0 ? FIRST_DELAY_MS : interval)
        return () => {
            cancelled = true
            window.clearTimeout(timer)
        }
        // index is read once at start; the loop carries on by itself.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [slides, interval])

    return { slides, index, current: index >= 0 ? slides[index] : null, fades: mode !== 'off' }
}
