import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Camera, Check, Circle, Loader2, Plus, RotateCcw, Square, Upload, X } from 'lucide-react'
import { roomShotList } from '@shared/listing-questions'
import { queryClient } from '@/lib/queryClient'

const MAX_SEC = 45

type Shot = { label: string; tip: string; clip?: Blob; url?: string; skipped?: boolean }

function pickMime(): string {
    const options = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
    if (typeof MediaRecorder === 'undefined') return ''
    return options.find((t) => MediaRecorder.isTypeSupported(t)) || ''
}

/**
 * Walks the owner through the home room by room: the camera opens on the phone, they film each room for a few seconds,
 * and RealEVR joins the rooms into one steady walk-through with a chapter per room (server/property-video.ts).
 * Phones that cannot record in the browser pick a video from the camera app for each room instead.
 */
export default function GuidedRoomRecorder({ propertyId, bedrooms, bathrooms, onDone }: {
    propertyId: number
    bedrooms?: number | null
    bathrooms?: number | null
    onDone?: () => void
}) {
    const initial = useMemo(() => roomShotList(bedrooms, bathrooms), [bedrooms, bathrooms])
    const [shots, setShots] = useState<Shot[]>(initial)
    const [active, setActive] = useState<number | null>(null)
    const [recording, setRecording] = useState(false)
    const [seconds, setSeconds] = useState(0)
    const [cameraError, setCameraError] = useState('')
    const [extra, setExtra] = useState('')
    const [status, setStatus] = useState('')
    const [percent, setPercent] = useState<number | null>(null)
    const [busy, setBusy] = useState(false)
    const video = useRef<HTMLVideoElement>(null)
    const stream = useRef<MediaStream | null>(null)
    const recorder = useRef<MediaRecorder | null>(null)
    const chunks = useRef<Blob[]>([])
    const timer = useRef<number | null>(null)
    const fileInput = useRef<HTMLInputElement>(null)
    const canRecord = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && !!pickMime()

    const stopCamera = () => {
        stream.current?.getTracks().forEach((t) => t.stop())
        stream.current = null
        if (timer.current) window.clearInterval(timer.current)
        timer.current = null
    }
    useEffect(() => () => {
        stopCamera()
        shots.forEach((s) => s.url && URL.revokeObjectURL(s.url))
    }, []) // eslint-disable-line react-hooks/exhaustive-deps

    const setShot = (i: number, change: Partial<Shot>) =>
        setShots((list) => list.map((s, j) => {
            if (j !== i) return s
            if (change.url && s.url) URL.revokeObjectURL(s.url)
            return { ...s, ...change }
        }))

    async function openRoom(i: number) {
        setActive(i)
        setCameraError('')
        if (!canRecord) return
        try {
            stopCamera()
            const s = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
                audio: false,
            })
            stream.current = s
            if (video.current) {
                video.current.srcObject = s
                await video.current.play().catch(() => {})
            }
        } catch {
            setCameraError('We could not open the camera. Allow camera access, or choose a video you filmed instead.')
        }
    }

    function startRecording() {
        if (!stream.current) return
        chunks.current = []
        const mime = pickMime()
        const rec = new MediaRecorder(stream.current, { mimeType: mime, videoBitsPerSecond: 2_500_000 })
        rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data)
        rec.onstop = () => {
            const blob = new Blob(chunks.current, { type: mime.split(';')[0] })
            if (active != null && blob.size > 0) setShot(active, { clip: blob, url: URL.createObjectURL(blob), skipped: false })
            setRecording(false)
            stopCamera()
            setActive(null)
        }
        recorder.current = rec
        rec.start(1000)
        setRecording(true)
        setSeconds(0)
        timer.current = window.setInterval(() => {
            setSeconds((n) => {
                if (n + 1 >= MAX_SEC) recorder.current?.state === 'recording' && recorder.current.stop()
                return n + 1
            })
        }, 1000)
    }

    function stopRecording() {
        if (recorder.current?.state === 'recording') recorder.current.stop()
    }

    function closeRoom() {
        if (recorder.current?.state === 'recording') recorder.current.stop()
        stopCamera()
        setActive(null)
        setRecording(false)
    }

    function pickFile(f: File | undefined) {
        if (!f || active == null) return
        if (f.size > 200 * 1024 * 1024) return setCameraError('That video is bigger than 200 MB. Record a shorter clip.')
        setShot(active, { clip: f, url: URL.createObjectURL(f), skipped: false })
        stopCamera()
        setActive(null)
    }

    function upload() {
        const ready = shots.filter((s) => s.clip)
        if (!ready.length) return setStatus('Record at least one room first.')
        const total = ready.reduce((n, s) => n + (s.clip?.size || 0), 0)
        if (total > 950 * 1024 * 1024) {
            return setStatus(`These videos add up to ${Math.round(total / 1048576)} MB; the limit is 950 MB. Re-record the longest rooms shorter, or upload in two goes.`)
        }
        const form = new FormData()
        ready.forEach((s, i) => {
            const ext = (s.clip!.type || '').includes('mp4') ? 'mp4' : (s.clip!.type || '').includes('quicktime') ? 'mov' : 'webm'
            form.append('clips', s.clip!, `room_${i}.${ext}`)
        })
        form.append('rooms', JSON.stringify(ready.map((s) => s.label)))
        setBusy(true)
        setPercent(0)
        setStatus('Uploading your rooms...')
        const xhr = new XMLHttpRequest()
        xhr.open('POST', `/api/upload/property-video/${propertyId}/rooms`)
        xhr.withCredentials = true
        xhr.upload.onprogress = (e) => e.lengthComputable && setPercent(Math.round((e.loaded / e.total) * 50))
        xhr.onerror = () => {
            setBusy(false)
            setPercent(null)
            setStatus('Upload failed. Check your connection and try again.')
        }
        xhr.onload = () => {
            let data: any = {}
            try { data = JSON.parse(xhr.responseText) } catch {}
            if (xhr.status !== 202 || !data.jobId) {
                setBusy(false)
                setPercent(null)
                return setStatus(xhr.status === 413 ? 'These videos are too big to upload together. Re-record the longest rooms shorter, or upload in two goes.' : data.message || 'Upload failed. Try again.')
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
                        setStatus('Your walk-through is live. Your promo video is being made and will come to your email and dashboard.')
                        void queryClient.invalidateQueries()
                        onDone?.()
                    }
                }
            }
            events.onerror = () => {
                events.close()
                setBusy(false)
            }
        }
        xhr.send(form)
    }

    const recorded = shots.filter((s) => s.clip).length

    return (
        <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
                Film each room for 10 to 30 seconds. Hold the phone upright, move slowly and turn on the lights.
                Skip any room you don't have. We steady the video, join the rooms and make your promo video.
                We keep your clips and may cut them into short reels to promote your home.
            </p>

            {active != null && (
                <div className="rounded-2xl border bg-black/95 p-3 text-white">
                    <div className="mb-2 flex items-center justify-between">
                        <p className="font-semibold">{shots[active].label}</p>
                        <button type="button" onClick={closeRoom} aria-label="Close camera" className="rounded-full p-1 hover:bg-white/10"><X className="h-5 w-5" /></button>
                    </div>
                    <p className="mb-2 text-xs text-white/70">{shots[active].tip}</p>
                    {canRecord && !cameraError && (
                        <video ref={video} muted playsInline className="mx-auto max-h-[55vh] w-full rounded-xl bg-black object-contain" />
                    )}
                    {cameraError && <p className="my-3 text-sm text-amber-300">{cameraError}</p>}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                        {canRecord && !cameraError && (recording ? (
                            <Button type="button" variant="destructive" onClick={stopRecording}>
                                <Square className="mr-1 h-4 w-4" /> Stop ({MAX_SEC - seconds}s left)
                            </Button>
                        ) : (
                            <Button type="button" onClick={startRecording} className="bg-[hsl(var(--gold))] text-[hsl(var(--gold-foreground))] hover:brightness-105">
                                <Circle className="mr-1 h-4 w-4 fill-red-600 text-red-600" /> Start recording
                            </Button>
                        ))}
                        {!recording && (
                            <Button type="button" variant="secondary" onClick={() => fileInput.current?.click()}>
                                <Upload className="mr-1 h-4 w-4" /> Choose a video instead
                            </Button>
                        )}
                        <input ref={fileInput} type="file" accept="video/*" capture="environment" className="hidden"
                            onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = '' }} />
                    </div>
                </div>
            )}

            <ol className="space-y-2">
                {shots.map((s, i) => (
                    <li key={`${s.label}-${i}`} className="flex items-center gap-3 rounded-xl border p-2.5">
                        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${s.clip ? 'bg-emerald-600 text-white' : 'bg-muted'}`}>
                            {s.clip ? <Check className="h-4 w-4" /> : i + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                            <p className={`text-sm font-medium ${s.skipped ? 'text-muted-foreground line-through' : ''}`}>{s.label}</p>
                            {s.url && <video src={s.url} className="mt-1 h-16 rounded-md" muted playsInline />}
                        </div>
                        {!busy && (
                            <div className="flex shrink-0 gap-1">
                                <Button type="button" size="sm" variant={s.clip ? 'outline' : 'default'} onClick={() => openRoom(i)} disabled={active != null}>
                                    {s.clip ? <RotateCcw className="mr-1 h-3.5 w-3.5" /> : <Camera className="mr-1 h-3.5 w-3.5" />}
                                    {s.clip ? 'Redo' : 'Record'}
                                </Button>
                                {!s.clip && (
                                    <Button type="button" size="sm" variant="ghost" onClick={() => setShot(i, { skipped: !s.skipped })}>
                                        {s.skipped ? 'Undo' : 'Skip'}
                                    </Button>
                                )}
                            </div>
                        )}
                    </li>
                ))}
            </ol>

            {!busy && (
                <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                        e.preventDefault()
                        const label = extra.trim().slice(0, 40)
                        if (!label) return
                        setShots((list) => [...list.slice(0, -1), { label, tip: 'Turn slowly and show the whole space.' }, list[list.length - 1]])
                        setExtra('')
                    }}
                >
                    <Input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Add another space, e.g. Balcony, Study, Rooftop" />
                    <Button type="submit" variant="outline"><Plus className="mr-1 h-4 w-4" /> Add</Button>
                </form>
            )}

            <div className="space-y-2">
                <Button type="button" onClick={upload} disabled={busy || recorded === 0} className="w-full">
                    {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}
                    {busy ? 'Working...' : `Make my walk-through (${recorded} ${recorded === 1 ? 'room' : 'rooms'})`}
                </Button>
                {percent != null && (
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full bg-[hsl(var(--gold))] transition-all" style={{ width: `${percent}%` }} />
                    </div>
                )}
                {status && <p className="text-sm text-muted-foreground" role="status">{status}</p>}
            </div>
        </div>
    )
}
