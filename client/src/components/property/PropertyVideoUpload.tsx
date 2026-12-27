import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Loader2, Video } from 'lucide-react'
import { queryClient } from '@/lib/queryClient'

/**
 * Owner-side: upload a phone video of the home. The server steadies it, brightens it, finds each room and publishes it
 * as the listing's video walk-through (server/property-video.ts). Progress comes back over the shared job channel.
 */
export default function PropertyVideoUpload({ propertyId }: { propertyId: number }) {
    const input = useRef<HTMLInputElement>(null)
    const [status, setStatus] = useState<string | null>(null)
    const [percent, setPercent] = useState<number | null>(null)
    const [busy, setBusy] = useState(false)

    const upload = (file: File) => {
        if (file.size > 500 * 1024 * 1024) {
            setStatus('The video is bigger than 500 MB. Trim it or record at a lower quality.')
            return
        }
        setBusy(true)
        setPercent(0)
        setStatus('Uploading...')
        const form = new FormData()
        form.append('video', file)
        const xhr = new XMLHttpRequest()
        xhr.open('POST', `/api/upload/property-video/${propertyId}`)
        xhr.withCredentials = true
        xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) setPercent(Math.round((e.loaded / e.total) * 50))
        }
        xhr.onload = () => {
            let data: any = {}
            try {
                data = JSON.parse(xhr.responseText)
            } catch {}
            if (xhr.status !== 202 || !data.jobId) {
                setBusy(false)
                setPercent(null)
                setStatus(data.message || 'Upload failed. Try again.')
                return
            }
            const events = new EventSource(`/api/upload/virtual-tour/progress/${data.jobId}`)
            events.onmessage = (msg) => {
                const d = JSON.parse(msg.data)
                if (typeof d.progress === 'number') setPercent(50 + Math.round(d.progress / 2))
                if (d.message) setStatus(d.message)
                if (d.error) setStatus(typeof d.error === 'string' ? d.error : 'Processing failed.')
                if (d.done) {
                    events.close()
                    setBusy(false)
                    if (!d.error) {
                        setPercent(100)
                        void queryClient.invalidateQueries()
                    }
                }
            }
            events.onerror = () => {
                events.close()
                setBusy(false)
            }
        }
        xhr.onerror = () => {
            setBusy(false)
            setPercent(null)
            setStatus('Upload failed. Check your connection and try again.')
        }
        xhr.send(form)
    }

    return (
        <div className="space-y-1">
            <input
                ref={input}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,video/3gpp,video/x-matroska"
                className="hidden"
                onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) upload(f)
                    e.target.value = ''
                }}
            />
            <Button size="sm" variant="outline" className="shrink-0" disabled={busy} onClick={() => input.current?.click()}>
                {busy ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Video className="mr-1 h-3 w-3" />}
                Add video walk-through
            </Button>
            <p className="text-xs text-muted-foreground">We keep your original and may cut it into short reels to promote your home.</p>
            {status && (
                <p className="text-xs text-muted-foreground">
                    {status}
                    {percent !== null && busy ? ` (${percent}%)` : ''}
                </p>
            )}
        </div>
    )
}
