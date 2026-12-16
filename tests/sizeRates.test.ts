/** Size Rates: a brand, its rate, its size boxes, and what each size comes to. */
import { describe, expect, test } from 'vitest'
import { applySizeSteps, buildBrandRows } from '../src/lib/pricing'
import { autoCost, buildCompare, buildSizeRates, findInPriceList, lastRatesFor, maxSizes, MAX_SIZES, priceList, sizeLabel, sizeSheet, sizesTotal, thicknessChoices, thicknessOf } from '../src/lib/sizeRates'
import type { Brand, BrandSet, Dimension, Quotation } from '../src/lib/types'

const brand = (category: Brand['category'], name: string, rate: number, guaranteeYears: Brand['guaranteeYears'] = 0): Brand => ({ id: `${category}-${name}`, category, name, rate, guaranteeYears })
const sets: BrandSet[] = [{
  id: 'c1',
  name: 'C1',
  brands: [brand('readymade-door', 'DDoor Sunmica', 288, 7), brand('flush-door', 'Signature', 172), brand('block-board-19', 'Signature', 118)],
}]
const list = priceList(sets)
const noRate = { rate: 0, unit: 'ft' as const }
const dim = (inches: number, soot = 0): Dimension => ({ inches, soot })
const row = (h: Dimension | number, w: Dimension | number, cost = '') => ({
  height: typeof h === 'number' ? dim(h) : h,
  width: typeof w === 'number' ? dim(w) : w,
  cost,
})

const quoted = (id: string, date: string, name: string, cost: number) => ({
  id, date, category: 'size-rates', sizeRates: { brand: name, rows: [{ size: '6x3', cost }] },
}) as unknown as Quotation

describe('the price list in the brand box', () => {
  test('tells apart a brand on several products, and says how each is measured', () => {
    expect(findInPriceList(list, 'signature · flush door')).toMatchObject({ rate: 172, unit: 'in', category: 'flush-door', name: 'Signature' })
    expect(findInPriceList(list, 'Signature · Block Board 19mm')).toMatchObject({ rate: 118, unit: 'ft', category: 'block-board-19' })
  })

  test('finds nothing for a brand typed by hand', () => {
    expect(findInPriceList(list, 'Anything')).toBeUndefined()
  })
})

describe('a size in words', () => {
  test('inches and soot, or feet', () => {
    expect(sizeLabel(dim(78, 4), dim(36), 'in')).toBe('78 4/8" X 36"')
    expect(sizeLabel(dim(8), dim(4), 'ft')).toBe("8' X 4'")
  })
})

describe('working out the cost', () => {
  const door = findInPriceList(list, 'DDoor Sunmica · Readymade Door')!
  const flush = findInPriceList(list, 'Signature · Flush Door')!
  const board = findInPriceList(list, 'Signature · Block Board 19mm')!

  test('a door in inches: rate x height x width / 144', () => {
    expect(autoCost(dim(78), dim(36), door)).toBe(5616)
  })

  test('a readymade door bills on its next standard size, as on the rate card', () => {
    expect(autoCost(dim(76), dim(35), door)).toBe(5616)
  })

  test('soot counts on a size with no standard table', () => {
    expect(autoCost(dim(78, 4), dim(32, 2), flush)).toBe(Math.round((172 * 78.5 * 32.25) / 144))
  })

  test('a board in feet: rate x height x width', () => {
    expect(autoCost(dim(8), dim(4), board)).toBe(3776)
  })

  test.each([
    ['Readymade', door, dim(76, 4), dim(35, 2)],
    ['Flush', flush, dim(80, 4), dim(32)],
    ['Board', board, dim(8), dim(4)],
  ])('comes to what the rate card says: %s', (_name, item, height, width) => {
    const [card] = buildBrandRows([brand(item.category, 'x', item.rate)], height, width, 1)
    expect(autoCost(height, width, item)).toBe(card.cost)
  })

  test('a brand typed by hand costs by the rate and unit given', () => {
    expect(autoCost(dim(7), dim(3), { rate: 100, unit: 'ft' })).toBe(2100)
    expect(autoCost(dim(84), dim(36), { rate: 100, unit: 'in' })).toBe(2100)
  })

  test('gives nothing without a rate, or until both sides are in', () => {
    expect(autoCost(dim(7), dim(3), noRate)).toBe(0)
    expect(autoCost(dim(7), dim(0), { rate: 100, unit: 'ft' })).toBe(0)
  })
})

describe('building the quotation', () => {
  test('carries the brand for the sheet, and each size for the boxes', () => {
    const door = findInPriceList(list, 'DDoor Sunmica · Readymade Door')!
    const { rate, unit, category, name, guaranteeYears } = door
    expect(buildSizeRates(door.label, [row(dim(78, 4), 36)], { rate, unit, category, name, guaranteeYears })).toMatchObject({
      brand: 'DDoor Sunmica · Readymade Door',
      name: 'DDoor Sunmica',
      guaranteeYears: 7,
      rows: [{ size: '78 4/8" X 36"', height: dim(78, 4), width: dim(36) }],
    })
  })

  test('takes any words for a brand, and prints them as its name', () => {
    expect(buildSizeRates('  Anything At All ', [row(7, 3, '2500')], noRate)).toMatchObject({ brand: 'Anything At All', name: 'Anything At All' })
  })

  test('works out a blank cost, and keeps one typed over it', () => {
    const { rows } = buildSizeRates('A', [row(7, 3), row(8, 3, '9,999')], { rate: 100, unit: 'ft' })
    expect(rows.map((r) => r.cost)).toEqual([2100, 9999])
  })

  test('reads a cost written with commas or paise', () => {
    const { rows } = buildSizeRates('A', [row(1, 1, '1,250'), row(2, 2, '99.50')], noRate)
    expect(rows.map((r) => r.cost)).toEqual([1250, 99.5])
  })

  test('leaves out a row missing a side or a cost, and keeps the order', () => {
    const { rows } = buildSizeRates('A', [row(8, 4, '900'), row(0, 4, '100'), row(7, 0, '100'), row(7, 4), row(6, 4, 'soon'), row(6, 3, '500')], noRate)
    expect(rows.map((r) => r.size)).toEqual(["8' X 4'", "6' X 3'"])
  })
})

describe('a brand quoted before', () => {
  test('gives its newest quotation, whatever the case it is typed in', () => {
    const all = [quoted('a', '2026-11-01', 'Century', 100), quoted('b', '2026-11-03', 'century', 200), quoted('c', '2026-11-04', 'Other', 300)]
    expect(lastRatesFor(all, ' CENTURY ')?.rows[0].cost).toBe(200)
  })

  test('does not start a quotation from itself', () => {
    const all = [quoted('a', '2026-11-01', 'Century', 100), quoted('b', '2026-11-03', 'Century', 200)]
    expect(lastRatesFor(all, 'Century', 'b')?.rows[0].cost).toBe(100)
  })

  test('gives nothing for a new brand or an empty box', () => {
    const all = [quoted('a', '2026-11-01', 'Century', 100)]
    expect(lastRatesFor(all, 'New')).toBeNull()
    expect(lastRatesFor(all, '  ')).toBeNull()
  })
})

describe('brands compared on the same sizes', () => {
  const door = findInPriceList(list, 'DDoor Sunmica · Readymade Door')!
  const { unit, category, name, guaranteeYears } = door
  // The owner's DDoor 3D Lamination quote of 16 Dec 2026, at 220.
  const sizes = [row(dim(84, 6), dim(36, 7)), row(dim(85, 4), dim(26, 2)), row(dim(83, 4), dim(38, 4)), row(dim(83, 4), dim(38, 3)),
    row(dim(84, 4), dim(33, 6)), row(dim(84, 4), dim(38, 2)), row(87, dim(37, 6)), row(87, dim(37, 6)), row(dim(85, 6), dim(35, 2)), row(dim(82, 5), dim(27, 2))]
  const sheet = buildSizeRates('DDoor 3D Lamination', sizes, { rate: 220, unit, category, name, guaranteeYears })

  test('the first brand comes to the owner\'s figures and total, on the sizes of the day (heights up to 84)', () => {
    applySizeSteps([{ id: 'c1', name: 'C1', brands: [], sizeSteps: { 'readymade-door': {
      heights: [72, 75, 78, 81, 84],
      widths: [24, 26, 28, 30, 32, 34, 36, 38, 40, 42, 44, 46, 48],
    } } }])
    try {
      const then = buildSizeRates('DDoor 3D Lamination', sizes, { rate: 220, unit, category, name, guaranteeYears })
      expect(then.rows.map((r) => r.cost)).toEqual([4877, 3593, 5133, 5133, 4363, 5133, 4877, 4877, 4620, 3593])
      expect(sizesTotal(then.rows.map((r) => r.cost))).toBe(46199)
    } finally {
      applySizeSteps([])
    }
  })

  test('with 87 and 90 heights (16 Dec 2026), a door over 84 bills at 87', () => {
    expect(sheet.rows.map((r) => r.cost)).toEqual([5051, 3722, 5133, 5133, 4519, 5317, 5051, 5051, 4785, 3593])
    expect(sizesTotal(sheet.rows.map((r) => r.cost))).toBe(47355)
  })

  test('a brand from the price list is priced on the same sizes by its own product', () => {
    const [other] = buildCompare([{ brand: 'DDoor Sunmica · Readymade Door', rate: '288' }], list, sheet)
    expect(other).toMatchObject({ name: 'DDoor Sunmica', rate: 288, category: 'readymade-door', guaranteeYears: 7 })
    expect(other.costs).toEqual(sheet.rows.map((r) => autoCost(r.height!, r.width!, { rate: 288, unit, category })))
  })

  test('a brand typed by hand takes the first brand\'s unit; one with no rate stays, blank', () => {
    const [typed, blank] = buildCompare([{ brand: ' Greenply ', rate: '250' }, { brand: 'Later', rate: '' }], list, sheet)
    expect(typed).toMatchObject({ brand: 'Greenply', name: 'Greenply', rate: 250 })
    expect(typed.costs[0]).toBe(autoCost(dim(84, 6), dim(36, 7), { rate: 250, unit: 'in' }))
    expect(blank.costs.every((c) => c === 0)).toBe(true)
  })

  test('an empty brand box is left out', () => {
    expect(buildCompare([{ brand: '  ', rate: '100' }], list, sheet)).toEqual([])
  })
})

describe('the sheet', () => {
  test('one brand gets the same brand-column sheet, with no yellow band', () => {
    expect(sizeSheet(1, 3)).toMatchObject({ columns: true, rule: 100, total: true })
    expect(sizeSheet(1, 22).columns).toBe(true)
    expect(sizeSheet(1, 22).end).toBeLessThanOrEqual(288)
  })

  test('a one-brand sheet longer than that keeps the old band, so its 26 sizes still fit', () => {
    expect(sizeSheet(1, 23)).toMatchObject({ columns: false, rule: 107, head: 113.5, first: 120.36 })
    expect(sizeSheet(1, MAX_SIZES).end).toBeLessThanOrEqual(288)
    expect(maxSizes(1)).toBe(MAX_SIZES)
  })

  test('a full one-brand sheet has no room for the total', () => {
    expect(sizeSheet(1, MAX_SIZES).total).toBe(false)
  })

  test('brands compared have no yellow band: rate and guarantee head each column, and the sizes still fit with their total', () => {
    const three = sizeSheet(3, 1)
    expect(three).toMatchObject({ rule: 100, thickTop: 113.5 })
    // Thickness, Rate, Guarantee a size row apart; the sizes start under the heading.
    expect(three.rateTop - three.thickTop).toBeCloseTo(6.39)
    expect(three.yearsTop - three.rateTop).toBeCloseTo(6.39)
    expect(three.first).toBeGreaterThan(three.head)
    expect(sizeSheet(2, 1).first).toBe(sizeSheet(3, 1).first)
    for (const brands of [2, 3]) {
      const most = maxSizes(brands)
      expect(sizeSheet(brands, most).total).toBe(true)
      expect(sizeSheet(brands, most + 1).fits).toBe(false)
    }
  })
})

describe('thickness per row', () => {
  const boards: BrandSet[] = [{
    id: 'c1',
    name: 'C1',
    brands: [
      brand('plywood-6', 'Signature', 81), brand('block-board-12', 'Signature', 88, 7), brand('block-board-19', 'Signature', 118, 7),
      brand('flush-door', 'Signature', 172), brand('block-board-12', 'Century', 95), brand('block-board-19', 'Century', 125),
      brand('readymade-door', 'DDoor Sunmica', 288, 7),
    ],
  }]
  const boardList = priceList(boards)
  const sig12 = findInPriceList(boardList, 'Signature · Block Board 12mm')!

  test('a board brand offers its thicknesses measured the same way, thinnest first; a door none', () => {
    expect(thicknessChoices(boardList, 'Signature', 'ft', 'block-board-12').map((c) => thicknessOf(c.category))).toEqual([6, 12, 19])
    expect(thicknessChoices(boardList, 'DDoor Sunmica', 'in', 'readymade-door')).toEqual([])
    expect(thicknessChoices(boardList, 'Signature', 'in', 'flush-door')).toEqual([])
  })

  test('a row at another thickness is priced at that product\'s rate, and says so', () => {
    const pricing = { rate: 88, unit: 'ft' as const, category: sig12.category, name: 'Signature' }
    const sheet = buildSizeRates('Signature', [row(8, 4), { ...row(8, 4), category: 'block-board-19', rate: 118 }], pricing)
    expect(sheet.rows.map((r) => r.cost)).toEqual([88 * 32, 118 * 32])
    expect(sheet.rows[0].category).toBeUndefined()
    expect(sheet.rows[1]).toMatchObject({ category: 'block-board-19', rate: 118 })
  })

  test('a compared brand follows the row to its own product at that thickness', () => {
    const pricing = { rate: 88, unit: 'ft' as const, category: sig12.category, name: 'Signature' }
    const sheet = buildSizeRates('Signature', [row(8, 4), { ...row(8, 4), category: 'block-board-19', rate: 118 }], pricing)
    const [century] = buildCompare([{ brand: 'Century · Block Board 12mm', rate: '95' }], boardList, sheet)
    expect(century.costs).toEqual([95 * 32, 125 * 32])
    expect(century.rates).toEqual([95, 125])
  })
})
