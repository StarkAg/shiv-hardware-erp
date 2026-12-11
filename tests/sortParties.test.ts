import { describe, expect, it } from 'vitest'
import { nextSort, sortParties } from '../src/features/ledger/lib/sortParties'

const row = (name: string, o: number, os: 'Dr' | 'Cr', sold: number, c: number, cs: 'Dr' | 'Cr') =>
  ({ ledger: { name }, opening: o, openingSide: os, debits: sold, credits: 0, closing: c, closingSide: cs, signedClosing: cs === 'Dr' ? c : -c })

const rows = [
  row('Ramesh', 0, 'Dr', 500, 802, 'Cr'),
  row('Anil', 100, 'Dr', 9000, 2000, 'Dr'),
  row('Mohan', 50, 'Cr', 100, 300, 'Dr'),
]
const names = (r: any[]) => r.map((x) => x.ledger.name)

describe('sorting the party lists by a heading', () => {
  it('taps: names A-Z, then Z-A, then A-Z again', () => {
    let s = nextSort(null, 'name')
    expect(names(sortParties(rows, s))).toEqual(['Anil', 'Mohan', 'Ramesh'])
    s = nextSort(s, 'name')
    expect(names(sortParties(rows, s))).toEqual(['Ramesh', 'Mohan', 'Anil'])
    expect(nextSort(s, 'name')).toEqual({ key: 'name', dir: 'asc' })
    expect(sortParties(rows, null)).toBe(rows)
  })

  it('a first tap on the column the list already comes sorted by turns it round', () => {
    const own = { key: 'closing', dir: 'desc' } as const
    expect(nextSort(null, 'closing', own)).toEqual({ key: 'closing', dir: 'asc' })
    expect(names(sortParties(rows, nextSort(null, 'closing', own)))).toEqual(['Mohan', 'Ramesh', 'Anil'])
    expect(nextSort(null, 'debits', own)).toEqual({ key: 'debits', dir: 'desc' })
  })

  it('figures biggest first on the first tap', () => {
    expect(names(sortParties(rows, nextSort(null, 'debits')))).toEqual(['Anil', 'Ramesh', 'Mohan'])
  })

  it('closing and opening by the figure printed, Dr or Cr alike: smallest first starts at 0', () => {
    const withZero = [...rows, row('Zero', 0, 'Dr', 10, 10, 0, 'Dr')]
    expect(names(sortParties(withZero, { key: 'closing', dir: 'asc' }))).toEqual(['Zero', 'Mohan', 'Ramesh', 'Anil'])
    expect(names(sortParties(withZero, { key: 'closing', dir: 'desc' }))).toEqual(['Anil', 'Ramesh', 'Mohan', 'Zero'])
    expect(names(sortParties(rows, { key: 'opening', dir: 'desc' }))).toEqual(['Anil', 'Mohan', 'Ramesh'])
  })
})
