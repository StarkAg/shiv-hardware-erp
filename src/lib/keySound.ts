/**
 * A short click under the finger, for a screen that cannot buzz.
 *
 * The shop's tablet (Lenovo Tab M8, TB-8705X) has no working vibration motor:
 * Android takes the vibration and nothing moves, a three-second test buzz
 * included (6 Dec 2026). The owner: "give something else than vibration, but
 * I need some feedback". So the tablet clicks, like a till's keys, and the key
 * pressed flashes dark (lib/haptics).
 *
 * The sound is made on the spot with Web Audio, no sound file: a few
 * milliseconds of a tone that dies away at once. It plays through the media
 * volume, so the tablet's volume key sets how loud it is.
 *
 *   key      a number pad key: a crisp high tick
 *   tap      a tile, a button: a softer, lower tick
 *   confirm  Next, a screen's main action: two rising ticks
 *   reject   a key that does nothing: a low double knock
 */
import type { HapticKind } from './haptics'

type Tone = { hz: number; ms: number; at: number; gain: number; wave: OscillatorType }

const TONES: Record<HapticKind, Tone[]> = {
  key: [{ hz: 1900, ms: 28, at: 0, gain: 0.35, wave: 'triangle' }],
  tap: [{ hz: 1200, ms: 24, at: 0, gain: 0.25, wave: 'triangle' }],
  confirm: [
    { hz: 1300, ms: 30, at: 0, gain: 0.3, wave: 'triangle' },
    { hz: 1950, ms: 40, at: 0.05, gain: 0.3, wave: 'triangle' },
  ],
  reject: [
    { hz: 220, ms: 50, at: 0, gain: 0.35, wave: 'square' },
    { hz: 220, ms: 50, at: 0.09, gain: 0.35, wave: 'square' },
  ],
}

let context: AudioContext | null = null

/** The audio context, made on the first touch (a browser lets sound start only from one). */
function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!context) {
    try { context = new Ctor({ latencyHint: 'interactive' }) } catch { return null }
  }
  if (context.state === 'suspended') void context.resume().catch(() => undefined)
  return context
}

/** Wakes the audio on a touch, so the first click is not lost to start-up. */
export function warmSound() {
  audio()
}

export function keySound(kind: HapticKind = 'tap') {
  const ctx = audio()
  if (!ctx) return
  try {
    const now = ctx.currentTime
    for (const t of TONES[kind]) {
      const osc = ctx.createOscillator()
      const amp = ctx.createGain()
      osc.type = t.wave
      osc.frequency.value = t.hz
      const start = now + t.at
      const end = start + t.ms / 1000
      amp.gain.setValueAtTime(t.gain, start)
      amp.gain.exponentialRampToValueAtTime(0.0001, end)
      osc.connect(amp).connect(ctx.destination)
      osc.start(start)
      osc.stop(end + 0.01)
    }
  } catch { /* no audio on this device: the flash still shows */ }
}
