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
 */

export type HapticKind = 'key' | 'tap' | 'confirm' | 'reject'

type HapticBridge = { haptic?: (kind: string) => void }

// The browser's own buzz, in milliseconds, where the app's is not there.
const BROWSER_MS: Record<HapticKind, number | number[]> = {
  key: 12,
  tap: 10,
  confirm: 24,
  reject: [18, 50, 18],
}

const bridge = () => (typeof window !== 'undefined' ? (window as unknown as { ShivCounterAndroid?: HapticBridge }).ShivCounterAndroid : undefined)

export function haptic(kind: HapticKind = 'tap') {
  const android = bridge()
  try {
    if (android) {
      // An app older than 1.5 has no haptic(); its web view cannot buzz either.
      if (typeof android.haptic === 'function') android.haptic(kind)
      return
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(BROWSER_MS[kind])
  } catch { /* no motor, or the browser said no: nothing to do */ }
}

const KINDS = new Set<string>(['key', 'tap', 'confirm', 'reject'])

/** What a touched element asks for, or null for nothing. */
function kindOf(target: EventTarget | null): { kind: HapticKind; onDown: boolean } | null {
  const el = target instanceof Element ? target : null
  if (!el) return null
  const marked = el.closest<HTMLElement>('[data-haptic]')
  if (marked) {
    const kind = marked.dataset.haptic ?? ''
    if (kind === 'off' || !KINDS.has(kind)) return null
    if ((marked as HTMLButtonElement).disabled) return { kind: 'reject', onDown: true }
    return { kind: kind as HapticKind, onDown: kind === 'key' || kind === 'reject' || kind === 'confirm' }
  }
  const control = el.closest<HTMLElement>('a[href], button, [role="button"], summary, label, select, input[type=checkbox], input[type=radio]')
  if (!control || (control as HTMLButtonElement).disabled || control.closest('.a4-page, .print-root, .print-doc')) return null
  return { kind: 'tap', onDown: false }
}

/** Every control in the touch look buzzes when touched. Called once by startPosApp. */
export function startHaptics() {
  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') return
    const found = kindOf(event.target)
    if (found?.onDown) haptic(found.kind)
  }, true)
  document.addEventListener('click', (event) => {
    const found = kindOf(event.target)
    if (found && !found.onDown) haptic(found.kind)
  }, true)
}
