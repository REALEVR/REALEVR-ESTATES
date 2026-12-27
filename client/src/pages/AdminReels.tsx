import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, Download, EyeOff, FileVideo, Film, Image as ImageIcon, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import { apiRequest, queryClient } from '@/lib/queryClient'

/**
 * Reels cut from every home's own content (server/reels.ts), ready to post on RealEVR's channels, and the original
 * videos and photos agents sent us (server/agent-content.ts). Nothing here is posted by itself: watch it, then post it.
 */
type Reel = { id: number; propertyId: number; title: string; cut: 'tour' | 'price' | 'teaser'; url: string; posterUrl: string; durationSec: number; caption: string; createdAt: string }
type Data = {
    reels: Reel[]
    homes: { id: number; title: string; making: boolean }[]
    originals: { id: number; propertyId: number; title: string; kind: 'video' | 'photo'; room: string; bytes: number; createdAt: string }[]
}

const KEY = ['/api/admin/reels']
const CUT = { tour: 'Room by room', price: 'What the price gets you', teaser: 'Short teaser' }

export default function AdminReels() {
    const { toast } = useToast()
    const [home, setHome] = useState('')
    const [playing, setPlaying] = useState<number | null>(null)
    const { data, isLoading, isError, refetch } = useQuery<Data>({
        queryKey: KEY,
        // While something is being made, look again now and then so it appears without a refresh.
        refetchInterval: (q) => ((q.state.data as Data | undefined)?.homes.some((h) => h.making) ? 15_000 : false),
    })

    const act = async (method: 'POST' | 'DELETE', id: number, done: string) => {
        try {
            await apiRequest(method, `/api/admin/reels/${id}`)
            toast({ title: done })
            await queryClient.invalidateQueries({ queryKey: KEY })
        } catch (err: any) {
            toast({ title: 'That did not work', description: err?.message, variant: 'destructive' })
        }
    }

    if (isLoading) return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading" /></div>
    if (isError || !data) return <div className="p-6 text-sm">The reels could not be loaded. <Button size="sm" variant="outline" onClick={() => refetch()}>Try again</Button></div>

    const making = data.homes.filter((h) => h.making)
    const without = data.homes.filter((h) => !data.reels.some((r) => r.propertyId === h.id)).length

    return (
        <div className="space-y-6 p-4 md:p-6">
            <div>
                <h1 className="text-2xl font-bold">Reels</h1>
                <p className="max-w-2xl text-sm text-muted-foreground">
                    Upright videos cut from each home's tour and videos, for TikTok, Instagram and WhatsApp Status. A few homes are done every night, and new
                    walk-throughs straight away. They have no sound, so add music in the app when you post. Watch each one before posting it.
                </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <select aria-label="Home" className="h-10 max-w-full rounded-md border bg-background px-3 text-sm" value={home} onChange={(e) => setHome(e.target.value)}>
                    <option value="">Choose a home</option>
                    {data.homes.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
                </select>
                <Button disabled={!home || making.some((h) => String(h.id) === home)} onClick={() => act('POST', Number(home), 'Making the reels. This takes a few minutes.')}>
                    <Film className="mr-2 h-4 w-4" /> Make reels
                </Button>
                <span className="text-sm text-muted-foreground" role="status">
                    {making.length ? `Making reels for ${making.map((h) => h.title).join(', ')}` : without ? `${without} homes have no reels yet` : 'Every available home has reels'}
                </span>
            </div>

            {data.reels.length === 0 ? (
                <Card><CardContent className="p-6 text-sm text-muted-foreground">No reels yet. Choose a home above to make the first ones.</CardContent></Card>
            ) : (
                <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-6">
                    {data.reels.map((r) => (
                        <Card key={r.id} className="overflow-hidden">
                            {playing === r.id ? (
                                <video src={r.url} poster={r.posterUrl} controls autoPlay playsInline className="aspect-[9/16] w-full bg-black" />
                            ) : (
                                <button type="button" className="block w-full" onClick={() => setPlaying(r.id)} aria-label={`Play ${CUT[r.cut]}: ${r.title}`}>
                                    <img src={r.posterUrl} alt="" loading="lazy" className="aspect-[9/16] w-full object-cover" />
                                </button>
                            )}
                            <CardContent className="space-y-2 p-3">
                                <p className="line-clamp-2 text-sm font-medium">{r.title}</p>
                                <p className="text-xs text-muted-foreground">{CUT[r.cut]}, {r.durationSec} s, {new Date(r.createdAt).toLocaleDateString()}</p>
                                <div className="flex gap-1">
                                    <Button asChild size="icon" variant="outline" title="Download"><a href={r.url} download target="_blank" rel="noreferrer" aria-label="Download"><Download className="h-4 w-4" /></a></Button>
                                    <Button size="icon" variant="outline" title="Copy caption" aria-label="Copy caption" onClick={async () => {
                                        const ok = await navigator.clipboard.writeText(r.caption).then(() => true, () => false)
                                        toast(ok ? { title: 'Caption copied' } : { title: 'Could not copy the caption', variant: 'destructive' })
                                    }}><Copy className="h-4 w-4" /></Button>
                                    <Button size="icon" variant="outline" title="Remove from the list" aria-label="Remove from the list" onClick={() => act('DELETE', r.id, 'Reel removed')}><EyeOff className="h-4 w-4" /></Button>
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}

            <div>
                <h2 className="text-lg font-semibold">What agents sent us</h2>
                <p className="mb-2 text-sm text-muted-foreground">The original files, in full quality. They are private: only administrators can open them.</p>
                {data.originals.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nothing yet. Every video and room photo agents upload from now on is kept here.</p>
                ) : (
                    <ul className="divide-y rounded-md border">
                        {data.originals.map((o) => (
                            <li key={o.id} className="flex items-center gap-3 p-3 text-sm">
                                {o.kind === 'video' ? <FileVideo className="h-4 w-4 shrink-0" /> : <ImageIcon className="h-4 w-4 shrink-0" />}
                                <span className="min-w-0 flex-1 truncate">{o.title}{o.room ? `, ${o.room}` : ''}</span>
                                <span className="shrink-0 text-xs text-muted-foreground">{(o.bytes / 1_048_576).toFixed(1)} MB, {new Date(o.createdAt).toLocaleDateString()}</span>
                                <a className="shrink-0 underline" href={`/api/admin/agent-content/${o.id}/file`} target="_blank" rel="noreferrer">Open</a>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    )
}
