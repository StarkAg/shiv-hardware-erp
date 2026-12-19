import type { GuaranteeDocument, GuaranteeYears } from './types'
import type { SizeRow } from './guaranteeRate'

/** The customer box on the Card screen: every field a plain string. */
export type CardCustomer = { id: string; name: string; mobile: string; otherMobiles?: string[]; uid: string; address: string }

/**
 * What a saved card puts back into the Card screen's form. No number, no QR
 * secret and no date: those belong to one card only.
 */
export type CardFill = {
  customer: CardCustomer
  rows: SizeRow[]
  period: GuaranteeYears | ''
  termite: boolean
}

/** A saved card's item lines as the form's size rows, each with a new row id. */
export function cardRows(g: GuaranteeDocument, newId: () => string): SizeRow[] {
  return (g.items ?? []).map((it) => ({
    id: newId(),
    thickness: it.thickness || '',
    type: it.brandName || '',
    length: it.height?.inches ?? '',
    lengthSoot: it.height?.soot ?? '',
    height: it.width?.inches ?? '',
    heightSoot: it.width?.soot ?? '',
    qty: it.qty ?? '',
    sqftRate: it.sqftRate ?? '',
    amount: it.amount ?? '',
  }))
}

/** A saved card's customer, item lines, period and termite line, for the form. */
export function cardFill(g: GuaranteeDocument, newId: () => string): CardFill {
  const c = g.customer ?? { id: '', name: '', mobile: '' }
  return {
    customer: {
      id: c.id || newId(),
      name: c.name || '',
      mobile: c.mobile || '',
      ...(c.otherMobiles?.length ? { otherMobiles: c.otherMobiles } : {}),
      uid: c.uid || '',
      address: c.address || '',
    },
    rows: cardRows(g, newId),
    period: g.items?.[0]?.guaranteeYears ?? '',
    termite: g.termiteNote !== false,
  }
}

/**
 * Card history → Copy: the Card screen opened as a NEW card with this card's
 * customer (name, place, mobile, Aadhaar) and item lines filled in. The copy
 * takes nothing of the old card's identity, so Save gives it a fresh GC number
 * and QR secret, dated the day it is made, and the old card stays as it was.
 */
export type CopyGuaranteeState = { copyGuarantee: GuaranteeDocument }

export function copyState(g: GuaranteeDocument): CopyGuaranteeState {
  return { copyGuarantee: g }
}
