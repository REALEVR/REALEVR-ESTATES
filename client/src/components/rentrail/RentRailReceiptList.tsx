import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Loader2, Phone, Receipt, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { apiRequest, queryClient } from '@/lib/queryClient'
import { EfrisReceiptBox } from './EfrisReceiptHelper'
import PaymentProofs, { type PaymentProofRow } from './PaymentProofs'

/**
 * Shared receipt list for RentRail's Rent Pay tab — used by both
 * UserDashboard.tsx (perspective="tenant", from GET /my-payments) and
 * AgentDashboard.tsx (perspective="landlord", from GET /landlord-payments).
 * Same underlying record (server/gene/rentrail.ts's RentRailPayment), just
 * shown from whichever side the viewer is on: a tenant sees who they paid
 * and what they're owed; a landlord sees who paid them and what they'll
 * receive (already net of the service fee).
 */
export type RentRailStatus =
    | 'pending_collection'
    | 'collected'
    | 'held'
    | 'refunded'
    | 'payout_pending_manual'
    | 'payout_processing'
    | 'paid_out'
    | 'collection_failed'

export interface RentRailReceiptRow {
    id: number
    txRef: string
    tenantName: string
    tenantPhone: string
    landlordName?: string
    landlordPhone: string
    amount: number
    currency: string
    serviceFee: number
    netPayout: number
    status: RentRailStatus
    receiptSent: boolean
    // The landlord's own URA e-receipt number for this rent, typed in by the landlord (server/gene/efris-receipt-helper.ts).
    landlordEfrisReceiptNo?: string
    landlordEfrisReceiptStatus?: 'awaiting_landlord' | 'issued' | 'landlord_exempt'
    landlordEfrisReceiptSource?: 'landlord' | 'efris_api'
    paymentProofs?: PaymentProofRow[]
    createdAt: string
}

// Money has been collected, so the landlord owes a receipt.
const RECEIPTABLE: RentRailStatus[] = ['collected', 'held', 'payout_processing', 'payout_pending_manual', 'paid_out']

const STATUS_LABEL: Record<RentRailStatus, string> = {
    pending_collection: 'Awaiting payment',
    collected: 'Collected — finalizing',
    held: 'Held safely — waiting for move-in',
    refunded: 'Refunded to tenant',
    payout_processing: 'Sending to landlord automatically',
    payout_pending_manual: 'Payment received — sending to landlord',
    paid_out: 'Paid out',
    collection_failed: 'Payment failed',
}

const STATUS_VARIANT: Record<RentRailStatus, 'default' | 'secondary' | 'destructive' | 'outline'> = {
    pending_collection: 'secondary',
    collected: 'secondary',
    held: 'secondary',
    refunded: 'outline',
    payout_processing: 'default',
    payout_pending_manual: 'default',
    paid_out: 'outline',
    collection_failed: 'destructive',
}

export default function RentRailReceiptList({
    perspective,
    rows,
    isLoading,
}: {
    perspective: 'tenant' | 'landlord'
    rows: RentRailReceiptRow[]
    isLoading: boolean
}) {
    if (isLoading) {
        return (
            <div className="flex justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
        )
    }

    if (rows.length === 0) {
        return (
            <Card>
                <CardContent className="text-center py-12">
                    <Receipt className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                    <p className="text-muted-foreground">
                        {perspective === 'tenant'
                            ? 'No rent payments yet — pay your rent through RentRail to see receipts here.'
                            : 'No rent payments received yet.'}
                    </p>
                </CardContent>
            </Card>
        )
    }

    return (
        <div className="space-y-3">
            {rows.map((r) => {
                const counterpartLabel = perspective === 'tenant' ? 'Paid to' : 'Paid by'
                const counterpartName = perspective === 'tenant' ? r.landlordName || 'your landlord' : r.tenantName
                const counterpartPhone = perspective === 'tenant' ? r.landlordPhone : r.tenantPhone
                const headlineAmount = perspective === 'tenant' ? r.amount : r.netPayout

                return (
                    <Card key={r.id}>
                        <CardContent className="pt-6">
                            <div className="flex items-start justify-between gap-4 flex-wrap">
                                <div>
                                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                                        <h3 className="font-semibold">
                                            {counterpartLabel}: {counterpartName}
                                        </h3>
                                        <Badge variant={STATUS_VARIANT[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                                    </div>
                                    <p className="text-sm text-muted-foreground flex items-center gap-1">
                                        <Phone className="h-3.5 w-3.5" /> {counterpartPhone}
                                    </p>
                                    <p className="text-sm text-muted-foreground mt-1">
                                        {new Date(r.createdAt).toLocaleString()} · Ref: {r.txRef}
                                    </p>
                                    {perspective === 'tenant' && r.status === 'held' && <ConfirmMoveIn id={r.id} />}
                                    {perspective === 'landlord' && r.status === 'held' && (
                                        <p className="text-sm mt-1 text-muted-foreground">
                                            Paid and held by RealEVR. It is sent to you as soon as the tenant confirms they moved in.
                                        </p>
                                    )}
                                    {perspective === 'tenant' && RECEIPTABLE.includes(r.status) && <TenantUraLine row={r} />}
                                    {perspective === 'landlord' && RECEIPTABLE.includes(r.status) && (
                                        <EfrisReceiptBox
                                            paymentId={r.id}
                                            receiptNo={r.landlordEfrisReceiptNo}
                                            source={r.landlordEfrisReceiptSource}
                                            exempt={r.landlordEfrisReceiptStatus === 'landlord_exempt'}
                                        />
                                    )}
                                    {r.status !== 'collection_failed' && (
                                        <PaymentProofs
                                            paymentId={r.id}
                                            proofs={r.paymentProofs ?? []}
                                            canEdit={perspective === 'tenant'}
                                            listKey={perspective === 'tenant' ? '/api/gene/rentrail/my-payments' : '/api/gene/rentrail/landlord-payments'}
                                        />
                                    )}
                                    {perspective === 'tenant' && r.status === 'paid_out' && !r.receiptSent && (
                                        <p className="text-sm mt-1 text-amber-600 flex items-start gap-1">
                                            <XCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                                            The WhatsApp confirmation didn't go through, but this is your record that you paid.
                                        </p>
                                    )}
                                </div>
                                <div className="text-right">
                                    <p className="text-2xl font-bold">{headlineAmount.toLocaleString()} {r.currency}</p>
                                    {perspective === 'landlord' && (
                                        <p className="text-xs text-muted-foreground">
                                            of {r.amount.toLocaleString()} — {r.serviceFee.toLocaleString()} fee
                                        </p>
                                    )}
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                )
            })}
        </div>
    )
}

/** Where the tenant's URA receipt stands, in plain words. */
function TenantUraLine({ row }: { row: RentRailReceiptRow }) {
    if (row.landlordEfrisReceiptNo) {
        return (
            <p className="text-sm mt-1">
                URA receipt number: <span className="font-semibold">{row.landlordEfrisReceiptNo}</span>
                <span className="text-muted-foreground">
                    {row.landlordEfrisReceiptSource === 'efris_api' ? ' (issued through URA\'s EFRIS system)' : ' (added by your landlord)'}
                </span>
            </p>
        )
    }
    if (row.landlordEfrisReceiptStatus === 'landlord_exempt') {
        return (
            <p className="text-sm mt-1 text-muted-foreground">
                Your landlord says their rent income is under URA's threshold, so no URA receipt is needed. This page is your record of payment.
            </p>
        )
    }
    return (
        <p className="text-sm mt-1 text-muted-foreground">
            Your landlord has been sent the details for your URA receipt. Its number will show here once they issue it.
        </p>
    )
}

/** The tenant releases held rent to the landlord once they have moved in. */
function ConfirmMoveIn({ id }: { id: number }) {
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const confirm = async () => {
        if (!window.confirm('Have you moved in and is everything as agreed? This sends the money to the landlord and cannot be undone.')) return
        setBusy(true)
        setError(null)
        try {
            await apiRequest('POST', `/api/gene/rentrail/payments/${id}/confirm-move-in`, {})
            await queryClient.invalidateQueries({ queryKey: ['/api/gene/rentrail/my-payments'] })
        } catch (e: any) {
            setError(e?.message?.replace(/^\d+:\s*/, '') || 'Could not release the payment. Try again.')
        } finally {
            setBusy(false)
        }
    }
    return (
        <div className="mt-2 space-y-1">
            <Button size="sm" onClick={confirm} disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}I have moved in — pay the landlord
            </Button>
            <p className="text-xs text-muted-foreground">Something wrong with the home? Contact us before confirming and we will hold the money.</p>
            {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
    )
}
