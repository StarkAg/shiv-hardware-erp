/**
 * The knock-off on a bill: what the slip took off its own figure, as
 * "52,098 - 98 = 52,000" — a discount, or a round-down to a round number.
 *
 * The bill posts to the books at its net total, one line on the party's
 * account. The ledger shows it as the paper reads instead (owner, 17 Dec 2026:
 * "show 98 as separate line like adjusted, do in all ledgers"): the bill at
 * its gross figure, then the knock-off on a line of its own, "Adjusted". The
 * entry in the books is the same one; the balance after both lines is the
 * books' balance. See docs/adjusted-line.md.
 *
 * What counts is a negative line the bill wrote to reduce its own total: the
 * worked-out Discount (auto 'discount'), a Roundup below zero, a line flagged
 * as a discount, and a hand-written "Discount" / "Less" / "Round off" line.
 * Not a knock-off: "Less B/f" (old dues taken back out of a paper total), or
 * any other negative line such as a fare given back.
 */

const KNOCK_OFF_TEXT = /^\s*(discount|disc\.?|less|round\s*(off|up|down)?|roundup|adjust(ed|ment)?)\b/i
const BF_TEXT = /\bb\s*\/\s*f\b/i

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export function isKnockOffLine(i: any): boolean {
  const amount = Number(i?.amount) || 0
  if (!(amount < 0)) return false
  if (i?.auto === 'bf' || BF_TEXT.test(String(i?.description ?? ''))) return false
  if (i?.auto === 'discount' || i?.auto === 'round') return true
  if (i?.isRoundup || i?.isDiscount) return true
  return !i?.auto && KNOCK_OFF_TEXT.test(String(i?.description ?? ''))
}

/** Rupees the bill knocked off its own figure; 0 for none, or for a money slip. */
export function knockOffOf(bill: any): number {
  if (!bill || bill.deleted || bill.moneyAmount !== undefined) return 0
  if (['receipt', 'payment', 'advance', 'refund', 'quotation'].includes(bill.kind)) return 0
  const off = (bill.items ?? []).filter(isKnockOffLine).reduce((s: number, i: any) => s - Number(i.amount), 0)
  return off > 0.005 ? round2(off) : 0
}
