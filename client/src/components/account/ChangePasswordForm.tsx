import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useToast } from "@/hooks/use-toast"

/** Account settings: change your password, or set one right after signing in with Google. */
export default function ChangePasswordForm() {
    const { toast } = useToast()
    const [open, setOpen] = useState(false)
    const [current, setCurrent] = useState("")
    const [next, setNext] = useState("")
    const [confirm, setConfirm] = useState("")
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState("")

    const reset = () => { setCurrent(""); setNext(""); setConfirm(""); setError("") }

    async function submit(e: React.FormEvent) {
        e.preventDefault()
        setError("")
        if (next.length < 10) return setError("Use at least 10 characters for your new password.")
        if (next !== confirm) return setError("The two new passwords don't match.")
        setBusy(true)
        try {
            const res = await fetch("/api/user/password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ currentPassword: current, newPassword: next }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) return setError(data.error || "Could not change your password. Please try again.")
            toast({ title: "Password changed", description: "Use your new password next time you sign in." })
            reset()
            setOpen(false)
        } catch {
            setError("Could not reach RealEVR. Check your connection and try again.")
        } finally {
            setBusy(false)
        }
    }

    if (!open) return <Button variant="outline" onClick={() => setOpen(true)}>Change password</Button>

    return (
        <form onSubmit={submit} className="max-w-sm space-y-3 rounded-xl border p-4">
            <p className="font-semibold">Change password</p>
            <label className="block text-sm">
                Current password
                <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className="mt-1" />
                <span className="mt-1 block text-xs text-muted-foreground">
                    Signed in with Google in the last 15 minutes? You can leave this empty.
                </span>
            </label>
            <label className="block text-sm">
                New password
                <Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className="mt-1" required />
                <span className="mt-1 block text-xs text-muted-foreground">At least 10 characters. Avoid the site name or your username.</span>
            </label>
            <label className="block text-sm">
                Type the new password again
                <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="mt-1" required />
            </label>
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            <div className="flex gap-2">
                <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save new password"}</Button>
                <Button type="button" variant="ghost" onClick={() => { reset(); setOpen(false) }}>Cancel</Button>
            </div>
        </form>
    )
}
