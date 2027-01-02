import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUp, AudioLines, Globe, MessageCircle, Mic, MicOff, MoreHorizontal, PhoneOff, Radar, Sparkles, Volume2, VolumeX, X, type LucideIcon } from 'lucide-react'
import { Link, useLocation } from 'wouter'
import { useAuth } from '@/hooks/use-auth'
import { apiRequest } from '@/lib/queryClient'
import {
  KEVIN_LANGUAGES,
  hasBuiltInIntro,
  isRtl,
  languageFromBrowser,
  languageFromText,
  stringsFor,
  setAssistantName,
  withAssistantName,
  getAssistantName,
  type KevinLanguage,
} from './kevinLanguages'
import { useKevinVoice } from './useKevinVoice'
import { regionalTag } from './propertyTalk'
import { usePlace } from '@/lib/place'
import { useAmbientListening } from './useAmbientListening'
import { useConversation } from './useConversation'
import { rememberVisitorName, useAssistantName } from './assistantName'
import { canCaptureSpeech } from './speechCapture'
import { isWakePhrase, isWakeOnly, isSmallTalk } from './propertyTalk'
import { describeFilters, filtersToSearch, hasFilters, type PropertyFilters } from '@shared/property-filters'
import { interestText, recordInterest, useKevinWhatsapp, whatsappHref } from './useKevinWhatsapp'
import Orb from './Orb'
import ResultCards from './ResultCards'
import VoiceStage, { type VoicePhase } from './VoiceStage'
import KevinHUD, { type HudLogEntry } from './KevinHUD'
import type { HudMode } from './HudCanvas'
import { hudCommand } from './hudCommands'
import type { KevinAction, KevinCard } from './kevinTypes'
import { KEVIN_HUD_EVENT, KEVIN_OPEN_EVENT, noteKevinUsed, type KevinOpenDetail } from './kevinEvents'
import { assistantFor, audienceLabel } from './kevinAssistant'
import { AUDIENCES, type Audience } from '@shared/kevin-audience'
import './kevin.css'

/**
 * Kevin: the site's multilingual concierge, presented as a floating orb.
 *
 * First visit: after a short pause (and once the cookie notice is out of the
 * way) he introduces himself in a small bubble and asks which language the
 * visitor would like to speak. Any language works: the chips are shortcuts,
 * and a typed language is passed straight to the AI. After that he chats, and
 * speaks his replies aloud when the device has a voice for the language
 * (see useKevinVoice for what that depends on), with a mic for talking back.
 *
 * Voice mode (the waveform button, or press-and-hold on the orb) turns him
 * into a hands-free assistant in the manner of a phone's: you speak, the words
 * appear as they are recognised, he answers in a sentence, does the thing you
 * asked (shows homes, opens one, takes you to a page), and then listens again
 * for a follow-up until you go quiet or say stop. Tap the orb while he talks to
 * interrupt him.
 *
 * He talks to the same GENE backend as every other assistant here
 * (/api/gene/chat), asking for the Kevin persona; signed-in users also get a
 * shortcut to their personal "My Agent" panel, which used to have its own
 * floating button in this corner.
 */

const LANG_KEY = 'realevr_kevin_lang'
const GREETED_KEY = 'realevr_kevin_greeted'
const AUTO_HELLO = false
const ASKED_KEY = 'realevr_kevin_asked_language' // per browser session: has he asked which language yet?
const LANGUAGE_QUESTION = 'Hello, I’m Kevin, your guide to RealEVR Estates. Which language would you like to speak?'
const languageQuestion = () =>
  withAssistantName(getAssistantName() === 'Kevin' ? LANGUAGE_QUESTION : LANGUAGE_QUESTION.replace('your guide to RealEVR Estates', 'your own property broker'))
const MUTED_KEY = 'realevr_kevin_muted'
const SESSION_KEY = 'realevr_gene_chat_session_id' // shared with the older widget so a thread survives
/** After Kevin speaks (or "Talk to Kevin" is pressed), how long the visitor may carry on without saying his name again. */
const FOLLOW_UP_MS = 90_000
const TALK_IDLE_MS = 3 * 60_000
const HANDSFREE_KEY = 'realevr_kevin_handsfree' // '1' once the visitor turned hands-free on, '0' once they turned it off; it never starts on its own
const INTAKE_KEY = 'realevr_kevin_intake' // 'done' once he has what he needs from this visitor (or they said no)

// Same rule the server applies before putting a language name into the AI's
// instructions. Checked here too so a rejected name gets a visible message
// instead of being silently ignored. (Built from a string for the tsc target.)
const SAFE_LANGUAGE_NAME = new RegExp("^[\\p{L}\\p{M}][\\p{L}\\p{M} '’().,-]{0,39}$", 'u')

function readStore(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function writeStore(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* private browsing etc.: Kevin just won't remember */
  }
}
function readStoredLanguage(): KevinLanguage | null {
  try {
    const raw = readStore(LANG_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return typeof parsed?.name === 'string' ? (parsed as KevinLanguage) : null
  } catch {
    return null
  }
}
function getSessionId(): string {
  const existing = readStore(SESSION_KEY)
  if (existing) return existing
  const fresh = crypto.randomUUID()
  writeStore(SESSION_KEY, fresh)
  return fresh
}

type Message =
  | { id: number; kind: 'text'; role: 'kevin' | 'user'; text: string }
  | { id: number; kind: 'note'; text: string }
  | { id: number; kind: 'picker' }
  | { id: number; kind: 'cards'; cards: KevinCard[] }
  | { id: number; kind: 'whatsapp' }
  | { id: number; kind: 'audience' }
  | { id: number; kind: 'links'; links: Array<{ label: string; path: string }> }
  | { id: number; kind: 'urgent'; level: 'emergency' | 'urgent'; text: string }

// A message before it's been given an id (Omit distributed over the union, so
// each variant keeps its own fields).
type NewMessage = Message extends infer M ? (M extends { id: number } ? Omit<M, 'id'> : never) : never

let messageId = 0
const nextId = () => ++messageId

/** `compact`: on phones, show the first three languages and a More button, so the greeting doesn't cover the page. */
function LanguagePicker({ onPick, compact = false }: { onPick: (lang: KevinLanguage) => void; compact?: boolean }) {
  const [expanded, setExpanded] = useState(!compact)
  const [custom, setCustom] = useState('')
  const [problem, setProblem] = useState(false)

  const submitCustom = (e: React.FormEvent) => {
    e.preventDefault()
    const lang = languageFromText(custom)
    if (!lang) return
    if (!SAFE_LANGUAGE_NAME.test(lang.name)) {
      setProblem(true)
      return
    }
    onPick(lang)
  }

  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {KEVIN_LANGUAGES.map((l, i) => (
          <button
            key={l.name}
            type="button"
            lang={l.code ?? undefined}
            onClick={() => onPick(l)}
            className={`rounded-full border border-slate-300 px-3.5 py-1.5 text-[13px] text-slate-800 transition hover:border-slate-500 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8a5a0b] ${!expanded && i > 2 ? 'hidden md:block' : ''}`}
          >
            {l.native}
          </button>
        ))}
        {!expanded && (
          <button
            type="button"
            aria-label="More languages"
            onClick={() => setExpanded(true)}
            className="rounded-full px-2.5 py-1.5 text-[13px] text-[#8a5a0b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8a5a0b] md:hidden"
          >
            More
          </button>
        )}
      </div>
      <form onSubmit={submitCustom} className={`mt-2.5 gap-1.5 ${expanded ? 'flex' : 'hidden md:flex'}`}>
        <input
          value={custom}
          onChange={(e) => {
            setCustom(e.target.value)
            setProblem(false)
          }}
          placeholder="Another language… (e.g. Runyankole)"
          aria-label="Type another language"
          className="min-w-0 flex-1 rounded-full border border-slate-300 bg-transparent px-4 py-2 text-base text-slate-900 placeholder:text-slate-500 focus:border-slate-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!custom.trim()}
          className="rounded-full bg-slate-900 px-4 py-1.5 text-sm font-medium text-white transition enabled:hover:bg-slate-700 disabled:opacity-30"
        >
          Go
        </button>
      </form>
      {problem && <p className="mt-1.5 text-xs text-red-700">Just type the name of the language, like “Runyankole”.</p>}
    </div>
  )
}

/** One quiet row in Kevin's menu: an icon, a label, and (for switches) whether it is on. */
function MenuRow({ icon: Icon, label, state, onClick, href, onTap, tone }: { icon: LucideIcon; label: string; state?: string; onClick?: () => void; href?: string; onTap?: () => void; tone?: 'green' }) {
  const cls = `flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] transition hover:bg-slate-100 ${tone === 'green' ? 'text-green-800' : 'text-slate-800'}`
  const inner = (
    <>
      <Icon size={18} className="shrink-0 opacity-80" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {state && <span className="text-xs text-slate-600">{state}</span>}
    </>
  )
  return href ? (
    <a role="menuitem" href={href} target="_blank" rel="noopener noreferrer" onClick={onTap} className={cls}>
      {inner}
    </a>
  ) : (
    <button role="menuitem" type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  )
}

export default function KevinOrb() {
  const { user } = useAuth()
  // The assistant carries the name of the person using it, signed in or told to him (see assistantName.ts).
  const myName = useAssistantName()
  setAssistantName(myName)
  const personal = myName !== 'Kevin'

  const [open, setOpen] = useState(false)
  
  const [bubble, setBubble] = useState(false)
  const [lang, setLang] = useState<KevinLanguage | null>(readStoredLanguage)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [muted, setMuted] = useState(() => readStore(MUTED_KEY) === '1')
  const [changingLanguage, setChangingLanguage] = useState(false)
  // The welcome conversation: name, what they need, how to reach them. Asked once.
  const [intakeDone, setIntakeDone] = useState(() => readStore(INTAKE_KEY) === 'done')
  const [, navigate] = useLocation()

  // Hands-free: Kevin wakes when someone speaks. Opt-in, remembered, always visible while on.
  const [handsFreeOn, setHandsFreeOn] = useState(false)
  const [consentOpen, setConsentOpen] = useState(false)
  const [waking, setWaking] = useState(false)
  const [touched, setTouched] = useState(
    () => typeof navigator !== 'undefined' && !!(navigator as any).userActivation?.hasBeenActive,
  )
  // Browsers refuse to play sound before the visitor's first tap, so a reply that
  // arrives sooner waits (on screen, in text) and is spoken at that first tap.
  const [needsTap, setNeedsTap] = useState(false)
  // WhatsApp: the owner's number, who the visitor is (for the message), and whether Kevin just offered it.
  const waNumber = useKevinWhatsapp()
  const [leadName, setLeadName] = useState<string | null>(null)
  const [offerWhatsapp, setOfferWhatsapp] = useState(false)
  // Where the visitor is (the sign-up screen, or just after it), so Kevin behaves like an assistant for that moment.
  const contextRef = useRef<'signup' | 'welcome' | null>(null)
  const greetedRef = useRef(false)
  const [nudge, setNudge] = useState<string | null>(null)
  // Spoken to while the panel is closed: Kevin answers aloud and a small card shows the words, instead of the full screen opening.
  const [peek, setPeek] = useState<{ heard: string; said?: string } | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)

  // Voice mode
  const [voiceMode, setVoiceMode] = useState(false)
  const [phase, setPhase] = useState<VoicePhase>('idle')
  const [micMuted, setMicMuted] = useState(false)
  // Rounds in a row in which the browser's recogniser heard nothing: it stops reopening after two (phones beep each time).
  const quietRounds = useRef(0)
  const [heard, setHeard] = useState('')
  const [lastReply, setLastReply] = useState('')
  const [cards, setCards] = useState<KevinCard[]>([])

  // Jarvis mode (KevinHUD): only ever opened by the visitor ("Kevin, Jarvis mode", or the menu).
  const [hudOpen, setHudOpen] = useState(false)
  const [hudLog, setHudLog] = useState<HudLogEntry[]>([])
  const [hudAsked, setHudAsked] = useState('')
  const hudOpenRef = useRef(false)
  hudOpenRef.current = hudOpen
  // The last search, so the command centre can offer the full results page without moving the page on its own.
  const lastQueryRef = useRef<PropertyFilters | null>(null)
  const hudNote = (kind: HudLogEntry['kind'], text: string) =>
    setHudLog((prev) => [...prev.slice(-39), { id: nextId(), at: Date.now(), kind, text: text.length > 140 ? `${text.slice(0, 137)}…` : text }])

  // Async flows below outlive the render they started in; refs keep them
  // reading the CURRENT language and mute setting, not a stale copy.
  const langRef = useRef(lang)
  langRef.current = lang
  const mutedRef = useRef(muted)
  mutedRef.current = muted
  // A signed-in visitor's account already says who they are and how to reach them: no welcome questions.
  const intakeDoneRef = useRef(intakeDone)
  intakeDoneRef.current = intakeDone || !!user
  const touchedRef = useRef(touched)
  touchedRef.current = touched
  const pendingSpeech = useRef<{ text: string; target: KevinLanguage | null } | null>(null)
  const retryAfterTap = useRef(false)
  const sessionIdRef = useRef<string>()
  if (!sessionIdRef.current) sessionIdRef.current = getSessionId()
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const noVoiceNotedFor = useRef<string | null>(null)
  const voiceModeRef = useRef(false)
  voiceModeRef.current = voiceMode
  // Hands-free is on: the always-open microphone hears the visitor's next words, so no second listener is started after he speaks.
  const handsFreeRef = useRef(false)
  const openRef = useRef(false)
  // A spoken exchange has happened: follow-ups without a property word are then accepted for a short while.
  const exchangedRef = useRef(false)
  // When Kevin last spoke or finished speaking: for the next ~90 seconds a follow-up ("how much is it?") counts even without a property word in it.
  const lastKevinAtRef = useRef(0)
  // Listings on screen, sent with each message so "open the second one" is understood.
  const shownRef = useRef<{ id: number; title: string }[]>([])
  const pressTimer = useRef<ReturnType<typeof setTimeout>>()
  const longPressed = useRef(false)

  // The accent the speech engine should expect, from where the visitor is (Kenyan English around Kampala, etc.).
  const { place, abroad } = usePlace()
  // A guess from nothing (the platform's home country) is not a reason to expect an accent.
  const placeRef = useRef({ country: place.source === 'default' ? null : place.country, abroad })
  placeRef.current = { country: place.source === 'default' ? null : place.country, abroad }
  const tagFor = (l: KevinLanguage | null | undefined) => regionalTag(l?.bcp47 ?? null, placeRef.current.country, placeRef.current.abroad)
  const voice = useKevinVoice(tagFor(lang))
  const strings = stringsFor(lang)

  const push = useCallback((message: NewMessage) => {
    setMessages((prev) => [...prev, { ...message, id: nextId() } as Message])
  }, [])

  // Say it aloud if that's wanted and possible; otherwise, once per language,
  // tell the visitor Kevin is text-only for this one instead of just going quiet.
  // Returns whether he is actually speaking; `onDone` runs when he has finished.
  const say = useCallback(
    (text: string, target: KevinLanguage | null, onDone?: () => void): boolean => {
      if (mutedRef.current || !voice.canSpeak) return false
      if (!touchedRef.current) {
        pendingSpeech.current = { text, target }
        setNeedsTap(true)
        return false
      }
      const tag = tagFor(target)
      if (voice.speak(text, tag, onDone, voiceModeRef.current)) return true
      const key = target?.name ?? ''
      if (target && noVoiceNotedFor.current !== key && !voice.hasVoiceFor(tag)) {
        noVoiceNotedFor.current = key
        push({ kind: 'note', text: stringsFor(target).noVoice.replace('{lang}', target.native) })
      }
      return false
    },
    [voice, push],
  )

  const kevinSays = useCallback(
    (text: string, target: KevinLanguage | null = langRef.current, onDone?: () => void): boolean => {
      push({ kind: 'text', role: 'kevin', text })
      setLastReply(text)
      lastKevinAtRef.current = Date.now()
      return say(text, target, onDone)
    },
    [push, say],
  )

  // While the panel is open, track the part of the screen that is really visible
  // (the on-screen keyboard shrinks it) and stop the page behind from scrolling
  // when the panel is a full-screen sheet.
  useEffect(() => {
    if (!open) return
    const vv = window.visualViewport
    const root = document.documentElement
    const apply = () => {
      root.style.setProperty('--kevin-vh', `${vv ? vv.height : window.innerHeight}px`)
      root.style.setProperty('--kevin-top', `${vv ? vv.offsetTop : 0}px`)
      // Follow the visible width too: a page a few pixels wider than the screen
      // makes the layout viewport wider than what the phone actually shows.
      root.style.setProperty('--kevin-vw', `${vv ? vv.width : window.innerWidth}px`)
      root.style.setProperty('--kevin-left', `${vv ? vv.offsetLeft : 0}px`)
      endRef.current?.scrollIntoView({ block: 'end' })
    }
    apply()
    vv?.addEventListener('resize', apply)
    vv?.addEventListener('scroll', apply)
    window.addEventListener('resize', apply)
    const asSheet = window.matchMedia('(max-width: 767px), (max-height: 520px)').matches
    const before = document.body.style.overflow
    if (asSheet) document.body.style.overflow = 'hidden'
    return () => {
      vv?.removeEventListener('resize', apply)
      vv?.removeEventListener('scroll', apply)
      window.removeEventListener('resize', apply)
      root.style.removeProperty('--kevin-vh')
      root.style.removeProperty('--kevin-top')
      root.style.removeProperty('--kevin-vw')
      root.style.removeProperty('--kevin-left')
      document.body.style.overflow = before
    }
  }, [open])

  // ---- First-visit greeting ----
  // As soon as someone arrives Kevin says hello, with a short beat for the page to
  // appear first. (He used to wait for the cookie notice to be answered; the
  // greeting now sits above it instead, so it is never held back.)
  // He asks again at the start of every visit until a language has been chosen; once chosen, never.
  // Jan 2027: Eugene asked for no pop-ups over the page, so the hello no longer opens by itself. Kevin
  // waits until someone taps him (he asks for a language then). Set AUTO_HELLO to true to bring it back.
  useEffect(() => {
    if (!AUTO_HELLO) return
    if (langRef.current) return
    try {
      if (sessionStorage.getItem(ASKED_KEY) === '1') return
    } catch {
      /* storage blocked: ask on every page load rather than never */
    }
    const timer = setTimeout(() => {
      if (langRef.current) return
      try {
        sessionStorage.setItem(ASKED_KEY, '1')
      } catch {
        /* see above */
      }
      writeStore(GREETED_KEY, '1')
      setBubble(true)
      // Simple mode: a few seconds' grace so a first-time visitor sees the search first, not a pop-up.
    }, 6000)
    return () => clearTimeout(timer)
  }, [])

  // ...and says the question aloud, in his own voice. Browsers keep a page silent until the first
  // tap, so on arrival it is spoken at that tap (see pendingSpeech); never after the bubble is gone.
  const askedAloud = useRef(false)
  useEffect(() => {
    if (!bubble) {
      if (pendingSpeech.current?.text === languageQuestion()) pendingSpeech.current = null
      return
    }
    if (langRef.current || askedAloud.current || !voice.canSpeak) return
    askedAloud.current = true
    say(languageQuestion(), KEVIN_LANGUAGES[0])
  }, [bubble, say, voice.canSpeak])

  // An untouched greeting shouldn't hang over the page forever.
  useEffect(() => {
    if (!bubble) return
    const t = setTimeout(() => setBubble(false), 45_000)
    return () => clearTimeout(t)
  }, [bubble])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy, open])

  // Opening the panel: if we don't have a language yet, that's the first thing to ask.
  useEffect(() => {
    if (!open) return
    setMessages((prev) => {
      if (prev.length > 0) return prev
      if (langRef.current) {
        const words = stringsFor(langRef.current)
        return [{ id: nextId(), kind: 'text', role: 'kevin', text: intakeDoneRef.current ? words.intro : words.introIntake }]
      }
      return [{ id: nextId(), kind: 'picker' }]
    })
    const t = setTimeout(() => inputRef.current?.focus(), 250)
    return () => clearTimeout(t)
  }, [open])

  const exitVoiceMode = () => {
    voice.stop()
    voice.stopListening()
    setVoiceMode(false)
    voiceModeRef.current = false
    setPhase('idle')
    setHeard('')
  }

  const closePanel = () => {
    exitVoiceMode()
    setOpen(false)
    setMenuOpen(false)
  }
  const closePanelRef = useRef(closePanel)
  closePanelRef.current = closePanel

  // Go somewhere on the site. The panel steps aside so the page is visible, but
  // whatever Kevin is still saying carries on.
  const goTo = (path: string) => {
    setHudOpen(false)
    if (!voiceModeRef.current) {
      voice.stopListening()
      setPhase('idle')
    } // in a conversation he carries on talking and listening beside the page he opened
    setOpen(false)
    navigate(path)
  }
  const openCard = (id: number) => goTo(`/property/${id}`)

  // What Kevin may do on the screen, and when. He talks to anyone; the page changes only when someone asked for something:
  //  - specific homes ("two bedrooms in Kololo under three million"): the page showing exactly those homes;
  //  - "open that one": that home;
  //  - "take me to ...": the page asked for.
  // A greeting, a thank-you or "are you there" never moves the page, whatever the AI suggests.
  const runAction = (action: KevinAction | null | undefined, said: string) => {
    if (!action || isSmallTalk(said) || isWakeOnly(said)) return
    if (action.type === 'results') {
      lastQueryRef.current = action.total > 0 && hasFilters(action.query) ? action.query : null
      hudNote('action', `Searched: ${hasFilters(action.query) ? describeFilters(action.query) : 'all homes'} · ${action.total} found`)
      // In the command centre the homes appear there; the page behind stays where it is until they ask to open it.
      if (hudOpenRef.current) return
      if (action.total > 0 && hasFilters(action.query)) goTo(`/properties?${filtersToSearch(action.query)}`)
    } else if (action.type === 'open') {
      hudNote('action', `Opened home ${action.propertyId}`)
      goTo(`/property/${action.propertyId}`)
    } else if (action.type === 'go' && typeof action.path === 'string' && action.path.startsWith('/')) goTo(action.path)
  }

  const chooseLanguage = async (picked: KevinLanguage) => {
    voice.stop()
    setLang(picked)
    langRef.current = picked
    writeStore(LANG_KEY, JSON.stringify(picked))
    writeStore(GREETED_KEY, '1')
    setBubble(false)
    setChangingLanguage(false)
    setOpen(true)
    setMessages((prev) => prev.filter((m) => m.kind !== 'picker'))

    // Opened from the sign-up screen: he is a personal assistant first, and asks who he is helping.
    if (contextRef.current === 'signup' && !greetedRef.current && ['en', 'sw', 'fr'].includes(picked.code ?? '')) {
      greetedRef.current = true
      kevinSays(assistantFor(picked).signupWelcome, picked)
      push({ kind: 'audience' })
      return
    }

    let intro = intakeDoneRef.current ? stringsFor(picked).intro : stringsFor(picked).introIntake
    if (!hasBuiltInIntro(picked)) {
      // Languages we don't ship an introduction for: the AI writes it.
      setBusy(true)
      try {
        const res = await apiRequest('POST', '/api/gene/chat', {
          intro: true,
          intake: !intakeDoneRef.current,
          persona: 'kevin',
          language: { code: picked.code, name: picked.name },
        })
        const data = await res.json()
        if (typeof data.reply === 'string' && data.reply.trim()) intro = data.reply.trim()
      } catch {
        /* keep the built-in English introduction */
      } finally {
        setBusy(false)
      }
    }
    kevinSays(intro, picked)
  }

  const send = async (raw: string, opts: { voice?: boolean; choice?: Audience; ambient?: boolean } = {}) => {
    const message = raw.trim()
    if (!message || busy) return
    voice.stop()
    setInput('')
    setLastReply('')
    const userMessageId = nextId()
    setMessages((prev) => [...prev.filter((m) => m.kind !== 'picker'), { id: userMessageId, kind: 'text', role: 'user', text: message }])
    setBusy(true)
    setOfferWhatsapp(false)
    setHudAsked(message)
    hudNote('heard', message)
    if (opts.voice) setPhase('thinking')
    try {
      const current = langRef.current
      const res = await apiRequest('POST', '/api/gene/chat', {
        message,
        sessionId: sessionIdRef.current,
        persona: 'kevin',
        voice: opts.voice === true,
        ...(opts.ambient ? { ambient: true } : {}),
        shown: shownRef.current,
        intake: !intakeDoneRef.current,
        ...(contextRef.current ? { context: contextRef.current } : {}),
        ...(opts.choice ? { choice: opts.choice } : {}),
        ...(current ? { language: { code: current.code, name: current.name } } : {}),
      })
      const data = await res.json()
      if (typeof data.sessionId === 'string') sessionIdRef.current = data.sessionId
      // Overheard, not meant for him (or not about property): he stays quiet and the words leave no trace on screen.
      if (data.ignored === true) {
        setMessages((prev) => prev.filter((m) => m.id !== userMessageId))
        setHeard('')
        setWaking(false)
        setPeek(null)
        if (opts.voice) setPhase('idle')
        return
      }
      // He has what he needed (or they said no): stop asking, for good.
      if (data.lead && (data.lead.complete || data.lead.declined)) {
        writeStore(INTAKE_KEY, 'done')
        setIntakeDone(true)
      }

      if (typeof data.lead?.name === 'string' && data.lead.name) {
        setLeadName(data.lead.name)
        // From now on he goes by their name.
        if (!user) {
          rememberVisitorName(data.lead.name)
          setAssistantName(data.lead.name)
        }
      }

      const found: KevinCard[] = Array.isArray(data.results) ? data.results : []
      if (data.action?.type === 'results') {
        setCards(found)
        shownRef.current = found.map((c) => ({ id: c.id, title: c.title }))
        if (found.length) push({ kind: 'cards', cards: found })
      }

      const text = typeof data.reply === 'string' && data.reply ? withAssistantName(data.reply) : stringsFor(current).error
      hudNote('kevin', text)
      // In voice mode, once he has finished speaking he listens again: that is
      // what makes it a conversation rather than a series of button presses.
      if (opts.voice) setHeard('') // the answer takes the place of the words they said
      if (opts.voice) {
        exchangedRef.current = true
        if (!openRef.current) setPeek({ heard: message, said: text })
      }
      // With the microphone already open (hands-free) the same listener simply carries on; otherwise he opens one for the follow-up.
      const spoke = kevinSays(
        text,
        current,
        opts.voice
          ? () => {
              lastKevinAtRef.current = Date.now()
              if (handsFreeRef.current || voiceModeRef.current) setPhase('idle')
              else actionsRef.current.beginListening(true)
            }
          : undefined,
      )
      if (opts.voice) setPhase(spoke ? 'speaking' : 'idle')
      // The button comes right after what he said about it.
      if (Array.isArray(data.links) && data.links.length) push({ kind: 'links', links: data.links.filter((l: any) => typeof l?.path === 'string' && l.path.startsWith('/') && typeof l?.label === 'string') })
      if (data.urgent && (data.urgent.level === 'emergency' || data.urgent.level === 'urgent')) {
        // The team has already been told; this puts the direct line in front of them.
        setOfferWhatsapp(true)
        push({ kind: 'urgent', level: data.urgent.level, text: message })
      } else if (data.whatsapp === true) {
        setOfferWhatsapp(true)
        // One WhatsApp button at a time: the newest replaces the older ones.
        setMessages((prev) => prev.filter((m) => m.kind !== 'whatsapp'))
        push({ kind: 'whatsapp' })
      }
      runAction(data.action, message)
    } catch {
      kevinSays(stringsFor(langRef.current).error)
      if (opts.voice) setPhase('idle')
    } finally {
      setBusy(false)
    }
  }

  // ---- Voice mode ----------------------------------------------------------
  // The functions the speech callbacks call live in a ref, because those
  // callbacks fire seconds later from the engine, long after the render whose
  // closures created them.
  const actionsRef = useRef({ beginListening: (_followUp: boolean) => {} })

  // One finished sentence from the visitor in voice mode (however it was heard).
  const handleUtterance = (text: string, ambient = false) => {
    setWaking(false)
    setHeard(text)
    if (!openRef.current) setPeek({ heard: text })

    // Just his name with a greeting: he answers at once, in the visitor's language, without a trip to the server.
    if (ambient && isWakeOnly(text) && !busy) {
      const l = langRef.current
      const greeting = intakeDoneRef.current ? stringsFor(l).intro : stringsFor(l).introIntake
      exchangedRef.current = true
      lastKevinAtRef.current = Date.now()
      setPhase('speaking')
      const spoke = kevinSays(greeting, l, () => {
        lastKevinAtRef.current = Date.now()
        setPhase('idle')
      })
      if (!spoke) setPhase('idle')
      if (!openRef.current) setPeek({ heard: text, said: greeting })
      setHeard('')
      return
    }
    // "Jarvis mode" / "close the command centre": answered here, without a trip to the server.
    const hud = hudCommand(text, hudOpenRef.current)
    if (hud) {
      exchangedRef.current = true
      lastKevinAtRef.current = Date.now()
      setHeard('')
      hudNote('heard', text)
      if (hud === 'open') {
        openHud()
        if (langRef.current) kevinSays('Command centre online. Go ahead.', langRef.current, () => setPhase('idle'))
      } else {
        closeHud()
        kevinSays('Closing.', langRef.current, () => setPhase('idle'))
      }
      return
    }
    // The few words that mean "never mind" end the conversation quietly.
    if (voiceModeRef.current && /^(ok(ay)?,? |thanks?,? |thank you,? )?(good ?bye|bye( bye)?|end (the )?(call|conversation)|that'?s all|kwaheri)( kevin)?[.!\s]*$/i.test(text)) {
      exitVoiceMode()
      setPeek(null)
      return
    }
    if (/^(stop|cancel|never ?mind|that'?s (all|it)|enough)[.!\s]*$/i.test(text)) {
      setPhase('idle')
      setHeard('')
      return
    }
    void send(text, { voice: true, ambient })
  }

  const beginListening = (followUp: boolean) => {
    if (!voice.canListen || !voiceModeRef.current) return
    setHeard('')
    setPhase('listening')
    // No chimes: the microphone opens and closes without any sound of ours.
    voice.listen({
      onInterim: (text) => setHeard(text),
      onFinal: (text) => {
        quietRounds.current = 0
        handleUtterance(text)
      },
      onEnd: ({ heard: gotSomething, error }) => {
        if (gotSomething) return
        quietRounds.current += 1
        setPhase('idle')
        if (error === 'not-allowed' || error === 'service-not-allowed') {
          push({ kind: 'note', text: stringsFor(langRef.current).micBlocked })
          exitVoiceMode()
        } else if (!followUp && error !== 'aborted') {
          // First attempt and nothing usable: say so, as a person would. After a
          // follow-up prompt, silence just means the conversation is over.
          const strings = stringsFor(langRef.current)
          setLastReply(strings.didntCatch)
          say(strings.didntCatch, langRef.current)
        }
      },
    })
  }
  actionsRef.current = { beginListening }

  // "Talk to Kevin" (press and hold the orb, or the sound-wave button in the chat): a spoken conversation. The microphone
  // stays open until they end it, nobody has to say his name, and they can talk over him. When he opens a page the
  // conversation carries on beside it in a small bar, so they can look at the homes while they talk.
  const startVoiceMode = () => {
    setBubble(false)
    adoptBrowserLanguage() // talking is an answer to "which language"
    voice.unlock() // this press is the gesture that lets sound play
    voice.stop()
    if (mutedRef.current) {
      // Choosing to talk to him means wanting to hear him back.
      setMuted(false)
      mutedRef.current = false
      writeStore(MUTED_KEY, '0')
    }
    quietRounds.current = 0
    exchangedRef.current = true
    lastKevinAtRef.current = Date.now()
    setTouched(true)
    setMicMuted(false)
    setConsentOpen(false)
    setChangingLanguage(false)
    setMenuOpen(false)
    setPeek(null)
    setHeard('')
    setLastReply('')
    setPhase('idle')
    setVoiceMode(true)
    voiceModeRef.current = true
    setOpen(true)
  }

  // Hands-free for the command centre: he listens from the side and the page stays usable.
  const startHandsFree = () => {
    if (mutedRef.current) {
      // Choosing to talk to him means wanting to hear him back.
      setMuted(false)
      mutedRef.current = false
      writeStore(MUTED_KEY, '0')
    }
    writeStore(HANDSFREE_KEY, '1')
    setHandsFreeOn(true)
    // Pressing "Talk to Kevin" is calling him: the next sentence needs no "Hey Kevin".
    exchangedRef.current = true
    lastKevinAtRef.current = Date.now()
    setTouched(true) // this press is the gesture that lets sound play
    setConsentOpen(false)
    setChangingLanguage(false)
    setOpen(false)
    setMenuOpen(false)
    setLastReply('')
    setPeek({ heard: '' })
  }

  // Jarvis mode: the command centre. It needs the microphone open (as "talk to Kevin" does), so opening it is the visitor's
  // explicit choice; a language comes first, as everywhere else.
  const openHud = () => {
    if (!langRef.current) {
      setOpen(true)
      return
    }
    exitVoiceMode()
    if (!handsFreeRef.current) startHandsFree()
    setOpen(false)
    setMenuOpen(false)
    setPeek(null)
    setHudOpen(true)
    hudNote('action', 'Command centre online')
  }
  const closeHud = () => {
    setHudOpen(false)
    voice.stop()
    setPhase('idle')
    setHeard('')
  }
  // Tapping the core: interrupt him if he is talking, otherwise make sure the microphone is on.
  const hudTapCore = () => {
    if (voice.speaking || phase === 'speaking') {
      voice.stop()
      setPhase('idle')
    } else if (!handsFreeOn) startHandsFree()
  }
  const hudOpenResults = () => {
    const q = lastQueryRef.current
    if (q && hasFilters(q)) goTo(`/properties?${filtersToSearch(q)}`)
  }

  const onStageOrbTap = () => {
    quietRounds.current = 0
    if (phase === 'thinking') return
    if (phase === 'speaking' || voice.speaking) {
      // Interrupting him, the way you talk over a phone assistant.
      voice.stop()
      if (liveMic) setPhase('idle')
      else beginListening(false)
    } else if (liveMic || micMuted) {
      setMicMuted((v) => !v)
    } else if (phase === 'listening') {
      voice.stopListening()
    } else {
      beginListening(false)
    }
  }

  // Escape closes the menu first, then the panel, wherever the focus happens to be.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (menuOpen) setMenuOpen(false)
      else closePanelRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, menuOpen])

  // Other screens (the sign-up card) can ask Kevin to open, so he is there while someone signs up.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = ((e as CustomEvent<KevinOpenDetail>).detail ?? {}) as KevinOpenDetail
      if (d.context === 'welcome') {
        contextRef.current = 'welcome'
        const first = (d.name ?? '').trim().split(/\s+/)[0]
        setNudge(assistantFor(langRef.current).welcomeBack(first || 'friend'))
        return
      }
      contextRef.current = d.context ?? null
      setBubble(false)
      setNudge(null)
      setChangingLanguage(false)
      setOpen(true)
      if (d.handsFree && readStore(HANDSFREE_KEY) !== '1') setConsentOpen(true)
      const l = langRef.current
      if (d.context === 'signup' && l && !greetedRef.current) {
        greetedRef.current = true
        const text = assistantFor(l).signupWelcome
        setMessages((prev) => [
          ...prev.filter((m) => m.kind !== 'picker'),
          { id: nextId(), kind: 'text', role: 'kevin', text },
          { id: nextId(), kind: 'audience' },
        ])
        setLastReply(text)
        say(text, l)
      }
    }
    window.addEventListener(KEVIN_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(KEVIN_OPEN_EVENT, onOpen)
  }, [say])

  // ---- Hands-free ----------------------------------------------------------
  // Opt-in, like a "Hey Siri" switch: the microphone never opens on arrival for someone who has not turned hands-free on
  // (the toggle, the consent card, "Talk to Kevin" or the command centre). Once they have (HANDSFREE_KEY = '1'), later
  // visits resume it only if the browser already allows the microphone, so nobody sees a surprise prompt. While on,
  // Kevin wakes only when called by name ("Hey Kevin", see useAmbientListening below), the orb's badge shows whenever
  // the microphone is open, and the toggle turns it off for good.
  useEffect(() => {
    if (readStore(HANDSFREE_KEY) !== '1') return
    if (!voice.canListen) return
    let cancelled = false
    const permissions = (navigator as any).permissions
    if (!permissions?.query) {
      // No way to ask quietly: wait for their first tap (see retryAfterTap) rather than prompting on load.
      retryAfterTap.current = true
      return
    }
    permissions
      .query({ name: 'microphone' })
      .then((status: PermissionStatus) => {
        if (cancelled) return
        if (status.state === 'granted') setHandsFreeOn(true)
        else if (status.state === 'prompt') retryAfterTap.current = true
      })
      .catch(() => {
        retryAfterTap.current = true
      })
    return () => {
      cancelled = true
    }
  }, [voice.canListen])

  // The first tap or key press: sound is allowed from here on.
  useEffect(() => {
    if (touched) return
    const mark = () => setTouched(true)
    window.addEventListener('pointerdown', mark, { once: true, capture: true })
    window.addEventListener('keydown', mark, { once: true, capture: true })
    return () => {
      window.removeEventListener('pointerdown', mark, true)
      window.removeEventListener('keydown', mark, true)
    }
  }, [touched])

  // ...so say what was waiting, and retry a microphone the browser would only open after a tap (Safari).
  useEffect(() => {
    if (!touched) return
    const waiting = pendingSpeech.current
    if (waiting) {
      pendingSpeech.current = null
      setNeedsTap(false)
      say(waiting.text, waiting.target)
    }
    if (retryAfterTap.current && readStore(HANDSFREE_KEY) === '1') {
      retryAfterTap.current = false
      setHandsFreeOn(true)
    }
  }, [touched, say])

  // A wake that never turned into a full sentence should not leave "listening" on screen.
  useEffect(() => {
    if (!waking) return
    const t = setTimeout(() => setWaking(false), 8000)
    return () => clearTimeout(t)
  }, [waking])

  // The visitor's choice: stays off on later visits too.
  // Someone who just starts talking has already chosen a language: their browser's.
  const adoptBrowserLanguage = () => {
    if (langRef.current) return
    const guess = languageFromBrowser()
    setBubble(false) // speaking is an answer to "which language"
    setLang(guess)
    langRef.current = guess
    writeStore(LANG_KEY, JSON.stringify(guess))
    setMessages((prev) => prev.filter((m) => m.kind !== 'picker'))
  }

  const turnOffHandsFree = () => {
    writeStore(HANDSFREE_KEY, '0')
    setHandsFreeOn(false)
    setWaking(false)
  }
  // Used when the browser, not the visitor, stopped it: no lasting choice is recorded.
  const pauseHandsFree = () => {
    setHandsFreeOn(false)
    setWaking(false)
  }
  const confirmHandsFree = () => {
    writeStore(HANDSFREE_KEY, '1')
    setHandsFreeOn(true)
    setTouched(true) // this tap is the gesture
    setConsentOpen(false)
  }

  handsFreeRef.current = handsFreeOn && voice.canListen
  openRef.current = open

  // However his speech ended (finished, cut off, the voice failed), "speaking" must not outlive it: the microphone waits on this.
  useEffect(() => {
    if (phase !== 'speaking' || voice.speaking) return
    const t = setTimeout(() => setPhase('idle'), 1500)
    return () => clearTimeout(t)
  }, [phase, voice.speaking])
  // The follow-up window runs from the moment he stops talking.
  const wasSpeakingRef = useRef(false)
  useEffect(() => {
    if (wasSpeakingRef.current && !voice.speaking) lastKevinAtRef.current = Date.now()
    wasSpeakingRef.current = voice.speaking
  }, [voice.speaking])

  // While someone is using Kevin, the log-in reminder waits (SignupNudgeGate). His own hello does not count as using him.
  const inUse = open || hudOpen || messages.some((m) => m.kind === 'text' && m.role === 'user')
  useEffect(() => {
    if (inUse) noteKevinUsed()
  }, [inUse, open, hudOpen, busy, voice.speaking, phase, input, messages.length])

  // The small card goes away a few seconds after he is done (and never while he is still hearing, thinking or talking).
  useEffect(() => {
    if (!peek) return
    if (open) {
      setPeek(null)
      return
    }
    if (busy || voice.speaking || phase !== 'idle') return
    const t = setTimeout(() => setPeek(null), peek.said ? 7000 : 4000)
    return () => clearTimeout(t)
  }, [peek, open, busy, voice.speaking, phase])

  // ---- The live conversation ---------------------------------------------
  // The better way: one open microphone, sentences cut out and turned into words by the server. When the server cannot,
  // the browser's recogniser takes turns with him instead (see the effect below).
  const liveMic = voiceMode && voice.serverStt && canCaptureSpeech()
  const talk = useConversation({
    active: liveMic,
    micMuted,
    bcp47: tagFor(lang ?? languageFromBrowser()),
    speaking: voice.speaking,
    reply: lastReply,
    busy,
    onInterrupt: () => {
      voice.stop()
      setPhase('idle')
    },
    onText: (text) => handleUtterance(text),
    onBlocked: () => {
      push({ kind: 'note', text: stringsFor(langRef.current).micBlocked })
      exitVoiceMode()
      setOpen(true)
    },
    onUnavailable: () => undefined, // serverStt turns false by itself, which moves over to the browser's recogniser
  })
  useEffect(() => {
    if (!voiceMode || liveMic || micMuted || busy || phase !== 'idle' || voice.speaking || voice.listening || quietRounds.current >= 2) return
    const t = setTimeout(() => actionsRef.current.beginListening(true), 350)
    return () => clearTimeout(t)
  }, [voiceMode, liveMic, micMuted, busy, phase, voice.speaking, voice.listening])
  useEffect(() => {
    if (micMuted) voice.stopListening()
  }, [micMuted, voice.stopListening])
  const talkPhase: VoicePhase = voice.speaking
    ? 'speaking'
    : talk.hearing
      ? 'listening'
      : busy || talk.transcribing
        ? 'thinking'
        : micMuted
          ? 'idle'
          : liveMic
            ? 'listening'
            : phase

  // Talking to him counts as using him (other pop-ups wait), and a conversation nobody has spoken in for three minutes
  // ends by itself, so a microphone is never left open by mistake.
  useEffect(() => {
    if (!voiceMode) return
    noteKevinUsed()
    const t = setTimeout(() => {
      exitVoiceMode()
      setPeek(null)
    }, TALK_IDLE_MS)
    return () => clearTimeout(t)
  }, [voiceMode, talkPhase, messages.length])

  const ambient = useAmbientListening({
    enabled: handsFreeOn && voice.canListen && !voiceMode,
    // Called by name ("Hey Kevin, ..."), or a follow-up within a minute and a half of something he said (or of the visitor
    // pressing "Talk to Kevin"), or anything while the command centre is open. Other talk in the room is let go.
    relevant: (text) => isWakePhrase(text) || hudOpenRef.current || (exchangedRef.current && Date.now() - lastKevinAtRef.current < FOLLOW_UP_MS),
    // Kevin is already in the middle of something (hearing you, thinking, talking): the mic is his.
    paused: busy || voice.speaking || voice.listening || phase !== 'idle',
    bcp47: tagFor(lang ?? languageFromBrowser()),
    onWake: (interim) => {
      adoptBrowserLanguage()
      setWaking(true)
      setHeard(interim)
      // He never takes over the screen: a small card above the orb shows what he is hearing.
      if (!openRef.current) setPeek({ heard: interim })
    },
    onUtterance: (text) => {
      adoptBrowserLanguage()
      handleUtterance(text, true)
    },
    onProblem: (problem) => {
      pauseHandsFree()
      if (problem !== 'blocked') return
      // Some browsers only open the microphone after a tap: try once more at the first one.
      if (!touchedRef.current) retryAfterTap.current = true
      else push({ kind: 'note', text: stringsFor(langRef.current).micBlocked })
    },
  })

  // "Message the owner": about a home when there is one on screen, else in general.
  const generalWhatsapp = () => {
    const first = shownRef.current[0]
    const who = leadName ? `Hi, I'm ${leadName}. ` : 'Hi! '
    return waNumber
      ? whatsappHref(
          waNumber,
          first
            ? `${who}I'm interested in "${first.title}" on RealEVR Estates: ${window.location.origin}/property/${first.id}`
            : `${who}I'm interested in a property on RealEVR Estates.`,
        )
      : '#'
  }
  const tapGeneralWhatsapp = () => {
    const first = shownRef.current[0]
    if (first) recordInterest(sessionIdRef.current, first.id)
  }
  const cardWhatsapp = waNumber
    ? {
        label: 'WhatsApp', // the card is narrow: the brand name says it
        href: (c: KevinCard) => whatsappHref(waNumber, interestText(c, leadName)),
        onTap: (c: KevinCard) => recordInterest(sessionIdRef.current, c.id),
      }
    : null

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    writeStore(MUTED_KEY, next ? '1' : '0')
    if (next) voice.stop()
  }

  // Other parts of the site (the My Agent panel) hand the conversation to Kevin with this event.
  useEffect(() => {
    const openKevin = () => {
      setBubble(false)
      setOpen(true)
    }
    window.addEventListener('realevr:open-kevin', openKevin)
    return () => window.removeEventListener('realevr:open-kevin', openKevin)
  }, [])

  // Any screen can offer Jarvis mode with openKevinHud() (kevinEvents.ts).
  const openHudRef = useRef(openHud)
  openHudRef.current = openHud
  useEffect(() => {
    const onHud = () => openHudRef.current()
    window.addEventListener(KEVIN_HUD_EVENT, onHud)
    return () => window.removeEventListener(KEVIN_HUD_EVENT, onHud)
  }, [])

  const hudMode: HudMode = busy ? 'thinking' : voice.speaking || phase === 'speaking' ? 'speaking' : voice.listening || ambient.hearing || phase === 'listening' || waking ? 'listening' : 'idle'

  const openMyAgent = () => {
    closePanel()
    window.dispatchEvent(new Event('realevr:open-agent'))
  }

  const showPicker = changingLanguage
  const rtl = isRtl(lang)

  return (
    <>
      {/* The orb. Centre sits 3rem in from the right edge, the same line as the
          WhatsApp and scroll-to-top buttons above it, so the column is straight. */}
      {voiceMode && !open && !hudOpen && (
        <div
          role="group"
          aria-label={`Conversation with ${myName}`}
          className="kevin-pop kevin-talkbar fixed bottom-[var(--fab-row-1)] right-3 z-[61] flex items-center gap-1.5 rounded-full border border-slate-300 bg-white/95 p-1.5 pr-2 text-slate-900 shadow-2xl backdrop-blur-xl md:bottom-5 md:right-4"
        >
          <button type="button" onClick={() => setOpen(true)} aria-label="Open the conversation" className="flex items-center gap-2 rounded-full py-0.5 pl-1 pr-2 text-left">
            <span className="relative block h-9 w-9 shrink-0">
              <Orb mini speaking={talkPhase === 'speaking'} listening={talkPhase === 'listening'} thinking={talkPhase === 'thinking'} />
            </span>
            <span className="text-[13px] text-slate-800" role="status">
              {talkPhase === 'speaking' ? getAssistantName() : talkPhase === 'thinking' ? strings.thinking : talkPhase === 'listening' ? strings.listening : micMuted ? 'Muted' : strings.tapToSpeak}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMicMuted((v) => !v)}
            aria-pressed={micMuted}
            aria-label={micMuted ? 'Turn your microphone on' : 'Mute your microphone'}
            className={`grid h-10 w-10 place-items-center rounded-full transition ${micMuted ? 'bg-slate-900 text-white' : 'bg-slate-100 hover:bg-slate-200'}`}
          >
            {micMuted ? <MicOff size={17} /> : <Mic size={17} />}
          </button>
          <button
            type="button"
            onClick={() => {
              exitVoiceMode()
              setPeek(null)
            }}
            aria-label="End the conversation"
            className="grid h-10 w-10 place-items-center rounded-full bg-red-600 text-white transition hover:bg-red-500"
          >
            <PhoneOff size={17} />
          </button>
        </div>
      )}
      {!open && !voiceMode && (
        <button
          type="button"
          onClick={() => {
            if (longPressed.current) {
              longPressed.current = false
              return
            }
            setBubble(false)
            setOpen(true)
          }}
          // Press and hold to talk: the quick way into voice mode.
          onPointerDown={() => {
            longPressed.current = false
            if (!voice.canListen) return
            pressTimer.current = setTimeout(() => {
              longPressed.current = true
              startVoiceMode()
            }, 450)
          }}
          onPointerUp={() => clearTimeout(pressTimer.current)}
          onPointerCancel={() => clearTimeout(pressTimer.current)}
          onContextMenu={(e) => e.preventDefault()}
          onPointerLeave={() => clearTimeout(pressTimer.current)}
          aria-label={`Chat with ${myName}, your RealEVR concierge. Press and hold to talk.`}
          className="kevin-fab group fixed select-none [-webkit-touch-callout:none] bottom-[var(--fab-row-1)] right-3 z-40 flex w-16 flex-col items-center gap-1.5 rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8a5a0b] md:bottom-5 md:right-4"
        >
          <span className="relative block h-11 w-11 md:h-12 md:w-12">
            <Orb speaking={voice.speaking || phase === 'speaking'} listening={voice.listening || ambient.hearing} thinking={busy} />
          </span>
          {/* His name floats under the dot. The dark pill keeps it readable over light and dark pages alike. */}
          <span className="rounded-full bg-[#f5c469] px-2.5 py-0.5 font-display text-[11px] font-semibold tracking-wide text-slate-900 shadow-md backdrop-blur">
            {myName}
          </span>
          {ambient.active && (
            <span
              className="pointer-events-none absolute left-2 top-0 grid h-5 w-5 place-items-center rounded-full bg-[#f5c469] text-[#1b1305] shadow"
              title={strings.handsFreeActive}
            >
              <Mic size={11} />
              <span className="sr-only">{strings.handsFreeActive}</span>
            </span>
          )}
          <span className="pointer-events-none absolute right-full top-5 mr-3 hidden -translate-y-1/2 whitespace-nowrap rounded-full border border-slate-300 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-900 opacity-0 shadow-lg backdrop-blur transition group-hover:opacity-100 md:block">
            {voice.canListen && lang ? `Ask ${myName} · hold to talk` : `Ask ${myName}`}
          </span>
        </button>
      )}

      {/* Spoken to while browsing: what he heard and what he said, small, over the page. Tap to open the full chat. */}
      {peek && !open && !hudOpen && (
        <div
          role="status"
          aria-live="polite"
          className="kevin-pop kevin-peek fixed bottom-[calc(var(--fab-row-1)+4.25rem)] right-3 z-[60] w-[min(20rem,calc(100vw-1.5rem))] rounded-2xl border border-slate-300 bg-white/95 p-3 text-slate-900 shadow-2xl backdrop-blur-xl md:bottom-[6.25rem] md:right-4"
        >
          <button type="button" onClick={() => setPeek(null)} aria-label="Dismiss" className="absolute right-1.5 top-1.5 rounded-full p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900">
            <X size={14} />
          </button>
          <button
            type="button"
            onClick={() => {
              setPeek(null)
              setOpen(true)
            }}
            className="block w-full pr-5 text-left"
          >
            <span className="block truncate text-[12px] text-slate-600">{peek.heard}</span>
            {peek.said ? (
              <span className="mt-1 block line-clamp-4 text-sm leading-relaxed text-slate-800">{peek.said}</span>
            ) : (
              <span className="mt-1 block text-sm text-slate-700">{busy ? strings.thinking : strings.listening}</span>
            )}
          </button>
        </div>
      )}

      {/* After sign-up: a small welcome from the assistant */}
      {nudge && !open && (
        <div
          role="status"
          className="kevin-pop kevin-bubble fixed bottom-[calc(var(--fab-row-1)+4.25rem)] right-3 z-[60] w-[min(22rem,calc(100vw-1.5rem))] rounded-3xl border border-slate-300 bg-white/95 p-4 text-slate-900 shadow-2xl backdrop-blur-xl md:bottom-[6.25rem] md:right-4"
        >
          <button type="button" onClick={() => setNudge(null)} aria-label="Dismiss" className="absolute right-2.5 top-2.5 rounded-full p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900">
            <X size={15} />
          </button>
          <button
            type="button"
            onClick={() => {
              setNudge(null)
              setOpen(true)
            }}
            className="flex w-full items-start gap-3 pr-5 text-left"
          >
            <span className="mt-0.5 block h-9 w-9 shrink-0">
              <Orb mini />
            </span>
            <span className="text-sm leading-relaxed text-slate-800">{nudge}</span>
          </button>
        </div>
      )}

      {/* First-visit greeting */}
      {bubble && !open && (
        <div
          role="dialog"
          aria-label={`${myName} says hello`}
          className="kevin-pop kevin-bubble fixed bottom-[calc(var(--fab-row-1)+4.25rem)] right-3 z-[60] w-[min(22rem,calc(100vw-1.5rem))] rounded-3xl border border-slate-300 bg-white/95 p-3 text-slate-900 shadow-2xl backdrop-blur-xl md:bottom-[6.25rem] md:p-4 md:right-4"
        >
          <button
            type="button"
            onClick={() => setBubble(false)}
            aria-label="Dismiss"
            className="absolute right-2.5 top-2.5 rounded-full p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X size={15} />
          </button>
          <div className="flex items-start gap-3 pr-5">
            <span className="mt-0.5 hidden h-9 w-9 shrink-0 md:block">
              <Orb mini />
            </span>
            <p className="text-sm leading-relaxed text-slate-800">
              <span className="font-display font-semibold text-slate-900">Hello, I’m {getAssistantName()}</span>
              <span className="hidden md:inline">, {personal ? 'your own property broker' : 'your guide to RealEVR Estates'}. Which language would you like to speak?</span>
              <span className="md:hidden">. Choose your language:</span>
            </p>
          </div>
          <div className="mt-2 md:mt-3">
            <LanguagePicker compact onPick={chooseLanguage} />
          </div>
        </div>
      )}

      {/* Chat panel */}
      {open && (
        <div
          role="dialog"
          aria-label={`${myName}, your RealEVR concierge`}
          className="kevin-panel kevin-pop kevin-calm text-slate-900"
        >
          <header className="kevin-head flex items-center gap-3 px-5 pb-3 pt-4">
            <span className="relative block h-9 w-9 shrink-0">
              <Orb mini speaking={voice.speaking} listening={voice.listening} thinking={busy} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="font-display text-[17px] font-semibold leading-tight tracking-tight">{getAssistantName()}</div>
              <p className="kevin-sub flex items-center gap-1.5 truncate text-[12px] text-slate-600" aria-live="polite">
                {handsFreeOn && ambient.active && <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#f5c469]" aria-hidden="true" />}
                {voice.speaking ? '…' : busy ? strings.thinking : voice.listening ? strings.listening : handsFreeOn && ambient.active ? strings.handsFreeActive : personal ? 'Your property broker' : 'Your RealEVR concierge'}
              </p>
            </div>
            {voice.canListen && !voiceMode && (
              <button
                type="button"
                onClick={startVoiceMode}
                title={strings.talkToKevin}
                aria-label={strings.talkToKevin}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#8a5a0b] transition hover:bg-slate-100"
              >
                <AudioLines size={20} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="More"
              className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-700 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <MoreHorizontal size={20} />
            </button>
            <button
              type="button"
              onClick={closePanel}
              aria-label="Close"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-700 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <X size={20} />
            </button>
          </header>

          {menuOpen && (
            <>
              <button type="button" aria-hidden="true" tabIndex={-1} className="absolute inset-0 z-[1] cursor-default" onClick={() => setMenuOpen(false)} />
              <div role="menu" className="kevin-rise absolute right-4 top-[68px] z-[2] w-[17rem] rounded-2xl border border-slate-300 bg-white/95 p-1.5 shadow-[0_20px_60px_rgba(15,23,42,0.18)] backdrop-blur-2xl">
                <MenuRow
                  icon={Globe}
                  label={lang?.native ?? 'Language'}
                  state="Language"
                  onClick={() => {
                    setMenuOpen(false)
                    setChangingLanguage((v) => !v)
                  }}
                />
                {voice.canListen && lang && (
                  <MenuRow
                    icon={Radar}
                    label="Jarvis mode"
                    state="Command centre"
                    onClick={openHud}
                  />
                )}
                {voice.canListen && lang && (
                  <MenuRow
                    icon={Mic}
                    label={strings.handsFreeLabel}
                    state={handsFreeOn ? 'On' : 'Off'}
                    onClick={() => {
                      setMenuOpen(false)
                      if (handsFreeOn) turnOffHandsFree()
                      else setConsentOpen(true)
                    }}
                  />
                )}
                {voice.canSpeak && (
                  <MenuRow
                    icon={muted ? VolumeX : Volume2}
                    label={muted ? 'Sound off' : 'Sound on'}
                    onClick={() => {
                      toggleMute()
                      setMenuOpen(false)
                    }}
                  />
                )}
                {user && (
                  <MenuRow
                    icon={Sparkles}
                    label="My picks and alerts"
                    onClick={() => {
                      setMenuOpen(false)
                      openMyAgent()
                    }}
                  />
                )}
                {waNumber && <MenuRow icon={MessageCircle} label={strings.whatsapp} href={generalWhatsapp()} onTap={tapGeneralWhatsapp} tone="green" />}
              </div>
            </>
          )}

          {needsTap && (
            <button
              type="button"
              onClick={() => setTouched(true)}
              className="kevin-rise mx-5 mb-2 flex min-h-10 items-center justify-center gap-2 rounded-full bg-slate-100 px-4 text-[13px] text-slate-800"
            >
              <Volume2 size={15} aria-hidden="true" />
              {strings.tapToHear}
            </button>
          )}

          {consentOpen && !handsFreeOn && (
            <div className="kevin-rise mx-5 mb-2 rounded-2xl bg-slate-100 p-4">
              <p className="text-[13px] leading-relaxed text-slate-700">{strings.handsFreeOffer}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={confirmHandsFree}
                  className="min-h-10 rounded-full bg-[#f5c469] px-4 text-[13px] font-semibold text-[#1b1305] transition hover:brightness-110"
                >
                  {strings.handsFreeOn}
                </button>
                <button
                  type="button"
                  onClick={() => setConsentOpen(false)}
                  className="min-h-10 rounded-full px-4 text-[13px] text-slate-700 transition hover:text-slate-900"
                >
                  {strings.handsFreeNotNow}
                </button>
              </div>
            </div>
          )}

          {showPicker && (
            <div className="kevin-rise mx-5 mb-2 rounded-2xl bg-slate-100 p-4">
              <LanguagePicker onPick={chooseLanguage} />
            </div>
          )}

          {voiceMode ? (
            <VoiceStage
              phase={talkPhase}
              idleLabel={micMuted ? 'Microphone muted' : undefined}
              micMuted={micMuted}
              onToggleMic={() => {
                quietRounds.current = 0
                setMicMuted((v) => !v)
              }}
              onEnd={closePanel}
              heard={heard}
              reply={lastReply}
              cards={cards}
              strings={strings}
              hint={lang?.code === 'en' ? 'Two bedroom homes in Kololo under three million' : null}
              notice={voice.canSpeak && !voice.hasVoiceFor() ? strings.noVoice.replace('{lang}', lang?.native ?? '') : null}
              dir={rtl ? 'rtl' : 'auto'}
              onOrbTap={onStageOrbTap}
              onOpenCard={openCard}
              onType={exitVoiceMode}
              cardWhatsapp={cardWhatsapp}
              offer={waNumber && offerWhatsapp ? { label: strings.whatsapp, href: generalWhatsapp(), onTap: tapGeneralWhatsapp } : null}
            />
          ) : (
            <>
          <div className="kevin-scroll flex-1 space-y-5 overflow-y-auto px-5 py-4" aria-live="polite">
            {messages.map((m) => {
              if (m.kind === 'note') {
                return (
                  <p key={m.id} className="text-center text-[12px] text-slate-600">
                    {m.text}
                  </p>
                )
              }
              if (m.kind === 'cards') {
                return (
                  <div key={m.id} className="-mx-5 px-5">
                    <ResultCards cards={m.cards} onOpen={openCard} whatsapp={cardWhatsapp} />
                  </div>
                )
              }
              if (m.kind === 'whatsapp') {
                return waNumber ? (
                  <div key={m.id}>
                    <a
                      href={generalWhatsapp()}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={tapGeneralWhatsapp}
                      className="kevin-rise inline-flex min-h-11 items-center gap-2 rounded-full border border-[#25D366]/35 bg-[#25D366]/12 px-5 text-sm font-medium text-green-800 transition hover:bg-[#25D366]/20"
                    >
                      <MessageCircle size={16} aria-hidden="true" />
                      {strings.whatsapp}
                    </a>
                  </div>
                ) : null
              }
              if (m.kind === 'audience') {
                const words = assistantFor(lang)
                return (
                  <div key={m.id} className="kevin-rise">
                    <p className="mb-3 text-[15.5px] leading-[1.6] text-slate-800">{words.audienceQuestion}</p>
                    <div className="flex flex-wrap gap-2">
                      {AUDIENCES.map((a) => (
                        <button
                          key={a}
                          type="button"
                          disabled={busy}
                          onClick={() => void send(audienceLabel(a, lang), { choice: a })}
                          className="min-h-10 rounded-full border border-slate-300 px-4 text-sm text-slate-800 transition hover:border-[#8a5a0b] hover:text-[#8a5a0b] disabled:opacity-40"
                        >
                          {audienceLabel(a, lang)}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              }
              if (m.kind === 'links') {
                return (
                  <div key={m.id} className="flex flex-wrap gap-2">
                    {m.links.map((l, i) => (
                      <Link
                        key={l.path}
                        href={l.path}
                        onClick={() => setOpen(false)}
                        className={`kevin-rise inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium transition ${
                          i === 0 ? 'bg-[#f5c469] text-[#1b1305] hover:brightness-110' : 'border border-slate-300 text-slate-800 hover:border-slate-500'
                        }`}
                      >
                        {l.label}
                      </Link>
                    ))}
                  </div>
                )
              }
              if (m.kind === 'urgent') {
                const words = assistantFor(lang)
                const who = leadName ? `I'm ${leadName}. ` : ''
                const href = waNumber ? whatsappHref(waNumber, `URGENT${m.level === 'emergency' ? ' (emergency)' : ''}: ${m.text}\n${who}Sent through Kevin on RealEVR Estates.`) : null
                return (
                  <div key={m.id} className="kevin-rise rounded-2xl border border-red-400/30 bg-red-500/[0.07] p-4 text-sm" role="alert">
                    <p className="font-medium text-red-800">{words.urgentBanner}</p>
                    {m.level === 'emergency' && <p className="mt-1.5 leading-relaxed text-slate-800">{words.callFirst}</p>}
                    {href && (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#25D366] px-5 text-sm font-bold text-[#06260f] transition hover:brightness-110"
                      >
                        <MessageCircle size={18} aria-hidden="true" />
                        {words.urgentButton}
                      </a>
                    )}
                  </div>
                )
              }
              if (m.kind === 'picker') {
                return (
                  <div key={m.id} className="kevin-rise">
                    <p className="mb-3 text-[15.5px] leading-[1.6] text-slate-800">
                      <span className="font-display font-semibold text-slate-900">Hello, I’m {getAssistantName()}</span>, {personal ? 'your own property broker' : 'your guide to RealEVR Estates'}. Which language would you like to speak?
                    </p>
                    <LanguagePicker onPick={chooseLanguage} />
                  </div>
                )
              }
              return m.role === 'kevin' ? (
                <p key={m.id} dir="auto" className="kevin-rise max-w-[94%] text-[15.5px] leading-[1.65] text-slate-800">
                  {m.text}
                </p>
              ) : (
                <div key={m.id} className="kevin-rise flex justify-end">
                  <p dir="auto" className="max-w-[82%] rounded-[20px] bg-[#fdebc4] px-4 py-2.5 text-[15px] leading-relaxed text-slate-900">
                    {m.text}
                  </p>
                </div>
              )
            })}
            {busy && (
              <div role="status" aria-label={strings.thinking} className="py-1">
                <span className="kevin-dots"><span /><span /><span /></span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="px-4 pb-4 pt-1">
            {!intakeDone && (
              <p className="mb-2 text-center text-[11px] leading-snug text-slate-600">
                {strings.shareNote}{' '}
                <Link href="/privacy" className="underline underline-offset-2 hover:text-slate-700" onClick={() => setOpen(false)}>
                  {strings.privacy}
                </Link>
              </p>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                send(input)
              }}
              className="flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 p-1.5 transition focus-within:border-slate-500"
            >
              {voice.canListen && (
                <button
                  type="button"
                  onClick={() => (voice.listening ? voice.stopListening() : voice.listen({ onFinal: (text) => send(text) }))}
                  aria-pressed={voice.listening}
                  aria-label={voice.listening ? 'Stop listening' : `Speak to ${myName}`}
                  title={`Speak to ${myName}`}
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-full transition ${voice.listening ? 'bg-[#f5c469] text-[#1b1305]' : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'}`}
                >
                  <Mic size={19} />
                </button>
              )}
              <input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={voice.listening ? strings.listening : strings.placeholder}
                dir={rtl ? 'rtl' : 'auto'}
                className="min-w-0 flex-1 bg-transparent px-2 py-2 text-base text-slate-900 placeholder:text-slate-500 focus:outline-none"
              />
              {voice.canListen && !input.trim() ? (
                <button
                  type="button"
                  onClick={startVoiceMode}
                  title={strings.talkToKevin}
                  aria-label={strings.talkToKevin}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f5c469] text-[#1b1305] transition hover:brightness-110"
                >
                  <AudioLines size={19} />
                </button>
              ) : (
              <button
                type="submit"
                disabled={busy || !input.trim()}
                aria-label="Send"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f5c469] text-[#1b1305] transition enabled:hover:brightness-110 disabled:bg-slate-200 disabled:text-slate-500"
              >
                <ArrowUp size={19} strokeWidth={2.25} />
              </button>
              )}
            </form>
          </div>
            </>
          )}
        </div>
      )}

      {hudOpen && (
        <KevinHUD
          mode={hudMode}
          heard={heard}
          reply={lastReply}
          asked={hudAsked}
          cards={cards}
          log={hudLog}
          micOn={handsFreeOn && ambient.active}
          languageName={lang?.name ?? 'English'}
          busy={busy}
          onClose={closeHud}
          onSend={(text) => void send(text, { voice: true })}
          onOpenCard={openCard}
          onOpenResults={lastQueryRef.current ? hudOpenResults : null}
          onTapCore={hudTapCore}
        />
      )}
    </>
  )
}
