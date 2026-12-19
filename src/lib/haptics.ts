/**
 * A buzz under the finger in the touch look (POS), like the keys of a counter
 * machine (owner, 6 Dec 2026: "haptic feedback in the app for the tablet, and
 * while typing numbers in the keypad").
 *
 * Inside the Shiv Counter Android app (1.5 and up) the app's own
 * `ShivCounterAndroid.haptic` drives the vibration motor: a web view has no
 * working navigator.vibrate. In a phone's browser with the POS toggle on, the
 * browser's navigator.vibrate does it. Anywhere else (an iPhone, a PC, an app
 * older than 1.5, a tablet with no motor) nothing happens.
 *
 *   key      a number pad key: short and crisp, so fast typing stays clean
 *   tap      a tile, a button, a link
 *   confirm  Next, a screen's main action
 *   reject   a key that does nothing (the point in a count)
 *
 * A control says which with data-haptic="key|tap|confirm|reject", or
 * data-haptic="off" for none. Pad keys buzz as the finger lands (pointerdown),
 * everything else on the click, so a scroll that starts on a tile stays quiet.
 *
 * A screen that cannot buzz clicks instead (lib/keySound): anything with no
 * vibration at all, such as an iPhone, and the shop's tablet on app 1.5, whose
 * short pulses its motor did not turn for (1.6 sends Android's own key click,
 * which it feels). And every key pressed in the touch look flashes
 * dark for a moment (.pos-pressed, counter-signs.css), so a press is seen as
 * well as heard.
 */
import { keySound, warmSound } from './keySound'

export type HapticKind = 'key' | 'tap' | 'confirm' | 'reject'

type HapticBridge = {
  haptic?: (kind: string) => void
  version?: () => string
  buzz?: (ms: number) => void
  buzzInfo?: () => string
}

// The browser's own buzz, in milliseconds, where the app's is not there.
const BROWSER_MS: Record<HapticKind, number | number[]> = {
  key: 12,
  tap: 10,
  confirm: 24,
  reject: [18, 50, 18],
}

/**
 * What the app is asked for: always "key", which app 1.6 plays as Android's
 * plain key click. That is the one buzz the shop's tablet plays. Its motor
 * makes the device's own click and nothing else: the heavy click ("confirm",
 * tried 6 Dec 2026 when the owner wanted it "harder") and the double click
 * ("reject") are drawn by Android as plain pulses, which it does not turn for,
 * so they were not felt at all. A dead key gets two clicks instead.
 */
const APP_KIND: Record<HapticKind, string> = {
  key: 'key',
  tap: 'key',
  confirm: 'key',
  reject: 'key',
}
const SECOND_CLICK_MS = 90

const bridge = () => (typeof window !== 'undefined' ? (window as unknown as { ShivCounterAndroid?: HapticBridge }).ShivCounterAndroid : undefined)

/**
 * How hard every key buzzes, chosen on the Counter's Home (VibrationKeys),
 * kept on the device. The shop's tablet has no strength in its motor, only
 * how long it runs, so a harder buzz is a longer pulse (owner, 6 Dec 2026:
 * "make it harder and more stiff"). Light is Android's own click; the others
 * are a pulse of the click's length times 1.5, 2 and 3 (app 1.7, `buzz`).
 */
export type BuzzLevel = 'light' | 'medium' | 'strong' | 'strongest'
export const BUZZ_LEVELS: { id: BuzzLevel; label: string; times: number }[] = [
  { id: 'light', label: 'Light', times: 1 },
  { id: 'medium', label: 'Medium', times: 1.5 },
  { id: 'strong', label: 'Strong', times: 2 },
  { id: 'strongest', label: 'Strongest', times: 3 },
]
const LEVEL_KEY = 'shiv-counter.buzz-level'
// If the app cannot say how long the device's click is.
const CLICK_MS = 30
const MAX_MS = 150

export function buzzLevel(): BuzzLevel {
  try {
    const saved = localStorage.getItem(LEVEL_KEY)
    if (BUZZ_LEVELS.some((l) => l.id === saved)) return saved as BuzzLevel
  } catch { /* no storage */ }
  return 'light'
}

export function setBuzzLevel(level: BuzzLevel) {
  try { localStorage.setItem(LEVEL_KEY, level) } catch { /* no storage */ }
}

/** Whether the app can buzz for a chosen length (1.7 and up). */
export function canChooseBuzz() {
  return typeof bridge()?.buzz === 'function'
}

let clickMs: number | null = null
/** How long the device's own click runs: its longest pulse, from the app (buzzInfo). */
function deviceClickMs() {
  if (clickMs !== null) return clickMs
  clickMs = CLICK_MS
  try {
    const info = JSON.parse(bridge()?.buzzInfo?.() ?? '{}') as { click?: number[] }
    const timings = info.click ?? []
    // One number is one pulse; more are off, on, off, on...
    const on = timings.length === 1 ? timings : timings.filter((_, i) => i % 2 === 1)
    const longest = Math.max(0, ...on)
    if (longest > 0) clickMs = longest
  } catch { /* an older app, or no report: the usual length */ }
  return clickMs
}

/** The pulse for a level, in ms, or null for Android's own click. */
export function buzzMs(level: BuzzLevel): number | null {
  const times = BUZZ_LEVELS.find((l) => l.id === level)?.times ?? 1
  if (times === 1) return null
  return Math.min(MAX_MS, Math.round(deviceClickMs() * times))
}

/** One buzz at a level, as a key gets it. */
function buzzAt(android: HapticBridge, level: BuzzLevel) {
  const ms = canChooseBuzz() ? buzzMs(level) : null
  if (ms !== null) android.buzz!(ms)
  else android.haptic?.('key')
}

/** Feel a level: what the Vibration keys on Home do. */
export function tryBuzz(level: BuzzLevel) {
  const android = bridge()
  if (android) try { buzzAt(android, level) } catch { /* no motor */ }
}

export function haptic(kind: HapticKind = 'tap') {
  const android = bridge()
  try {
    if (android) {
      // An app older than 1.5 has no haptic(); its web view cannot buzz either.
      if (typeof android.haptic === 'function') {
        const level = buzzLevel()
        const once = () => (level === 'light' ? android.haptic!(APP_KIND[kind]) : buzzAt(android, level))
        once()
        if (kind === 'reject') window.setTimeout(() => { try { once() } catch { /* gone */ } }, SECOND_CLICK_MS + (buzzMs(level) ?? 0))
      }
      return
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(BROWSER_MS[kind])
  } catch { /* no motor, or the browser said no: nothing to do */ }
}

const KINDS = new Set<string>(['key', 'tap', 'confirm', 'reject'])

/** What a touched element asks for, or null for nothing. */
function kindOf(target: EventTarget | null): { kind: HapticKind; onDown: boolean; el: HTMLElement } | null {
  const el = target instanceof Element ? target : null
  if (!el) return null
  const marked = el.closest<HTMLElement>('[data-haptic]')
  if (marked) {
    const kind = marked.dataset.haptic ?? ''
    if (kind === 'off' || !KINDS.has(kind)) return null
    if ((marked as HTMLButtonElement).disabled) return { kind: 'reject', onDown: true, el: marked }
    return { kind: kind as HapticKind, onDown: kind === 'key' || kind === 'reject' || kind === 'confirm', el: marked }
  }
  const control = el.closest<HTMLElement>('a[href], button, [role="button"], summary, label, select, input[type=checkbox], input[type=radio]')
  if (!control || (control as HTMLButtonElement).disabled || control.closest('.a4-page, .print-root, .print-doc')) return null
  return { kind: 'tap', onDown: false, el: control }
}

/** Whether this device has any way to buzz. */
function canBuzz() {
  const android = bridge()
  if (android) return typeof android.haptic === 'function'
  // Chrome on a Windows PC has vibrate() too, and no motor behind it: the touch
  // POS would neither buzz nor click.
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' && /Android|Mobi/.test(navigator.userAgent)
}

/**
 * Whether the app's buzz is one the shop's tablet can feel. App 1.5 sent short
 * plain pulses its motor does not turn for; 1.6 sends Android's own key click,
 * the keyboard's buzz, which it does. Until the tablet takes 1.6 it clicks.
 */
function buzzFelt() {
  const version = bridge()?.version?.()
  if (!version) return true
  const [major = 0, minor = 0] = version.split('.').map((n) => parseInt(n, 10) || 0)
  return major > 1 || (major === 1 && minor >= 6)
}

const PRESSED = 'pos-pressed'
// Long enough to be seen on a quick tap.
const FLASH_MS = 130

/** Every control in the touch look buzzes when touched. Called once by startPosApp. */
export function startHaptics() {
  const clicks = !canBuzz() || (document.documentElement.classList.contains('pos-tablet') && !buzzFelt())
  const feel = (kind: HapticKind) => {
    haptic(kind)
    if (clicks) keySound(kind)
  }

  let pressed: { el: HTMLElement; at: number } | null = null
  const release = () => {
    if (!pressed) return
    const { el, at } = pressed
    pressed = null
    window.setTimeout(() => el.classList.remove(PRESSED), Math.max(0, FLASH_MS - (Date.now() - at)))
  }

  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') return
    if (clicks) warmSound()
    const found = kindOf(event.target)
    if (!found) return
    release()
    found.el.classList.add(PRESSED)
    pressed = { el: found.el, at: Date.now() }
    if (found.onDown) feel(found.kind)
  }, true)
  document.addEventListener('pointerup', release, true)
  document.addEventListener('pointercancel', release, true)
  document.addEventListener('click', (event) => {
    const found = kindOf(event.target)
    if (found && !found.onDown) feel(found.kind)
  }, true)
}
