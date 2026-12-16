import { useEffect, useState } from 'react'
import { useRoute } from 'wouter'
import { PageSeo } from '@/components/seo/PageSeo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CheckCircle2, Loader2, XCircle } from 'lucide-react'

/**
 * A landlord who isn't on RealEVR Estates confirms (or declines) a tenant who wants to pay them rent here
 * (server/gene/rent-links.ts). The link reached them on their own WhatsApp, so opening it shows they get messages on the
 * number rent would be paid to. No account needed.
 */
interface Ask {
    tenantName: string
    landlordName: string
    landlordPhone: string
    propertyAddress: string
    status: 'awaiting_landlord' | 'confirmed' | 'declined' | 'expired'
}

export default function RentRailLandlordConfirm() {
    const [, params] = useRoute('/rentrail/landlord/:token')
    const token = params?.token ?? ''
    const [ask, setAsk] = useState<Ask | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [name, setName] = useState('')
    const [busy, setBusy] = useState(false)

    useEffect(() => {
        fetch(`/api/gene/rentrail/landlord-confirm/${token}`)
            .then(async (r) => (r.ok ? r.json() : Promise.reject(new Error((await r.json().catch(() => null))?.message || 'This link is not valid.'))))
            .then((a: Ask) => {
                setAsk(a)
                setName(a.landlordName)
            })
            .catch((e) => setError(e.message))
    }, [token])

    const answer = async (action: 'confirm' | 'decline') => {
        setBusy(true)
        setError(null)
        try {
            const r = await fetch(`/api/gene/rentrail/landlord-confirm/${token}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action, name }),
            })
            const data = await r.json().catch(() => ({}))
            if (!r.ok) throw new Error(data.message || 'Something went wrong. Try again.')
            setAsk((a) => (a ? { ...a, status: data.status } : a))
        } catch (e: any) {
            setError(e.message)
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="container mx-auto px-4 py-12 max-w-lg">
            <PageSeo title="Confirm your tenant | RealEVR Estates" description="Confirm a tenant who wants to pay you rent through RealEVR Estates." canonicalPath="/rentrail" />
            <Card>
                <CardHeader>
                    <CardTitle>Confirm your tenant</CardTitle>
                    <CardDescription>A tenant wants to pay you rent through RealEVR Estates, to the mobile money number this link was sent to.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {!ask && !error && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}
                    {error && <p className="text-sm text-destructive">{error}</p>}
                    {ask && (
                        <>
                            <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 text-sm">
                                <dt className="text-muted-foreground">Tenant</dt>
                                <dd className="font-medium">{ask.tenantName}</dd>
                                <dt className="text-muted-foreground">Home</dt>
                                <dd className="font-medium">{ask.propertyAddress}</dd>
                                <dt className="text-muted-foreground">Rent paid to</dt>
                                <dd className="font-medium">{ask.landlordPhone}</dd>
                            </dl>
                            {ask.status === 'awaiting_landlord' && (
                                <>
                                    <div className="space-y-1">
                                        <Label htmlFor="name">Your name, as your tenant should see it</Label>
                                        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        When you confirm, rent this tenant pays through RealEVR goes to this number, less a UGX 1,000 service fee the tenant pays. You can stop it at any time by contacting RealEVR.
                                    </p>
                                    <div className="flex gap-2 flex-wrap">
                                        <Button onClick={() => answer('confirm')} disabled={busy || name.trim().length < 2}>
                                            {busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Confirm this tenant
                                        </Button>
                                        <Button variant="outline" onClick={() => answer('decline')} disabled={busy}>
                                            This isn't me
                                        </Button>
                                    </div>
                                </>
                            )}
                            {ask.status === 'confirmed' && (
                                <p className="flex items-center gap-2 text-green-700 font-medium">
                                    <CheckCircle2 className="h-5 w-5" /> Confirmed. Your tenant can now pay you rent through RealEVR.
                                </p>
                            )}
                            {ask.status === 'declined' && (
                                <p className="flex items-center gap-2 text-muted-foreground">
                                    <XCircle className="h-5 w-5" /> Thanks. Nobody can pay rent to your number through this request.
                                </p>
                            )}
                            {ask.status === 'expired' && <p className="text-muted-foreground">This link has expired. Your tenant can send a new one.</p>}
                        </>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
