/** Readymade doors bill on the next standard size, edited on the Rates screen. */
import { afterEach, describe, expect, test } from 'vitest'
import { applySizeSteps, areaSqft, billSizeInches, cleanSteps, lineAmount, sizeStepsOf } from '../src/lib/pricing'
import type { BrandSet, Dimension } from '../src/lib/types'

const dim = (inches: number, soot = 0): Dimension => ({ inches, soot })
const set = (id: string, sizeSteps?: BrandSet['sizeSteps']): BrandSet => ({ id, name: id, brands: [], sizeSteps })

afterEach(() => applySizeSteps([]))

describe('door billing sizes', () => {
  test('defaults: heights to 90 in 3s, widths to 80 in 2s', () => {
    applySizeSteps([])
    expect(billSizeInches('readymade-door', 84.75, 36.875)).toEqual({ heightIn: 87, widthIn: 38 })
    expect(billSizeInches('readymade-door', 76, 35)).toEqual({ heightIn: 78, widthIn: 36 })
    expect(billSizeInches('readymade-door', 88, 49)).toEqual({ heightIn: 90, widthIn: 50 })
    // Over the biggest: billed at the biggest.
    expect(billSizeInches('readymade-door', 89, 59)).toEqual({ heightIn: 90, widthIn: 60 })
    expect(billSizeInches('readymade-door', 90, 79.5)).toEqual({ heightIn: 90, widthIn: 80 })
    expect(billSizeInches('readymade-door', 95, 85)).toEqual({ heightIn: 90, widthIn: 80 })
  })

  test('cost uses the billed size, rounded to the rupee', () => {
    applySizeSteps([])
    // 87 x 38 / 144 = 22.958 sqft
    expect(areaSqft(dim(84, 6), dim(36, 7), 'readymade-door')).toBe(22.96)
    expect(lineAmount(170, dim(84, 6), dim(36, 7), 1, 'readymade-door')).toBe(3903)
  })

  test('sizes saved on C1 replace the defaults', () => {
    applySizeSteps([set('c1', { 'readymade-door': { heights: [84, 72, 78], widths: [36, 30] } })])
    expect(billSizeInches('readymade-door', 84.75, 36.875)).toEqual({ heightIn: 84, widthIn: 36 })
    expect(billSizeInches('readymade-door', 73, 31)).toEqual({ heightIn: 78, widthIn: 36 })
  })

  test('C1 first; a later set only fills in when C1 has none', () => {
    const c1 = set('c1', { 'readymade-door': { heights: [80], widths: [30] } })
    const c2 = set('c2', { 'readymade-door': { heights: [90], widths: [40] } })
    expect(sizeStepsOf([c1, c2], 'readymade-door')).toEqual({ heights: [80], widths: [30] })
    expect(sizeStepsOf([set('c1'), c2], 'readymade-door')).toEqual({ heights: [90], widths: [40] })
  })

  test('an empty list bills that side at the exact size', () => {
    applySizeSteps([set('c1', { 'readymade-door': { heights: [], widths: [36, 38] } })])
    expect(billSizeInches('readymade-door', 84.75, 36.875)).toEqual({ heightIn: 84.75, widthIn: 38 })
  })

  test('other categories are not snapped', () => {
    expect(billSizeInches('aluminium-door', 84.75, 36.875)).toEqual({ heightIn: 84.75, widthIn: 36.875 })
  })

  test('cleanSteps sorts, drops repeats and junk', () => {
    expect(cleanSteps([90, 84, 87, 84, 0, -3, Number.NaN])).toEqual([84, 87, 90])
  })
})
