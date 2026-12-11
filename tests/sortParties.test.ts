import { describe, expect, it } from 'vitest'
import { nextSort, signedFigure, sortParties } from '../src/features/ledger/lib/sortParties'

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
    expect(names(sortParties(rows, nextSort(null, 'closing', own)))).toEqual(['Ramesh', 'Mohan', 'Anil'])
    expect(nextSort(null, 'debits', own)).toEqual({ key: 'debits', dir: 'desc' })
  })

  it('figures biggest first on the first tap', () => {
    expect(names(sortParties(rows, nextSort(null, 'debits')))).toEqual(['Anil', 'Ramesh', 'Mohan'])
  })

  it('closing and opening as the signed figure shown: a Cr is minus on a customer', () => {
    const withZero = [...rows, row('Zero', 0, 'Dr', 10, 10, 0, 'Dr')]
    expect(names(sortParties(withZero, { key: 'closing', dir: 'asc' }))).toEqual(['Ramesh', 'Zero', 'Mohan', 'Anil'])
    expect(names(sortParties(withZero, { key: 'closing', dir: 'desc' }))).toEqual(['Anil', 'Mohan', 'Zero', 'Ramesh'])
    expect(names(sortParties(rows, { key: 'opening', dir: 'desc' }))).toEqual(['Anil', 'Ramesh', 'Mohan'])
  })

  it('a supplier counts Cr up, and 0 never shows as -0', () => {
    expect(signedFigure(802, 'Cr')).toBe(-802)
    expect(signedFigure(802, 'Cr', 'Cr')).toBe(802)
    expect(signedFigure(500, 'Dr', 'Cr')).toBe(-500)
    expect(Object.is(signedFigure(0, 'Cr'), 0)).toBe(true)
  })
})
