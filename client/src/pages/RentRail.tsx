import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation, Link } from 'wouter'
import { useAuth } from '@/hooks/use-auth'
import { useToast } from '@/hooks/use-toast'
import { apiRequest, queryClient } from '@/lib/queryClient'
import {
    intiateGateWay,
    makePaymentString,
    paymentEmitter,
    PaymentSources,
    sendPaymentRequest,
} from '@/lib/iotec-paymentpatch'
import { PageSeo } from '@/components/seo/PageSeo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Loader2, Receipt, ShieldCheck, ArrowRight, UserPlus } from 'lucide-react'

/**
 * RentRail — pay any landlord's mobile money number directly, no listing on
 * RealEVR required. This is deliberately separate from the property-page
 * booking/deposit flows (BookingCalendarModal etc.): those pay for viewing
 * or booking a RealEVR listing; this pays actual rent to any landlord.
 *
 * Phase 1 / "Path A" per the build brief this implements: RentRail cannot
 * issue a valid EFRIS receipt on a landlord's behalf (only the registered
 * taxpayer can, against their own TIN) — so this doesn't pretend to. The
 * payment record this page produces is the tenant's own proof of what was
 * paid; the actual EFRIS receipt still has to come from the landlord, which
 * the result page after payment says plainly.
 *
 * Collection runs through the same IoTec mobile-money gateway every other
 * payment on this site already uses (see client/src/lib/iotec-paymentpatch.ts
 * and the global <IoTecGatewayLight> modal AppShell renders) — sendPaymentRequest
 * gets an access token, intiateGateWay opens that shared modal, and the
 * `paymentEmitter` event below fires once IoTec confirms the charge. The
 * payout to the landlord runs through IoTec's disbursements API
 * automatically, falling back to an admin sending it by hand only if that
 * doesn't go through (see server/gene/rentrail.ts's doc comment).
 */
const SERVICE_FEE_UGX = 1000

export default function RentRail() {
    const { user } = useAuth()
    const { toast } = useToast()
    const [, setLocation] = useLocation()
    // Rent is paid for a specific listing; who gets paid comes from that listing's verified payout number on the server.
    const propertyId = typeof window !== 'undefined' ? Number(new URLSearchParams(window.location.search).get('propertyId')) || null : null
    // A tenant's own rent link (/pay-rent/<token>, server/gene/rent-links.ts): the home and landlord come from the link.
    const passToken = typeof window !== 'undefined' ? window.location.pathname.match(/^\/pay-rent\/([A-Za-z0-9_-]{10,60})$/)?.[1] ?? null : null
    const [pass, setPass] = useState<{ label: string; landlordName?: string; lastAmount?: number } | null>(null)
    const [passError, setPassError] = useState<string | null>(null)
    // A landlord off Estates who confirmed this tenant, picked below.
    const [externalLandlord, setExternalLandlord] = useState<{ id: number; landlordName: string; propertyAddress: string } | null>(null)
    const [property, setProperty] = useState<{ id: number; title: string; location?: string } | null>(null)
    const [propertyError, setPropertyError] = useState<string | null>(null)
    useEffect(() => {
        if (!passToken || !user) return
        fetch(`/api/gene/rentrail/pass/${passToken}`, { credentials: 'include' })
            .then(async (r) => (r.ok ? r.json() : Promise.reject(new Error((await r.json().catch(() => null))?.message || 'This rent link does not work.'))))
            .then((p) => {
                setPass(p)
                if (p.lastAmount) setAmount(String(p.lastAmount))
            })
            .catch((e) => setPassError(e.message))
    }, [passToken, user])
    const monthly = !!pass || !!externalLandlord
    useEffect(() => {
        if (!propertyId) return
        fetch(`/api/properties/${propertyId}`)
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('not found'))))
            .then((p) => setProperty({ id: p.id, title: p.title, location: p.location }))
            .catch(() => setPropertyError('That home was not found.'))
    }, [propertyId])
    const [tenantName, setTenantName] = useState(user?.fullName || '')
    const [tenantPhone, setTenantPhone] = useState(user?.phoneNumber || '')
    const [amount, setAmount] = useState('')
    const [confirmFullAmount, setConfirmFullAmount] = useState(false)
    const [acceptedPolicy, setAcceptedPolicy] = useState(false)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [pendingPaymentId, setPendingPaymentId] = useState<number | null>(null)

    const amountNum = Number(amount)
    const netToLandlord = Number.isFinite(amountNum) && amountNum > SERVICE_FEE_UGX ? amountNum - SERVICE_FEE_UGX : null

    // Fires once the shared IoTec gateway modal confirms this specific
    // payment's charge succeeded — see PaymentSources.paymentRentRail.
    useEffect(() => {
        const eventName = makePaymentString(PaymentSources.paymentRentRail)
        const handler = async (data: { transactionID: string }) => {
            if (pendingPaymentId === null) return
            try {
                await apiRequest('POST', `/api/gene/rentrail/payments/${pendingPaymentId}/collected`, {
                    transactionId: data.transactionID,
                })
            } catch (error) {
                // The result page re-fetches the payment's real status regardless,
                // so a failure to report it here just means that page shows
                // "processing" a little longer, never a lost payment.
                console.error('Failed to report RentRail collection:', error)
            }
            setLocation(`/rentrail/callback?paymentId=${pendingPaymentId}`)
        }
        paymentEmitter.on(eventName, handler)
        return () => {
            paymentEmitter.off(eventName, handler)
        }
    }, [pendingPaymentId, setLocation])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (isSubmitting) return

        if (!user) {
            setLocation(`/auth?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`)
            return
        }
        if (!property && !pass && !externalLandlord) {
            toast({ title: 'Choose who you are paying', description: "Open the home's page and tap Pay rent, use your rent link, or add your landlord below.", variant: 'destructive' })
            return
        }
        if (!tenantPhone.trim() || !tenantName.trim() || !amount) {
            toast({ title: 'Missing details', description: 'Fill in your name, your phone number and the rent amount.', variant: 'destructive' })
            return
        }
        if (!Number.isFinite(amountNum) || amountNum <= SERVICE_FEE_UGX) {
            toast({
                title: 'Invalid amount',
                description: `Amount must be more than the ${SERVICE_FEE_UGX} UGX service fee.`,
                variant: 'destructive',
            })
            return
        }
        if (!confirmFullAmount || !acceptedPolicy) {
            toast({
                title: 'Confirm before paying',
                description: 'Check both boxes below — that this is your full rent, and that you agree to the payment terms.',
                variant: 'destructive',
            })
            return
        }

        setIsSubmitting(true)
        try {
            const res = await apiRequest('POST', '/api/gene/rentrail/pay', {
                ...(pass ? { passToken } : externalLandlord ? { externalLandlordId: externalLandlord.id } : { propertyId: property!.id }),
                tenantName: tenantName.trim(),
                tenantPhone: tenantPhone.trim(),
                amount: amountNum,
                confirmedFullAmount: true,
                acceptedPolicy: true,
            })
            const data = await res.json()
            setPendingPaymentId(data.paymentId)

            const tokenResult = await sendPaymentRequest()
            if (tokenResult.error) {
                toast({ title: 'Payment error', description: tokenResult.errorMessage, variant: 'destructive' })
                setIsSubmitting(false)
                return
            }
            intiateGateWay(tokenResult.accessToken, `${amountNum}`, PaymentSources.paymentRentRail)
        } catch (error: any) {
            toast({
                title: 'Could not start payment',
                description: error?.message?.replace(/^\d+:\s*/, '') || 'Something went wrong. Please try again.',
                variant: 'destructive',
            })
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <div className="container mx-auto px-4 py-12 max-w-xl">
            <PageSeo
                title="RentRail — Pay Rent Instantly"
                description="Pay rent for a RealEVR home safely. We hold your money until you confirm you have moved in, then pay the verified landlord."
                canonicalPath="/rentrail"
            />

            <div className="text-center mb-8">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-accent/10 mb-3">
                    <Receipt className="h-6 w-6 text-accent" />
                </div>
                <h1 className="text-2xl font-display font-bold mb-2">Pay your rent, instantly</h1>
                <p className="text-muted-foreground">
                    We hold your payment safely until you confirm you have moved in, then pay the landlord's verified
                    number. A flat {SERVICE_FEE_UGX.toLocaleString()} UGX service fee applies.
                </p>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Rent payment details</CardTitle>
                    <CardDescription>
                        {pass
                            ? `Your rent link: ${pass.label}${pass.landlordName ? `, paid to ${pass.landlordName}` : ''}`
                            : externalLandlord
                              ? `Paying ${externalLandlord.landlordName} for ${externalLandlord.propertyAddress}`
                              : property
                                ? `Paying for: ${property.title}${property.location ? `, ${property.location}` : ''}`
                                : passError || propertyError || "Open the home's page on RealEVR and tap Pay rent, or add your landlord below."}
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <form onSubmit={handleSubmit} className="space-y-5">
                        <div className="flex items-start gap-2 rounded-md bg-accent/5 p-3 text-sm">
                            <ShieldCheck className="h-4 w-4 mt-0.5 text-accent shrink-0" />
                            <span>
                                {monthly ? (
                                    <>Your money goes only to the number your landlord confirmed, as soon as your payment goes through.</>
                                ) : (
                                    <>
                                        Your money goes only to the number the landlord verified for this home. It is released
                                        when you tap <strong>I have moved in</strong> in your dashboard.
                                    </>
                                )}
                            </span>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="amount">Rent amount (UGX)</Label>
                            <Input
                                id="amount"
                                type="number"
                                min={SERVICE_FEE_UGX + 1}
                                placeholder="e.g. 500000"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                required
                            />
                            {netToLandlord !== null && (
                                <p className="text-xs text-muted-foreground">
                                    {SERVICE_FEE_UGX.toLocaleString()} UGX service fee ·{' '}
                                    <span className="font-medium text-foreground">
                                        {netToLandlord.toLocaleString()} UGX
                                    </span>{' '}
                                    {monthly ? 'goes to your landlord as soon as you pay' : 'goes to your landlord once you confirm you moved in'}
                                </p>
                            )}
                        </div>

                        <div className="border-t border-border pt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="tenantName">Your name</Label>
                                <Input
                                    id="tenantName"
                                    placeholder="Your full name"
                                    value={tenantName}
                                    onChange={(e) => setTenantName(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="tenantPhone">Your mobile money number</Label>
                                <Input
                                    id="tenantPhone"
                                    placeholder="07XXXXXXXX"
                                    inputMode="tel"
                                    value={tenantPhone}
                                    onChange={(e) => setTenantPhone(e.target.value)}
                                    required
                                />
                            </div>
                        </div>

                        <div className="border-t border-border pt-5 space-y-3">
                            <label className="flex items-start gap-2.5 text-sm cursor-pointer select-none">
                                <Checkbox
                                    checked={confirmFullAmount}
                                    onCheckedChange={(v) => setConfirmFullAmount(v === true)}
                                    className="mt-0.5"
                                />
                                <span>
                                    This is my <strong>full</strong> rent payment for this period — not a partial
                                    payment. RentRail doesn't support partial rent payments.
                                </span>
                            </label>
                            <label className="flex items-start gap-2.5 text-sm cursor-pointer select-none">
                                <Checkbox
                                    checked={acceptedPolicy}
                                    onCheckedChange={(v) => setAcceptedPolicy(v === true)}
                                    className="mt-0.5"
                                />
                                <span>
                                    I agree to RentRail's{' '}
                                    <Link href="/refund-policy" target="_blank" className="underline hover:text-accent">
                                        payment terms
                                    </Link>
                                    , including that the service fee is non-refundable and this is not a tax receipt.
                                </span>
                            </label>
                        </div>

                        <Button type="submit" className="w-full" disabled={isSubmitting || !confirmFullAmount || !acceptedPolicy}>
                            {isSubmitting ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Starting payment...
                                </>
                            ) : (
                                <>
                                    Continue to pay {amountNum > 0 ? `${amountNum.toLocaleString()} UGX` : ''}
                                    <ArrowRight className="ml-2 h-4 w-4" />
                                </>
                            )}
                        </Button>

                        <p className="text-xs text-center text-muted-foreground">
                            You'll get a mobile money prompt on the next screen. The {SERVICE_FEE_UGX.toLocaleString()}{' '}
                            UGX service fee is non-refundable once the payment completes.
                        </p>
                    </form>
                </CardContent>
            </Card>

            {user && !propertyId && !passToken && (
                <OtherLandlord selected={externalLandlord?.id ?? null} onPick={setExternalLandlord} defaultTenantName={tenantName} />
            )}

            <div className="mt-6 flex items-start gap-3 text-sm text-muted-foreground bg-muted/40 rounded-lg p-4">
                <ShieldCheck className="h-5 w-5 flex-shrink-0 mt-0.5 text-accent" />
                <p>
                    The moment your landlord's payout is confirmed, we send you a WhatsApp payment confirmation —
                    that's what the service fee covers. But under Ugandan law, only your landlord can issue a valid
                    EFRIS tax receipt, so that confirmation isn't one — ask your landlord for the real receipt
                    directly. Full details in{' '}
                    <Link href="/refund-policy" className="underline hover:text-accent">
                        our payment terms
                    </Link>
                    .
                </p>
            </div>
        </div>
    )
}

interface MyLandlord {
    id: number
    landlordName: string
    landlordPhone: string
    propertyAddress: string
    status: 'awaiting_landlord' | 'confirmed' | 'declined' | 'expired'
}

const LANDLORD_STATUS: Record<MyLandlord['status'], string> = {
    awaiting_landlord: 'Waiting for your landlord to confirm',
    confirmed: 'Confirmed',
    declined: 'Your landlord said this is not them',
    expired: 'Link expired. Send a new one.',
}

/**
 * Pay a landlord who isn't on RealEVR Estates (server/gene/rent-links.ts). The landlord gets a link on WhatsApp and must
 * confirm before any rent can be paid to them.
 */
function OtherLandlord({
    selected,
    onPick,
    defaultTenantName,
}: {
    selected: number | null
    onPick: (l: { id: number; landlordName: string; propertyAddress: string } | null) => void
    defaultTenantName: string
}) {
    const list = useQuery<MyLandlord[]>({ queryKey: ['/api/gene/rentrail/external-landlords'] })
    const [open, setOpen] = useState(false)
    const [landlordName, setLandlordName] = useState('')
    const [landlordPhone, setLandlordPhone] = useState('')
    const [propertyAddress, setPropertyAddress] = useState('')
    const [busy, setBusy] = useState(false)
    const [message, setMessage] = useState<string | null>(null)

    const send = async () => {
        setBusy(true)
        setMessage(null)
        try {
            const res = await apiRequest('POST', '/api/gene/rentrail/external-landlords', { landlordName, landlordPhone, propertyAddress, tenantName: defaultTenantName })
            setMessage((await res.json()).message)
            setOpen(false)
            await queryClient.invalidateQueries({ queryKey: ['/api/gene/rentrail/external-landlords'] })
        } catch (e: any) {
            setMessage(e?.message?.replace(/^\d+:\s*/, '') || 'Could not send the link. Try again.')
        } finally {
            setBusy(false)
        }
    }

    const rows = list.data ?? []
    return (
        <Card className="mt-6">
            <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                    <UserPlus className="h-5 w-5 text-accent" /> Landlord not on RealEVR Estates?
                </CardTitle>
                <CardDescription>
                    You can still pay rent here. Add your landlord and we send them a link on WhatsApp. Once they confirm you
                    rent from them, you can pay them here every month.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
                {rows.map((l) => (
                    <div key={l.id} className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm flex-wrap">
                        <div>
                            <p className="font-medium">{l.landlordName}</p>
                            <p className="text-muted-foreground">
                                {l.propertyAddress} · {l.landlordPhone}
                            </p>
                            <p className={l.status === 'confirmed' ? 'text-green-700' : 'text-muted-foreground'}>{LANDLORD_STATUS[l.status]}</p>
                        </div>
                        {l.status === 'confirmed' && (
                            <Button size="sm" variant={selected === l.id ? 'default' : 'outline'} onClick={() => onPick(selected === l.id ? null : l)}>
                                {selected === l.id ? 'Paying this landlord' : 'Pay this landlord'}
                            </Button>
                        )}
                    </div>
                ))}
                {open ? (
                    <div className="space-y-3">
                        <div className="space-y-1">
                            <Label htmlFor="ll-name">Landlord's name</Label>
                            <Input id="ll-name" value={landlordName} onChange={(e) => setLandlordName(e.target.value)} />
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="ll-phone">Landlord's mobile money and WhatsApp number</Label>
                            <Input id="ll-phone" inputMode="tel" placeholder="07XXXXXXXX" value={landlordPhone} onChange={(e) => setLandlordPhone(e.target.value)} />
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="ll-address">Address of the home you rent</Label>
                            <Input id="ll-address" placeholder="e.g. Plot 12, Kyanja Road, Room 3" value={propertyAddress} onChange={(e) => setPropertyAddress(e.target.value)} />
                        </div>
                        <Button onClick={send} disabled={busy || !landlordName.trim() || !landlordPhone.trim() || !propertyAddress.trim()}>
                            {busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Send my landlord a link
                        </Button>
                    </div>
                ) : (
                    <Button variant="outline" onClick={() => setOpen(true)}>
                        Add my landlord
                    </Button>
                )}
                {message && <p className="text-sm text-muted-foreground">{message}</p>}
            </CardContent>
        </Card>
    )
}
