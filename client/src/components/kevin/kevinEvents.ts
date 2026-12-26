/**
 * Any screen can ask Kevin to open (the sign-up card does, so he is there while someone signs up).
 * Kept as a window event so those screens need no link to Kevin's code.
 */
export const KEVIN_OPEN_EVENT = 'realevr:kevin-open'

export interface KevinOpenDetail {
  /** Where the visitor is, so Kevin can behave like an assistant for that moment. */
  context?: 'signup' | 'welcome'
  /** Show the hands-free offer straight away. */
  handsFree?: boolean
  /** Their first name, for the welcome after sign-up. */
  name?: string
}

export function openKevin(detail: KevinOpenDetail = {}): void {
  try {
    window.dispatchEvent(new CustomEvent<KevinOpenDetail>(KEVIN_OPEN_EVENT, { detail }))
  } catch {
    /* Kevin is a helper, never a requirement */
  }
}

/** Jarvis mode (the command centre, KevinHUD.tsx): a screen can offer it, but it opens only when the visitor chooses it. */
export const KEVIN_HUD_EVENT = 'realevr:kevin-hud'

export function openKevinHud(): void {
  try {
    window.dispatchEvent(new Event(KEVIN_HUD_EVENT))
  } catch {
    /* Kevin is a helper, never a requirement */
  }
}

/** After someone last used Kevin, how long other pop-ups wait: long enough to look at the homes he just found. */
export const KEVIN_QUIET_MS = 90_000
let lastUsedAt = -Infinity

/** KevinOrb calls this whenever the visitor or Kevin does something in the conversation. */
export function noteKevinUsed(now = Date.now()): void {
  lastUsedAt = now
}

/** How long a pop-up should still wait so it does not interrupt someone Kevin is helping (0: go ahead). */
export function kevinHoldMs(now = Date.now()): number {
  return Math.max(0, lastUsedAt + KEVIN_QUIET_MS - now)
}
