import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Copy, Download, Loader2, Share2 } from 'lucide-react'

interface ShareData {
    url: string
    caption: string
    videoUrl: string | null
    posterUrl: string | null
    links: { whatsapp: string; facebook: string; x: string; telegram: string; linkedin: string; email: string }
}

/**
 * Share a listing as its promo video plus the link (server/public-api.ts /share). On phones the video file itself goes
 * straight to WhatsApp, Instagram, TikTok or Facebook through the share sheet; elsewhere it downloads, and the caption
 * with the link is copied to paste under the post.
 */
export default function PromoVideoShare({ propertyId }: { propertyId: number }) {
    const { data } = useQuery<ShareData>({ queryKey: [`/api/public/v1/listings/${propertyId}/share`] })
    const [busy, setBusy] = useState(false)
    const [note, setNote] = useState<string | null>(null)
    if (!data) return null

    const getFile = async (): Promise<File | null> => {
        if (!data.videoUrl) return null
        const res = await fetch(data.videoUrl)
        if (!res.ok) return null
        const blob = await res.blob()
        return new File([blob], `realevr-${propertyId}.mp4`, { type: 'video/mp4' })
    }

    const copyCaption = async () => {
        await navigator.clipboard.writeText(data.caption).catch(() => {})
        setNote('Caption with the link copied. Paste it under your post.')
    }

    const shareVideo = async () => {
        setBusy(true)
        setNote(null)
        try {
            const file = await getFile()
            const nav = navigator as any
            if (file && nav.canShare?.({ files: [file] })) {
                await copyCaption()
                await nav.share({ files: [file], title: 'RealEVR Estates', text: data.caption })
                return
            }
            if (nav.share) {
                await nav.share({ title: 'RealEVR Estates', text: data.caption, url: data.url })
                return
            }
            await download(file)
        } catch {
            // Closing the share sheet is not an error.
        } finally {
            setBusy(false)
        }
    }

    const download = async (existing?: File | null) => {
        setBusy(true)
        try {
            const file = existing ?? (await getFile())
            if (!file) return
            const href = URL.createObjectURL(file)
            const a = document.createElement('a')
            a.href = href
            a.download = file.name
            a.click()
            setTimeout(() => URL.revokeObjectURL(href), 10_000)
            await copyCaption()
            setNote('Video downloaded and caption copied. Upload it to TikTok, Instagram or Facebook and paste the caption.')
        } finally {
            setBusy(false)
        }
    }

    const open = (href: string) => window.open(href, '_blank', 'noopener,noreferrer')

    return (
        <div className="mb-6 space-y-3">
            {data.videoUrl ? (
                <video src={data.videoUrl} poster={data.posterUrl ?? undefined} controls playsInline muted className="mx-auto max-h-72 rounded-lg bg-black" />
            ) : (
                <p className="rounded-md bg-secondary p-3 text-sm">
                    No promo video yet. The owner can make one in their dashboard; until then you can share the link.
                </p>
            )}
            <div className="grid grid-cols-2 gap-2">
                {data.videoUrl && (
                    <>
                        <Button onClick={shareVideo} disabled={busy}>
                            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Share2 className="mr-2 h-4 w-4" />}Share video
                        </Button>
                        <Button variant="outline" onClick={() => download()} disabled={busy}>
                            <Download className="mr-2 h-4 w-4" />Download video
                        </Button>
                    </>
                )}
                <Button variant="outline" onClick={() => open(data.links.whatsapp)}>WhatsApp</Button>
                <Button variant="outline" onClick={() => open(data.links.facebook)}>Facebook</Button>
                <Button variant="outline" onClick={() => open(data.links.x)}>X (Twitter)</Button>
                <Button variant="outline" onClick={() => open(data.links.telegram)}>Telegram</Button>
                <Button variant="outline" className="col-span-2" onClick={copyCaption}>
                    <Copy className="mr-2 h-4 w-4" />Copy caption with link (Instagram, TikTok)
                </Button>
            </div>
            {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </div>
    )
}
