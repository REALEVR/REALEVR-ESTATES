import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Loader2, ShieldCheck } from 'lucide-react'
import { apiRequest } from '@/lib/queryClient'

/**
 * Where rent for each listing is paid out. Tenants can only pay rent through RealEVR for a listing whose owner has
 * verified a mobile money number here with a one-time WhatsApp code (server/gene/payout-phone.ts).
 */
export default function PayoutNumbers() {
    const propertiesQuery = useQuery<Array<{ id: number; title: string }>>({ queryKey: ['/api/agent/properties'] })
    const properties = propertiesQuery.data ?? []
    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-accent" /> Where your rent is paid
                </CardTitle>
                <CardDescription>
                    Verify the mobile money number for each home. Tenants pay through RealEVR, we hold the money until they
                    move in, then send it to this number.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                {propertiesQuery.isLoading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}
                {!propertiesQuery.isLoading && properties.length === 0 && (
                    <p className="text-sm text-muted-foreground">List a home first, then set its payout number here.</p>
                )}
                {properties.map((p) => (
                    <PayoutRow key={p.id} id={p.id} title={p.title} />
                ))}
            </CardContent>
        </Card>
    )
}

function PayoutRow({ id, title }: { id: number; title: string }) {
    const status = useQuery<{ verified: boolean; phoneMasked: string | null; name: string | null }>({
        queryKey: [`/api/properties/${id}/payout-phone`],
    })
    const [editing, setEditing] = useState(false)
    const [phone, setPhone] = useState('')
    const [name, setName] = useState('')
    const [code, setCode] = useState('')
    const [sent, setSent] = useState(false)
    const [busy, setBusy] = useState(false)
    const [message, setMessage] = useState<string | null>(null)

    const clean = (e: any) => e?.message?.replace(/^\d+:\s*/, '') || 'Something went wrong. Try again.'

    const start = async () => {
        setBusy(true)
        setMessage(null)
        try {
            const res = await apiRequest('POST', `/api/properties/${id}/payout-phone/start`, { phone, name })
            const data = await res.json()
            setSent(true)
            setMessage(data.message)
        } catch (e) {
            setMessage(clean(e))
        } finally {
            setBusy(false)
        }
    }
    const verify = async () => {
        setBusy(true)
        setMessage(null)
        try {
            await apiRequest('POST', `/api/properties/${id}/payout-phone/verify`, { code })
            setEditing(false)
            setSent(false)
            setCode('')
            await status.refetch()
        } catch (e) {
            setMessage(clean(e))
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="rounded-md border p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                    <p className="font-medium truncate">{title}</p>
                    <p className="text-sm text-muted-foreground">
                        {status.data?.verified ? `Paid to ${status.data.phoneMasked}${status.data.name ? ` (${status.data.name})` : ''}` : 'No verified payout number yet'}
                    </p>
                </div>
                {status.data?.verified ? <Badge variant="outline">Verified</Badge> : <Badge variant="secondary">Not set</Badge>}
            </div>
            {!editing ? (
                <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                    {status.data?.verified ? 'Change number' : 'Set payout number'}
                </Button>
            ) : !sent ? (
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                    <Input placeholder="Mobile money number, 07XXXXXXXX" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                    <Input placeholder="Name on the account" value={name} onChange={(e) => setName(e.target.value)} />
                    <Button size="sm" onClick={start} disabled={busy || !phone.trim()}>
                        {busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Send code
                    </Button>
                </div>
            ) : (
                <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                    <Input placeholder="6-digit code from WhatsApp" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
                    <Button size="sm" onClick={verify} disabled={busy || code.length !== 6}>
                        {busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Verify
                    </Button>
                </div>
            )}
            {message && <p className="text-xs text-muted-foreground">{message}</p>}
        </div>
    )
}
