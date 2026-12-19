/**
 * Typing on a voucher that has not been saved, kept on this device.
 *
 * Clicking Home or any other menu entry used to throw it away without a word:
 * a receipt half typed was simply gone when the form was opened again. Now
 * the form's state is kept here as it is typed, and comes back the next time
 * the same form is opened — a new voucher of the same kind, or the same bill.
 * It is cleared when the voucher is saved, printed, discarded or deleted.
 *
 * Nothing here reaches the server or the books; it is not a saved bill.
 */
import type { Bill } from './types'

const PREFIX = 'shiv-panel:draft:'

/** Which form a draft belongs to: a bill by its id, a ledger voucher by its id, or a new one by kind.
 * `own` (the POS): each new bill is kept apart by its id, so several can wait half made. */
export function draftKey(o: { billId?: string; voucherId?: string; kind?: string; isNew: boolean; own?: string }): string {
  if (o.voucherId) return `vch:${o.voucherId}`
  if (!o.isNew && o.billId) return `bill:${o.billId}`
  return `new:${o.kind ?? 'sale'}${o.own ? `:${o.own}` : ''}`
}

export function saveFormDraft(key: string, bill: Bill): boolean {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ bill, savedAt: Date.now() }))
    return true
  } catch {
    return false
  }
}

export function loadFormDraft(key: string): Bill | null {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { bill?: Bill }
    return parsed?.bill && typeof parsed.bill === 'object' ? parsed.bill : null
  } catch {
    return null
  }
}

export function clearFormDraft(key: string) {
  try { localStorage.removeItem(PREFIX + key) } catch { /* nothing to clear */ }
}

export interface KeptDraft { key: string; bill: Bill; savedAt: number }

const keptKeys = (start: string) => {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith(PREFIX + start)).map((k) => k.slice(PREFIX.length))
  } catch { return [] }
}

/** New bills left half made on this device, the latest first (the POS Bills screen). */
export function listNewDrafts(): KeptDraft[] {
  const out: KeptDraft[] = []
  for (const key of keptKeys('new:')) {
    const bill = loadFormDraft(key)
    if (!bill?.id || !Array.isArray(bill.items)) continue
    // One kept before bills had a place each: given its own.
    const own = draftKey({ kind: bill.kind, isNew: true, own: bill.id })
    if (key !== own && saveFormDraft(own, bill)) clearFormDraft(key)
    let savedAt = 0
    try { savedAt = Number(JSON.parse(localStorage.getItem(PREFIX + own) ?? '{}').savedAt) || 0 } catch { /* shown last */ }
    out.push({ key: own, bill: { ...bill, customerName: bill.customerName ?? '' }, savedAt })
  }
  return out.sort((a, b) => b.savedAt - a.savedAt)
}

/** Saved bills with changes typed on this device and not saved, by bill id. */
export const changedBills = () => new Set(keptKeys('bill:').map((key) => key.slice('bill:'.length)))
