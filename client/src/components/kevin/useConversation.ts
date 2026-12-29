import { useEffect, useRef, useState } from 'react'
import { startCapture } from './speechCapture'
import { transcribeClip } from './serverStt'

/**
 * A spoken conversation: the microphone opens once and stays open until the visitor ends it. A short pause ends their
 * turn, they can talk over Kevin to stop him, and if they carry on after a pause the pieces are answered as one.
 * Unlike hands-free (useAmbientListening) nobody has to say his name: everything said here is meant for him.
 */

const NOT_WORDS = new RegExp('[^\\p{L}\\p{N}\\s]', 'gu')
const words = (s: string) => s.toLowerCase().normalize('NFKD').replace(NOT_WORDS, '').split(/\s+/).filter(Boolean)

/** Did the microphone pick up Kevin himself? True when nearly every word heard is one he was saying. */
export function isEcho(heard: string, said: string): boolean {
  const h = words(heard)
  if (h.length < 3 || !said) return false
  const s = new Set(words(said))
  return h.filter((w) => s.has(w)).length / h.length >= 0.8
}

interface Options {
  active: boolean
  /** The visitor muted their microphone. */
  micMuted: boolean
  bcp47: string | null
  /** Kevin is talking now, and what he is saying. */
  speaking: boolean
  reply: string
  /** He is working out an answer: what is said now waits for it. */
  busy: boolean
  /** The visitor started talking over him. */
  onInterrupt: () => void
  onText: (text: string) => void
  onBlocked: () => void
  /** The server cannot turn speech into words now; the caller uses the browser's own recogniser. */
  onUnavailable: () => void
}

export function useConversation(o: Options) {
  const [hearing, setHearing] = useState(false)
  const [transcribing, setTranscribing] = useState(0)
  const latest = useRef(o)
  latest.current = o
  const state = useRef({ hearing: false, pending: 0, text: '', overHim: false, saidThen: '', noInterrupt: false })

  const flush = () => {
    const s = state.current
    if (!s.text || s.hearing || s.pending > 0 || latest.current.busy) return
    const text = s.text
    s.text = ''
    latest.current.onText(text)
  }
  const flushRef = useRef(flush)
  flushRef.current = flush
  useEffect(() => {
    if (!o.busy) flushRef.current()
  }, [o.busy])

  const open = o.active && !o.micMuted
  useEffect(() => {
    if (!open) return
    const s = state.current
    s.hearing = false
    s.pending = 0
    s.text = ''
    let ended = false
    let release: ReturnType<typeof setTimeout> | undefined
    const session = startCapture({
      continuous: true,
      silenceMs: 750,
      maxMs: 18_000,
      preRollMs: 600,
      // While he talks it takes a clear, sustained voice to stop him: not a cough, and not his own sound.
      guard: () => (latest.current.speaking ? (s.noInterrupt ? 'closed' : 'strict') : 'open'),
      onSpeechStart: () => {
        s.hearing = true
        s.overHim = latest.current.speaking
        s.saidThen = latest.current.reply
        setHearing(true)
        if (s.overHim) latest.current.onInterrupt()
        clearTimeout(release)
        release = setTimeout(() => {
          s.hearing = false
          setHearing(false)
        }, 20_000)
      },
      onSpeechEnd: (kept) => {
        clearTimeout(release)
        s.hearing = false
        setHearing(false)
        if (!kept) flushRef.current()
      },
      onClip: (wav) => {
        const { overHim, saidThen } = s
        s.pending++
        setTranscribing((n) => n + 1)
        void transcribeClip(wav, latest.current.bcp47).then((text) => {
          if (ended) return
          s.pending--
          setTranscribing((n) => Math.max(0, n - 1))
          if (text === null) return latest.current.onUnavailable()
          if (overHim && isEcho(text, saidThen)) {
            // This device plays him back into its own microphone: from now on he finishes, and a tap stops him.
            s.noInterrupt = true
          } else if (text) s.text = s.text ? `${s.text} ${text}` : text
          flushRef.current()
        })
      },
      onError: (reason) => (reason === 'blocked' ? latest.current.onBlocked() : latest.current.onUnavailable()),
    })
    return () => {
      ended = true
      clearTimeout(release)
      session.stop()
      setHearing(false)
      setTranscribing(0)
    }
  }, [open])

  return { hearing, transcribing: transcribing > 0 }
}
