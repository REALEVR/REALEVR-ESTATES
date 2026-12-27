import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { Camera, ClipboardList, Copy, Download, Loader2 } from 'lucide-react'
import { LISTING_QUESTIONS, ListingAnswers } from '@shared/listing-questions'
import { queryClient } from '@/lib/queryClient'
import GuidedRoomRecorder from './GuidedRoomRecorder'

type Occupancy = { status: 'ready' | 'soon' | 'occupied'; readyFrom: string | null }
type Details = {
    answers: ListingAnswers
    complete: number
    highlights: string[]
    occupancy: Occupancy
    promoHistory: { url: string; posterUrl: string; createdAt: string; reason: string; caption: string }[]
    caption: string
    promoEmails: boolean
}

const REASON: Record<string, string> = {
    new: 'New listing',
    monthly: 'Monthly',
    'ready-again': 'Back on the market',
    'details-updated': 'Updated details',
    manual: 'Made by you',
}

async function call(url: string, method: string, body?: unknown) {
    const res = await fetch(url, { method, credentials: 'include', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.message || data.error || 'Something went wrong. Try again.')
    return data
}

/**
 * Per-listing panel in the owner dashboard: is the home empty or rented, tell us about it, record the rooms, and the
 * promo videos RealEVR has made for it. Promo videos arrive every month only while the home is empty and ready.
 */
export default function ListingPromoKit({ property }: { property: { id: number; title: string; bedrooms?: number | null; bathrooms?: number | null } }) {
    const { toast } = useToast()
    const key = [`/api/properties/${property.id}/details`]
    const { data, isLoading } = useQuery<Details>({ queryKey: key, queryFn: () => call(key[0], 'GET') })
    const reelsKey = [`/api/properties/${property.id}/reels`]
    const { data: reels } = useQuery<{ id: number; url: string; posterUrl: string; cut: string; durationSec: number }[]>({ queryKey: reelsKey, queryFn: () => call(reelsKey[0], 'GET') })
    const [openForm, setOpenForm] = useState(false)
    const [openRecorder, setOpenRecorder] = useState(false)
    const [soonDate, setSoonDate] = useState('')
    const [showSoon, setShowSoon] = useState(false)
    const [saving, setSaving] = useState(false)

    async function setOccupancy(status: Occupancy['status'], readyFrom?: string) {
        setSaving(true)
        try {
            const r = await call(`/api/properties/${property.id}/occupancy`, 'POST', { status, readyFrom })
            await queryClient.invalidateQueries({ queryKey: key })
            void queryClient.invalidateQueries({ queryKey: ['/api/properties'] })
            toast({
                title: status === 'occupied' ? 'Marked as rented' : status === 'soon' ? `Empty from ${readyFrom}` : 'Marked as empty and ready',
                description: status === 'occupied'
                    ? 'Promo videos are paused until it is empty again.'
                    : status === 'soon'
                        ? 'Your promo video comes on the day it is empty.'
                        : r?.occupancy?.status === 'ready' ? 'A fresh promo video is on its way to your email and this dashboard.' : '',
            })
        } catch (e: any) {
            toast({ title: 'Not saved', description: e.message, variant: 'destructive' })
        } finally {
            setSaving(false)
        }
    }

    if (isLoading || !data) return <div className="mt-3 h-10 animate-pulse rounded-xl bg-muted" />
    const occ = data.occupancy.status
    const latest = data.promoHistory[0]

    const pill = (active: boolean) =>
        `rounded-full border px-3 py-1.5 text-xs font-semibold transition ${active ? 'border-transparent bg-[hsl(var(--primary))] text-white' : 'hover:bg-muted'}`

    return (
        <div className="mt-3 space-y-3 rounded-2xl border bg-[hsl(var(--muted))]/40 p-3">
            <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Is it empty right now?</p>
                <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" disabled={saving} className={pill(occ === 'ready')} onClick={() => setOccupancy('ready')}>Empty, ready to move in</button>
                    <button type="button" disabled={saving} className={pill(occ === 'soon')} onClick={() => { setShowSoon(true); setSoonDate(data.occupancy.readyFrom || '') }}>
                        Empty soon{occ === 'soon' && data.occupancy.readyFrom ? ` (${data.occupancy.readyFrom})` : ''}
                    </button>
                    <button type="button" disabled={saving} className={pill(occ === 'occupied')} onClick={() => setOccupancy('occupied')}>Rented</button>
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                </div>
                {(showSoon || occ === 'soon') && (
                    <div className="mt-2 flex items-center gap-2">
                        <Input type="date" className="h-8 w-44" min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)}
                            value={soonDate} onChange={(e) => setSoonDate(e.target.value)} />
                        <Button size="sm" variant="outline" disabled={!soonDate || saving} onClick={() => { setShowSoon(false); void setOccupancy('soon', soonDate) }}>Save date</Button>
                    </div>
                )}
                <p className="mt-1.5 text-xs text-muted-foreground">
                    {occ === 'occupied'
                        ? 'Promo videos are paused. Mark it empty when the tenant leaves and you get a fresh one the same day.'
                        : occ === 'soon'
                            ? 'Your promo video arrives on the day it is empty, then every month until it is rented.'
                            : 'You get a fresh promo video every month by email and here in your dashboard until it is rented.'}
                </p>
            </div>

            <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setOpenForm(true)}>
                    <ClipboardList className="mr-1 h-3.5 w-3.5" />
                    Tell us about the home ({data.complete}% done)
                </Button>
                <Button size="sm" variant="outline" onClick={() => setOpenRecorder(true)}>
                    <Camera className="mr-1 h-3.5 w-3.5" /> Record the rooms
                </Button>
            </div>

            <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={data.promoEmails} disabled={saving} onChange={async (e) => {
                    setSaving(true)
                    try {
                        await call(`/api/properties/${property.id}/promo-emails`, 'POST', { on: e.target.checked })
                        await queryClient.invalidateQueries({ queryKey: key })
                    } catch (err: any) {
                        toast({ title: 'Not saved', description: err.message, variant: 'destructive' })
                    } finally {
                        setSaving(false)
                    }
                }} />
                Email me the promo videos for this listing
            </label>

            {latest && (
                <div className="flex gap-3">
                    <a href={latest.url} target="_blank" rel="noreferrer" className="shrink-0">
                        <img src={latest.posterUrl} alt="Latest promo video" className="h-28 w-16 rounded-lg object-cover" />
                    </a>
                    <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-xs text-muted-foreground">
                            Latest promo: {REASON[latest.reason] || 'Promo'}, {new Date(latest.createdAt).toLocaleDateString()}
                            {data.promoHistory.length > 1 ? ` · ${data.promoHistory.length} made so far` : ''}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                            <Button asChild size="sm" variant="outline"><a href={latest.url} download><Download className="mr-1 h-3.5 w-3.5" /> Download</a></Button>
                            <Button size="sm" variant="outline" onClick={async () => {
                                await navigator.clipboard.writeText(latest.caption).catch(() => {})
                                toast({ title: 'Caption copied', description: 'Paste it with the video on WhatsApp, TikTok, Instagram or Facebook.' })
                            }}><Copy className="mr-1 h-3.5 w-3.5" /> Copy caption</Button>
                        </div>
                    </div>
                </div>
            )}

            {!!reels?.length && (
                <div>
                    <p className="mb-1.5 text-xs text-muted-foreground">Reels cut from this home. Post them on TikTok, Instagram or WhatsApp Status, and add music in the app.</p>
                    <div className="flex flex-wrap gap-2">
                        {reels.map((r) => (
                            <a key={r.id} href={r.url} target="_blank" rel="noreferrer" className="w-16 text-center text-[11px] text-muted-foreground">
                                <img src={r.posterUrl} alt="" loading="lazy" className="mb-1 h-28 w-16 rounded-lg object-cover" />
                                {r.cut === 'tour' ? 'Rooms' : r.cut === 'price' ? 'Price' : 'Teaser'}, {r.durationSec} s
                            </a>
                        ))}
                    </div>
                </div>
            )}

            <Dialog open={openForm} onOpenChange={setOpenForm}>
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>Tell us about {property.title}</DialogTitle>
                        <DialogDescription>The more you tell us, the better your promo videos and captions. Tenants see these answers too.</DialogDescription>
                    </DialogHeader>
                    <DetailsForm
                        propertyId={property.id}
                        initial={data.answers}
                        onSaved={async () => {
                            setOpenForm(false)
                            await queryClient.invalidateQueries({ queryKey: key })
                        }}
                    />
                </DialogContent>
            </Dialog>

            <Dialog open={openRecorder} onOpenChange={setOpenRecorder}>
                <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
                    <DialogHeader>
                        <DialogTitle>Record {property.title}</DialogTitle>
                        <DialogDescription>Room by room, straight from your phone.</DialogDescription>
                    </DialogHeader>
                    <GuidedRoomRecorder propertyId={property.id} bedrooms={property.bedrooms} bathrooms={property.bathrooms}
                        onDone={() => void queryClient.invalidateQueries({ queryKey: key })} />
                </DialogContent>
            </Dialog>
        </div>
    )
}

function DetailsForm({ propertyId, initial, onSaved }: { propertyId: number; initial: ListingAnswers; onSaved: () => void }) {
    const { toast } = useToast()
    const [answers, setAnswers] = useState<ListingAnswers>(initial || {})
    const [saving, setSaving] = useState(false)
    useEffect(() => setAnswers(initial || {}), [initial])
    const sections = useMemo(() => Array.from(new Set(LISTING_QUESTIONS.map((q) => q.section))), [])

    const toggle = (id: string, option: string) =>
        setAnswers((a) => {
            const cur = Array.isArray(a[id]) ? (a[id] as string[]) : []
            const next = cur.includes(option) ? cur.filter((x) => x !== option) : [...cur, option]
            const copy = { ...a }
            if (next.length) copy[id] = next
            else delete copy[id]
            return copy
        })
    const setOne = (id: string, value: string) =>
        setAnswers((a) => {
            const copy = { ...a }
            if (value && copy[id] !== value) copy[id] = value
            else delete copy[id]
            return copy
        })

    async function save() {
        setSaving(true)
        try {
            const r = await call(`/api/properties/${propertyId}/details`, 'PUT', { answers })
            toast({ title: 'Saved', description: r.highlights?.length ? `Your promo will feature: ${r.highlights.join(', ')}.` : 'Thanks! Your answers are saved.' })
            onSaved()
        } catch (e: any) {
            toast({ title: 'Not saved', description: e.message, variant: 'destructive' })
        } finally {
            setSaving(false)
        }
    }

    const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs transition ${on ? 'border-transparent bg-[hsl(var(--gold))] font-semibold text-[hsl(var(--gold-foreground))]' : 'hover:bg-muted'}`

    return (
        <div className="space-y-6">
            {sections.map((section) => (
                <section key={section} className="space-y-3">
                    <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{section}</h3>
                    {LISTING_QUESTIONS.filter((q) => q.section === section).map((q) => (
                        <div key={q.id} className="space-y-1.5">
                            <p className="text-sm font-medium">{q.label}{q.kind === 'multi' ? <span className="font-normal text-muted-foreground"> (pick all that apply)</span> : null}</p>
                            {q.kind === 'choice' && (
                                <div className="flex flex-wrap gap-1.5">
                                    {q.options!.map((o) => <button type="button" key={o} className={chip(answers[q.id] === o)} onClick={() => setOne(q.id, o)}>{o}</button>)}
                                </div>
                            )}
                            {q.kind === 'multi' && (
                                <div className="flex flex-wrap gap-1.5">
                                    {q.options!.map((o) => {
                                        const on = Array.isArray(answers[q.id]) && (answers[q.id] as string[]).includes(o)
                                        return <button type="button" key={o} className={chip(on)} onClick={() => toggle(q.id, o)}>{o}</button>
                                    })}
                                </div>
                            )}
                            {(q.kind === 'text' || q.kind === 'number') && (
                                q.id === 'bestThing' || q.id === 'neighbourhood' ? (
                                    <Textarea rows={2} maxLength={160} placeholder={q.placeholder} value={(answers[q.id] as string) || ''}
                                        onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))} />
                                ) : (
                                    <Input maxLength={160} placeholder={q.placeholder} value={(answers[q.id] as string) || ''}
                                        onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))} />
                                )
                            )}
                        </div>
                    ))}
                </section>
            ))}
            <div className="sticky bottom-0 -mx-6 border-t bg-background px-6 py-3">
                <Button onClick={save} disabled={saving} className="w-full">
                    {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Save answers
                </Button>
            </div>
        </div>
    )
}
