import { describe, expect, test } from 'vitest'
import { cardFill, cardRows, copyState } from '../src/lib/guaranteeCopy'
import type { GuaranteeDocument } from '../src/lib/types'

// A made-up card: no real customer's name or number.
const card = {
  id: 'GC-2026-0115',
  number: 'GC-2026-0115',
  token: 'secret-of-0115',
  date: '2026-12-01T06:30:00.000Z',
  updatedAt: 1,
  customer: { id: 'cust-1', name: 'Test Customer', mobile: '9000000001', uid: '1234 5678 9012', address: 'Test Nagar' },
  items: [
    { brandName: 'Milton Super Solid', thickness: '30MM', height: { inches: 81, soot: 0 }, width: { inches: 36, soot: 4 }, qty: 2, sqftRate: 288, amount: 11736, guaranteeYears: 10 },
    { brandName: 'Milton Super', thickness: '', height: { inches: 78, soot: 0 }, width: { inches: 30, soot: 0 }, qty: 1, sqftRate: '', amount: 4000, guaranteeYears: 10 },
  ],
  termiteNote: false,
} as unknown as GuaranteeDocument

const counter = () => {
  let n = 0
  return () => `new-${++n}`
}

describe('Card history Copy', () => {
  test('fills the customer: name, place, mobile and Aadhaar', () => {
    const fill = cardFill(card, counter())
    expect(fill.customer).toEqual({ id: 'cust-1', name: 'Test Customer', mobile: '9000000001', uid: '1234 5678 9012', address: 'Test Nagar' })
  })

  test('fills one size row per product line, each with a new row id', () => {
    const rows = cardFill(card, counter()).rows
    expect(rows).toEqual([
      { id: 'new-1', thickness: '30MM', type: 'Milton Super Solid', length: 81, lengthSoot: 0, height: 36, heightSoot: 4, qty: 2, sqftRate: 288, amount: 11736 },
      { id: 'new-2', thickness: '', type: 'Milton Super', length: 78, lengthSoot: 0, height: 30, heightSoot: 0, qty: 1, sqftRate: '', amount: 4000 },
    ])
  })

  test('keeps the period and the termite line as the card had them', () => {
    const fill = cardFill(card, counter())
    expect(fill.period).toBe(10)
    expect(fill.termite).toBe(false)
    expect(cardFill({ ...card, termiteNote: undefined } as GuaranteeDocument, counter()).termite).toBe(true)
  })

  test('carries none of the old card: no number, QR secret, id or date', () => {
    const fill = cardFill(card, counter())
    const text = JSON.stringify(fill)
    expect(text).not.toContain('GC-2026-0115')
    expect(text).not.toContain('secret-of-0115')
    expect(text).not.toContain('2026-12-01')
    expect(Object.keys(fill).sort()).toEqual(['customer', 'period', 'rows', 'termite'])
  })

  test('leaves the old card untouched', () => {
    const before = JSON.stringify(card)
    const fill = cardFill(card, counter())
    fill.customer.name = 'Changed'
    fill.rows[0].qty = 9
    expect(JSON.stringify(card)).toBe(before)
  })

  test('a card with blanks or no customer still fills an empty form', () => {
    const bare = { id: 'x', number: 'GC-2026-0001', date: '2026-12-01', items: [{ brandName: 'Plain' }] } as unknown as GuaranteeDocument
    const fill = cardFill(bare, counter())
    expect(fill.customer).toEqual({ id: 'new-1', name: '', mobile: '', uid: '', address: '' })
    expect(fill.rows[0]).toMatchObject({ type: 'Plain', length: '', height: '', qty: '', amount: '' })
    expect(fill.period).toBe('')
    expect(cardRows({ ...bare, items: undefined } as unknown as GuaranteeDocument, counter())).toEqual([])
  })

  test('the history row hands the whole card to the Card screen as a copy', () => {
    expect(copyState(card)).toEqual({ copyGuarantee: card })
  })
})
