import { describe, expect, it } from 'vitest'
import { isAutoRef, withAutoRef } from '../src/lib/billRef'

const bill = { number: '1478', date: '2026-12-19', ref: '' }

describe('the reference a POS sale gives itself', () => {
  it('is the shop, the day and the bill number', () => {
    expect(withAutoRef(bill).ref).toBe('SH-191226-1478')
    expect(isAutoRef('SH-191226-1478')).toBe(true)
  })
  it('follows the number and the date', () => {
    expect(withAutoRef({ ...withAutoRef(bill), number: '1480', date: '2026-12-20' }).ref).toBe('SH-201226-1480')
  })
  it('never changes one that was typed', () => {
    for (const ref of ['via Ramesh', 'PO 12', 'SH-site']) expect(withAutoRef({ ...bill, ref }).ref).toBe(ref)
  })
  it('stays off everything but a sale', () => {
    expect(withAutoRef({ ...bill, kind: 'purchase' as const }).ref).toBe('')
    expect(withAutoRef({ ...withAutoRef(bill), kind: 'quotation' as const }).ref).toBe('')
    expect(withAutoRef({ ...bill, kind: 'purchase' as const, ref: 'GST/44' }).ref).toBe('GST/44')
  })
})
