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
  /** When this copy was last changed (ms). The newer copy wins on every device. */
  updatedAt: number
  /** The updatedAt the shared history (Convex) last took from here; 0 if never sent. */
  syncedAt: number
}

/** The fields typed on the sheet, all strings; what is sent to the shared history. */
export const TYPED_FIELDS = ['date', 'refNo', 'billNo', 'customer', 'place', 'phone', 'extra', 'lines', 'advance'] as const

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
  updatedAt: Date.now(),
  syncedAt: 0,
})

/** Fills in whatever a saved bill left out, so every typed field is a string. */
export function normalisePad(raw: Partial<Record<keyof PadBill, unknown>> | null | undefined): PadBill {
  const blank = newPadBill(typeof raw?.date === 'string' && raw.date ? raw.date : undefined)
  const out = { ...blank }
  for (const key of ['id', ...TYPED_FIELDS] as const) {
    const value = raw?.[key]
    if (value === undefined || value === null) continue
    out[key] = Array.isArray(value) ? value.map(String).join('\n') : String(value)
  }
  if (!out.id) out.id = newId()
  // A sheet saved before these were kept counts as changed and never sent, so it
  // goes up to the shared history; any copy already shared is newer than 1.
  out.updatedAt = Number(raw?.updatedAt) || 1
  out.syncedAt = Number(raw?.syncedAt) || 0
  return out
}

/** Nothing typed on it yet but the date: kept on this device, not sent to the history. */
export const isBlank = (bill: PadBill) =>
  TYPED_FIELDS.every((key) => key === 'date' || !bill[key].trim())

/** Changed here since the shared history last took it. */
export const needsSending = (bill: PadBill) => !isBlank(bill) && bill.updatedAt > bill.syncedAt

/** A row of the shared history, as Convex sends it. */
export type SharedSheet = { sheetId: string; updatedAt: number } & Record<(typeof TYPED_FIELDS)[number], string>

/** This device's sheet as a row for the shared history. */
export const toShared = (bill: PadBill): SharedSheet => ({
  sheetId: bill.id,
  ...Object.fromEntries(TYPED_FIELDS.map((key) => [key, bill[key]])) as Record<(typeof TYPED_FIELDS)[number], string>,
  updatedAt: bill.updatedAt,
})

/**
 * This device's list brought up to the shared history.
 *
 * The shared order comes first. Where both have a sheet, the newer copy wins
 * (a change made here and not yet sent is kept). A sheet only here stays if it
 * was never sent (typed offline, or still blank); one that was sent and is no
 * longer shared was deleted on another device, so it goes. A sheet this device
 * deleted and has not yet told the history about stays out.
 */
export function mergeSheets(local: PadBill[], shared: SharedSheet[], deleting: ReadonlySet<string> = new Set()): PadBill[] {
  const mine = new Map(local.map((bill) => [bill.id, bill]))
  const out: PadBill[] = []
  const seen = new Set<string>()
  for (const row of shared) {
    if (deleting.has(row.sheetId) || seen.has(row.sheetId)) continue
    seen.add(row.sheetId)
    const here = mine.get(row.sheetId)
    if (here && here.updatedAt > row.updatedAt) out.push(here)
    else out.push({ ...normalisePad({ ...row, id: row.sheetId }), updatedAt: row.updatedAt, syncedAt: row.updatedAt })
  }
  for (const bill of local) {
    if (seen.has(bill.id) || deleting.has(bill.id)) continue
    if (bill.syncedAt === 0) out.push(bill)
  }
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
