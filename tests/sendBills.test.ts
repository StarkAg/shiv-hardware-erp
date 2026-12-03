import { describe, expect, test } from 'vitest'
import { billsToSend, mobileOf } from '../src/features/ledger/lib/sendBills'

const photo = (id: string, kind = 'bill') => ({ storageId: id, kind, url: `https://x/${id}`, contentType: 'image/jpeg' })
const row = (id: string, date: number, vchType: string, attachmentUrls: unknown[] = [], more = {}) =>
  ({ voucherId: id, date, vchType, vchLabel: id, attachmentUrls, ...more })

describe('the bills sent to a number', () => {
  test('oldest first, unpriced ones on their dates, receipts left out', () => {
    const data = {
      rows: [row('s1', 1, 'Sale', [photo('a'), photo('slip', 'receipt')]), row('r1', 2, 'Receipt', [photo('r')]), row('s3', 5, 'Sale', [photo('c')])],
      pending: [{ _id: 's2', date: 3, vchType: 'Sale', vchLabel: 's2', attachmentUrls: [photo('b')] }],
      received: [row('g', 4, 'Goods Received', [photo('g')])],
    }
    const got = billsToSend(data)
    expect(got.map((e: any) => [e.label, e.shots.map((s: any) => s.storageId)])).toEqual([['s1', ['a']], ['s2', ['b']], ['s3', ['c']]])
    const all = billsToSend(data, { receipts: true })
    expect(all.flatMap((e: any) => e.shots.map((s: any) => s.storageId))).toEqual(['a', 'slip', 'r', 'b', 'c'])
  })
  test('a sale paid on the spot, and a photo on two vouchers, go once', () => {
    const data = { rows: [row('s1', 1, 'Sale', [photo('a')], { side: 'Dr' }), row('s1', 1, 'Sale', [photo('a')], { side: 'Cr' }), row('s2', 2, 'Sale', [photo('a')])] }
    expect(billsToSend(data).map((e: any) => e.id)).toEqual(['s1'])
  })
  test('only photos: a computer-made bill and a PDF are left out', () => {
    const data = { rows: [row('s1', 1, 'Sale', [], { refNo: 'BILL-546' }), row('s2', 2, 'Sale', [{ ...photo('p'), contentType: 'application/pdf' }]), row('s3', 3, 'Sale', [photo('a')])] }
    expect(billsToSend(data).map((e: any) => e.id)).toEqual(['s3'])
  })
  test('the number as it may be typed', () => {
    for (const typed of ['79790 70317', '+91 79790-70317', '079790 70317']) expect(mobileOf(typed)).toBe('7979070317')
    for (const typed of ['', '12345', '1234567890', '797907031']) expect(mobileOf(typed)).toBe('')
  })
})
