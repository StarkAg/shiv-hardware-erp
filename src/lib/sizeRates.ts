import { formatDimension, isFootSized, lineAmount, seedBrandMeta, toInches } from './pricing'
import { CATEGORY_META, type BrandSet, type CoverageType, type Dimension, type GuaranteeYears, type ProductCategory, type Quotation, type SizeRates, type SizeRatesBrand } from './types'

/**
 * Size Rates: a brand, and what each of its sizes costs (owner's ask, 4 Nov 2026).
 * A brand from the price list brings its rate and how it is measured, feet for a
 * board and inches and soot for a door, and each size's cost is worked out as on
 * the other quotations. The brand can also be any words with a rate typed in,
 * and any cost can be typed over.
 */

/** As many as one printed sheet holds below the header. */
export const MAX_SIZES = 26

export type SizeUnit = 'ft' | 'in'
export interface SizePricing {
  rate: number
  unit: SizeUnit
  category?: ProductCategory
  /** The brand's own name on the sheet, without the product the box adds to it. */
  name?: string
  guaranteeYears?: GuaranteeYears
  coverage?: CoverageType
}
/** `category` and `rate`: the row's own product, when its thickness differs from the brand's. */
export interface SizeInput { height: Dimension; width: Dimension; cost: string; category?: ProductCategory; rate?: number }

/**
 * Thickness per row (owner, 16 Dec 2026): a brand sold in several thicknesses
 * measured the same way (Signature 6 mm ply, 12 and 19 mm board) can price each
 * size at its own thickness, at that product's rate. Doors are 30 mm, no choice.
 */
const CATEGORY_MM: Partial<Record<ProductCategory, number>> = {
  'readymade-door': 30, 'flush-door': 30, 'plywood-6': 6, 'block-board-12': 12, 'block-board-19': 19,
}
const DOORS: ProductCategory[] = ['readymade-door', 'flush-door']
export const thicknessOf = (category?: ProductCategory) => (category ? CATEGORY_MM[category] : undefined)

export type PriceItem = ReturnType<typeof priceList>[number]

/** The thicknesses a brand comes in, measured as this sheet is, thinnest first; none for a door. */
export function thicknessChoices(list: PriceItem[], name: string | undefined, unit: SizeUnit, category?: ProductCategory): PriceItem[] {
  if (!name || (category && DOORS.includes(category))) return []
  const seen = new Set<number>()
  return list
    .filter((item) => sameBrand(item.name, name) && item.unit === unit && !DOORS.includes(item.category) && thicknessOf(item.category) !== undefined)
    .sort((a, b) => (thicknessOf(a.category) ?? 0) - (thicknessOf(b.category) ?? 0))
    .filter((item) => {
      const mm = thicknessOf(item.category)!
      if (seen.has(mm)) return false
      seen.add(mm)
      return true
    })
}

/** How one row is priced: its own product when it has one, else the brand's. */
export const rowPricing = (row: Pick<SizeInput, 'category' | 'rate'>, pricing: SizePricing): SizePricing =>
  row.category && row.category !== pricing.category ? { ...pricing, category: row.category, rate: row.rate ?? pricing.rate } : pricing

const figure = (text: string) => Number(text.replace(/,/g, '').trim()) || 0
const sameBrand = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The price list as the brand box offers it: Signature is on several products, each at its own rate. */
export function priceList(sets: BrandSet[]) {
  return (sets[0]?.brands ?? []).map((brand) => ({
    label: `${brand.name} · ${CATEGORY_META[brand.category].short}`,
    name: brand.name,
    rate: brand.rate,
    category: brand.category,
    guaranteeYears: brand.guaranteeYears,
    coverage: brand.coverage ?? seedBrandMeta(brand.category, brand.name).coverage,
    unit: (isFootSized(brand.category) ? 'ft' : 'in') as SizeUnit,
  }))
}

export const findInPriceList = (list: ReturnType<typeof priceList>, name: string) =>
  list.find((item) => sameBrand(item.label, name))

/** The size in words, for History: 78 4/8" X 36" or 8' X 4'. */
export const sizeLabel = (height: Dimension, width: Dimension, unit: SizeUnit) =>
  `${formatDimension(height, unit)} X ${formatDimension(width, unit)}`

/** What a size comes to at this rate, by the same sum as the other quotations; 0 until it can be worked out. */
export function autoCost(height: Dimension, width: Dimension, { rate, unit, category }: Pick<SizePricing, 'rate' | 'unit' | 'category'>) {
  if (!(rate > 0) || !(toInches(height) > 0) || !(toInches(width) > 0)) return 0
  if (unit === 'ft') return Math.round(rate * height.inches * width.inches)
  return lineAmount(rate, height, width, 1, isFootSized(category) ? undefined : category)
}

/** What goes on the quotation: rows with both sides of a size and a cost, typed or worked out. */
export function buildSizeRates(brand: string, rows: SizeInput[], pricing: SizePricing): SizeRates {
  return {
    brand: brand.trim(),
    ...pricing,
    name: pricing.name ?? brand.trim(),
    rows: rows
      .filter((row) => toInches(row.height) > 0 && toInches(row.width) > 0)
      .map((row) => {
        const own = rowPricing(row, pricing)
        return {
          size: sizeLabel(row.height, row.width, pricing.unit),
          cost: figure(row.cost) || autoCost(row.height, row.width, own),
          height: row.height,
          width: row.width,
          ...(own !== pricing ? { category: own.category, rate: own.rate } : {}),
        }
      })
      .filter((row) => row.cost > 0),
  }
}

/**
 * Brands compared with the first, priced on its sizes (owner's ask, 16 Dec 2026).
 * Each takes the first brand's unit: a size typed in inches means nothing in feet.
 * A brand with no rate yet stays on the sheet with its costs blank.
 */
export const MAX_COMPARE = 2
export interface CompareInput { brand: string; rate: string }

/** How a compared brand's costs are worked out: its rate, the first brand's unit. */
export function comparePricing(input: CompareInput, list: ReturnType<typeof priceList>, unit: SizeUnit) {
  const listed = findInPriceList(list, input.brand)
  return { listed, pricing: { rate: figure(input.rate), unit, category: listed && listed.unit === unit ? listed.category : undefined } }
}

/** A compared brand on one row: a row set to another thickness takes this brand's
 *  product at that thickness, when it has one; else the brand as picked. */
export function compareRowPricing(input: CompareInput, list: ReturnType<typeof priceList>, unit: SizeUnit, rowCategory?: ProductCategory): SizePricing {
  const { listed, pricing } = comparePricing(input, list, unit)
  const mm = thicknessOf(rowCategory)
  if (!listed || mm === undefined) return pricing
  const other = thicknessChoices(list, listed.name, unit, listed.category).find((c) => thicknessOf(c.category) === mm)
  return other && other.category !== pricing.category ? { ...pricing, category: other.category, rate: other.rate } : pricing
}

export function buildCompare(inputs: CompareInput[], list: ReturnType<typeof priceList>, sheet: SizeRates): SizeRatesBrand[] {
  const unit = sheet.unit ?? 'ft'
  return inputs
    .filter((input) => input.brand.trim())
    .map((input) => {
      const { listed, pricing } = comparePricing(input, list, unit)
      const priced = sheet.rows.map((row) => compareRowPricing(input, list, unit, row.category))
      const rates = priced.map((p) => p.rate)
      return {
        brand: input.brand.trim(),
        name: listed?.name ?? input.brand.trim(),
        rate: pricing.rate,
        category: pricing.category,
        guaranteeYears: listed?.guaranteeYears,
        coverage: listed?.coverage,
        costs: sheet.rows.map((row, i) => (row.height && row.width ? autoCost(row.height, row.width, priced[i]) : 0)),
        ...(rates.some((r) => r !== pricing.rate) ? { rates } : {}),
      }
    })
}

/** What a brand's sizes come to together. */
export const sizesTotal = (costs: number[]) => costs.reduce((sum, cost) => sum + (Math.round(cost) || 0), 0)

/**
 * Where the sheet's parts sit, in mm from the page's top-left. No yellow band
 * (owner, 16 Dec 2026): each brand's cost column heads with its name, then its
 * rate and guarantee on rows labelled at the left, then the sizes; the columns are
 * parted by upright rules. One brand gets the same, one column. Only a one-brand
 * sheet with more sizes than that leaves room for (an old one, up to 26) keeps
 * the old yellow band, which takes less height. print-server/template.mjs
 * sizeSheet is the same sum; keep the two equal.
 */
// costLeft: where the brands' cost columns start; 100 since the Thickness column (was 84).
export const SHEET = { band: 100, bandRowH: 7, rowH: 6.39, costLeft: 100, right: 176, bottom: 288 }
// Every word on the columns sheet is one size, 15pt, as the sizes are (owner,
// 16 Dec 2026): the head rows (Rate, Guarantee) are a size row's height apart
// under the name, which gets two lines. Thickness is a column of its own, before
// Height, on every row (COLS).
const NAME_H = 13.5
const HEAD_FILL = NAME_H + 2 * SHEET.rowH
const COLUMN_HEAD = HEAD_FILL + 1 + 7.5
/** The columns sheet's left side, mm: thickness, then height (right-aligned), X, width. */
export const COLS = { thick: 29, heightRight: 72, x: 73, width: 79 }

export function sizeSheet(brands: number, rows: number) {
  // `columns`: the brand-columns sheet; false only for a long one-brand sheet.
  const columns = brands > 1 || SHEET.band + COLUMN_HEAD + rows * SHEET.rowH <= SHEET.bottom
  const compare = columns
  const rule = compare ? SHEET.band : SHEET.band + SHEET.bandRowH
  const first = rule + (compare ? COLUMN_HEAD : 13.36)
  const end = first + rows * SHEET.rowH
  const totalTop = end + 1.3
  const fits = totalTop + SHEET.rowH <= SHEET.bottom
  return {
    columns,
    rule,
    head: rule + (compare ? HEAD_FILL + 1 : 6.5),
    // Brand columns' heads: name box (two lines), then Rate, Guarantee.
    nameTop: rule + 1,
    nameH: 12,
    rateTop: rule + NAME_H,
    yearsTop: rule + NAME_H + SHEET.rowH,
    // Yellow behind the brand columns' heads, from costLeft; not behind the
    // Rate / Guarantee labels at the left (owner, 16 Dec 2026).
    headFill: HEAD_FILL,
    first, end, totalTop, fits, total: rows > 1 && fits,
  }
}

/** As many sizes as fit with the total under them; one brand keeps its old 26 (no total on a full sheet). */
export function maxSizes(brands: number) {
  if (brands <= 1) return MAX_SIZES
  let rows = 0
  while (sizeSheet(brands, rows + 1).fits) rows++
  return rows
}

/** This brand's last Size Rates quotation, to start the next one from. */
export function lastRatesFor(quotations: Quotation[], brand: string, exceptId?: string) {
  if (!brand.trim()) return null
  const earlier = quotations
    .filter((q) => q.id !== exceptId && q.sizeRates?.rows.length && sameBrand(q.sizeRates.brand, brand))
    .sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')))
  return earlier[0]?.sizeRates ?? null
}
