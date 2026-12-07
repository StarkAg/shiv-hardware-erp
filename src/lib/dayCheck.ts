/**
 * The day check: a day's Day Book set against the day's pages of the paper
 * cash register, money line for money line (features/daycheck/DayCheck.tsx).
 *
 * Only money that moved is compared, because only money is written on the
 * register: a receipt or an advance from a customer, and what was paid at the
 * counter on a sale, came in (the left side); a payment, a refund, an advance
 * to a supplier, and what was paid on the spot for a purchase, went out (the
 * right side). A sale or a purchase left on account moved no money, so it is
 * on neither.
 *
 * The register's own online repeats (an online receipt written on both sides,
 * cash-web/src/pageCheck.js) are matched off before this, so each payment is
 * counted once.
 *
 * Lines are paired by amount; where two could pair, the one whose name is on
 * the register line is taken. What is left over on one side, with a line on
 * the other side under the same name, is an amount that differs. Everything
 * else left over is on one and not the other.
 */

export type Side = 'in' | 'out'
export type Mode = 'cash' | 'online'

/** A row of the Day Book as convex/reports.ts dayBook gives it. */
export type DayBookRow = {
  _id: string
  vchType: string
  vchLabel: string
  party: string
  partyGroup?: string
  contra: string[]
  amount: number
  settled: number
  refNo?: string
  narration?: string
}

/** A line of a register page, after pageCheck's reading (struck lines and online repeats already left out). */
export type RegisterLine = {
  id: string
  side: Side
  amount: number
  note: string
  online: boolean
}

/** Money in or out of the Day Book, as the register would show it. */
export type BookMoney = {
  id: string
  side: Side
  amount: number
  party: string
  mode: Mode
  label: string
  type: string
}

export type Pair = { book: BookMoney; line: RegisterLine; modeDiffers: boolean }
export type Differ = { book: BookMoney; line: RegisterLine }

export type DayCompare = {
  matched: Pair[]
  /** Same name on both, different amounts. */
  differ: Differ[]
  /** On the register page, not in the Day Book. */
  onlyRegister: RegisterLine[]
  /** In the Day Book, not on the register page. */
  onlyBook: BookMoney[]
  totals: { bookIn: number; bookOut: number; registerIn: number; registerOut: number }
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** The money a Day Book row moved, or null when it moved none. */
export function moneyOf(row: DayBookRow): BookMoney | null {
  const type = row.vchType
  const toSupplier = row.partyGroup === 'Sundry Creditors'
  let side: Side | null = null
  let amount = 0
  if (type === 'Receipt') { side = 'in'; amount = row.amount }
  else if (type === 'Payment' || type === 'Refund') { side = 'out'; amount = row.amount }
  else if (type === 'Advance') { side = toSupplier ? 'out' : 'in'; amount = row.amount }
  else if (type === 'Sale' && row.settled > 0) { side = 'in'; amount = row.settled }
  else if (type === 'Purchase' && row.settled > 0) { side = 'out'; amount = row.settled }
  if (!side || !(amount > 0)) return null
  // Money that went through the cash account is cash; through the bank, UPI or
  // a card, it is online.
  const mode: Mode = row.contra.some((name) => /^cash\b/i.test(name.trim())) ? 'cash' : 'online'
  return { id: row._id, side, amount: round2(amount), party: row.party, mode, label: row.vchLabel, type }
}

/** Lower case words of three letters or more, without M/s, ji and the like. */
function words(text: string) {
  return new Set(
    text
      .toLowerCase()
      .replace(/\bm\s*\/\s*s\b/g, ' ')
      .replace(/\b(jee|ji|sir|bhai|online|cash|paid|recd|received|to|by|from)\b/g, ' ')
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !/^\d+$/.test(w)),
  )
}

/** Whether a register note names this party: any word of the name in the note. */
export function namesParty(note: string, party: string) {
  const said = words(note)
  if (!said.size) return false
  for (const w of words(party)) if (said.has(w)) return true
  return false
}

/** Pairs a day's Day Book money with its register lines. */
export function compareDay(rows: DayBookRow[], lines: RegisterLine[]): DayCompare {
  const book = rows.map(moneyOf).filter((m): m is BookMoney => m !== null)
  const freeBook = new Set(book.map((m) => m.id))
  const freeLines = new Set(lines.map((l) => l.id))
  const matched: Pair[] = []

  const pair = (m: BookMoney, l: RegisterLine) => {
    freeBook.delete(m.id)
    freeLines.delete(l.id)
    matched.push({ book: m, line: l, modeDiffers: (m.mode === 'online') !== l.online })
  }

  // Same side, same amount: the name on the line first, then by mode, then any.
  for (const pass of ['name', 'mode', 'any'] as const) {
    for (const m of book) {
      if (!freeBook.has(m.id)) continue
      const line = lines.find((l) => freeLines.has(l.id) && l.side === m.side && l.amount === m.amount && (
        pass === 'name' ? namesParty(l.note, m.party) : pass === 'mode' ? l.online === (m.mode === 'online') : true
      ))
      if (line) pair(m, line)
    }
  }

  // Left over on both sides under the same name: the amount differs.
  const differ: Differ[] = []
  for (const m of book) {
    if (!freeBook.has(m.id)) continue
    const line = lines.find((l) => freeLines.has(l.id) && l.side === m.side && namesParty(l.note, m.party))
    if (!line) continue
    freeBook.delete(m.id)
    freeLines.delete(line.id)
    differ.push({ book: m, line })
  }

  const sum = (list: { amount: number }[]) => round2(list.reduce((t, x) => t + x.amount, 0))
  return {
    matched,
    differ,
    onlyRegister: lines.filter((l) => freeLines.has(l.id)),
    onlyBook: book.filter((m) => freeBook.has(m.id)),
    totals: {
      bookIn: sum(book.filter((m) => m.side === 'in')),
      bookOut: sum(book.filter((m) => m.side === 'out')),
      registerIn: sum(lines.filter((l) => l.side === 'in')),
      registerOut: sum(lines.filter((l) => l.side === 'out')),
    },
  }
}

/** What the AI read off a queued bill photo, as far as Post all needs it. */
export type QueueRead = {
  status?: string
  kind?: string
  party?: string
  account?: string
  date?: string
  total?: number | null
  paid?: number | null
  continuation?: boolean
  /** Looked at again and decided by the AI (ai:settleVoucher). */
  settled?: boolean
  /** The AI decided the party is a new one, to be opened when it is posted. */
  newParty?: boolean
}

/**
 * Why a queued bill cannot be posted without a look, or null when it can: read,
 * its kind known, its party an account already in the books (or one the AI
 * settled as new), its date read and not ahead of today, and an amount on it.
 */
export function holdBack(read: QueueRead | undefined, today: string): string | null {
  if (!read) return 'Waiting for Claude'
  if (read.status === 'reading') return 'Still being read'
  if (read.status === 'failed') return 'Could not be read'
  if (read.continuation) return 'A later page of another bill'
  if (!read.kind || read.kind === 'unclear') return 'Kind not clear'
  if (!read.party?.trim()) return 'No party read'
  if (!read.account && !read.newParty) return 'Party not in the books'
  const wantSide = read.kind === 'sale' || read.kind === 'receipt' ? 'customer' : 'supplier'
  if (read.account && read.account !== wantSide) return `${read.party} is a ${read.account}, not a ${wantSide}`
  if (!read.date || !/^\d{4}-\d{2}-\d{2}$/.test(read.date)) return 'No date read'
  if (read.date > today) return 'Dated after today'
  const money = Number(read.total) || Number(read.paid) || 0
  if (!(money > 0)) return 'No amount read'
  return null
}
