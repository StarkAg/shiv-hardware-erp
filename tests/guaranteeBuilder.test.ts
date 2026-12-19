import { describe, expect, test } from 'vitest'
import {
  applyRowEdit,
  copyRate,
  duplicateLastRow,
  editSizeRows,
  followBrand,
  priceListRate,
  quoteRate,
  rateFromAmount,
  repriceForBrand,
  rowRate,
  savedCardRates,
  type Rates,
  type SizeRow,
} from '../src/lib/guaranteeRate'
import type { Brand, GuaranteeDocument } from '../src/lib/types'

describe('guarantee card item rates', () => {
  test('derives the square-foot rate from a row total', () => {
    // 5 boards of 7 × 4 are 140 sq ft; ₹12,329 divided by that is ₹88.06.
    expect(rateFromAmount(12329, 140)).toBe(88.06)
    expect(rateFromAmount('', 140)).toBe('')
  })
})

// The quotation (default price set C1): DDoor Sunmica 30MM at ₹288/sq ft.
const quotation: Brand[] = [
  { id: 'b1', category: 'readymade-door', name: 'DDoor Sunmica', rate: 288, guaranteeYears: 10, thicknessMm: 30 },
]
// GC-2026-0092 as it was saved: each rate worked back from a typed amount.
const savedCard = {
  id: 'GC-2026-0092',
  number: 'GC-2026-0092',
  date: '2026-11-28T06:30:00.000Z',
  updatedAt: 1,
  items: [
    { brandName: 'DDSM 1119 CU', thickness: '30MM', sqftRate: 299.34, amount: 6156 },
    { brandName: 'DDSM 1119 FL', thickness: '30MM', sqftRate: 303.34, amount: 6804 },
  ],
} as unknown as GuaranteeDocument
const rates: Rates = {
  list: (type, thickness) => priceListRate(quotation, type, thickness),
  saved: savedCardRates([savedCard]),
}

let n = 0
const newId = () => `r${++n}`
const blank = (): SizeRow => ({ id: newId(), thickness: '', type: '', length: '', lengthSoot: '', height: '', heightSoot: '', qty: '', sqftRate: '', amount: '' })
const door = (patch: Partial<SizeRow>): SizeRow => ({ ...blank(), thickness: '30MM', type: 'DDSM 1119 CU', length: 79, lengthSoot: 4, height: 37, heightSoot: 2, qty: 1, ...patch })

describe('guarantee card rows stay at the quotation rate', () => {
  test('a rate worked back from an amount on a saved card is not reused', () => {
    expect(rates.saved('DDSM 1119 CU', '30MM')).toBe('')
    // A model number of the card brand takes the brand's quotation rate.
    expect(rowRate(rates, 'DDoor Sunmica')('DDSM 1119 CU', '30MM')).toBe(288)
    // A whole-rupee rate a saved card used still prices a name the quotation lacks.
    const typed = { ...savedCard, items: [{ brandName: 'Arya Teak', thickness: '30MM', sqftRate: 310, amount: 6375 }] } as unknown as GuaranteeDocument
    expect(savedCardRates([typed])('Arya Teak', '30MM')).toBe(310)
  })

  test('a duplicated row whose size is then changed keeps the default rate', () => {
    const quote = quoteRate(rates, 'DDoor Sunmica')
    const rateFor = rowRate(rates, 'DDoor Sunmica')
    // The first door's amount was typed by hand, so its rate shows 299.34.
    const typed = applyRowEdit(door({}), { amount: 6156 }, rateFor)
    expect(typed.sqftRate).toBe(299.34)

    const rows = duplicateLastRow([typed, blank()], quote, newId, blank)
    expect(rows).toHaveLength(3)
    const copy = rows[1]
    expect(copy.id).not.toBe(typed.id)
    expect(copy.amountManual).toBe(false)
    expect(copy.sqftRate).toBe(288)
    // 79 4/8 × 37 2/8 = 20.57 sq ft × 288
    expect(copy.amount).toBe(5923)
    expect(rows[2].type).toBe('')

    // The next door is narrower: 79 4/8 × 34 6/8 = 19.18 sq ft.
    const resized = applyRowEdit(applyRowEdit(copy, { height: 34 }, rateFor), { heightSoot: 6 }, rateFor)
    expect(resized.sqftRate).toBe(288)
    expect(resized.amount).toBe(Math.round(((79.5 * 34.75) / 144) * 288))
    expect(resized.amount).toBe(5525)
  })

  test('picking the brand puts every row on its quotation rate', () => {
    const rows = [
      door({ sqftRate: 299.34, amount: 6156 }),
      applyRowEdit(door({ type: 'DDSM 1119 FL', length: 80, lengthSoot: 0, height: 40, heightSoot: 3 }), { amount: 6804 }, rowRate(rates, '')),
      blank(),
    ]
    const priced = repriceForBrand(rows, rates, '', 'DDoor Sunmica')
    expect(priced.slice(0, 2).map((r) => r.sqftRate)).toEqual([288, 288])
    expect(priced[0].amount).toBe(5923)
    expect(priced[1].amountManual).toBe(false)
    expect(priced[2]).toBe(rows[2])
  })
})

describe('a line takes the thickness and rate of the first', () => {
  const rates: Rates = { list: (type, th) => priceListRate([...quotation, { id: 'g', category: 'readymade-door', name: 'Grace', rate: 125, guaranteeYears: 7, thicknessMm: 19 }], type, th), saved: () => '' }
  const empty = (id: string): SizeRow => ({ id, thickness: '', type: '', length: '', lengthSoot: '', height: '', heightSoot: '', qty: '', sqftRate: '', amount: '' })
  const type = (rows: SizeRow[], id: string, ...patches: Partial<SizeRow>[]) => patches.reduce((r, p) => editSizeRows(r, id, p, rates, 'grace'), rows)
  const first = type([empty('1'), empty('2'), empty('3')], '1', { thickness: '19MM' }, { type: 'Grace' }, { length: 6 }, { height: 4 }, { qty: 8 }, { sqftRate: 118 })

  test('a size typed in the next line brings 19MM and the rate given, not the quotation rate', () => {
    expect(first[0].amount).toBe(22656)
    const [, two] = type(first, '2', { length: 6 }, { height: 3 }, { qty: 2 })
    expect([two.thickness, two.sqftRate, two.amount]).toEqual(['19MM', 118, 4248])
    const named = type(first, '2', { type: 'G' }, { type: 'Grace' }, { length: 6 }, { height: 3 })
    expect([named[1].thickness, named[1].sqftRate]).toEqual(['19MM', 118])
  })
  test('another thickness does not take it', () => {
    expect(type(first, '2', { length: 6 }, { thickness: '12MM' })[1].sqftRate).toBe('')
  })
  test('the rate given after the sizes reaches the lines of that thickness, not a rate of their own', () => {
    let rows = type([empty('1'), empty('2'), empty('3')], '1', { thickness: '19MM' }, { length: 6 }, { height: 4 })
    rows = type(rows, '2', { length: 6 }, { height: 3 })
    rows = type(rows, '3', { length: 6 }, { height: 2 }, { sqftRate: 90 })
    rows = type(rows, '1', { sqftRate: '' }, { sqftRate: 1 }, { sqftRate: 11 }, { sqftRate: 118 })
    expect(rows.map((r) => r.sqftRate)).toEqual([118, 118, 90])
    expect(rows[1].amount).toBe(2124)
    expect(type(rows, '2', { sqftRate: 100 }).map((r) => r.sqftRate)).toEqual([118, 100, 90])
  })
  test('a line emptied again is blank, and a copy keeps the rate given', () => {
    expect(type(first, '2', { length: 6 }, { length: '' })[1]).toMatchObject({ thickness: '', sqftRate: '', amount: '' })
    expect(duplicateLastRow(first, copyRate(first, rates, 'grace'), () => 'x', () => empty('y'))[1]).toMatchObject({ sqftRate: 118, amount: 22656 })
  })
  test('lines named after the brand follow it, a design number of their own stays', () => {
    const rows = [{ ...empty('1'), type: 'GRACE' }, { ...empty('2'), type: '9165 CU' }, empty('3')]
    expect(followBrand(rows, 'grace').map((r) => r.type)).toEqual(['', '9165 CU', ''])
  })
})
