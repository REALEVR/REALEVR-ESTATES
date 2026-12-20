import { Suspense, useEffect, useState, type ReactNode } from 'react'

/** Longest wait for an idle moment once the page has loaded, so helpers still appear on a phone that is never idle. */
const IDLE_TIMEOUT_MS = 2500

interface WhenIdleProps {
    children: ReactNode
}

type IdleWindow = Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
    cancelIdleCallback?: (id: number) => void
}

/**
 * Renders its children only after the page has finished loading and the browser has a quiet moment. Used for the floating
 * helpers (Kevin, WhatsApp, sign-up prompts): their code then downloads after the page and its photos instead of competing
 * with them for a slow mobile connection. Children may be lazy components; they load inside this Suspense boundary.
 */
export default function WhenIdle({ children }: WhenIdleProps) {
    const [ready, setReady] = useState(false)

    useEffect(() => {
        const w = window as IdleWindow
        let idleId: number | undefined
        let timerId: number | undefined
        const schedule = () => {
            if (w.requestIdleCallback) idleId = w.requestIdleCallback(() => setReady(true), { timeout: IDLE_TIMEOUT_MS })
            else timerId = window.setTimeout(() => setReady(true), 1)
        }
        if (document.readyState === 'complete') schedule()
        else window.addEventListener('load', schedule, { once: true })
        return () => {
            window.removeEventListener('load', schedule)
            if (idleId !== undefined) w.cancelIdleCallback?.(idleId)
            if (timerId !== undefined) window.clearTimeout(timerId)
        }
    }, [])

    return ready ? <Suspense fallback={null}>{children}</Suspense> : null
}
