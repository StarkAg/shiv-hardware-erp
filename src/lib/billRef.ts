import type { Bill } from './types'

/**
 * The reference a POS sale gives itself (owner, 19 Dec 2026: "in POS auto
 * generate ref"): the shop, the bill's day and its number, SH-191226-1478, so
 * one look at the slip says which bill of which day it is. It needs no counter
 * of its own, and is as different from every other as the bill number is.
 */
export const autoRef = (number: string, date: string) =>
  `SH-${date.slice(8, 10)}${date.slice(5, 7)}${date.slice(2, 4)}-${number}`

/** Made here, not typed: what somebody typed is never changed. */
export const isAutoRef = (ref?: string) => /^SH-\d{6}-\S+$/.test(ref ?? '')

/** The bill with its reference in step with its number and date. Sales only: on a purchase the box is the supplier's own bill number. */
export function withAutoRef<T extends Pick<Bill, 'kind' | 'ref' | 'number' | 'date'>>(bill: T): T {
  if (bill.ref?.trim() && !isAutoRef(bill.ref)) return bill
  return { ...bill, ref: (bill.kind ?? 'sale') === 'sale' && bill.date ? autoRef(bill.number, bill.date) : '' }
}
