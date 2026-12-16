import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Copy, Download, Link2, Loader2, RefreshCw } from 'lucide-react'
import { apiRequest, queryClient } from '@/lib/queryClient'

/**
 * A tenant's own rent links (server/gene/rent-links.ts): one link and QR code per home, for paying next month's rent
 * in one tap. Only this tenant's account can use them, and a new link stops the old one working.
 */
interface RentPassRow {
    id: number
    kind: 'listing' | 'external'
    label: string
    landlordName?: string
    lastAmount?: number
    link: string
}

export default function RentLinks() {
    const q = useQuery<RentPassRow[]>({ queryKey: ['/api/gene/rentrail/passes'] })
    const [message, setMessage] = useState<string | null>(null)
    const [busy, setBusy] = useState<number | null>(null)
    const rows = q.data ?? []

    const copy = async (link: string) => {
        try {
            await navigator.clipboard.writeText(link)
            setMessage('Link copied.')
        } catch {
            setMessage('Copy failed. Press and hold the link to copy it.')
        }
    }
    const renew = async (id: number) => {
        if (!window.confirm('Make a new link? Your old link and QR code will stop working.')) return
        setBusy(id)
        try {
            await apiRequest('POST', `/api/gene/rentrail/passes/${id}/renew`)
            await queryClient.invalidateQueries({ queryKey: ['/api/gene/rentrail/passes'] })
            setMessage('New link made. The old one no longer works.')
        } catch (e: any) {
            setMessage(e?.message?.replace(/^\d+:\s*/, '') || 'Could not make a new link.')
        } finally {
            setBusy(null)
        }
    }

    if (q.isLoading || rows.length === 0) return null
    return (
        <Card className="mb-4">
            <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                    <Link2 className="h-5 w-5 text-accent" /> Your rent links
                </CardTitle>
                <CardDescription>
                    Scan or open your link to pay this month's rent in one tap. It works only when you're signed in, so keep it
                    on your phone or print the QR code.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                {rows.map((p) => (
                    <div key={p.id} className="flex gap-4 items-start flex-wrap rounded-md border p-3">
                        <img src={`/api/gene/rentrail/passes/${p.id}/qr.png?v=${encodeURIComponent(p.link.slice(-6))}`} alt="Rent QR code" className="h-28 w-28 rounded border bg-white" />
                        <div className="space-y-2 min-w-0 flex-1">
                            <p className="font-medium">{p.label}</p>
                            {p.landlordName && <p className="text-sm text-muted-foreground">Paid to {p.landlordName}</p>}
                            <p className="text-xs text-muted-foreground break-all">{p.link}</p>
                            <div className="flex gap-2 flex-wrap">
                                <Button size="sm" asChild>
                                    <a href={p.link}>Pay rent</a>
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => copy(p.link)}>
                                    <Copy className="h-3.5 w-3.5 mr-1" /> Copy link
                                </Button>
                                <Button size="sm" variant="outline" asChild>
                                    <a href={`/api/gene/rentrail/passes/${p.id}/qr.png`} download="rent-qr-code.png">
                                        <Download className="h-3.5 w-3.5 mr-1" /> Save QR
                                    </a>
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => renew(p.id)} disabled={busy === p.id}>
                                    {busy === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <RefreshCw className="h-3.5 w-3.5 mr-1" />}
                                    New link
                                </Button>
                            </div>
                        </div>
                    </div>
                ))}
                {message && <p className="text-xs text-muted-foreground">{message}</p>}
            </CardContent>
        </Card>
    )
}
