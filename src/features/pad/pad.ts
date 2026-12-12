/**
 * The shop's letterhead pad: the A4 sheet with the Shiv Hardware Store heading,
 * on which an order is written with the advance taken for it. Typed here so it
 * prints clean, laid out where the pen puts it on the paper. Nothing here
 * touches the books.
 */

export type PadBill = {
  id: string
  /** The date on the Date line, yyyy-mm-dd. */
  date: string
  refNo: string
  /** Kept for a bill the books already numbered; the pad itself has no number. */
  billNo: string
  /** Written after "M/s." with the place: "Sandeep Bediya Ji, Sidhwar". */
  customer: string
  place: string
  phone: string
  /** A short line some slips have under the mobile number. */
  extra: string
  /** The order, one line each; numbered 1. 2. on the paper. */
  lines: string
  /** Typed; the PAID stamp, its date and how it came are put on by hand. */
  advance: string
}

const newId = () => Math.random().toString(36).slice(2, 10)

export const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const newPadBill = (date = todayIso()): PadBill => ({
  id: newId(),
  date,
  refNo: '',
  billNo: '',
  customer: '',
  place: '',
  phone: '',
  extra: '',
  lines: '',
  advance: '',
})

/** Fills in whatever a saved or pasted bill left out, so every field is a string. */
export function normalisePad(raw: Partial<Record<keyof PadBill, unknown>> | null | undefined): PadBill {
  const blank = newPadBill(typeof raw?.date === 'string' && raw.date ? raw.date : undefined)
  const out = { ...blank }
  for (const key of Object.keys(blank) as (keyof PadBill)[]) {
    const value = raw?.[key]
    if (value === undefined || value === null) continue
    out[key] = Array.isArray(value) ? value.map(String).join('\n') : String(value)
  }
  if (!out.id) out.id = newId()
  return out
}

/** The date the way the shop writes it: 7/12/26. */
export function padDate(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!m) return iso.trim()
  return `${Number(m[3])}/${Number(m[2])}/${m[1].slice(2)}`
}

/** The order lines as numbered on the paper. A line already numbered keeps its own. */
export function numberedLines(text: string) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
  return lines.map((line, index) => (/^\d+\s*[.)]/.test(line) ? line : `${index + 1}. ${line}`))
}

/** The advance as written: 2000/-, or '' when none was taken. */
export function advanceFigure(text: string) {
  const figure = text.replace(/[₹,\s]/g, '').replace(/\/-$/, '')
  if (!figure) return ''
  return `${figure}/-`
}

/** The "M/s." line: the name, then the place after a comma. */
export const customerLine = (bill: Pick<PadBill, 'customer' | 'place'>) =>
  [bill.customer.trim(), bill.place.trim()].filter(Boolean).join(', ')

/** Bills pasted in as data (one bill, a list, or { bills: [...] }), ready to add. */
export function parsePadData(text: string): PadBill[] {
  const found = /[[{][\s\S]*[\]}]/.exec(text.trim())
  const data: unknown = JSON.parse(found ? found[0] : text)
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { bills?: unknown }).bills)
      ? (data as { bills: unknown[] }).bills
      : [data]
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => normalisePad({ ...item, id: undefined }))
}

/** A short fingerprint of a text (FNV-1a), so a sheet can be known without keeping what is on it. */
export function fingerprint(text: string) {
  let hash = 0x811c9dc5
  for (const char of text) {
    hash ^= char.charCodeAt(0)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(36)
}

/**
 * The five sheets the Pad bill first came with (12 Dec 2026), by date and mobile.
 * The owner wanted no ready-made sheets, only the ones made at the counter, so a
 * device that still has them drops them once (see dropFirstSheets).
 */
const FIRST_SHEETS = new Set(['1h68yaa', 'kia5d4', '18c458p', 'tbmddv', '1ows1d5'])

export const isFirstSheet = (bill: Pick<PadBill, 'date' | 'phone'>) =>
  FIRST_SHEETS.has(fingerprint(`${bill.date}|${bill.phone.trim()}`))

/** The sheets kept, the five ready-made ones left out. */
export const dropFirstSheets = (bills: PadBill[]) => bills.filter((bill) => !isFirstSheet(bill))
