import { convexTest } from './trustedConvex'
import { describe, expect, it } from 'vitest'
import schema from '../convex/schema'
import { api, internal } from '../convex/_generated/api'

const modules = import.meta.glob('../convex/**/*.ts')

/**
 * An entry for old bills set aside on the customer's "(Old Bills)" account
 * (convex/oldBills.ts; owner, 11 Dec 2026: a 21,000 receipt dated before the
 * account opened was making the new bills look paid).
 */
describe('setting old bills aside', () => {
  const books = (t: ReturnType<typeof convexTest>) => t.run(async ctx => {
    const dr = await ctx.db.insert('groups', { name: 'Sundry Debtors', nature: 'asset', normalSide: 'Dr', sort: 0 })
    const sales = await ctx.db.insert('groups', { name: 'Sales Accounts', nature: 'income', normalSide: 'Cr', sort: 1 })
    const bank = await ctx.db.insert('groups', { name: 'Bank Accounts', nature: 'asset', normalSide: 'Dr', sort: 2 })
    const led = (name: string, groupId: any, side: 'Dr' | 'Cr' = 'Dr') =>
      ctx.db.insert('ledgers', { name, groupId, openingBalance: 0, openingSide: side, openingAsOf: 1, active: true, createdAt: 1, updatedAt: 1, place: 'Chainpur' })
    await led('Sales', sales, 'Cr'); await led('Bank', bank); await led('Cash', bank)
    const party = await led('Ramesh Kumar Ji', dr)
    await ctx.db.insert('voucherTypes', { name: 'Sale', abbr: 'SAL', sort: 0 })
    await ctx.db.insert('voucherTypes', { name: 'Receipt', abbr: 'RCT', sort: 1 })
    return { party }
  })
  const balance = (t: ReturnType<typeof convexTest>, ledgerId: any) => t.run(async ctx => {
    const lines = await ctx.db.query('voucherEntries').withIndex('by_ledger', q => q.eq('ledgerId', ledgerId)).collect()
    return lines.reduce((s, l) => s + (l.side === 'Dr' ? l.amount : -l.amount), 0)
  })

  it('moves a posted receipt off the account and brings it back', async () => {
    const t = convexTest(schema, modules)
    const { party } = await books(t)
    await t.mutation(internal.cliBooks.post, { kind: 'receipt', party: 'Ramesh Kumar Ji', date: '2025-12-19', amount: 21000, mode: 'online', confirm: true })
    const vouchers = await t.run(ctx => ctx.db.query('vouchers').collect())
    const receipt = vouchers.find(x => x.amount === 21000)!
    expect(await balance(t, party)).toBe(-21000)

    const out = await t.mutation(api.oldBills.setAside, { id: receipt._id })
    expect(out.name).toBe('Ramesh Kumar Ji (Old Bills)')
    expect(await balance(t, party)).toBe(0)
    expect(await balance(t, out.ledgerId)).toBe(-21000)
    const side = await t.run(ctx => ctx.db.get(out.ledgerId))
    expect(side).toMatchObject({ place: 'Chainpur', openingBalance: 0 })
    expect((await t.run(ctx => ctx.db.query('vouchers').collect())).filter(x => x.amount === 21000)).toHaveLength(1)
    await expect(t.mutation(api.oldBills.setAside, { id: receipt._id })).rejects.toThrow(/already with the old bills/)

    // A second one goes to the same side account.
    await t.mutation(internal.cliBooks.post, { kind: 'receipt', party: 'Ramesh Kumar Ji', date: '2025-12-20', amount: 500, mode: 'cash', confirm: true })
    const second = (await t.run(ctx => ctx.db.query('vouchers').collect())).find(x => x.amount === 500)!
    expect((await t.mutation(api.oldBills.setAside, { id: second._id })).ledgerId).toBe(out.ledgerId)
    expect(await balance(t, out.ledgerId)).toBe(-21500)

    const back = await t.mutation(api.oldBills.bringBack, { id: receipt._id })
    expect(back.ledgerId).toBe(party)
    expect(await balance(t, party)).toBe(-21000)
    expect(await balance(t, out.ledgerId)).toBe(-500)
    await expect(t.mutation(api.oldBills.bringBack, { id: receipt._id })).rejects.toThrow(/not with the old bills/)
  })

  it('moves a voucher with no bill, lines and all', async () => {
    const t = convexTest(schema, modules)
    const { party } = await books(t)
    const id = await t.run(async ctx => {
      const type = (await ctx.db.query('voucherTypes').collect()).find(x => x.name === 'Receipt')!
      const bank = (await ctx.db.query('ledgers').collect()).find(x => x.name === 'Bank')!
      const vid = await ctx.db.insert('vouchers', {
        typeId: type._id, voucherNo: 6, fy: '2025-26', date: Date.parse('2025-12-19'), partyLedgerId: party,
        status: 'final', amount: 21000, attachments: [], createdAt: 1, updatedAt: 1,
      })
      await ctx.db.insert('voucherEntries', { voucherId: vid, ledgerId: party, side: 'Cr', amount: 21000, date: 1 })
      await ctx.db.insert('voucherEntries', { voucherId: vid, ledgerId: bank._id, side: 'Dr', amount: 21000, date: 1 })
      return vid
    })
    const out = await t.mutation(api.oldBills.setAside, { id })
    expect(await balance(t, party)).toBe(0)
    expect(await balance(t, out.ledgerId)).toBe(-21000)
    expect((await t.run(ctx => ctx.db.get(id)))!.partyLedgerId).toBe(out.ledgerId)
  })
})
