import { convexTest } from './trustedConvex'
import { describe, expect, it } from 'vitest'
import schema from '../convex/schema'
import { api, internal } from '../convex/_generated/api'

const modules = import.meta.glob('../convex/**/*.ts')

/**
 * Putting a supplier's account right from the command line (convex/cliBooks.ts,
 * docs/statement-fixes.md): billing deliveries, posting statement lines, a
 * credit note, removing a delivery filed twice, a settlement discount.
 */
describe('supplier account fixes from the command line', () => {
  const books = (t: ReturnType<typeof convexTest>) => t.run(async ctx => {
    const cr = await ctx.db.insert('groups', { name: 'Sundry Creditors', nature: 'liability', normalSide: 'Cr', sort: 0 })
    const buy = await ctx.db.insert('groups', { name: 'Purchase Accounts', nature: 'expense', normalSide: 'Dr', sort: 1 })
    const other = await ctx.db.insert('groups', { name: 'Indirect Incomes', nature: 'income', normalSide: 'Cr', sort: 2 })
    const bank = await ctx.db.insert('groups', { name: 'Bank Accounts', nature: 'asset', normalSide: 'Dr', sort: 3 })
    const led = (name: string, groupId: any, side: 'Dr' | 'Cr' = 'Dr') =>
      ctx.db.insert('ledgers', { name, groupId, openingBalance: 0, openingSide: side, openingAsOf: 1, active: true, createdAt: 1, updatedAt: 1 })
    await led('Purchases', buy); await led('Purchase Return', buy); void other
    await led('Bank', bank); await led('Cash', bank)
    const party = await led('M/s Example Sales', cr, 'Cr')
    await ctx.db.insert('voucherTypes', { name: 'Purchase', abbr: 'PUR', sort: 0 })
    await ctx.db.insert('voucherTypes', { name: 'Payment', abbr: 'PAY', sort: 1 })
    await ctx.db.insert('voucherTypes', { name: 'Goods Return', abbr: 'GR', sort: 2 })
    const grnType = await ctx.db.insert('voucherTypes', { name: 'Goods Received', abbr: 'GRN', sort: 11 })
    const grn = await ctx.db.insert('vouchers', {
      typeId: grnType, voucherNo: 1, fy: '2026-27', date: Date.parse('2026-11-13'), partyLedgerId: party,
      refNo: 'Slip 12', status: 'received', attachments: [], createdAt: 1, updatedAt: 1,
    })
    return { party, grn }
  })
  const balance = (t: ReturnType<typeof convexTest>, party: any) => t.run(async ctx => {
    const lines = await ctx.db.query('voucherEntries').withIndex('by_ledger', q => q.eq('ledgerId', party)).collect()
    return lines.reduce((s, l) => s + (l.side === 'Cr' ? l.amount : -l.amount), 0)
  })

  it('bills a delivery: dry run first, then priced and linked', async () => {
    const t = convexTest(schema, modules)
    const { party, grn } = await books(t)
    const args = { kind: 'purchase' as const, party: 'M/s Example Sales', date: '2026-11-13', amount: 3201, grn: ['Slip 12'] }
    expect(await t.mutation(internal.cliBooks.post, args)).toMatchObject({ dryRun: true, plan: { bills: ['Slip 12 of 2026-11-13'] } })
    expect(await balance(t, party)).toBe(0)
    expect(await t.mutation(internal.cliBooks.post, { ...args, confirm: true })).toMatchObject({ posted: true })
    expect(await balance(t, party)).toBe(3201)
    const delivery = await t.run(ctx => ctx.db.get(grn))
    expect(delivery?.billedIn).toBeTruthy()
    await expect(t.mutation(internal.cliBooks.post, { ...args, confirm: true })).rejects.toThrow(/already billed/)
  })

  it('posts a credit note as a goods return to the supplier', async () => {
    const t = convexTest(schema, modules)
    const { party } = await books(t)
    await t.mutation(internal.cliBooks.post, { kind: 'purchase', party: 'M/s Example Sales', date: '2026-09-20', amount: 5000, confirm: true })
    await t.mutation(internal.cliBooks.post, { kind: 'return', party: 'M/s Example Sales', date: '2026-09-24', amount: 1040, refNo: 'CN 88', confirm: true })
    expect(await balance(t, party)).toBe(3960)
  })

  it('refuses an account not in the books', async () => {
    const t = convexTest(schema, modules)
    await books(t)
    await expect(t.mutation(internal.cliBooks.post, { kind: 'purchase', party: 'Nobody', date: '2026-11-13', amount: 10 })).rejects.toThrow(/not an account/)
  })

  it('removes a loose delivery to the Trash, and not a billed one', async () => {
    const t = convexTest(schema, modules)
    const { grn } = await books(t)
    const args = { party: 'M/s Example Sales', ref: 'Slip 12', why: 'same goods as PUR 4' }
    expect(await t.mutation(internal.cliBooks.removeDelivery, args)).toMatchObject({ dryRun: true })
    expect(await t.run(ctx => ctx.db.get(grn))).not.toBeNull()
    expect(await t.mutation(internal.cliBooks.removeDelivery, { ...args, confirm: true })).toMatchObject({ removed: true })
    expect(await t.run(ctx => ctx.db.get(grn))).toBeNull()
    expect(await t.run(ctx => ctx.db.query('trash').collect())).toHaveLength(1)
  })

  it('saves a settlement discount on a payment, clearing the account', async () => {
    const t = convexTest(schema, modules)
    const { party } = await books(t)
    await t.mutation(internal.cliBooks.post, { kind: 'purchase', party: 'M/s Example Sales', date: '2026-11-20', amount: 9586, confirm: true })
    const paid = await t.mutation(internal.cliBooks.post, { kind: 'payment', party: 'M/s Example Sales', date: '2026-12-05', amount: 9420, mode: 'cash', confirm: true })
    expect(await balance(t, party)).toBe(166)
    const out = await t.mutation(internal.cliBooks.setDiscount, { bill: String((paid as any).number), discount: 166, confirm: true })
    expect(out).toMatchObject({ saved: true })
    expect(await balance(t, party)).toBe(0)
    // The day paper lists the money that moved: 9586 cleared, 166 let off, 9420 paid.
    const day = await t.query(api.reports.dayBook, {})
    expect(day.find((x: any) => x.vchType === 'Payment')).toMatchObject({ amount: 9586, discount: 166 })
    expect((await t.query(api.bills.get, {}))?.bills.filter((b: any) => b.kind === 'payment')).toHaveLength(1)
  })

  it("moves a posted bill to the register's day", async () => {
    const t = convexTest(schema, modules)
    await books(t)
    const out = await t.mutation(internal.cliBooks.post, { kind: 'purchase', party: 'M/s Example Sales', date: '2026-12-04', amount: 500, confirm: true })
    const number = String((out as any).number)
    expect(await t.mutation(internal.cliBooks.setDate, { bill: number, date: '2026-12-05', why: 'on the 5/12 register' })).toMatchObject({ dryRun: true, plan: { from: '2026-12-04', to: '2026-12-05' } })
    await t.mutation(internal.cliBooks.setDate, { bill: number, date: '2026-12-05', why: 'on the 5/12 register', confirm: true })
    const vouchers = await t.run(ctx => ctx.db.query('vouchers').collect())
    const moved = vouchers.filter(x => x.amount === 500)
    expect(moved).toHaveLength(1)
    expect(new Date(moved[0].date).toISOString().slice(0, 10)).toBe('2026-12-05')
  })

  it('moves a posted bill to another account, and only that bill', async () => {
    const t = convexTest(schema, modules)
    const { party } = await books(t)
    const other = await t.run(async ctx => {
      const groupId = (await ctx.db.get(party))!.groupId
      return ctx.db.insert('ledgers', { name: 'M/s Other Sales', groupId, openingBalance: 0, openingSide: 'Cr', openingAsOf: 1, active: true, createdAt: 1, updatedAt: 1 })
    })
    await t.mutation(internal.cliBooks.post, { kind: 'purchase', party: 'M/s Example Sales', date: '2026-12-03', amount: 300, confirm: true })
    const out = await t.mutation(internal.cliBooks.post, { kind: 'purchase', party: 'M/s Example Sales', date: '2026-12-04', amount: 800, confirm: true })
    const number = String((out as any).number)
    expect(await t.mutation(internal.cliBooks.setParty, { bill: number, party: 'M/s Other Sales', why: 'slip names Other' })).toMatchObject({ dryRun: true, plan: { from: 'M/s Example Sales', to: 'M/s Other Sales' } })
    expect(await balance(t, party)).toBe(1100)
    await t.mutation(internal.cliBooks.setParty, { bill: number, party: 'M/s Other Sales', why: 'slip names Other', confirm: true })
    expect(await balance(t, party)).toBe(300)
    expect(await balance(t, other)).toBe(800)
    const moved = (await t.run(ctx => ctx.db.query('vouchers').collect())).filter(x => x.amount === 800)
    expect(moved).toHaveLength(1)
    expect(moved[0].partyLedgerId).toBe(other)
    await expect(t.mutation(internal.cliBooks.setParty, { bill: number, party: 'M/s Other Sales', why: 'again' })).rejects.toThrow(/already on/)
  })

  it('takes a second photo of the same paper off a bill, without queueing it again', async () => {
    const t = convexTest(schema, modules)
    await books(t)
    const [older, newer] = await t.run(async ctx => [
      await ctx.storage.store(new Blob(['old shot'], { type: 'image/jpeg' })),
      await ctx.storage.store(new Blob(['new shot'], { type: 'image/jpeg' })),
    ])
    const one = await t.mutation(internal.cliBooks.post, { kind: 'purchase', party: 'M/s Example Sales', date: '2026-12-03', amount: 300, photos: [older, newer], confirm: true })
    const two = await t.mutation(internal.cliBooks.post, { kind: 'purchase', party: 'M/s Example Sales', date: '2026-12-04', amount: 800, photos: [older], confirm: true })
    const bill = String((one as any).number)
    expect(await t.mutation(internal.cliBooks.dropPhoto, { bill, storageId: older })).toMatchObject({ dryRun: true, plan: { card: { before: 2, after: 1 } } })
    // The other bill still holds the old shot, so its file stays.
    expect(await t.mutation(internal.cliBooks.dropPhoto, { bill, storageId: older, confirm: true })).toMatchObject({ removed: true, fileDeleted: false })
    const ids = (docs: any[]) => docs.map((a: any) => typeof a === 'string' ? a : a.storageId)
    const vouchers = await t.run(ctx => ctx.db.query('vouchers').collect())
    expect(ids(vouchers.find(x => x.amount === 300)!.attachments)).toEqual([newer])
    expect(ids(vouchers.find(x => x.amount === 800)!.attachments)).toEqual([older])
    expect(await t.run(ctx => ctx.db.query('voucherInbox').collect())).toHaveLength(0)
    await expect(t.mutation(internal.cliBooks.dropPhoto, { bill, storageId: older })).rejects.toThrow(/does not hold/)
    // Held by nothing else: the file goes.
    expect(await t.mutation(internal.cliBooks.dropPhoto, { bill: String((two as any).number), storageId: older, confirm: true })).toMatchObject({ fileDeleted: true })
  })

  it("changes a posted bill's note and nothing else", async () => {
    const t = convexTest(schema, modules)
    const { party } = await books(t)
    const out = await t.mutation(internal.cliBooks.post, { kind: 'purchase', party: 'M/s Example Sales', date: '2026-12-04', amount: 700, notes: 'old note', confirm: true })
    const number = String((out as any).number)
    expect(await t.mutation(internal.cliBooks.setNote, { bill: number, notes: 'new note' })).toMatchObject({ dryRun: true, plan: { from: 'old note', to: 'new note' } })
    await t.mutation(internal.cliBooks.setNote, { bill: number, notes: 'new note', confirm: true })
    const vouchers = (await t.run(ctx => ctx.db.query('vouchers').collect())).filter(x => x.amount === 700)
    expect(vouchers).toHaveLength(1)
    expect(vouchers[0].narration).toBe('new note')
    expect(new Date(vouchers[0].date).toISOString().slice(0, 10)).toBe('2026-12-04')
    expect(await balance(t, party)).toBe(700)
  })

  it('splits a paid running slip into purchases on their days and the payment', async () => {
    const t = convexTest(schema, modules)
    const { party } = await books(t)
    // A first settlement discount opens Discount Received, as in the books.
    await t.mutation(internal.cliBooks.post, { kind: 'purchase', party: 'M/s Example Sales', date: '2026-12-01', amount: 166, mode: 'cash', confirm: true })
    const paid = await t.mutation(internal.cliBooks.post, { kind: 'payment', party: 'M/s Example Sales', date: '2026-12-01', amount: 165, mode: 'cash', confirm: true })
    await t.mutation(internal.cliBooks.setDiscount, { bill: String((paid as any).number), discount: 1, confirm: true })
    const slip = await t.mutation(internal.cliBooks.post, { kind: 'purchase', party: 'M/s Example Sales', date: '2026-12-05', amount: 9080, refNo: 'Slip 82', confirm: true })
    const number = String((slip as any).number)
    const args = { bill: number, paid: 9080, discount: 1, mode: 'cash' as const, why: 'paid 5/12; goods 16/11 to 2/12' }
    expect(await t.mutation(internal.cliBooks.toPayment, args)).toMatchObject({ dryRun: true, plan: { to: 'payment 9080 cash', cleared: 9081 } })
    await t.mutation(internal.cliBooks.toPayment, { ...args, confirm: true })
    for (const [date, amount] of [['2026-11-16', 3675], ['2026-11-19', 1950], ['2026-11-30', 1776], ['2026-12-02', 1680]] as const) {
      await t.mutation(internal.cliBooks.post, { kind: 'purchase', party: 'M/s Example Sales', date, amount, refNo: 'Slip 82', confirm: true })
    }
    expect(await balance(t, party)).toBe(0)
    const bills = (await t.query(api.bills.get, {}))?.bills ?? []
    expect(bills.find((b: any) => String(b.number) === number)).toMatchObject({ kind: 'payment', total: 9081, discount: 1 })
    const day = await t.query(api.reports.dayBook, { from: Date.parse('2026-12-05'), to: Date.parse('2026-12-05') + 86_399_999 })
    expect(day.filter((x: any) => x.vchType === 'Purchase')).toHaveLength(0)
  })
})
