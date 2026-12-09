import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Clapperboard, Loader2, Share2 } from 'lucide-react'
import { apiRequest, queryClient } from '@/lib/queryClient'
import SharePropertyModal from './SharePropertyModal'

/**
 * Owner-side: make the listing's promo video (server/promo-video.ts), then share it with the link.
 */
export default function PromoVideoButton({ propertyId, title, hasPromo }: { propertyId: number; title: string; hasPromo?: boolean }) {
    const [busy, setBusy] = useState(false)
    const [status, setStatus] = useState<string | null>(null)
    const [shareOpen, setShareOpen] = useState(false)

    const make = async () => {
        setBusy(true)
        setStatus('Starting...')
        try {
            const res = await apiRequest('POST', `/api/properties/${propertyId}/promo-video`, {})
            const { jobId } = await res.json()
            const events = new EventSource(`/api/upload/virtual-tour/progress/${jobId}`)
            events.onmessage = (msg) => {
                const d = JSON.parse(msg.data)
                if (d.message) setStatus(`${d.message}${typeof d.progress === 'number' && !d.done ? ` (${d.progress}%)` : ''}`)
                if (d.error) setStatus(typeof d.error === 'string' ? d.error : 'Could not make the video.')
                if (d.done) {
                    events.close()
                    setBusy(false)
                    if (!d.error) {
                        void queryClient.invalidateQueries({ queryKey: [`/api/public/v1/listings/${propertyId}/share`] })
                        void queryClient.invalidateQueries({ queryKey: ['/api/agent/properties'] })
                        setShareOpen(true)
                    }
                }
            }
            events.onerror = () => {
                events.close()
                setBusy(false)
            }
        } catch (e: any) {
            setBusy(false)
            setStatus(e?.message?.replace(/^\d+:\s*/, '') || 'Could not start. Try again.')
        }
    }

    return (
        <div className="space-y-1">
            <div className="flex gap-1.5">
                <Button size="sm" variant="outline" onClick={make} disabled={busy}>
                    {busy ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Clapperboard className="mr-1 h-3 w-3" />}
                    {hasPromo ? 'Remake promo video' : 'Make promo video'}
                </Button>
                <Button size="sm" onClick={() => setShareOpen(true)}>
                    <Share2 className="mr-1 h-3 w-3" />Share
                </Button>
            </div>
            {status && <p className="text-xs text-muted-foreground">{status}</p>}
            <SharePropertyModal isOpen={shareOpen} onClose={() => setShareOpen(false)} propertyId={propertyId} propertyTitle={title} />
        </div>
    )
}
