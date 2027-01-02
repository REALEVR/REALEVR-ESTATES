import { useEffect, useMemo, useRef, useState } from 'react'
import { useProperties } from '@/hooks/usePropertyData'
import { useFxMode } from '@/components/fx/fxMode'
import { isResizable, resizedSrc } from '@/lib/img'
import type { Property } from '@shared/schema'

/**
 * The home page's background: it starts on the built-in house photo (it paints first, so the page is quick), then
 * turns through the cover photos of our own live listings. Only photos the server can shrink are used (our S3
 * bucket), so a phone downloads a 720 px copy, not the 2-3 MB original. Each next photo is loaded before it is shown,
 * and nothing turns while the tab is hidden. It turns every 6 seconds on phones and computers alike; with Animations off it
 * still changes, with no fade, every 9 seconds.
 */
export interface HeroSlide {
    property: Property
    src: string
}

// More candidates than we show: photos too small for the screen are dropped once loaded.
const MAX_SLIDES = 16
const FIRST_DELAY_MS = 2000
// A photo that has not arrived by then is skipped, so one slow or broken photo can never stop the turning.
const LOAD_TIMEOUT_MS = 8000

/**
 * width: the copy to ask the server for. minWidth: the smallest real photo that still looks sharp at that size (a
 * 1080 px photo stretched over a computer screen looks soft, so it is left out there but still used on phones).
 * landscape: on computers the background is wide, so tall or square photos are left out too.
 */
export function useHeroSlides(width: number, minWidth = 0, landscape = false) {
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
    // Photos found too small or the wrong shape for this screen; they are skipped from then on.
    const rejected = useRef(new Set<string>())
    // Same pace on every device (computers often run in "light" animations), a little slower with Animations off.
    const interval = mode === 'off' ? 9000 : 6000

    useEffect(() => {
        if (slides.length === 0) return
        let cancelled = false
        let timer: number | undefined
        let misses = 0
        const show = (i: number, delay: number) => {
            timer = window.setTimeout(() => {
                const next = slides[i % slides.length]
                if (rejected.current.has(next.src)) {
                    if (++misses >= slides.length) return // nothing sharp enough: keep the built-in photo
                    return show(i + 1, 0)
                }
                const img = new Image()
                let settled = false
                const settle = (ok: boolean) => {
                    if (settled || cancelled) return
                    settled = true
                    window.clearTimeout(guard)
                    if (!ok) return show(i + 1, 500)
                    const w = img.naturalWidth
                    const h = img.naturalHeight
                    if (w < minWidth || (landscape && w < h * 1.2)) {
                        rejected.current.add(next.src)
                        return show(i + 1, 0)
                    }
                    misses = 0
                    if (document.hidden) return show(i, 2000)
                    setIndex(i % slides.length)
                    show(i + 1, interval)
                }
                const guard = window.setTimeout(() => settle(false), LOAD_TIMEOUT_MS)
                img.onload = () => settle(true)
                img.onerror = () => settle(false)
                img.src = next.src
                if (img.complete && img.naturalWidth > 0) settle(true)
            }, delay)
        }
        show(index < 0 ? 0 : index + 1, index < 0 ? FIRST_DELAY_MS : interval)
        return () => {
            cancelled = true
            window.clearTimeout(timer)
        }
        // index is read once at start; the loop carries on by itself.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [slides, interval, minWidth, landscape])

    return { slides, index, current: index >= 0 ? slides[index] : null, fades: mode !== 'off' }
}
