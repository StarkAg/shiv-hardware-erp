/**
 * The customer's screen: the second display of the counter POS, facing the
 * customer, showing the bill as it is typed.
 *
 * The bill form (BillBuilder) says what is on it; the customer screen
 * (features/customer/CustomerScreen, at #/customer) shows it. Three ways
 * across, all carrying the same message, so it works wherever it is opened:
 *
 *   - the desktop app: through Electron, which opens the customer window on
 *     the second monitor by itself (electron/main.cjs);
 *   - two windows of one browser (the demo on any PC, a tablet beside the
 *     till on the same machine): a BroadcastChannel;
 *   - a customer window opened after the bill was started: the last message,
 *     kept in localStorage.
 *
 * And a fourth, for a POS: through the cloud to the screen on another device (a
 * phone or tablet facing the customer), sent only while that screen is open
 * somewhere (CustomerScreenFeed tells setCustomerScreenOpen).
 */
import type { BillItem } from './types'
import { anyApi } from 'convex/server'
import { deviceId } from './device'
import { inPosApp } from './posApp'

export type CustomerLine = {
  id: string
  description: string
  qty: number
  unit: string
  /** Per piece, when the line has one. */
  rate?: number
  amount: number
  /** Discount, GST, round-off: worked out, shown in the foot of the bill. */
  worked?: boolean
}

/** The customer's own details, for them to check as they are typed. */
export type CustomerDetails = {
  phone?: string
  phone2?: string
  /** As it is to be shown: in full only while it is typed (aadhaarFor). */
  uid?: string
}

/**
 * The Aadhaar number as the customer's screen shows it. In full while it is
 * being typed, so the customer can check it; otherwise its last four figures.
 * The screen faces the shop, and a wrong name picked from the list must not
 * put another customer's number on it.
 */
export function aadhaarFor(uid: string, typing: boolean) {
  if (typing) return uid
  return uid.length === 12 ? `XXXXXXXX${uid.slice(-4)}` : ''
}

export type CustomerScreenState =
  | { mode: 'idle' }
  | { mode: 'bill'; number: string; customerName: string; lines: CustomerLine[]; total: number; paid: number; quotation: boolean; /** Show the UPI code: only when the counter asks for it. */ pay?: boolean } & CustomerDetails
  | { mode: 'thanks'; total: number; customerName: string }

const CHANNEL = 'shiv-customer-screen'
const KEPT = 'shiv-customer-screen:last'

let channel: BroadcastChannel | null = null
const open = () => {
  if (channel || typeof BroadcastChannel === 'undefined') return channel
  try { channel = new BroadcastChannel(CHANNEL) } catch { channel = null }
  return channel
}

let lastSent = ''

/** Puts `state` on the customer's screen. Sending the same thing twice is free. */
export function showOnCustomerScreen(state: CustomerScreenState) {
  const json = JSON.stringify(state)
  if (json === lastSent) return
  lastSent = json
  try { localStorage.setItem(KEPT, json) } catch { /* private window */ }
  try { open()?.postMessage(state) } catch { /* closed */ }
  try { window.shivDesktop?.customerScreen?.send(state) } catch { /* old shell */ }
  lastState = state
  if (goesToCloud()) toCloud(state)
}

let lastState: CustomerScreenState | null = null
/** Whether the customer screen is open on another device; null while that is not known. */
let screenOpen: boolean | null = null

/**
 * A POS sends its bill through the cloud (convex/customerScreen.ts) while a
 * customer screen is open on another device, and not otherwise. While it is not
 * known (no answer yet, or a cloud without the question), it is as it was: the
 * phone and the website send, the PC app, with a screen of its own, does not.
 */
const goesToCloud = () => inPosApp && (screenOpen ?? !window.shivDesktop)

/** A screen that says nothing for this long is taken as closed: it speaks every minute. */
export const SCREEN_GONE_MS = 150_000
export const SCREEN_BEAT_MS = 60_000

/** Told by the bill form's feed. A screen just opened gets the bill in hand at once. */
export function setCustomerScreenOpen(open: boolean | null) {
  const was = screenOpen
  if (open === was) return
  screenOpen = open
  if (!inPosApp) return
  if (open && lastState) toCloud(lastState)
  // Closed half way through a bill: the next one to open must not find it there.
  else if (open === false && was) toCloud({ mode: 'idle' })
}

/** How long a bill put in the cloud by the phone is still worth showing. */
export const PHONE_FRESH_MS = 10 * 60_000

let cloudNext: CustomerScreenState | null = null
let cloudBusy = false

/**
 * One call at a time, always the newest state: a fast typist's keystrokes
 * collapse into whatever is on the form when the last call answers, and an
 * older line can never land after a newer one.
 */
function toCloud(state: CustomerScreenState) {
  cloudNext = state
  if (cloudBusy) return
  cloudBusy = true
  void (async () => {
    try {
      const { convexHttp, withTimeout } = await import('./convexSync')
      while (cloudNext) {
        const sending = cloudNext
        cloudNext = null
        const client = convexHttp()
        if (!client) break
        try {
          await withTimeout(client.mutation(anyApi.customerScreen.show, { state: sending, from: deviceId() }), 8000)
        } catch { /* no signal: the next change tries again */ }
      }
    } finally {
      cloudBusy = false
    }
  })()
}

/** What the customer screen should show right now, from wherever it comes. */
export function onCustomerScreen(show: (state: CustomerScreenState) => void): () => void {
  try {
    const kept = localStorage.getItem(KEPT)
    if (kept) show(JSON.parse(kept))
  } catch { /* nothing kept */ }
  const ch = open()
  const fromChannel = (e: MessageEvent) => show(e.data as CustomerScreenState)
  ch?.addEventListener('message', fromChannel)
  const fromStorage = (e: StorageEvent) => {
    if (e.key === KEPT && e.newValue) {
      try { show(JSON.parse(e.newValue)) } catch { /* torn write */ }
    }
  }
  window.addEventListener('storage', fromStorage)
  const stopDesktop = window.shivDesktop?.customerScreen?.onState((s) => show(s as CustomerScreenState))
  return () => {
    ch?.removeEventListener('message', fromChannel)
    window.removeEventListener('storage', fromStorage)
    stopDesktop?.()
  }
}

/** A bill form's lines as the customer reads them. Empty lines are left out. */
export function customerLines(items: BillItem[]): CustomerLine[] {
  return items
    .filter((i) => (i.description ?? '').trim() || Number(i.amount))
    .map((i) => {
      const qty = Number(i.qty) || 0
      const amount = Number(i.amount) || 0
      const worked = Boolean(i.auto || i.isRoundup || i.isDiscount)
      const rate = !worked && !i.amountOnly && qty > 0 && amount ? Math.round((amount / qty) * 100) / 100 : undefined
      return {
        id: i.id,
        description: i.isRoundup || i.isDiscount ? (i.description || 'Roundup') : i.description,
        qty: worked || i.amountOnly ? 0 : qty,
        unit: i.unit ?? '',
        rate,
        amount,
        worked,
      }
    })
}
