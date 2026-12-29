import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import AuthGate from "./AuthGate";
import { kevinHoldMs } from "@/components/kevin/kevinEvents";

/**
 * Browsing is no longer gated - visitors land straight on the real site.
 * Instead, this nudges anyone not signed in toward the AuthGate card on a
 * schedule: a dismissible popup 20 seconds in, then ~4 more dismissible
 * reappearances spaced across the next 10 minutes, and a final one right
 * at the 10-minute mark that can't be dismissed - if someone's genuinely
 * still browsing anonymously 10 minutes in, that last appearance behaves
 * like the old compulsory gate and stays up until they actually sign in.
 *
 * All five timers are scheduled once, up front, independent of each other -
 * dismissing an early popup doesn't cancel the later ones, which is what
 * makes the "~5 reminders, then lock" behavior work without re-deriving a
 * schedule on every dismiss.
 *
 * A reminder that falls due while someone is using Kevin waits until they have
 * been quiet with him for a while, so it never covers the homes he just found.
 *
 * Known simplification: timers are in-memory (setTimeout), so a full page
 * reload restarts the 10-minute countdown rather than resuming it - fine
 * for a first pass, not persisted across reloads.
 */
const REMINDER_SECONDS = [20, 165, 310, 455, 600]; // last entry (600s = 10min) is the locked one
const LOCK_INDEX = REMINDER_SECONDS.length - 1;

export default function SignupNudgeGate() {
    const { user, isLoading } = useAuth();
    const [visibleIndex, setVisibleIndex] = useState<number | null>(null);
    const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

    useEffect(() => {
        // Signed in (or the initial /api/user check hasn't resolved yet) -
        // nothing to schedule, and clear anything already pending.
        if (isLoading || user) {
            timers.current.forEach(clearTimeout);
            timers.current = [];
            setVisibleIndex(null);
            return;
        }

        const show = (index: number) => {
            const hold = kevinHoldMs();
            if (hold > 0) {
                timers.current[index] = setTimeout(() => show(index), hold);
                return;
            }
            // Two held reminders can come due together: the later (possibly locked) one wins.
            setVisibleIndex((current) => Math.max(current ?? index, index));
        };
        timers.current = REMINDER_SECONDS.map((seconds, index) => setTimeout(() => show(index), seconds * 1000));

        return () => {
            timers.current.forEach(clearTimeout);
            timers.current = [];
        };
    }, [user, isLoading]);

    // A reminder that was already up when they turned to Kevin steps aside once he takes them to a page (the locked one stays).
    const [location] = useLocation();
    useEffect(() => {
        if (kevinHoldMs() > 0) setVisibleIndex((current) => (current === LOCK_INDEX ? current : null));
    }, [location]);

    if (user || visibleIndex === null) return null;

    const isLocked = visibleIndex === LOCK_INDEX;
    return <AuthGate onDismiss={isLocked ? undefined : () => setVisibleIndex(null)} />;
}
