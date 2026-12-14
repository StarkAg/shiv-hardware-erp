import { describe, expect, it } from 'vitest'
import { defaultCosting, sheetOfSet, swapFirstSheet } from '../src/lib/aluCosting'

// "Make C7 C1" on the Price Set row: the chosen set swaps places with C1, and
// each set's aluminium sheet rates go with it.
describe('swapFirstSheet', () => {
  it('moves the chosen set\'s sheet to C1 and the old C1 sheet to the chosen set', () => {
    const base = defaultCosting()
    const c1Sheet = base.sheet
    const c7Sheet = { ...base.sheet, marker: 'c7' } as typeof base.sheet
    const before = { ...base, sheetBySet: { c7: c7Sheet, c3: base.sheet } }

    const after = swapFirstSheet(before, 'c7', 'c1')
    // After the swap c7 is the first set.
    expect(sheetOfSet(after, 'c7', 'c7')).toBe(c7Sheet)
    expect(sheetOfSet(after, 'c1', 'c7')).toBe(c1Sheet)
    expect(after.sheetBySet.c3).toBe(base.sheet)
    expect('c7' in after.sheetBySet).toBe(false)
  })

  it('a set with no sheet of its own keeps showing the same rates', () => {
    const base = { ...defaultCosting(), sheetBySet: {} }
    const after = swapFirstSheet(base, 'c7', 'c1')
    expect(sheetOfSet(after, 'c7', 'c7')).toBe(base.sheet)
    expect(sheetOfSet(after, 'c1', 'c7')).toBe(base.sheet)
  })
})
