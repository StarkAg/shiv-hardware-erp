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

  it('refuses a date after today and a bill not in the queue', async () => {
    const t = convexTest(schema, modules)
    await books(t)
    await expect(t.mutation(internal.voucherInbox.postQueued, { ...args, date: '2999-01-01' })).rejects.toThrow(/after today/)
    await expect(t.mutation(internal.voucherInbox.postQueued, { ...args, groupId: 'nope' })).rejects.toThrow(/not in the voucher queue/)
  })
})
