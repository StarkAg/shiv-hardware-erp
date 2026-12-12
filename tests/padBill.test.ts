import { describe, expect, it } from 'vitest'
import {
  advanceFigure, customerLine, dropFirstSheets, fingerprint, mergeSheets, needsSending, normalisePad, numberedLines, padDate,
  toShared, type PadBill, type SharedSheet,
} from '../src/features/pad/pad'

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

describe('the shared Advance history', () => {
  const local = (id: string, customer: string, updatedAt: number, syncedAt: number): PadBill =>
    ({ ...normalisePad({ id, customer, date: '2026-12-12' }), updatedAt, syncedAt })
  const shared = (sheetId: string, customer: string, updatedAt: number): SharedSheet =>
    ({ ...toShared(normalisePad({ id: sheetId, customer, date: '2026-12-12' })), updatedAt })
  const names = (bills: PadBill[]) => bills.map((b) => b.customer)

  it('takes in sheets saved on other devices, in the shared order', () => {
    const merged = mergeSheets([local('a', 'Mine', 5, 5)], [shared('b', 'From the phone', 3), shared('a', 'Mine', 5)])
    expect(names(merged)).toEqual(['From the phone', 'Mine'])
    expect(merged.every((b) => !needsSending(b))).toBe(true)
  })

  it('keeps a change made here that is newer than the shared copy', () => {
    const merged = mergeSheets([local('a', 'Typed just now', 9, 5)], [shared('a', 'Old name', 5)])
    expect(names(merged)).toEqual(['Typed just now'])
    expect(needsSending(merged[0])).toBe(true)
  })

  it('takes the shared copy when another device changed it later', () => {
    const merged = mergeSheets([local('a', 'Old name', 5, 5)], [shared('a', 'Fixed on the PC', 8)])
    expect(names(merged)).toEqual(['Fixed on the PC'])
    expect(merged[0].syncedAt).toBe(8)
  })

  it('keeps a sheet typed offline, and drops one deleted on another device', () => {
    const merged = mergeSheets(
      [local('offline', 'Typed offline', 4, 0), local('gone', 'Deleted on the phone', 3, 3)],
      [shared('kept', 'Still shared', 2)],
    )
    expect(names(merged)).toEqual(['Still shared', 'Typed offline'])
  })

  it('leaves out a sheet deleted here until the history has been told', () => {
    const merged = mergeSheets([], [shared('a', 'Deleting', 2), shared('b', 'Kept', 3)], new Set(['a']))
    expect(names(merged)).toEqual(['Kept'])
  })

  it('sends a sheet once something is typed on it, never a blank one', () => {
    expect(needsSending(local('x', '', 9, 0))).toBe(false)
    expect(needsSending(local('x', 'Harsh', 9, 0))).toBe(true)
    expect(needsSending(local('x', 'Harsh', 9, 9))).toBe(false)
  })

  it('counts a sheet saved before the shared history as never sent', () => {
    const old = normalisePad({ id: 'h', customer: 'Saved before', date: '2026-12-12' })
    expect(old.syncedAt).toBe(0)
    expect(needsSending(old)).toBe(true)
  })
})
