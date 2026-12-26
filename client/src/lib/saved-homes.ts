import { useCallback, useSyncExternalStore } from 'react'

/**
 * Saved homes: the heart on a listing now keeps the home, on this phone or computer, with no
 * sign-in. The list lives in localStorage, so every heart on the page (card, property page,
 * the Saved page and the bottom bar's count) shows the same thing at once.
 */
const KEY = 'realevr:saved-homes'
const EVENT = 'realevr:saved-homes-changed'

function read(): string[] {
    try {
        const raw = localStorage.getItem(KEY)
        const list = raw ? JSON.parse(raw) : []
        return Array.isArray(list) ? list.map(String) : []
    } catch {
        return []
    }
}

let cache: string[] = typeof window === 'undefined' ? [] : read()

function write(list: string[]) {
    cache = list
    try {
        localStorage.setItem(KEY, JSON.stringify(list))
    } catch {
        /* storage blocked: the heart still works until the page is closed */
    }
    window.dispatchEvent(new Event(EVENT))
}

function subscribe(onChange: () => void) {
    const handler = () => {
        cache = read()
        onChange()
    }
    // Same tab (our event) and other tabs (the storage event).
    const local = () => onChange()
    window.addEventListener(EVENT, local)
    window.addEventListener('storage', handler)
    return () => {
        window.removeEventListener(EVENT, local)
        window.removeEventListener('storage', handler)
    }
}

const getSnapshot = () => cache
const getServerSnapshot = (): string[] => []

export function useSavedHomes() {
    const ids = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
    const isSaved = useCallback((id: string | number) => ids.includes(String(id)), [ids])
    const toggle = useCallback((id: string | number) => {
        const key = String(id)
        const now = getSnapshot()
        const saved = now.includes(key)
        write(saved ? now.filter((x) => x !== key) : [key, ...now])
        return !saved
    }, [])
    return { ids, isSaved, toggle, count: ids.length }
}
