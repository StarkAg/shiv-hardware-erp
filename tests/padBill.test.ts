import { describe, expect, it } from 'vitest'
import { advanceFigure, customerLine, dropFirstSheets, fingerprint, normalisePad, numberedLines, padDate, parsePadData } from '../src/features/pad/pad'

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

  // The ready-made sheets are known only by fingerprint, so no customer's mobile is
  // written here; the match against the real five was checked once by hand.
  it('keeps every sheet made at the counter', () => {
    const sheet = (date: string, phone: string, customer: string) => normalisePad({ date, phone, customer })
    const kept = dropFirstSheets([
      sheet('2026-12-12', '9000000000', 'made at the counter'),
      sheet('2026-12-13', '', 'no mobile yet'),
    ])
    expect(kept.map((b) => b.customer)).toEqual(['made at the counter', 'no mobile yet'])
  })

  it('fingerprints text the same way every time', () => {
    expect(fingerprint('abc')).toBe('7aigaz')
    expect(fingerprint('2026-12-12|9000000000')).toBe('1ess5io')
    expect(fingerprint('a')).not.toBe(fingerprint('b'))
  })
})
