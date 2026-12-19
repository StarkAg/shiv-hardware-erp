/**
 * The Counter inside the Shiv Counter Android app (shiv-counter/).
 *
 * The app is a frame round this website, so every deploy reaches the phone at
 * once. It says so with "ShivCounterApp/<version>" in its user agent, and
 * gives the page a `ShivCounterAndroid` object for what a web view cannot do
 * itself. Inside it the Counter wears its touch look ("POS"): a home screen of
 * big tiles, thumb-sized buttons and boxes, and a number pad of its own
 * (counter-signs.css `.pos-app`, PosHome, PosNumberPad). Elsewhere the same
 * touch mode is turned on by the POS toggle (setPosMode); the phone's own
 * sharing and printing stay the Android app's.
 */

import { startHaptics } from './haptics'

type AndroidBridge = {
  share(filesJson: string): void
  print(title: string): void
  version(): string
  /** From 1.5: the vibration motor (lib/haptics). */
  haptic?(kind: string): void
}

declare global {
  interface Window { ShivCounterAndroid?: AndroidBridge }
}

/** Inside the Shiv Counter Android app, which is always POS. */
export const inAndroidApp = typeof navigator !== 'undefined' && (
  /ShivCounterApp\//.test(navigator.userAgent) ||
  // Trying the POS look in a phone's browser against `npm run dev`:
  // http://<pc>:5180/counter.html?pos#/pos. Never in a build.
  (import.meta.env.DEV && typeof location !== 'undefined' && /[?&]pos\b/.test(location.search))
)

/**
 * The POS toggle (owner, 29 Nov 2026: "give the app a POS toggle, and make
 * that option start a full POS touch mode"). Any Counter, the PC app, a tablet
 * or the website, can be put in the Android app's touch mode: the tiles, the
 * big keys and boxes, the number pad and the sale bill, full screen. Kept on
 * this device until turned off; Exit POS on the tiles turns it off.
 *
 * A phone opens in it by itself (owner, 29 Nov 2026: "when counter is opened on
 * phone that too make it fully POS, touch only"): the tiles, thumb-sized keys,
 * and the number pad in place of the phone's keyboard for every number box.
 * Exit POS on a phone is kept too, as "off" (the "POS" key in its bottom bar
 * turns it back on).
 */
const POS_KEY = 'shiv-counter:pos'
const posChoice = () => {
  try { return localStorage.getItem(POS_KEY) } catch { return null }
}

/**
 * A phone: a touch screen whose short side is phone-sized, whichever way it is
 * held. A tablet (768 and up) or a PC with a touch screen is not one; either
 * can still take the toggle.
 */
export const onPhone = typeof window !== 'undefined' &&
  Boolean(window.matchMedia?.('(pointer: coarse)').matches) &&
  Math.min(window.screen.width, window.screen.height) < 600

/**
 * A tablet: a touch screen whose short side is 600 and up (the shop's Lenovo
 * Tab M8, TB-8705X, held upright). In the touch look it gets the tablet
 * layout (html.pos-tablet: counter-signs.css, PosHome, PosNumberPad): the
 * full sign at the top, three tiles across, and a bigger number pad, made for
 * the counter's portrait screen rather than a phone's stretched across it.
 */
export const onTablet = typeof window !== 'undefined' &&
  Boolean(window.matchMedia?.('(pointer: coarse)').matches) &&
  Math.min(window.screen.width, window.screen.height) >= 600

const choice = posChoice()

/** The Counter in its touch mode: the Android app, a phone, or the POS toggle on this device. */
export const inPosApp = inAndroidApp || choice === '1' || (choice !== '0' && onPhone)

/**
 * The Counter's own letter keyboard (PosLetterKeys): on the touch POS, which has
 * no keyboard of its own. A phone and the shop's Android tablet keep theirs.
 */
export const posLetterKeys = inPosApp && !onPhone && !/Android|iPhone|iPad/.test(navigator.userAgent)

/** Touch mode turned on by the toggle (so it can be turned off again here). */
export const posByToggle = inPosApp && !inAndroidApp

/**
 * Turns touch mode on or off on this device. The screens and their routes are
 * set up once as the page loads, so the page loads again, on the tiles or on
 * the quotation chooser.
 */
export function setPosMode(on: boolean) {
  try {
    // "0", not nothing: on a phone, nothing means POS.
    localStorage.setItem(POS_KEY, on ? '1' : '0')
  } catch { /* private window: nothing to keep it in */ }
  if (!on && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
  history.replaceState(null, '', on ? '#/pos' : '#/quote-options')
  location.reload()
}

/** Fills the screen, where the browser allows it (it needs a tap to ask). */
export function enterFullScreen() {
  const page = document.documentElement
  if (document.fullscreenElement || !page.requestFullscreen) return
  void page.requestFullscreen().catch(() => undefined)
}

const bridge = () => (typeof window !== 'undefined' ? window.ShivCounterAndroid : undefined)

function toBase64(blob: Blob): Promise<string> {
  return new Promise((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(String(reader.result).replace(/^data:[^,]*,/, ''))
    reader.onerror = () => fail(reader.error)
    reader.readAsDataURL(blob)
  })
}

async function shareBlobs(files: { name: string; type: string; blob: Blob }[]) {
  const android = bridge()
  if (!android) throw new DOMException('Sharing is not available', 'NotAllowedError')
  const payload = await Promise.all(files.map(async (f) => ({ name: f.name, type: f.type || 'application/octet-stream', data: await toBase64(f.blob) })))
  android.share(JSON.stringify(payload))
}

/**
 * Turns on the phone's own sharing and printing for the page, in the Android
 * app only. Called once, before anything is drawn.
 */
export function startPosApp() {
  if (!inPosApp) return
  document.documentElement.classList.add('pos-app')
  if (onTablet || (import.meta.env.DEV && /[?&]tablet\b/.test(location.search))) document.documentElement.classList.add('pos-tablet')
  // A buzz under every key and tile (lib/haptics).
  startHaptics()

  // Turned on by the toggle: full screen from the first touch, since a browser
  // only fills the screen when a tap asks it to.
  if (posByToggle) {
    const first = () => { enterFullScreen(); removeEventListener('pointerdown', first, true) }
    addEventListener('pointerdown', first, true)
  }

  const android = bridge()
  if (!android) return

  // A web view has no navigator.share, so a quotation picture fell back to a
  // download it cannot do. Through the app it opens the phone's share sheet
  // (WhatsApp in it). The Counter only ever shares files, so only files go.
  const share = async (data?: ShareData) => {
    const files = data?.files ?? []
    if (!files.length) throw new TypeError('Only files can be shared from the app')
    await shareBlobs(files.map((f) => ({ name: f.name, type: f.type, blob: f })))
  }
  Object.defineProperty(navigator, 'share', { value: share, configurable: true })
  Object.defineProperty(navigator, 'canShare', { value: (data?: ShareData) => Boolean(data?.files?.length), configurable: true })

  // Print (the slip, a preview) through Android's print screen: the page as
  // its print styles lay it out, as on the PC.
  window.print = () => android.print(document.title || 'Shiv Counter')

  // "Save" links (a blob with a download name) cannot download in a web view.
  // Hand the file to the share sheet instead, where it can be saved or sent.
  document.addEventListener('click', (event) => {
    const link = (event.target as Element | null)?.closest?.('a[download]') as HTMLAnchorElement | null
    if (!link || !/^(blob|data):/.test(link.href)) return
    event.preventDefault()
    void fetch(link.href)
      .then((res) => res.blob())
      .then((blob) => shareBlobs([{ name: link.download || 'file', type: blob.type, blob }]))
      .catch(() => undefined)
  }, true)
}
