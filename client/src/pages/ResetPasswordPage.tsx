import { useEffect, useState } from 'react'
import { Link } from 'wouter'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Loader2 } from 'lucide-react'

/**
 * Forgot password. Without a link: ask for the email and send a reset link. With ?u=&t= from that email: choose a new password.
 * The server answers the same whether or not the email has an account.
 */
export default function ResetPasswordPage() {
    const params = typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search)
    const u = params.get('u') ?? ''
    const t = params.get('t') ?? ''
    const hasLink = !!u && !!t

    const [email, setEmail] = useState('')
    const [pw, setPw] = useState('')
    const [pw2, setPw2] = useState('')
    const [busy, setBusy] = useState(false)
    const [note, setNote] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [done, setDone] = useState(false)

    useEffect(() => {
        document.title = 'Reset your password | RealEVR Estates'
        const m = document.createElement('meta')
        m.name = 'robots'
        m.content = 'noindex'
        document.head.appendChild(m)
        return () => m.remove()
    }, [])

    async function post(url: string, body: unknown) {
        const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'include' })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data?.error || 'Something went wrong. Please try again.')
        return data
    }

    async function ask(e: React.FormEvent) {
        e.preventDefault()
        setBusy(true)
        setError(null)
        try {
            const data = await post('/api/password-reset/request', { email })
            setNote(data?.message || "If that email has an account, we've sent a link to reset the password.")
        } catch (err) {
            setError((err as Error).message)
        } finally {
            setBusy(false)
        }
    }

    async function save(e: React.FormEvent) {
        e.preventDefault()
        setError(null)
        if (pw !== pw2) return setError('The two passwords are not the same.')
        setBusy(true)
        try {
            await post('/api/password-reset/confirm', { u, t, newPassword: pw })
            setDone(true)
            window.history.replaceState(null, '', '/reset-password')
        } catch (err) {
            setError((err as Error).message)
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="container mx-auto max-w-md px-6 py-12">
            <h1 className="mb-2 text-2xl font-bold">{hasLink && !done ? 'Choose a new password' : 'Reset your password'}</h1>
            {done ? (
                <div className="space-y-4">
                    <p className="text-muted-foreground">Your password is changed. You can sign in with it now.</p>
                    <Button asChild className="w-full">
                        <Link href="/">Go to the home page</Link>
                    </Button>
                </div>
            ) : hasLink ? (
                <form onSubmit={save} className="space-y-3">
                    <div className="space-y-1">
                        <Label htmlFor="reset-pw">New password</Label>
                        <Input id="reset-pw" type="password" autoComplete="new-password" minLength={10} value={pw} onChange={(e) => setPw(e.target.value)} required />
                        <p className="text-xs text-muted-foreground">At least 10 characters.</p>
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="reset-pw2">Type it again</Label>
                        <Input id="reset-pw2" type="password" autoComplete="new-password" minLength={10} value={pw2} onChange={(e) => setPw2(e.target.value)} required />
                    </div>
                    {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
                    <Button type="submit" className="w-full" disabled={busy}>
                        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Save new password
                    </Button>
                </form>
            ) : note ? (
                <p className="text-muted-foreground" role="status">{note} Check your spam folder if it doesn't arrive in a few minutes.</p>
            ) : (
                <form onSubmit={ask} className="space-y-3">
                    <p className="text-muted-foreground">Enter the email you signed up with and we'll send you a link to choose a new password.</p>
                    <div className="space-y-1">
                        <Label htmlFor="reset-email">Email</Label>
                        <Input id="reset-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                    </div>
                    {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
                    <Button type="submit" className="w-full" disabled={busy}>
                        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Send me a reset link
                    </Button>
                </form>
            )}
        </div>
    )
}
