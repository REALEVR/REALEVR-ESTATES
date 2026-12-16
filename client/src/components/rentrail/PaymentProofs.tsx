import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ImagePlus, Loader2, X } from 'lucide-react'
import { apiRequest, queryClient } from '@/lib/queryClient'

/**
 * Screenshots a tenant attached as proof of a rent payment (server/gene/efris-receipt-helper.ts). The tenant can add up
 * to 3 and remove their own; the landlord paid sees them read-only. The pictures come from the server, which checks the
 * viewer is part of the payment, so there is no public link to them.
 */
export interface PaymentProofRow {
    id: string
    uploadedAt: string
}

const MAX = 3
const clean = (e: any) => e?.message?.replace(/^\d+:\s*/, '') || 'Something went wrong. Try again.'

export default function PaymentProofs({
    paymentId,
    proofs,
    canEdit,
    listKey,
}: {
    paymentId: number
    proofs: PaymentProofRow[]
    canEdit: boolean
    listKey: string // the query to refresh after a change
}) {
    const input = useRef<HTMLInputElement>(null)
    const [busy, setBusy] = useState(false)
    const [message, setMessage] = useState<string | null>(null)
    if (!canEdit && proofs.length === 0) return null

    const upload = async (file: File) => {
        setBusy(true)
        setMessage(null)
        try {
            const body = new FormData()
            body.append('file', file)
            const res = await fetch(`/api/gene/rentrail/payments/${paymentId}/proof`, { method: 'POST', body, credentials: 'include' })
            if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || 'Could not attach the screenshot.')
            await queryClient.invalidateQueries({ queryKey: [listKey] })
            setMessage('Attached. Your landlord can see it.')
        } catch (e) {
            setMessage(clean(e))
        } finally {
            setBusy(false)
            if (input.current) input.current.value = ''
        }
    }

    const remove = async (proofId: string) => {
        if (!window.confirm('Remove this screenshot?')) return
        setBusy(true)
        setMessage(null)
        try {
            await apiRequest('DELETE', `/api/gene/rentrail/payments/${paymentId}/proof/${proofId}`)
            await queryClient.invalidateQueries({ queryKey: [listKey] })
        } catch (e) {
            setMessage(clean(e))
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="mt-3 space-y-2">
            <p className="text-sm font-medium">{canEdit ? 'Proof of payment' : 'Payment screenshots from your tenant'}</p>
            {proofs.length > 0 && (
                <div className="flex gap-2 flex-wrap">
                    {proofs.map((p) => {
                        const src = `/api/gene/rentrail/payments/${paymentId}/proof/${p.id}`
                        return (
                            <div key={p.id} className="relative">
                                <a href={src} target="_blank" rel="noreferrer" title={`Added ${new Date(p.uploadedAt).toLocaleString()}`}>
                                    <img src={src} alt="Payment screenshot" className="h-20 w-20 rounded-md border object-cover" loading="lazy" />
                                </a>
                                {canEdit && (
                                    <button
                                        aria-label="Remove screenshot"
                                        className="absolute -top-2 -right-2 rounded-full bg-background border p-0.5"
                                        onClick={() => remove(p.id)}
                                        disabled={busy}
                                    >
                                        <X className="h-3 w-3" />
                                    </button>
                                )}
                            </div>
                        )
                    })}
                </div>
            )}
            {canEdit && proofs.length < MAX && (
                <>
                    <input
                        ref={input}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
                    />
                    <Button size="sm" variant="outline" onClick={() => input.current?.click()} disabled={busy}>
                        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <ImagePlus className="h-3.5 w-3.5 mr-1" />}
                        Attach payment screenshot
                    </Button>
                    <p className="text-xs text-muted-foreground">For example the mobile money message. Only you, your landlord and RealEVR can see it.</p>
                </>
            )}
            {message && <p className="text-xs text-muted-foreground">{message}</p>}
        </div>
    )
}
