import { describe, expect, test } from 'vitest'
import { compareDay, holdBack, moneyOf, type DayBookRow, type RegisterLine } from '../src/lib/dayCheck'

const row = (over: Partial<DayBookRow>): DayBookRow => ({
  _id: Math.random().toString(36), vchType: 'Receipt', vchLabel: 'RCT 1', party: 'Ramesh Kumar', contra: ['Cash'],
  amount: 0, settled: 0, ...over,
})
const line = (side: 'in' | 'out', amount: number, note = '', online = false): RegisterLine => ({
  id: Math.random().toString(36), side, amount, note, online,
})

describe('moneyOf', () => {
  test('receipts come in, payments go out, sales only for what was paid', () => {
    expect(moneyOf(row({ vchType: 'Receipt', amount: 500 }))).toMatchObject({ side: 'in', amount: 500, mode: 'cash' })
    expect(moneyOf(row({ vchType: 'Payment', amount: 900, contra: ['HDFC Bank'] }))).toMatchObject({ side: 'out', mode: 'online' })
    expect(moneyOf(row({ vchType: 'Sale', amount: 1200, settled: 1200 }))).toMatchObject({ side: 'in', amount: 1200 })
    expect(moneyOf(row({ vchType: 'Sale', amount: 1200, settled: 0 }))).toBeNull()
    expect(moneyOf(row({ vchType: 'Purchase', amount: 800, settled: 300 }))).toMatchObject({ side: 'out', amount: 300 })
    expect(moneyOf(row({ vchType: 'Advance', amount: 100, partyGroup: 'Sundry Creditors' }))).toMatchObject({ side: 'out' })
  })
})

describe('compareDay', () => {
  test('pairs by amount, prefers the named line, and lists what is left', () => {
    const rows = [
      row({ _id: 'a', vchType: 'Receipt', amount: 500, party: 'Ramesh Kumar' }),
      row({ _id: 'b', vchType: 'Receipt', amount: 500, party: 'Suresh Traders' }),
      row({ _id: 'c', vchType: 'Payment', amount: 2000, party: 'Jindal Pipes' }),
      row({ _id: 'd', vchType: 'Receipt', amount: 750, party: 'Mohan Lal' }),
    ]
    const lines = [
      line('in', 500, 'Suresh'),
      line('in', 500, 'Ramesh'),
      line('out', 2100, 'Jindal'),
      line('out', 60, 'Tea'),
    ]
    const out = compareDay(rows, lines)
    expect(out.matched.map((p) => [p.book.party, p.line.note])).toEqual([['Ramesh Kumar', 'Ramesh'], ['Suresh Traders', 'Suresh']])
    expect(out.differ.map((d) => [d.book.amount, d.line.amount])).toEqual([[2000, 2100]])
    expect(out.onlyRegister.map((l) => l.note)).toEqual(['Tea'])
    expect(out.onlyBook.map((m) => m.party)).toEqual(['Mohan Lal'])
    expect(out.totals).toEqual({ bookIn: 1750, bookOut: 2000, registerIn: 1000, registerOut: 2160 })
  })

  test('says when a pair was cash on one and online on the other', () => {
    const out = compareDay([row({ amount: 300, contra: ['Cash'] })], [line('in', 300, 'Ramesh online', true)])
    expect(out.matched[0].modeDiffers).toBe(true)
  })
})

describe('holdBack', () => {
  const ok = { status: 'ready', kind: 'purchase', party: 'Jindal Pipes', account: 'supplier', date: '2026-11-28', total: 4000 }
  test('a clear bill on an account posts', () => {
    expect(holdBack(ok, '2026-11-29')).toBeNull()
  })
  test('anything unclear waits for a look', () => {
    expect(holdBack(undefined, '2026-11-29')).toBe('Waiting for Claude')
    expect(holdBack({ ...ok, account: undefined }, '2026-11-29')).toBe('Party not in the books')
    expect(holdBack({ ...ok, kind: 'unclear' }, '2026-11-29')).toBe('Kind not clear')
    expect(holdBack({ ...ok, account: 'customer' }, '2026-11-29')).toMatch(/is a customer/)
    expect(holdBack({ ...ok, date: '2026-12-01' }, '2026-11-29')).toBe('Dated after today')
    expect(holdBack({ ...ok, total: null }, '2026-11-29')).toBe('No amount read')
  })
  test('a party the AI settled as new posts, and opens its account', () => {
    expect(holdBack({ ...ok, account: undefined, settled: true, newParty: true }, '2026-11-29')).toBeNull()
    expect(holdBack({ ...ok, account: undefined, settled: true, newParty: false }, '2026-11-29')).toBe('Party not in the books')
  })
})
