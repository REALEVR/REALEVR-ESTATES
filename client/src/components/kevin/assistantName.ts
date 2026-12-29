import { useSyncExternalStore } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { cleanAssistantName } from './kevinLanguages'

/**
 * The assistant carries the name of the person using it, so it feels like their own broker: a signed-in person's first
 * name, else the name a visitor told him (kept on this device), else "Kevin".
 */
const KEY = 'realevr_visitor_name'
const listeners = new Set<() => void>()
let visitorName: string | null = null
try {
  visitorName = window.localStorage.getItem(KEY)
} catch {
  /* private browsing: the name lasts for this visit only */
}

export function rememberVisitorName(name: string): void {
  if (name === visitorName) return
  visitorName = name
  try {
    window.localStorage.setItem(KEY, name)
  } catch {
    /* as above */
  }
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export function useAssistantName(): string {
  const { user } = useAuth()
  const told = useSyncExternalStore(subscribe, () => visitorName, () => null)
  return cleanAssistantName(user ? (user as { fullName?: string | null }).fullName : told)
}
