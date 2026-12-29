/**
 * Kevin's voice as it is being made. The server sends raw 16-bit 24 kHz sound in small pieces
 * (server/gene/kevin-voice.ts); each is played the moment it arrives, so he starts talking in about half a second
 * instead of after the whole answer has been made. A ready-made clip (another voice, or a repeated line) is played too.
 */
const RATE = 24000
let ctx: AudioContext | null = null

/** Call inside a tap: phones only let sound start from one. */
export function unlockSpeechAudio(): AudioContext | null {
  try {
    if (!ctx || ctx.state === 'closed') {
      const Ctor: typeof AudioContext | undefined = window.AudioContext || (window as any).webkitAudioContext
      if (!Ctor) return null
      ctx = new Ctor()
    }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
    return ctx
  } catch {
    return null
  }
}

/** Little-endian 16-bit sound to samples. A piece may end half-way through a sample: `rest` carries the odd byte over. */
export function pcmSamples(bytes: Uint8Array, rest: Uint8Array): { samples: Float32Array; rest: Uint8Array } {
  const all = new Uint8Array(rest.length + bytes.length)
  all.set(rest)
  all.set(bytes, rest.length)
  const n = all.length >> 1
  const view = new DataView(all.buffer)
  const samples = new Float32Array(n)
  for (let i = 0; i < n; i++) samples[i] = view.getInt16(i * 2, true) / 0x8000
  return { samples, rest: all.slice(n * 2) }
}

export interface SpeechPlayback {
  /** True when all of it was heard; false when it could not be made or was cut short. `heardAny` says which. */
  done: Promise<{ ok: boolean; heardAny: boolean }>
  stop: () => void
}

export function playSpeech(text: string, lang: string): SpeechPlayback | null {
  const audio = unlockSpeechAudio()
  if (!audio) return null
  const abort = new AbortController()
  const playing = new Set<AudioBufferSourceNode>()
  let stopped = false
  let heardAny = false
  let nextAt = 0
  let wake: (() => void) | null = null

  const play = (buffer: AudioBuffer) => {
    const node = audio.createBufferSource()
    node.buffer = buffer
    node.connect(audio.destination)
    // A small cushion before the first piece (and after any gap) so slow pieces do not crackle.
    nextAt = Math.max(nextAt, audio.currentTime + 0.12)
    node.start(nextAt)
    nextAt += buffer.duration
    playing.add(node)
    heardAny = true
    node.onended = () => {
      playing.delete(node)
      if (playing.size === 0) wake?.()
    }
  }

  const done = (async () => {
    try {
      const res = await fetch('/api/gene/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang, stream: true }),
        signal: abort.signal,
      })
      if (!res.ok) return { ok: false, heardAny }
      if (!/audio\/l16/i.test(res.headers.get('content-type') ?? '') || !res.body) {
        const buffer = await audio.decodeAudioData(await res.arrayBuffer())
        if (!stopped) play(buffer)
      } else {
        const reader = res.body.getReader()
        let rest: Uint8Array = new Uint8Array(0)
        for (;;) {
          const { done: end, value } = await reader.read()
          if (end || stopped) break
          const out = pcmSamples(value, rest)
          rest = out.rest
          if (!out.samples.length) continue
          const buffer = audio.createBuffer(1, out.samples.length, RATE)
          buffer.getChannelData(0).set(out.samples)
          play(buffer)
        }
      }
      while (playing.size > 0 && !stopped) await new Promise<void>((r) => (wake = r))
      return { ok: !stopped && heardAny, heardAny }
    } catch {
      while (playing.size > 0 && !stopped) await new Promise<void>((r) => (wake = r))
      return { ok: false, heardAny }
    }
  })()

  return {
    done,
    stop: () => {
      if (stopped) return
      stopped = true
      abort.abort()
      playing.forEach((n) => {
        try {
          n.stop()
        } catch {
          /* not started or already over */
        }
      })
      playing.clear()
      wake?.()
    },
  }
}
