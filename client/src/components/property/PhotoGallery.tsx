import { useCallback, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Images } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { isResizable, resizedSrc, resizedSrcSet } from '@/lib/img'
import type { GalleryPhoto } from '@shared/listing-page'

const THUMBS_SHOWN = 5

export function useListingPhotos(propertyId: number): GalleryPhoto[] {
    const { data } = useQuery<{ photos: GalleryPhoto[] }>({
        queryKey: [`/api/properties/${propertyId}/photos`],
        queryFn: () => fetch(`/api/properties/${propertyId}/photos`).then((r) => (r.ok ? r.json() : { photos: [] })),
        staleTime: 5 * 60_000,
        enabled: propertyId > 0,
    })
    return data?.photos ?? []
}

function thumbProps(url: string) {
    return isResizable(url) ? { src: resizedSrc(url, 360), srcSet: resizedSrcSet(url, [240, 360, 480]), sizes: '120px' } : { src: url }
}

function fullProps(url: string) {
    return isResizable(url) ? { src: resizedSrc(url, 1280), srcSet: resizedSrcSet(url, [720, 960, 1280]), sizes: '100vw' } : { src: url }
}

interface LightboxProps {
    photos: GalleryPhoto[]
    index: number | null
    title: string
    onIndexChange: (index: number | null) => void
}

/** Full-screen photo viewer: arrows, left/right keys and swipe move between photos. */
function Lightbox({ photos, index, title, onIndexChange }: LightboxProps) {
    const [touchX, setTouchX] = useState<number | null>(null)
    const count = photos.length
    const step = useCallback(
        (delta: number) => {
            if (index == null) return
            onIndexChange((index + delta + count) % count)
        },
        [index, count, onIndexChange]
    )

    useEffect(() => {
        if (index == null) return
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'ArrowRight') step(1)
            if (e.key === 'ArrowLeft') step(-1)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [index, step])

    const photo = index == null ? null : photos[index]
    return (
        <Dialog open={photo != null} onOpenChange={(open) => !open && onIndexChange(null)}>
            <DialogContent className="max-w-5xl gap-2 border-0 bg-black p-2 text-white sm:p-4">
                <DialogTitle className="sr-only">Photos of {title}</DialogTitle>
                <DialogDescription className="sr-only">Use the arrow buttons or the left and right keys to see the other photos.</DialogDescription>
                {photo && (
                    <div
                        className="relative flex h-[70vh] items-center justify-center"
                        onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
                        onTouchEnd={(e) => {
                            if (touchX == null) return
                            const dx = e.changedTouches[0].clientX - touchX
                            if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1)
                            setTouchX(null)
                        }}
                    >
                        <img {...fullProps(photo.url)} alt={`${title}: ${photo.caption}`} className="max-h-full max-w-full object-contain" />
                        {count > 1 && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => step(-1)}
                                    aria-label="Previous photo"
                                    className="absolute left-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 hover:bg-white/30"
                                >
                                    <ChevronLeft className="h-6 w-6" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => step(1)}
                                    aria-label="Next photo"
                                    className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 hover:bg-white/30"
                                >
                                    <ChevronRight className="h-6 w-6" />
                                </button>
                            </>
                        )}
                    </div>
                )}
                {photo && (
                    <p className="text-center text-sm text-white/80" aria-live="polite">
                        {photo.caption} · {(index ?? 0) + 1} of {count}
                    </p>
                )}
            </DialogContent>
        </Dialog>
    )
}

interface PhotoGalleryProps {
    propertyId: number
    title: string
}

/**
 * Every photo of the listing: a strip of thumbnails under the tour and a full-screen viewer. Shown only when there are at
 * least two photos; a listing with just its cover photo already shows it above.
 */
export default function PhotoGallery({ propertyId, title }: PhotoGalleryProps) {
    const photos = useListingPhotos(propertyId)
    const [index, setIndex] = useState<number | null>(null)
    useEffect(() => setIndex(null), [propertyId])
    if (photos.length < 2) return null

    const shown = photos.slice(0, THUMBS_SHOWN)
    const more = photos.length - shown.length
    return (
        <section aria-label={`Photos of ${title}`} className="border-t border-border bg-card px-3 py-3">
            <div className="mb-2 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <Images className="h-4 w-4" aria-hidden="true" />
                    {photos.length} photos
                </h2>
                <button type="button" onClick={() => setIndex(0)} className="min-h-10 px-2 text-sm font-semibold text-accent hover:underline">
                    See all
                </button>
            </div>
            <ul className="grid grid-cols-5 gap-1.5">
                {shown.map((p, i) => (
                    <li key={p.url}>
                        <button
                            type="button"
                            onClick={() => setIndex(i)}
                            aria-label={`Open photo ${i + 1} of ${photos.length}: ${p.caption}`}
                            className="relative block aspect-square w-full overflow-hidden rounded-md bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                            <img {...thumbProps(p.url)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                            {i === shown.length - 1 && more > 0 && (
                                <span className="absolute inset-0 grid place-items-center bg-black/55 text-sm font-semibold text-white">+{more}</span>
                            )}
                        </button>
                    </li>
                ))}
            </ul>
            <Lightbox photos={photos} index={index} title={title} onIndexChange={setIndex} />
        </section>
    )
}
