import { describe, expect, it } from 'vitest'
import { advanceFigure, customerLine, FIRST_PADS, normalisePad, numberedLines, padDate, parsePadData } from '../src/features/pad/pad'

describe('the letterhead pad sheet', () => {
  it('dates a sheet the way the shop writes it', () => {
    expect(padDate('2026-12-07')).toBe('7/12/26')
    expect(padDate('2026-11-28')).toBe('28/11/26')
    expect(padDate('')).toBe('')
  })

  it('numbers the order lines, keeping a number already written', () => {
    expect(numberedLines('DDSM 9156 CU   1 pc\n\nAlum. Door   1 pc\n')).toEqual(['1. DDSM 9156 CU   1 pc', '2. Alum. Door   1 pc'])
    expect(numberedLines('3. Slider')).toEqual(['3. Slider'])
  })

  it('writes the advance with /- and nothing when none was taken', () => {
    expect(advanceFigure('2000')).toBe('2000/-')
    expect(advanceFigure('₹2,000/-')).toBe('2000/-')
    expect(advanceFigure(' ')).toBe('')
  })

  it('puts the place after the name on the M/s. line', () => {
    expect(customerLine({ customer: 'Sandeep Bediya Ji', place: 'Sidhwar' })).toBe('Sandeep Bediya Ji, Sidhwar')
    expect(customerLine({ customer: 'Pinku Kumar Jee', place: '' })).toBe('Pinku Kumar Jee')
  })

  it('fills in what a saved sheet left out', () => {
    const bill = normalisePad({ date: '2026-12-09', customer: 'Gannu Raj Ji', lines: ['a', 'b'] as unknown as string })
    expect(bill.date).toBe('2026-12-09')
    expect(bill.lines).toBe('a\nb')
    expect(bill.phone).toBe('')
    expect(bill.id).not.toBe('')
  })

  it('takes pasted data as one sheet, a list, or { bills }, with new ids', () => {
    const one = parsePadData('Here: {"customer":"A","advance":500,"id":"x"} done')
    expect(one).toHaveLength(1)
    expect(one[0].advance).toBe('500')
    expect(one[0].id).not.toBe('x')
    expect(parsePadData('[{"customer":"A"},{"customer":"B"}]')).toHaveLength(2)
    expect(parsePadData('{"bills":[{"customer":"A"}]}')).toHaveLength(1)
    expect(() => parsePadData('no data')).toThrow()
  })

  it('starts with the five sheets written by hand, oldest first', () => {
    expect(FIRST_PADS.map((b) => [padDate(b.date), b.customer, b.advance])).toEqual([
      ['28/11/26', 'Pankaj Thakur Jee', '1000'],
      ['6/12/26', 'Md. Afzal Jee', '2000'],
      ['7/12/26', 'Sandeep Bediya Ji', '2000'],
      ['9/12/26', 'Gannu Raj Ji', '500'],
      ['10/12/26', 'Pinku Kumar Jee', '500'],
    ])
  })
})
