import { convexTest } from './trustedConvex'
import { describe, expect, it } from 'vitest'
import schema from '../convex/schema'
import { api, internal } from '../convex/_generated/api'

const modules = import.meta.glob('../convex/**/*.ts')

/**
 * "Post all" from the command line (docs/post-all.md): a bill in the voucher
 * queue is posted with its photos by the same path as Save, with figures given
 * as checked against the photo, and taken off the queue. Without confirm it
 * only says what it would do.
 */
describe('posting the voucher queue from the command line', () => {
  const books = async (t: ReturnType<typeof convexTest>) => t.run(async ctx => {
    await ctx.db.insert('groups', { name: 'Sundry Creditors', nature: 'liability', normalSide: 'Cr', sort: 0 })
    const buy = await ctx.db.insert('groups', { name: 'Purchase Accounts', nature: 'expense', normalSide: 'Dr', sort: 1 })
    await ctx.db.insert('ledgers', { name: 'Purchases', groupId: buy, openingBalance: 0, openingSide: 'Dr', openingAsOf: 1, active: true, createdAt: 1, updatedAt: 1 })
    await ctx.db.insert('voucherTypes', { name: 'Purchase', abbr: 'PUR', sort: 0 })
    const bank = await ctx.db.insert('groups', { name: 'Bank Accounts', nature: 'asset', normalSide: 'Dr', sort: 2 })
    await ctx.db.insert('ledgers', { name: 'Bank', groupId: bank, openingBalance: 0, openingSide: 'Dr', openingAsOf: 1, active: true, createdAt: 1, updatedAt: 1 })
    const photo = await ctx.storage.store(new Blob(['bill'], { type: 'image/jpeg' }))
    await ctx.db.insert('voucherInbox', { storageId: photo, groupId: 'g1', queueNo: 1, at: Date.now() })
    return photo
  })
  const args = { groupId: 'g1', kind: 'purchase' as const, party: 'Example Pipes', date: '2026-11-28', amount: 4250, refNo: '771' }

  it('says what it would post, and posts nothing, without confirm', async () => {
    const t = convexTest(schema, modules)
    await books(t)
    const out = await t.mutation(internal.voucherInbox.postQueued, args)
    expect(out).toMatchObject({ dryRun: true, plan: { party: 'Example Pipes', partyIs: 'NEW, an account will be opened', amount: 4250, pages: 1 } })
    expect(await t.run(ctx => ctx.db.query('vouchers').collect())).toHaveLength(0)
    expect(await t.query(api.voucherInbox.list, {})).toHaveLength(1)
  })

  it('posts the bill with its photo and takes it off the queue', async () => {
    const t = convexTest(schema, modules)
    const photo = await books(t)
    const out = await t.mutation(internal.voucherInbox.postQueued, { ...args, confirm: true })
    expect(out).toMatchObject({ posted: true })
    const [voucher] = await t.run(ctx => ctx.db.query('vouchers').collect())
    expect(voucher).toMatchObject({ amount: 4250, status: 'final' })
    // The number on the paper is kept on the bill, as Save keeps it.
    expect((await t.query(api.bills.get, {}))?.bills).toEqual([expect.objectContaining({ ref: '771', customerName: 'Example Pipes' })])
    expect((await t.query(api.vouchers.detail, { id: voucher._id }))?.attachments).toEqual([expect.objectContaining({ storageId: photo })])
    expect(await t.query(api.voucherInbox.list, {})).toHaveLength(0)
  })

  it('warns when the same account already has the same amount near that date', async () => {
    const t = convexTest(schema, modules)
    await books(t)
    await t.mutation(internal.voucherInbox.postQueued, { ...args, confirm: true })
    await t.run(async ctx => {
      const photo = await ctx.storage.store(new Blob(['again'], { type: 'image/jpeg' }))
      await ctx.db.insert('voucherInbox', { storageId: photo, groupId: 'g2', queueNo: 2, at: Date.now() })
    })
    const out = await t.mutation(internal.voucherInbox.postQueued, { ...args, groupId: 'g2', date: '2026-11-29' })
    expect(out).toMatchObject({ dryRun: true, plan: { partyIs: 'the account M/s Example Pipes', possibleDuplicate: [expect.stringContaining('2026-11-28')] } })
  })

  it('never posts a bill twice: newer photos of it replace the older set instead', async () => {
    const t = convexTest(schema, modules)
    const older = await books(t)
    const first = await t.mutation(internal.voucherInbox.postQueued, { ...args, confirm: true })
    const newer = await t.run(async ctx => {
      const photo = await ctx.storage.store(new Blob(['newer shot'], { type: 'image/jpeg' }))
      await ctx.db.insert('voucherInbox', { storageId: photo, groupId: 'g2', queueNo: 2, at: Date.now() })
      return photo
    })
    await expect(t.mutation(internal.voucherInbox.postQueued, { ...args, groupId: 'g2', date: '2026-11-30', confirm: true })).rejects.toThrow(/Already in the books/)
    expect(await t.run(ctx => ctx.db.query('vouchers').collect())).toHaveLength(1)
    const bill = String((first as any).number)
    expect(await t.mutation(internal.voucherInbox.swapPhotos, { groupId: 'g2', bill })).toMatchObject({ dryRun: true, plan: { olderTakenOff: 1 } })
    expect(await t.mutation(internal.voucherInbox.swapPhotos, { groupId: 'g2', bill, confirm: true })).toMatchObject({ swapped: true })
    const [voucher] = await t.run(ctx => ctx.db.query('vouchers').collect())
    expect(voucher.attachments.map((a: any) => a.storageId)).toEqual([newer])
    expect((await t.query(api.bills.get, {}))?.bills[0].attachments.map((a: any) => a.storageId)).toEqual([newer])
    expect(await t.run(ctx => ctx.db.system.get(older))).toBeNull()
    expect(await t.query(api.voucherInbox.list, {})).toHaveLength(0)
  })

  it('posts a second bill of the same amount when told why', async () => {
    const t = convexTest(schema, modules)
    await books(t)
    await t.mutation(internal.voucherInbox.postQueued, { ...args, confirm: true })
    await t.run(async ctx => {
      const photo = await ctx.storage.store(new Blob(['other bill'], { type: 'image/jpeg' }))
      await ctx.db.insert('voucherInbox', { storageId: photo, groupId: 'g2', queueNo: 2, at: Date.now() })
    })
    const out = await t.mutation(internal.voucherInbox.postQueued, { ...args, groupId: 'g2', refNo: '772', notDuplicate: 'slip 772, other goods', confirm: true })
    expect(out).toMatchObject({ posted: true })
    expect(await t.run(ctx => ctx.db.query('vouchers').collect())).toHaveLength(2)
  })

  it('posts the round-off as a Roundup line, and the total after it', async () => {
    const t = convexTest(schema, modules)
    await books(t)
    const out = await t.mutation(internal.voucherInbox.postQueued, { ...args, amount: 13356, roundoff: -56, paid: 13300, confirm: true })
    expect(out).toMatchObject({ posted: true, plan: { amount: 13300, roundoff: -56, gross: 13356, paid: 13300 } })
    const [voucher] = await t.run(ctx => ctx.db.query('vouchers').collect())
    expect(voucher.amount).toBe(13300)
    const bill = (await t.query(api.bills.get, {}))?.bills[0]
    expect(bill?.items).toEqual([
      expect.objectContaining({ description: 'Bill', amount: 13356 }),
      expect.objectContaining({ description: 'Roundup', isRoundup: true, amount: -56 }),
    ])
  })

  it('takes a duplicate off the queue, and keeps a file a voucher still holds', async () => {
    const t = convexTest(schema, modules)
    const photo = await books(t)
    // The same file is already on a posted voucher (left on the queue by mistake).
    await t.run(async ctx => {
      const type = (await ctx.db.query('voucherTypes').first())!._id
      const party = (await ctx.db.query('ledgers').first())!._id
      await ctx.db.insert('vouchers', { typeId: type, voucherNo: 9, date: 1, fy: '2026-27', partyLedgerId: party, amount: 1, status: 'final', attachments: [{ storageId: photo, kind: 'bill' }], createdAt: 1, updatedAt: 1 } as never)
    })
    expect(await t.mutation(internal.voucherInbox.discardQueued, { groupId: 'g1', why: 'already on BILL-9' })).toMatchObject({ dryRun: true })
    expect(await t.query(api.voucherInbox.list, {})).toHaveLength(1)
    expect(await t.mutation(internal.voucherInbox.discardQueued, { groupId: 'g1', why: 'already on BILL-9', confirm: true })).toMatchObject({ discarded: 1 })
    expect(await t.query(api.voucherInbox.list, {})).toHaveLength(0)
    expect(await t.run(ctx => ctx.db.system.get(photo))).not.toBeNull()
  })

  it('files goods with no price as Goods Received, against a supplier in the books', async () => {
    const t = convexTest(schema, modules)
    await books(t)
    await t.run(async ctx => {
      const sup = (await ctx.db.query('groups').filter(q => q.eq(q.field('name'), 'Sundry Creditors')).first())!._id
      await ctx.db.insert('ledgers', { name: 'M/s Example Trading, RNC', groupId: sup, openingBalance: 0, openingSide: 'Cr', openingAsOf: 1, active: true, createdAt: 1, updatedAt: 1 })
      await ctx.db.insert('voucherTypes', { name: 'Goods Received', abbr: 'GRN', sort: 9 })
    })
    const grn = { groupId: 'g1', kind: 'purchase' as const, party: 'M/s Example Trading, RNC', date: '2026-11-28', amount: 0, goods: [{ description: '0° Auto Hinges', qty: 50, unit: 'Set' }] }
    expect(await t.mutation(internal.voucherInbox.postQueued, grn)).toMatchObject({ dryRun: true, plan: { kind: 'goods received (GRN)' } })
    const out = await t.mutation(internal.voucherInbox.postQueued, { ...grn, confirm: true })
    expect(out).toMatchObject({ posted: true, kind: 'grn' })
    const [voucher] = await t.run(ctx => ctx.db.query('vouchers').collect())
    expect(voucher.amount ?? 0).toBe(0)
    expect(await t.query(api.voucherInbox.list, {})).toHaveLength(0)
    await expect(t.mutation(internal.voucherInbox.postQueued, { ...grn, groupId: 'g1', party: 'Nobody Known' })).rejects.toThrow()
  })

  it('files a customer slip with no prices as a pending sale, priced later', async () => {
    const t = convexTest(schema, modules)
    await books(t)
    await t.run(async ctx => {
      await ctx.db.insert('groups', { name: 'Sundry Debtors', nature: 'asset', normalSide: 'Dr', sort: 3 })
      const inc = await ctx.db.insert('groups', { name: 'Sales Accounts', nature: 'income', normalSide: 'Cr', sort: 4 })
      await ctx.db.insert('ledgers', { name: 'Sales', groupId: inc, openingBalance: 0, openingSide: 'Cr', openingAsOf: 1, active: true, createdAt: 1, updatedAt: 1 })
      await ctx.db.insert('voucherTypes', { name: 'Sale', abbr: 'SAL', sort: 1 })
    })
    const sale = { groupId: 'g1', kind: 'sale' as const, party: 'Example Video, Rmg', date: '2026-01-05', amount: 0, goods: [{ description: 'Mica DN502', qty: 3, unit: 'Pc' }] }
    expect(await t.mutation(internal.voucherInbox.postQueued, sale)).toMatchObject({ dryRun: true, plan: { kind: 'sale, unpriced (pending)' } })
    const out = await t.mutation(internal.voucherInbox.postQueued, { ...sale, confirm: true })
    expect(out).toMatchObject({ posted: true })
    const [voucher] = await t.run(ctx => ctx.db.query('vouchers').collect())
    expect(voucher.status).toBe('pending')
    expect(voucher.amount ?? 0).toBe(0)
    expect(await t.run(ctx => ctx.db.query('voucherLines').collect())).toHaveLength(0)
    expect(await t.query(api.voucherInbox.list, {})).toHaveLength(0)
  })

  it('renames an account the reader got wrong, and its bill with it', async () => {
    const t = convexTest(schema, modules)
    await books(t)
    await t.mutation(internal.voucherInbox.postQueued, { ...args, confirm: true })
    expect(await t.mutation(internal.masters.renameLedger, { from: 'M/s Example Pipes', to: 'M/s Example Pipes Co, Ramgarh' })).toMatchObject({ dryRun: true })
    expect(await t.mutation(internal.masters.renameLedger, { from: 'M/s Example Pipes', to: 'M/s Example Pipes Co, Ramgarh', confirm: true })).toMatchObject({ renamed: true })
    const bill = (await t.query(api.bills.get, {}))?.bills[0]
    expect(bill?.customerName).toBe('M/s Example Pipes Co, Ramgarh')
  })

  it('refuses a date after today and a bill not in the queue', async () => {
    const t = convexTest(schema, modules)
    await books(t)
    await expect(t.mutation(internal.voucherInbox.postQueued, { ...args, date: '2999-01-01' })).rejects.toThrow(/after today/)
    await expect(t.mutation(internal.voucherInbox.postQueued, { ...args, groupId: 'nope' })).rejects.toThrow(/not in the voucher queue/)
  })
})
