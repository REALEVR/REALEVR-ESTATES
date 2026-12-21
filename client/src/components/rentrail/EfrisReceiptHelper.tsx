import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Copy, FileCheck2, Loader2 } from 'lucide-react'
import { apiRequest, queryClient } from '@/lib/queryClient'

/**
 * Landlord side of the EFRIS receipt helper (server/gene/efris-receipt-helper.ts). RealEVR can't issue the rent
 * receipt under its own TIN, so the landlord issues it in URA's EFRIS app or portal from these details, then types
 * the receipt number back here for the tenant to see.
 */

const clean = (e: any) => e?.message?.replace(/^\d+:\s*/, '') || 'Something went wrong. Try again.'

/** The landlord's TIN and EFRIS status, saved once. */
export function LandlordTaxCard() {
    const q = useQuery<{ tin: string; onEfris: boolean; exempt?: boolean; updatedAt: string | null }>({ queryKey: ['/api/gene/rentrail/landlord-tax'] })
    const [tin, setTin] = useState<string | null>(null)
    const [onEfris, setOnEfris] = useState<boolean | null>(null)
    const [exempt, setExempt] = useState<boolean | null>(null)
    const [busy, setBusy] = useState(false)
    const [message, setMessage] = useState<string | null>(null)
    const tinValue = tin ?? q.data?.tin ?? ''
    const efrisValue = onEfris ?? q.data?.onEfris ?? false
    const exemptValue = exempt ?? q.data?.exempt ?? false

    const save = async () => {
        setBusy(true)
        setMessage(null)
        try {
            await apiRequest('POST', '/api/gene/rentrail/landlord-tax', { tin: tinValue, onEfris: efrisValue, exempt: exemptValue })
            await queryClient.invalidateQueries({ queryKey: ['/api/gene/rentrail/landlord-tax'] })
            setMessage('Saved.')
        } catch (e) {
            setMessage(clean(e))
        } finally {
            setBusy(false)
        }
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                    <FileCheck2 className="h-5 w-5 text-accent" /> URA e-receipts for rent
                </CardTitle>
                <CardDescription>
                    URA asks landlords to give tenants an EFRIS e-receipt for rent. Save your TIN here. When a tenant pays,
                    the details to enter in URA's EFRIS app or web portal are made for you and shown below, and you get a
                    notice. Landlords earning under UGX 2.82 million a year in rent don't have to issue them.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
                {q.isLoading ? (
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                ) : (
                    <>
                        <div className="flex gap-2 flex-wrap">
                            <Input
                                className="max-w-xs"
                                inputMode="numeric"
                                placeholder="Your 10-digit TIN"
                                value={tinValue}
                                onChange={(e) => setTin(e.target.value)}
                            />
                            <Button onClick={save} disabled={busy}>
                                {busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Save
                            </Button>
                        </div>
                        <label className="flex items-center gap-2 text-sm">
                            <Checkbox checked={exemptValue} onCheckedChange={(v) => setExempt(v === true)} />
                            My rent income is under UGX 2.82 million a year, so I don't issue URA receipts
                        </label>
                        {!exemptValue && (
                            <label className="flex items-center gap-2 text-sm">
                                <Checkbox checked={efrisValue} onCheckedChange={(v) => setOnEfris(v === true)} />
                                I'm registered on EFRIS
                            </label>
                        )}
                        {!exemptValue && !efrisValue && (
                            <p className="text-xs text-muted-foreground">
                                Not registered yet? Sign in to the URA portal with your TIN, choose EFRIS and then "First time
                                registration".{' '}
                                <a className="underline" href="https://ura.go.ug/?p=71620" target="_blank" rel="noreferrer">
                                    URA's guide
                                </a>
                            </p>
                        )}
                        {message && <p className="text-xs text-muted-foreground">{message}</p>}
                    </>
                )}
            </CardContent>
        </Card>
    )
}

interface Details {
    landlordTin: string | null
    buyerName: string
    description: string
    amount: number
    currency: string
    paidOn: string
    paymentMethod: string
    reference: string
}

/** Per payment: the details to copy into EFRIS, and a box for the receipt number URA gives back. */
export function EfrisReceiptBox({
    paymentId,
    receiptNo,
    source,
    exempt,
}: {
    paymentId: number
    receiptNo?: string
    source?: 'landlord' | 'efris_api'
    exempt?: boolean
}) {
    // Made automatically when the rent was collected, so it opens ready to copy.
    const [open, setOpen] = useState(!receiptNo && !exempt)
    const [value, setValue] = useState(receiptNo ?? '')
    const [editing, setEditing] = useState(!receiptNo)
    const [busy, setBusy] = useState(false)
    const [message, setMessage] = useState<string | null>(null)
    const details = useQuery<Details>({ queryKey: [`/api/gene/rentrail/payments/${paymentId}/efris-details`], enabled: open })

    const lines: string[][] = details.data
        ? [
              ...(details.data.landlordTin ? [['Seller TIN (you)', details.data.landlordTin]] : []),
              ['Buyer (tenant)', details.data.buyerName],
              ['Item', details.data.description],
              ['Amount', `${details.data.amount.toLocaleString()} ${details.data.currency}`],
              ['Date paid', details.data.paidOn],
              ['Payment method', details.data.paymentMethod],
              ['Reference', details.data.reference],
          ]
        : []

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(lines.map(([k, v]) => `${k}: ${v}`).join('\n'))
            setMessage('Copied.')
        } catch {
            setMessage('Copy failed. Select the details and copy them by hand.')
        }
    }

    const save = async () => {
        setBusy(true)
        setMessage(null)
        try {
            await apiRequest('POST', `/api/gene/rentrail/payments/${paymentId}/efris-receipt`, { receiptNo: value })
            await queryClient.invalidateQueries({ queryKey: ['/api/gene/rentrail/landlord-payments'] })
            setEditing(false)
            setMessage('Saved. Your tenant can now see the receipt number.')
        } catch (e) {
            setMessage(clean(e))
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="mt-3 rounded-md border p-3 space-y-2">
            {exempt && !receiptNo && !editing ? (
                <p className="text-sm text-muted-foreground">
                    You told us your rent income is under URA's threshold, so no URA receipt is due for this payment.{' '}
                    <button className="underline text-xs" onClick={() => { setEditing(true); setOpen(true) }}>
                        Issue one anyway
                    </button>
                </p>
            ) : receiptNo && !editing ? (
                <p className="text-sm">
                    URA receipt number: <span className="font-semibold">{receiptNo}</span>
                    {source === 'efris_api' && <span className="text-muted-foreground"> (issued automatically through EFRIS)</span>}{' '}
                    {source !== 'efris_api' && (
                        <button className="underline text-xs text-muted-foreground" onClick={() => setEditing(true)}>
                            Change
                        </button>
                    )}
                </p>
            ) : (
                <>
                    <button className="text-sm font-medium underline" onClick={() => setOpen((o) => !o)}>
                        {open ? 'Hide' : 'Show'} the ready-made details for this URA e-receipt
                    </button>
                    {open && (
                        <div className="space-y-2">
                            {details.isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                            {details.data && (
                                <>
                                    {!details.data.landlordTin && (
                                        <p className="text-xs text-amber-600">Save your TIN above so it's ready when you issue receipts.</p>
                                    )}
                                    <dl className="text-sm grid grid-cols-[auto,1fr] gap-x-3 gap-y-1">
                                        {lines.map(([k, v]) => (
                                            <div key={k} className="contents">
                                                <dt className="text-muted-foreground">{k}</dt>
                                                <dd>{v}</dd>
                                            </div>
                                        ))}
                                    </dl>
                                    <Button size="sm" variant="outline" onClick={copy}>
                                        <Copy className="h-3.5 w-3.5 mr-1" /> Copy details
                                    </Button>
                                </>
                            )}
                        </div>
                    )}
                    <p className="text-xs text-muted-foreground">
                        After you issue the receipt in EFRIS, enter the receipt number URA gives you.
                    </p>
                    <div className="flex gap-2 flex-wrap">
                        <Input className="max-w-xs" placeholder="URA receipt number" value={value} onChange={(e) => setValue(e.target.value)} />
                        <Button size="sm" onClick={save} disabled={busy || !value.trim()}>
                            {busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Save
                        </Button>
                    </div>
                </>
            )}
            {message && <p className="text-xs text-muted-foreground">{message}</p>}
        </div>
    )
}
