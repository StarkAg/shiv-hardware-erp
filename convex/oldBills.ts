/**
 * An entry that belongs to the customer's old bills, put aside.
 *
 * Owner, 11 Dec 2026, on a customer whose first line was a 21,000 receipt
 * dated before the account opened: "custumer naver pays like this much
 * adnace, its probabaly old bills ... i dont want it to be mixed with new
 * records". Money paid against bills that are not in the books made the new
 * bills look paid for.
 *
 * The entry is not deleted and not hidden from the balance: the books still
 * fold every balance from its entries. It moves, with its bill if it has one,
 * to a side account "<name> (Old Bills)" in the same group, opened the first
 * time it is needed. The customer's own account then shows only the new
 * bills; the side account keeps the old money where it can be seen, and
 * `bringBack` moves an entry home again. Moving a bill-backed voucher goes
 * through `postBillWith`, the one writer, as cliBooks:setParty does.
 */
import { mutation } from './lib/guarded'
import { ConvexError, v } from 'convex/values'
import type { MutationCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { postBillWith } from './billLedger'
import { billForVoucher } from './vouchers'
import { record, money } from './lib/history'
import { fold } from './lib/parties'

export const OLD_BILLS = ' (Old Bills)'

export const isOldBills = (name: string) => name.endsWith(OLD_BILLS)
export const oldBillsName = (name: string) => `${name}${OLD_BILLS}`
const homeName = (name: string) => name.slice(0, -OLD_BILLS.length)

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10)

async function ledgerNamed(ctx: MutationCtx, name: string, groupId: Id<'groups'>) {
  const all = await ctx.db.query('ledgers').withIndex('by_name', (q) => q.eq('name', name)).collect()
  return all.find((l) => l.groupId === groupId)
    ?? (await ctx.db.query('ledgers').withIndex('by_group', (q) => q.eq('groupId', groupId)).collect())
      .find((l) => fold(l.name) === fold(name))
    ?? null
}

/** Moves the voucher, its lines on `from`, and its bill if it has one, to `to`. */
async function move(ctx: MutationCtx, voucher: Doc<'vouchers'>, from: Doc<'ledgers'>, to: Doc<'ledgers'>, why: string) {
  const bill = await billForVoucher(ctx, voucher)
  if (bill) {
    const notes = [String(bill.notes ?? '').trim(), `${why} ${day(Date.now())}.`].filter(Boolean).join(' ')
    await postBillWith(ctx, {
      bill: { ...bill, customerName: to.name, ledgerId: to._id, customerPhone: to.phone ?? bill.customerPhone ?? '', notes },
      attachments: bill.attachments ?? [], keepAsBill: true, partyLedgerId: to._id,
    })
    return
  }
  const lines = await ctx.db.query('voucherEntries').withIndex('by_voucher', (q) => q.eq('voucherId', voucher._id)).collect()
  for (const line of lines) if (line.ledgerId === from._id) await ctx.db.patch(line._id, { ledgerId: to._id })
  await ctx.db.patch(voucher._id, { partyLedgerId: to._id, rev: (voucher.rev ?? 0) + 1, updatedAt: Date.now() })
}

async function voucherAndParty(ctx: MutationCtx, id: Id<'vouchers'>) {
  const voucher = await ctx.db.get(id)
  if (!voucher) throw new ConvexError('That entry is no longer in the books.')
  if (voucher.refNo?.startsWith('CASH-staff-pay-')) throw new ConvexError('A staff payment stays on its account.')
  const party = await ctx.db.get(voucher.partyLedgerId)
  if (!party) throw new ConvexError('The account this entry is on is gone.')
  return { voucher, party }
}

/** Puts an entry on the party's "(Old Bills)" account, opening it if need be. */
export const setAside = mutation({
  args: { id: v.id('vouchers') },
  handler: async (ctx, { id }) => {
    const { voucher, party } = await voucherAndParty(ctx, id)
    if (isOldBills(party.name)) throw new ConvexError('This entry is already with the old bills.')
    const name = oldBillsName(party.name)
    let side = await ledgerNamed(ctx, name, party.groupId)
    if (!side) {
      const now = Date.now()
      const sideId = await ctx.db.insert('ledgers', {
        name,
        groupId: party.groupId,
        place: party.place,
        phone: party.phone,
        openingBalance: 0,
        openingSide: party.openingSide,
        openingAsOf: party.openingAsOf,
        notes: `Entries for old bills, set aside from ${party.name}.`,
        active: true,
        createdAt: now,
        updatedAt: now,
      })
      side = (await ctx.db.get(sideId))!
    }
    await move(ctx, voucher, party, side, `Set aside from ${party.name} as old bills`)
    await record(ctx, 'voucher.setAside', `Set aside an entry of ${money(voucher.amount)} from ${party.name} to ${side.name}`, {
      entity: 'voucher', entityId: id,
    })
    return { ledgerId: side._id, name: side.name }
  },
})

/** Moves an entry from the "(Old Bills)" account back to the party's own. */
export const bringBack = mutation({
  args: { id: v.id('vouchers') },
  handler: async (ctx, { id }) => {
    const { voucher, party } = await voucherAndParty(ctx, id)
    if (!isOldBills(party.name)) throw new ConvexError('This entry is not with the old bills.')
    const home = await ledgerNamed(ctx, homeName(party.name), party.groupId)
    if (!home) throw new ConvexError(`There is no account "${homeName(party.name)}" to bring it back to.`)
    await move(ctx, voucher, party, home, `Brought back from ${party.name}`)
    await record(ctx, 'voucher.bringBack', `Brought an entry of ${money(voucher.amount)} back from ${party.name} to ${home.name}`, {
      entity: 'voucher', entityId: id,
    })
    return { ledgerId: home._id, name: home.name }
  },
})
