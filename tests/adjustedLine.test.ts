/// <reference types="vite/client" />
/**
 * A bill's knock-off ("52,098 - 98 = 52,000") as its own Adjusted line on
 * every ledger, the books' balance unchanged (docs/adjusted-line.md).
 */
import { convexTest } from './trustedConvex'
import { describe, expect, it } from 'vitest'
import schema from '../convex/schema'
import { api } from '../convex/_generated/api'
import { knockOffOf } from '../convex/lib/knockOff'
import { entryParts, shownTotals, statementLines, withDiscountLines } from '../src/features/ledger/lib/format'

const modules = import.meta.glob('../convex/**/*.ts')

describe('knockOffOf', () => {
  const bill = (items: object[], over: object = {}) => ({ kind: 'sale', total: 0, items, ...over })
  it('reads the worked-out discount', () => {
    expect(knockOffOf(bill([{ amount: 52098 }, { auto: 'discount', description: 'Discount', amount: -98 }]))).toBe(98)
  })
  it('reads a round-down, worked out or by hand', () => {
    expect(knockOffOf(bill([{ amount: 1459 }, { auto: 'round', isRoundup: true, amount: -59 }]))).toBe(59)
    expect(knockOffOf(bill([{ amount: 1459 }, { description: 'Roundup', isRoundup: true, amount: -59 }]))).toBe(59)
    expect(knockOffOf(bill([{ amount: 1459 }, { description: 'Discount', amount: -59 }]))).toBe(59)
  })
  it('adds a discount and a round-down together', () => {
    expect(knockOffOf(bill([{ amount: 1000 }, { auto: 'discount', amount: -50 }, { auto: 'round', isRoundup: true, amount: -0.5 }]))).toBe(50.5)
  })
  it('leaves out a round-up, Less B/f and any other negative line', () => {
    expect(knockOffOf(bill([{ amount: 1000 }, { auto: 'round', isRoundup: true, amount: 0.4 }]))).toBe(0)
    expect(knockOffOf(bill([{ description: 'Bill', amount: 9255 }, { auto: 'bf', description: 'Less B/f', amount: -370 }]))).toBe(0)
    expect(knockOffOf(bill([{ amount: 1000 }, { description: 'Fare', amount: -100 }]))).toBe(0)
  })
  it('leaves out money slips, quotations and deleted bills', () => {
    const items = [{ amount: 1000 }, { auto: 'discount', amount: -50 }]
    expect(knockOffOf(bill(items, { kind: 'receipt' }))).toBe(0)
    expect(knockOffOf(bill(items, { moneyAmount: 1000 }))).toBe(0)
    expect(knockOffOf(bill(items, { kind: 'quotation' }))).toBe(0)
    expect(knockOffOf(bill(items, { deleted: true }))).toBe(0)
  })
})

describe('the Adjusted line', () => {
  // A sale of 52,000 net (52,098 less 98) paid 52,000 on the spot.
  const data = {
    opening: 0, openingSide: 'Dr',
    totals: { debit: 52000, credit: 52000 },
    rows: [
      { voucherId: 'v1', date: 1, vchType: 'Sale', vchLabel: 'SAL-0001', refNo: 'BILL-1461', contra: ['Sales'], side: 'Dr', amount: 52000, knockOff: 98, balance: 52000, balanceSide: 'Dr', attachmentUrls: [] },
      { voucherId: 'v1', date: 1, vchType: 'Sale', vchLabel: 'SAL-0001', refNo: 'BILL-1461', contra: ['Cash'], side: 'Cr', amount: 52000, knockOff: 0, balance: 0, balanceSide: 'Dr', attachmentUrls: [] },
    ],
  }

  it('splits the bill into its gross figure and the knock-off on the other side', () => {
    expect(entryParts(data.rows[0]).map((p) => [p.part, p.side, p.amount])).toEqual([
      ['main', 'Dr', 52098],
      ['adjusted', 'Cr', 98],
    ])
  })

  it('prints as the slip reads, ending on the books balance', () => {
    expect(statementLines(data).map((l) => [l.no, l.details, l.side, l.amount, l.balance])).toEqual([
      ['SAL-0001', 'Sale', 'Dr', 52098, 52098],
      ['', 'Adjusted - 52,098.00 less 98.00', 'Cr', 98, 52000],
      ['SAL-0001', 'Receipt - Cash', 'Cr', 52000, 0],
    ])
  })

  it('shows on screen with the running balance after each line', () => {
    const shown = withDiscountLines(data.rows).map(({ r }) => [r.vchType, r.side, r.amount, r.balance, Boolean(r.discountLine)])
    expect(shown).toEqual([
      ['Sale', 'Dr', 52098, 52098, false],
      ['Adjusted', 'Cr', 98, 52000, true],
      ['Sale', 'Cr', 52000, 0, false],
    ])
  })

  it('adds the knock-off to both totals, so the columns still add up', () => {
    expect(shownTotals(data)).toMatchObject({ debit: 52098, credit: 52098 })
  })
})

describe('the ledger report', () => {
  it('sends the knock-off with the bill line only, balance unchanged', async () => {
    const t = convexTest(schema, modules)
    await t.run(async (ctx) => {
      await ctx.db.insert('groups', { name: 'Sundry Debtors', nature: 'asset', normalSide: 'Dr', sort: 0 })
      const income = await ctx.db.insert('groups', { name: 'Sales Accounts', nature: 'income', normalSide: 'Cr', sort: 1 })
      const cash = await ctx.db.insert('groups', { name: 'Cash-in-Hand', nature: 'asset', normalSide: 'Dr', sort: 2 })
      const ledger = { openingBalance: 0, openingSide: 'Dr' as const, openingAsOf: 1, active: true, createdAt: 1, updatedAt: 1 }
      await ctx.db.insert('ledgers', { ...ledger, name: 'Sales', groupId: income, openingSide: 'Cr' as const })
      await ctx.db.insert('ledgers', { ...ledger, name: 'Cash', groupId: cash })
      await ctx.db.insert('voucherTypes', { name: 'Sale', abbr: 'SAL', sort: 0 })
      await ctx.db.insert('voucherTypes', { name: 'Receipt', abbr: 'RCT', sort: 1 })
    })
    const res = await t.mutation(api.billLedger.postBill, {
      bill: {
        id: 'bill-k', number: '', kind: 'sale', date: '2026-12-12', customerName: 'Pappu Bhaiya Jee',
        items: [
          { id: 'i1', description: 'Bill', qty: 1, amountOnly: true, amount: 52098 },
          { id: 'auto-discount', description: 'Discount', qty: 0, unit: '', amountOnly: true, auto: 'discount', amount: -98 },
        ],
        offValue: 98, total: 52000, paid: true, paidAmount: 52000, paymentMode: 'cash',
      },
    })
    const report = await t.query(api.reports.ledger, { ledgerId: res.ledgerId } as never)
    expect(report!.rows.map((r: { side: string; amount: number; knockOff: number }) => [r.side, r.amount, r.knockOff])).toEqual([
      ['Dr', 52000, 98],
      ['Cr', 52000, 0],
    ])
    expect(report!.closing).toBe(0)
    const lines = statementLines(report)
    expect(lines.map((l: { amount: number }) => l.amount)).toEqual([52098, 98, 52000])
    expect(lines.at(-1)!.balance).toBe(0)
  })
})
