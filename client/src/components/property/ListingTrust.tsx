import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BadgeCheck, CalendarCheck, Flag, ShieldCheck, Star } from 'lucide-react'
import { queryClient } from '@/lib/queryClient'
import { useAuth } from '@/hooks/use-auth'
import { isAvailabilityStale, timeAgo } from '@shared/listing-page'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'

interface TrustFacts {
    listing?: { verifiedAt: string | null; availabilityConfirmedAt: string | null }
    owner: {
        username?: string | null
        rating?: { average: number; count: number } | null
        joined: string | null
        listings: number
        withTours: number
        emailVerified: boolean
    } | null
}

const trustKey = (propertyId: number) => [`/api/properties/${propertyId}/trust`]

async function postJson(url: string, body: unknown): Promise<{ facts?: TrustFacts; message?: string }> {
    const res = await fetch(url, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data?.message || 'Could not save. Please try again.')
    return data
}

const dateLabel = (iso: string) =>
    new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

const REASONS: { value: string; label: string }[] = [
    { value: 'scam', label: 'Looks like a scam' },
    { value: 'already_rented', label: 'Already rented or sold' },
    { value: 'wrong_info', label: 'Wrong price, place or details' },
    { value: 'fake_photos', label: 'Photos are not of this property' },
    { value: 'other', label: 'Something else' },
]

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function joinedLabel(joined: string | null): string | null {
    if (!joined) return null
    const date = new Date(`${joined}-01T00:00:00Z`)
    if (Number.isNaN(date.getTime())) return null
    return `Joined ${date.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })}`
}

function ReportListing({ propertyId, propertyTitle }: { propertyId: number; propertyTitle: string }) {
    const { toast } = useToast()
    const [open, setOpen] = useState(false)
    const [reason, setReason] = useState('')
    const [details, setDetails] = useState('')
    const [contact, setContact] = useState('')
    const [website, setWebsite] = useState('') // hidden field: only bots fill it in
    const [sending, setSending] = useState(false)
    const [error, setError] = useState('')

    const send = async () => {
        setError('')
        if (!reason) {
            setError('Choose what is wrong with this listing.')
            return
        }
        setSending(true)
        try {
            const res = await fetch(`/api/properties/${propertyId}/report`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reason, details, contact, website }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(data?.message || 'Could not send your report.')
            toast({ title: 'Report sent', description: data?.message || 'Thank you. Our team will look at this listing.' })
            setOpen(false)
            setReason('')
            setDetails('')
            setContact('')
        } catch (err: any) {
            setError(err?.message || 'Could not send your report.')
        } finally {
            setSending(false)
        }
    }

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                data-testid="report-listing"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
                <Flag className="h-4 w-4" aria-hidden="true" />
                Report this listing
            </button>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Report this listing</DialogTitle>
                        <DialogDescription>
                            Tell us what is wrong with “{propertyTitle}”. Our team reads every report. You do not need an account.
                        </DialogDescription>
                    </DialogHeader>

                    <RadioGroup value={reason} onValueChange={setReason} className="gap-2" aria-label="What is wrong">
                        {REASONS.map((r) => (
                            <div key={r.value} className="flex min-h-11 items-center gap-3 rounded-md border border-border px-3">
                                <RadioGroupItem value={r.value} id={`report-${r.value}`} />
                                <Label htmlFor={`report-${r.value}`} className="flex-1 cursor-pointer py-2.5 font-normal">
                                    {r.label}
                                </Label>
                            </div>
                        ))}
                    </RadioGroup>

                    <Textarea
                        value={details}
                        onChange={(e) => setDetails(e.target.value.slice(0, 500))}
                        placeholder="What happened? (optional, 500 characters)"
                        aria-label="Details"
                        rows={3}
                    />
                    <Input
                        value={contact}
                        onChange={(e) => setContact(e.target.value.slice(0, 80))}
                        placeholder="Phone or email if we may contact you (optional)"
                        aria-label="How we can reach you"
                    />
                    {/* Bots fill every field; people never see this one. */}
                    <input
                        type="text"
                        name="website"
                        value={website}
                        onChange={(e) => setWebsite(e.target.value)}
                        tabIndex={-1}
                        autoComplete="off"
                        aria-hidden="true"
                        className="absolute -left-[9999px] h-0 w-0 opacity-0"
                    />

                    {error && (
                        <p role="alert" className="text-sm text-destructive">
                            {error}
                        </p>
                    )}

                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="button" onClick={send} disabled={sending}>
                            {sending ? 'Sending…' : 'Send report'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}

/** The "Verified by RealEVR" badge, shown only when an admin has checked this home. */
export function VerifiedBadge({ verifiedAt }: { verifiedAt: string | null | undefined }) {
    if (!verifiedAt) return null
    return (
        <span
            className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
            title={`RealEVR's team checked this home on ${dateLabel(verifiedAt)}`}
            data-testid="verified-badge"
        >
            <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Verified by RealEVR
        </span>
    )
}

/** The trust facts for a listing, shared by the badge near the title and the card lower down (one request). */
export function useTrustFacts(propertyId: number): TrustFacts | undefined {
    const { data } = useQuery<TrustFacts>({ queryKey: trustKey(propertyId), staleTime: 5 * 60_000 })
    return data
}

interface ManageChecksProps {
    propertyId: number
    canConfirm: boolean
    canVerify: boolean
    verified: boolean
}

/** For the listing's own account: "still available". For admins: set or clear the verified badge. */
function ManageChecks({ propertyId, canConfirm, canVerify, verified }: ManageChecksProps) {
    const { toast } = useToast()
    const [busy, setBusy] = useState<'confirm' | 'verify' | null>(null)
    const [verifyOpen, setVerifyOpen] = useState(false)

    const run = async (kind: 'confirm' | 'verify', url: string, body: unknown, done: string) => {
        setBusy(kind)
        try {
            const data = await postJson(url, body)
            if (data.facts) queryClient.setQueryData(trustKey(propertyId), data.facts)
            toast({ title: done })
            setVerifyOpen(false)
        } catch (err) {
            toast({ title: 'Not saved', description: err instanceof Error ? err.message : 'Please try again.', variant: 'destructive' })
        } finally {
            setBusy(null)
        }
    }

    return (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
            {canConfirm && (
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => run('confirm', `/api/properties/${propertyId}/confirm-availability`, {}, 'Thanks. Visitors now see it was confirmed today.')}
                >
                    <CalendarCheck className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    {busy === 'confirm' ? 'Saving…' : 'Confirm it is still available'}
                </Button>
            )}
            {canVerify && (
                <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => setVerifyOpen(true)}>
                    <BadgeCheck className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    {verified ? 'Remove verified badge' : 'Mark as verified'}
                </Button>
            )}
            <Dialog open={verifyOpen} onOpenChange={setVerifyOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>{verified ? 'Remove the verified badge?' : 'Mark this listing as verified?'}</DialogTitle>
                        <DialogDescription>
                            {verified
                                ? 'Visitors will no longer see "Verified by RealEVR" on this listing.'
                                : 'Only do this once someone from RealEVR has seen the home, in person or on a live video call, and confirmed that the photos, price and place match the listing. Visitors will see "Verified by RealEVR" with today\'s date.'}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setVerifyOpen(false)}>
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            disabled={busy !== null}
                            onClick={() =>
                                run('verify', `/api/properties/${propertyId}/verification`, { verified: !verified }, verified ? 'Verified badge removed' : 'Listing marked as verified')
                            }
                        >
                            {busy === 'verify' ? 'Saving…' : verified ? 'Remove badge' : 'Mark as verified'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}

interface ListingTrustProps {
    propertyId: number
    propertyTitle: string
    ownerId?: number | null
    isAvailable?: boolean | null
}

/**
 * Facts a visitor can check, plus a visible way to report the listing. Only what is stored is shown: the verified badge
 * appears only after RealEVR's team has checked the home, the availability date only after the lister confirmed it, and
 * the rating only once people have left reviews. RealEVR does not check ID documents or phone numbers yet, so neither is
 * shown as verified, and the card says so.
 */
export default function ListingTrust({ propertyId, propertyTitle, ownerId, isAvailable }: ListingTrustProps) {
    const { user } = useAuth()
    const data = useTrustFacts(propertyId)
    const owner = data?.owner ?? null
    const verifiedAt = data?.listing?.verifiedAt ?? null
    const confirmedAt = data?.listing?.availabilityConfirmedAt ?? null
    const facts: string[] = []
    if (owner) {
        const joined = joinedLabel(owner.joined)
        if (joined) facts.push(joined)
        facts.push(plural(owner.listings, 'listing', 'listings'))
        if (owner.withTours > 0) facts.push(`${plural(owner.withTours, 'tour', 'tours')} you can walk through`)
        facts.push(owner.emailVerified ? 'Email confirmed' : 'Email not confirmed')
    }
    const rating = owner?.rating ?? null
    const confirmedAgo = timeAgo(confirmedAt)
    const stale = isAvailabilityStale(confirmedAt)
    const isAdmin = user?.role === 'admin'
    const isLister = !!user && ownerId != null && Number(user.id) === Number(ownerId)

    return (
        <section aria-label="About this listing's manager" className="mb-8 rounded-xl border border-border bg-card p-4">
            <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-foreground">What you can check</h3>
                    {verifiedAt && (
                        <p className="mt-2 flex items-start gap-1.5 text-sm text-foreground">
                            <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                            <span>
                                <span className="font-semibold">Verified by RealEVR</span> on {dateLabel(verifiedAt)}: our team checked that this
                                home exists and matches its photos, price and location.
                            </span>
                        </p>
                    )}
                    {confirmedAgo && (
                        <p className={`mt-2 flex items-start gap-1.5 text-sm ${stale ? 'text-amber-700 dark:text-amber-400' : 'text-foreground'}`} data-testid="availability-confirmed">
                            <CalendarCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>
                                Availability confirmed by the lister {confirmedAgo}.
                                {stale && ' That was a while ago, so ask whether it is still free before you go.'}
                            </span>
                        </p>
                    )}
                    {rating && (
                        <p className="mt-2 flex items-center gap-1.5 text-sm text-foreground" data-testid="agent-rating">
                            <Star className="h-4 w-4 fill-[#FFB400] text-[#FFB400]" aria-hidden="true" />
                            <span>
                                <span className="font-semibold">{rating.average.toFixed(1)}</span> from {plural(rating.count, 'review', 'reviews')} across
                                their listings
                                {owner?.username && (
                                    <>
                                        {' · '}
                                        <a href={`/agent/${encodeURIComponent(owner.username)}`} className="font-medium text-accent hover:underline">
                                            See their profile
                                        </a>
                                    </>
                                )}
                            </span>
                        </p>
                    )}
                    {facts.length > 0 ? (
                        <p className="mt-2 text-sm text-muted-foreground" data-testid="trust-facts">
                            {facts.join(' · ')}
                        </p>
                    ) : (
                        <p className="mt-2 text-sm text-muted-foreground">We have no account details to show for this listing.</p>
                    )}
                    <p className="mt-1 text-xs text-muted-foreground">
                        RealEVR does not check ID documents or phone numbers yet, so neither is shown as verified. Meet in person and see
                        the home before you pay anything.
                    </p>
                    <div className="mt-1">
                        <ReportListing propertyId={propertyId} propertyTitle={propertyTitle} />
                    </div>
                    {(isLister || isAdmin) && (
                        <ManageChecks propertyId={propertyId} canConfirm={isAvailable !== false} canVerify={isAdmin} verified={!!verifiedAt} />
                    )}
                </div>
            </div>
        </section>
    )
}
