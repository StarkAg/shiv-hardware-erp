/**
 * Putting a supplier's account right from the command line (owner, 5 Dec 2026:
 * "do all from cli or code"), when the paper is a statement or a priced slip
 * rather than a bill waiting in the voucher queue. Every call goes through the
 * same path as Save (billLedger.postBillWith), says what it would do without
 * `confirm: true`, and only works on an account already in the books.
 *
 *   npx convex run --prod cliBooks:post '{"kind":"purchase","party":"…","date":"YYYY-MM-DD","amount":0,"grn":["BILL-841"]}'
 *   npx convex run --prod cliBooks:removeDelivery '{"party":"…","ref":"BILL-31","why":"…"}'
 *   npx convex run --prod cliBooks:setItems '{"bill":"1135","items":[{"description":"…","qty":700,"unit":"Rft","amount":3675}]}'
 *   npx convex run --prod cliBooks:setDiscount '{"bill":"1106","discount":166}'
 *   npx convex run --prod cliBooks:setNote '{"bill":"1166","notes":"…"}'
 *   npx convex run --prod cliBooks:setParty '{"bill":"882","party":"…","why":"…"}'
 *   npx convex run --prod cliBooks:setSale '{"bill":"1131","items":[{"description":"…","qty":4,"unit":"Pc","amount":5248}],"paid":0,"why":"…"}'
 *   npx convex run --prod cliBooks:uploadUrls '{"count":2}'   (then POST each photo to a URL)
 *   npx convex run --prod cliBooks:dropPhoto '{"bill":"428","storageId":"kg2…"}'   (a second photo of the same paper)
 *   npx convex run --prod cliBooks:fileUrls '{"ids":["kg2…"]}'   (links to the photos a voucher holds)
 *
 * How it is used: docs/statement-fixes.md.
 */
import { internalMutation, internalQuery } from './_generated/server'
import type { MutationCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { v } from 'convex/values'
import { postBillWith } from './billLedger'
import { findParty } from './lib/parties'
import { GRN_TYPE } from './lib/receipts'
import { readBills, writeBills } from './lib/billRows'
import { deleteUnreferencedFiles } from './lib/attachmentFiles'
import { trashVoucher, binBillOf } from './vouchers'

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10)

async function partyOf(ctx: MutationCtx, name: string) {
  const party = await findParty(ctx, name.trim())
  if (!party) throw new Error(`"${name}" is not an account in the books.`)
  return party
}

/** One of this party's Goods Received, by its id or its reference (BILL-841, Slip 13). */
async function deliveryOf(ctx: MutationCtx, party: Doc<'ledgers'>, ref: string) {
  const grnType = await ctx.db.query('voucherTypes').withIndex('by_name', (q) => q.eq('name', GRN_TYPE)).unique()
  if (!grnType) throw new Error('There is no Goods Received series.')
  const id = ctx.db.normalizeId('vouchers', ref)
  const found = id
    ? [await ctx.db.get(id)].filter(Boolean) as Doc<'vouchers'>[]
    : (await ctx.db.query('vouchers').collect()).filter((x) =>
        x.typeId === grnType._id && x.partyLedgerId === party._id && x.refNo === ref)
  if (found.length !== 1) throw new Error(`${ref}: ${found.length ? 'more than one' : 'no'} delivery of ${party.name} has that reference.`)
  const grn = found[0]
  if (grn.typeId !== grnType._id) throw new Error(`${ref} is not a Goods Received.`)
  if (grn.partyLedgerId !== party._id) throw new Error(`${ref} is another account's delivery.`)
  return grn
}

const kinds = v.union(v.literal('purchase'), v.literal('payment'), v.literal('receipt'), v.literal('return'))

/**
 * A purchase, a payment, a supplier's credit note (kind "return": Goods
 * Return to the supplier, so the shop owes less), or a receipt from a customer:
 * the second part of a queued slip that paid two things at once, such as an
 * order's advance or an older balance brought forward (voucherInbox.postQueued
 * posts one voucher per slip). A purchase can bill earlier
 * deliveries (`grn`), as Bills to Come does: they are linked to it and leave
 * the list. Photos are file ids from `uploadUrls`.
 */
export const post = internalMutation({
  args: {
    kind: kinds,
    party: v.string(),
    date: v.string(),
    amount: v.number(),
    refNo: v.optional(v.string()),
    notes: v.optional(v.string()),
    mode: v.optional(v.union(v.literal('cash'), v.literal('upi'), v.literal('online'))),
    grn: v.optional(v.array(v.string())),
    photos: v.optional(v.array(v.id('_storage'))),
    confirm: v.optional(v.boolean()),
  },
  handler: async (ctx, a) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date)) throw new Error('The date must be YYYY-MM-DD.')
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now())
    if (a.date > today) throw new Error(`The date ${a.date} is after today (${today}).`)
    const amount = Math.round(a.amount * 100) / 100
    if (!(amount > 0)) throw new Error('The amount must be more than 0.')
    if (a.grn?.length && a.kind !== 'purchase') throw new Error('Only a purchase bills deliveries.')
    const party = await partyOf(ctx, a.party)

    const grns = []
    for (const ref of a.grn ?? []) {
      const grn = await deliveryOf(ctx, party, ref)
      if (grn.status !== 'received' || grn.billedIn) throw new Error(`${ref} is already billed.`)
      grns.push(grn)
    }

    const money = a.kind === 'payment' || a.kind === 'receipt'
    const dayMs = Date.parse(`${a.date}T00:00:00Z`)
    const near = (await ctx.db.query('vouchers').withIndex('by_date', (q) => q.gte('date', dayMs - 3 * 86_400_000).lte('date', dayMs + 3 * 86_400_000)).collect())
      .filter((x) => x.partyLedgerId === party._id && Math.abs((x.amount ?? 0) - amount) < 0.01)
    const plan = {
      kind: a.kind, party: party.name, date: a.date, amount, ref: (a.refNo ?? '').trim(),
      ...(money ? { mode: a.mode ?? 'upi' } : {}),
      ...(grns.length ? { bills: grns.map((g) => `${g.refNo ?? g._id} of ${day(g.date)}`) } : {}),
      photos: a.photos?.length ?? 0,
      ...(near.length ? { possibleDuplicate: near.map((x) => `${x.refNo || x._id} on ${day(x.date)}`) } : {}),
    }
    if (!a.confirm) return { dryRun: true, plan }

    const id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
    const attachments = (a.photos ?? []).map((storageId) => ({ storageId, kind: money ? ('receipt' as const) : ('bill' as const) }))
    const line = { id: `${id}-1`, description: money ? '' : 'Bill', ...(money ? {} : { amountOnly: true }), qty: 1, unit: 'Pc', amount: money ? 0 : amount }
    const bill = {
      id, number: '', kind: a.kind, date: a.date, customerName: party.name, customerPhone: '',
      ref: plan.ref, items: [line], total: amount, ...(money ? { moneyAmount: amount } : {}),
      paid: false, paymentMode: a.mode ?? 'upi', upiRef: '', notes: (a.notes ?? '').trim(), attachments,
      ...(grns.length ? { grnIds: grns.map((g) => g._id) } : {}),
    }
    const res = await postBillWith(ctx, { bill, attachments, keepAsBill: true, expectedRev: null, partyLedgerId: party._id })
    return { posted: true, plan, number: res.number, voucherId: res.voucherId }
  },
})

/**
 * A delivery that is the same goods as a bill already priced in the books
 * (filed twice), sent to the Trash with its bill, where it can be restored.
 * Only an unpriced, unbilled Goods Received with no ledger lines.
 */
export const removeDelivery = internalMutation({
  args: { party: v.string(), ref: v.string(), why: v.string(), confirm: v.optional(v.boolean()) },
  handler: async (ctx, { party: name, ref, why, confirm }) => {
    if (!why.trim()) throw new Error('Say which priced bill it duplicates.')
    const party = await partyOf(ctx, name)
    const grn = await deliveryOf(ctx, party, ref)
    if (grn.status !== 'received' || grn.billedIn) throw new Error(`${ref} is billed; it is not a loose delivery.`)
    const lines = await ctx.db.query('voucherEntries').withIndex('by_voucher', (q) => q.eq('voucherId', grn._id)).first()
    if (lines) throw new Error(`${ref} has ledger lines; it is not a loose delivery.`)
    const plan = { remove: ref, party: party.name, date: day(grn.date), why }
    if (!confirm) return { dryRun: true, plan }
    const trashId = await trashVoucher(ctx, grn._id as Id<'vouchers'>)
    await binBillOf(ctx, grn, trashId)
    return { removed: true, plan }
  },
})

/**
 * The amount let off when a payment settled a supplier's account (Radhay's
 * ledger, 9586 less 165, paid 9420). Saved on the payment's bill as the
 * payment screen saves it, to Discount Received.
 */
export const setDiscount = internalMutation({
  args: { bill: v.string(), discount: v.number(), confirm: v.optional(v.boolean()) },
  handler: async (ctx, { bill: number, discount, confirm }) => {
    const bill = (await readBills(ctx)).find((b: any) => String(b?.number) === number.replace(/^BILL-/, ''))
    if (!bill) throw new Error(`There is no bill ${number}.`)
    if (bill.kind !== 'payment') throw new Error(`Bill ${number} is not a payment.`)
    const off = Math.round(discount * 100) / 100
    if (!(off > 0)) throw new Error('Give the discount in rupees, above 0.')
    if (off >= 1000) throw new Error('A settlement discount of 1000 or more needs the panel, not the command line.')
    if (Number(bill.discount) > 0) throw new Error(`Bill ${number} already has a discount of ${bill.discount}.`)
    // The party is cleared for the money and the discount together; the
    // drawer still gives up only the money (billLedger: total less discount).
    const paid = Number(bill.total) || 0
    const cleared = Math.round((paid + off) * 100) / 100
    // The first discount received opens its account, beside the purchases it
    // cheapens, as Discount Allowed sits under Sales Accounts.
    const account = await ctx.db.query('ledgers').filter((q) => q.eq(q.field('name'), 'Discount Received')).first()
    const purchases = account ? null : await ctx.db.query('groups').filter((q) => q.eq(q.field('name'), 'Purchase Accounts')).first()
    if (!account && !purchases) throw new Error('There is no Purchase Accounts group to open Discount Received in.')
    const plan = {
      bill: `BILL-${bill.number}`, party: bill.customerName, paid, discount: off, cleared,
      ...(account ? {} : { opens: 'Discount Received, under Purchase Accounts' }),
    }
    if (!confirm) return { dryRun: true, plan }
    if (!account) {
      const now = Date.now()
      await ctx.db.insert('ledgers', {
        name: 'Discount Received', groupId: purchases!._id, openingBalance: 0, openingSide: 'Cr',
        openingAsOf: now, active: true, createdAt: now, updatedAt: now,
      })
    }
    const res = await postBillWith(ctx, {
      bill: { ...bill, total: cleared, moneyAmount: cleared, discount: off },
      attachments: bill.attachments ?? [], keepAsBill: true,
    })
    return { saved: true, plan, voucherId: res.voucherId }
  },
})

/**
 * Moves a posted bill to another day, as Save does when its date is changed:
 * a paper written on one day and entered in the register the next is the
 * register's day (owner, 5 Dec 2026: challan 1646 dated 4/12, on the 5/12
 * register, goes in on 5/12).
 */
export const setDate = internalMutation({
  args: { bill: v.string(), date: v.string(), why: v.string(), confirm: v.optional(v.boolean()) },
  handler: async (ctx, { bill: number, date, why, confirm }) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('The date must be YYYY-MM-DD.')
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now())
    if (date > today) throw new Error(`The date ${date} is after today (${today}).`)
    if (!why.trim()) throw new Error('Say why the date changes.')
    const bill = (await readBills(ctx)).find((b: any) => String(b?.number) === number.replace(/^BILL-/, ''))
    if (!bill) throw new Error(`There is no bill ${number}.`)
    const from = String(bill.date).slice(0, 10)
    if (from === date) throw new Error(`Bill ${number} is already dated ${date}.`)
    const plan = { bill: `BILL-${bill.number}`, party: bill.customerName, kind: bill.kind, from, to: date, why }
    if (!confirm) return { dryRun: true, plan }
    const notes = [String(bill.notes ?? '').trim(), `Dated ${from} on paper; entered ${date}: ${why.trim()}`].filter(Boolean).join(' ')
    const res = await postBillWith(ctx, { bill: { ...bill, date, notes }, attachments: bill.attachments ?? [], keepAsBill: true })
    return { saved: true, plan, voucherId: res.voucherId }
  },
})

/**
 * A posted bill moved to another account already in the books, as Save does
 * when the counter picks another customer: two people of one name kept apart
 * (owner, 11 Dec 2026: slips 62 and 66 say "Pramod Singh jee, Rmg" and were on
 * Pramod Singh Jee, Chhatar). Lines, money, date and photos stay as they are.
 */
export const setParty = internalMutation({
  args: { bill: v.string(), party: v.string(), why: v.string(), confirm: v.optional(v.boolean()) },
  handler: async (ctx, { bill: number, party: name, why, confirm }) => {
    if (!why.trim()) throw new Error('Say why the bill moves.')
    const bill = (await readBills(ctx)).find((b: any) => String(b?.number) === number.replace(/^BILL-/, ''))
    if (!bill) throw new Error(`There is no bill ${number}.`)
    const to = await partyOf(ctx, name)
    // The account the voucher is on, not the name on the bill card: 882 and 883
    // said "Pramod Singh Ji, RMG" while their vouchers sat on Chhatar.
    const vid = bill.voucherId ? ctx.db.normalizeId('vouchers', String(bill.voucherId)) : null
    const voucher = vid ? await ctx.db.get(vid) : null
    const onId = voucher?.partyLedgerId ?? (bill.ledgerId ? ctx.db.normalizeId('ledgers', String(bill.ledgerId)) : null)
    const on = onId ? await ctx.db.get(onId) : null
    if (onId && String(onId) === String(to._id)) throw new Error(`Bill ${number} is already on ${to.name}.`)
    const plan = { bill: `BILL-${bill.number}`, kind: bill.kind, total: bill.total, from: on?.name ?? bill.customerName, to: to.name, why }
    if (!confirm) return { dryRun: true, plan }
    const notes = [String(bill.notes ?? '').trim(), `Moved from ${plan.from} ${new Date().toISOString().slice(0, 10)}: ${why.trim()}`].filter(Boolean).join(' ')
    const res = await postBillWith(ctx, {
      bill: { ...bill, customerName: to.name, ledgerId: to._id, customerPhone: to.phone ?? '', notes },
      attachments: bill.attachments ?? [], keepAsBill: true, partyLedgerId: to._id,
    })
    return { saved: true, plan, voucherId: res.voucherId }
  },
})

/**
 * A bill's note (its narration) put right, saved through the same path as
 * Save, nothing else changed (owner, 8 Dec 2026: BILL-1166's note still said
 * a 2,000 was not in the books after it was posted as BILL-1169).
 */
export const setNote = internalMutation({
  args: { bill: v.string(), notes: v.string(), confirm: v.optional(v.boolean()) },
  handler: async (ctx, { bill: number, notes, confirm }) => {
    const text = notes.trim()
    if (!text) throw new Error('Give the new note.')
    const bill = (await readBills(ctx)).find((b: any) => String(b?.number) === number.replace(/^BILL-/, ''))
    if (!bill) throw new Error(`There is no bill ${number}.`)
    const plan = { bill: `BILL-${bill.number}`, party: bill.customerName, from: String(bill.notes ?? ''), to: text }
    if (!confirm) return { dryRun: true, plan }
    const res = await postBillWith(ctx, { bill: { ...bill, notes: text }, attachments: bill.attachments ?? [], keepAsBill: true })
    return { saved: true, plan, voucherId: res.voucherId }
  },
})

/**
 * A purchase posted as bought-and-paid on the day it was paid, when the paper
 * is a running account: the goods came on their own days and only the money
 * moved that day (owner, 5 Dec 2026: Haryana Sales slip 82, goods 16/11 to
 * 2/12, paid 5/12, was posted as a 5/12 purchase). The bill becomes that day's
 * payment, keeping its number and photo; the purchases are posted on their
 * own days with `post`. A rupee or two short of the slip total is let off as a
 * discount, as the payment screen saves it.
 */
export const toPayment = internalMutation({
  args: {
    bill: v.string(), paid: v.number(), discount: v.optional(v.number()),
    mode: v.optional(v.union(v.literal('cash'), v.literal('upi'), v.literal('online'))),
    why: v.string(), confirm: v.optional(v.boolean()),
  },
  handler: async (ctx, { bill: number, paid, discount, mode, why, confirm }) => {
    if (!why.trim()) throw new Error('Say why the purchase becomes a payment.')
    const bill = (await readBills(ctx)).find((b: any) => String(b?.number) === number.replace(/^BILL-/, ''))
    if (!bill) throw new Error(`There is no bill ${number}.`)
    if (bill.kind !== 'purchase') throw new Error(`Bill ${number} is not a purchase.`)
    const money = Math.round(paid * 100) / 100
    const off = Math.round((discount ?? 0) * 100) / 100
    if (!(money > 0)) throw new Error('The payment must be more than 0.')
    if (off < 0 || off >= 1000) throw new Error('The discount must be from 0 to under 1000.')
    if (off > 0 && !(await ctx.db.query('ledgers').filter((q) => q.eq(q.field('name'), 'Discount Received')).first())) {
      throw new Error('There is no Discount Received account; save a discount once with setDiscount first.')
    }
    const cleared = Math.round((money + off) * 100) / 100
    const payMode = mode ?? (bill.paymentMode as 'cash' | 'upi' | 'online' | undefined) ?? 'cash'
    const plan = {
      bill: `BILL-${bill.number}`, party: bill.customerName, date: String(bill.date).slice(0, 10),
      from: `purchase ${bill.total}`, to: `payment ${money} ${payMode}`, ...(off ? { discount: off, cleared } : {}), why,
    }
    if (!confirm) return { dryRun: true, plan }
    const { paidAmount: _p, ...rest } = bill as any
    const notes = [String(bill.notes ?? '').trim(), `Was posted as a purchase of ${bill.total}; now the payment: ${why.trim()}`].filter(Boolean).join(' ')
    const res = await postBillWith(ctx, {
      bill: {
        ...rest, kind: 'payment', paid: false, paymentMode: payMode, notes,
        items: [{ id: `${bill.id}-1`, description: '', qty: 1, unit: 'Pc', amount: 0 }],
        total: cleared, moneyAmount: cleared, ...(off ? { discount: off } : {}),
      },
      attachments: bill.attachments ?? [], keepAsBill: true,
    })
    return { saved: true, plan, voucherId: res.voucherId }
  },
})

/**
 * The goods lines of a purchase posted as one amount, read off its slip
 * (owner, 6 Dec 2026: "generate the purchases as per these", Haryana slip 82).
 * The lines must come to the bill's total, so no balance moves. `photoFrom`
 * puts another bill's photo on it too, when one slip covers several bills.
 */
export const setItems = internalMutation({
  args: {
    bill: v.string(),
    items: v.array(v.object({ description: v.string(), qty: v.number(), unit: v.string(), amount: v.number() })),
    photoFrom: v.optional(v.string()),
    confirm: v.optional(v.boolean()),
  },
  handler: async (ctx, { bill: number, items, photoFrom, confirm }) => {
    const bills = await readBills(ctx)
    const find = (n: string) => bills.find((b: any) => String(b?.number) === n.replace(/^BILL-/, ''))
    const bill = find(number)
    if (!bill) throw new Error(`There is no bill ${number}.`)
    if (bill.kind !== 'purchase') throw new Error(`Bill ${number} is not a purchase.`)
    if (!items.length) throw new Error('Give at least one line.')
    for (const i of items) {
      if (!i.description.trim() || !(i.qty > 0) || !(i.amount > 0)) throw new Error(`"${i.description}": each line needs a name, a quantity and an amount.`)
    }
    const sum = Math.round(items.reduce((t, i) => t + i.amount, 0) * 100) / 100
    if (Math.abs(sum - Number(bill.total)) > 0.01) throw new Error(`The lines come to ${sum}, the bill is ${bill.total}.`)
    const from = photoFrom ? find(photoFrom) : null
    if (photoFrom && !from) throw new Error(`There is no bill ${photoFrom}.`)
    const have = new Set((bill.attachments ?? []).map((a: any) => a.storageId))
    const extra = (from?.attachments ?? []).filter((a: any) => !have.has(a.storageId)).map((a: any) => ({ ...a, kind: 'bill' }))
    const plan = {
      bill: `BILL-${bill.number}`, party: bill.customerName, date: String(bill.date).slice(0, 10), total: bill.total,
      lines: items.map((i) => `${i.description} ${i.qty} ${i.unit} = ${i.amount}`), photosAdded: extra.length,
    }
    if (!confirm) return { dryRun: true, plan }
    const attachments = [...(bill.attachments ?? []), ...extra]
    const res = await postBillWith(ctx, {
      bill: { ...bill, items: items.map((i, n) => ({ id: `${bill.id}-${n + 1}`, ...i, description: i.description.trim() })), attachments },
      attachments, keepAsBill: true,
    })
    return { saved: true, plan, voucherId: res.voucherId }
  },
})

/**
 * A bill given the newer photos of its slip from another bill: a later payment
 * slip carries the same pages, now complete. With replace, they take the place
 * of the bill's own pages, so WhatsApp sends the finished bill and not the
 * one before it was paid off (owner, 11 Dec 2026: Santosh Soni's SAL-0874 took
 * the pages of his receipt BILL-1366). The other bill keeps its photos.
 */
export const takePhotos = internalMutation({
  args: { bill: v.string(), from: v.string(), replace: v.optional(v.boolean()), confirm: v.optional(v.boolean()) },
  handler: async (ctx, { bill: number, from: fromNo, replace, confirm }) => {
    const bills = await readBills(ctx)
    const find = (n: string) => bills.find((b: any) => String(b?.number) === n.replace(/^BILL-/, ''))
    const bill = find(number)
    const from = find(fromNo)
    if (!bill) throw new Error(`There is no bill ${number}.`)
    if (!from) throw new Error(`There is no bill ${fromNo}.`)
    if (bill.ledgerId && from.ledgerId && bill.ledgerId !== from.ledgerId) throw new Error(`BILL-${bill.number} and BILL-${from.number} are not on the same account.`)
    const newer = (from.attachments ?? []).map((a: any) => ({ ...a, kind: 'bill' }))
    if (!newer.length) throw new Error(`Bill ${fromNo} has no photo.`)
    const kept = replace ? [] : (bill.attachments ?? [])
    const have = new Set(kept.map((a: any) => a.storageId))
    const attachments = [...kept, ...newer.filter((a: any) => !have.has(a.storageId))]
    const plan = {
      bill: `BILL-${bill.number}`, party: bill.customerName, from: `BILL-${from.number}`,
      photos: { before: (bill.attachments ?? []).length, after: attachments.length }, replace: !!replace,
    }
    if (!confirm) return { dryRun: true, plan }
    const res = await postBillWith(ctx, { bill: { ...bill, attachments }, attachments, keepAsBill: true })
    // Posting only ever adds photos to a voucher; in place of its own, the old
    // pages come off it too, or WhatsApp sends old and new together. Their
    // files are left in storage, not deleted.
    if (replace && res.voucherId) {
      const voucher = await ctx.db.get(res.voucherId as Id<'vouchers'>)
      if (voucher) {
        const keep = new Set(attachments.map((a: any) => String(a.storageId)))
        const idOf = (a: any) => String(typeof a === 'string' ? a : a.storageId)
        await ctx.db.patch(voucher._id, { attachments: (voucher.attachments ?? []).filter((a: any) => keep.has(idOf(a))), updatedAt: Date.now() })
      }
    }
    return { saved: true, plan, voucherId: res.voucherId }
  },
})

/**
 * A sale, or a pending goods return, put right from its slip: its goods lines (a round-off as a line with
 * `isRoundup`) and the money paid on the sale itself. The total is the lines'
 * sum, and any B/F on the bill is dropped, since the slip's money is posted as
 * one receipt of its own (owner, 9 Dec 2026, docs/post-all.md: a paid slip with
 * a B/F is ONE payment of the amount written, the sale has nothing paid).
 */
export const setSale = internalMutation({
  args: {
    bill: v.string(),
    items: v.array(v.object({
      description: v.string(), qty: v.number(), unit: v.string(), amount: v.number(),
      isRoundup: v.optional(v.boolean()),
    })),
    paid: v.number(),
    why: v.string(),
    confirm: v.optional(v.boolean()),
  },
  handler: async (ctx, { bill: number, items, paid, why, confirm }) => {
    if (!why.trim()) throw new Error('Say why the sale changes.')
    const bill = (await readBills(ctx)).find((b: any) => String(b?.number) === number.replace(/^BILL-/, ''))
    if (!bill) throw new Error(`There is no bill ${number}.`)
    // A customer's goods return is priced the same way, once its slip gives the
    // price (owner, 11 Dec 2026: Kapil Prasad's 5 telescopic sets, BILL-1019,
    // were filed unpriced on 3/12 and priced 3,800 on a later slip). Nothing
    // is paid on a return.
    const isReturn = bill.kind === 'return'
    if (bill.kind && bill.kind !== 'sale' && !isReturn) throw new Error(`Bill ${number} is not a sale or a goods return.`)
    if (isReturn && paid) throw new Error('Nothing is paid on a goods return: give paid 0.')
    if (!items.length) throw new Error('Give at least one line.')
    for (const i of items) {
      if (!i.description.trim() || !(i.qty > 0) || !i.amount) throw new Error(`"${i.description}": each line needs a name, a quantity and an amount.`)
      if (i.amount < 0 && !i.isRoundup) throw new Error(`"${i.description}": only a round-off line can be below 0.`)
    }
    const total = Math.round(items.reduce((t, i) => t + i.amount, 0) * 100) / 100
    if (!(total > 0)) throw new Error('The lines must come to more than 0.')
    const money = Math.round(paid * 100) / 100
    if (money < 0 || money > total) throw new Error(`Paid must be from 0 to the total ${total}.`)
    const plan = {
      bill: `BILL-${bill.number}`, party: bill.customerName, date: String(bill.date).slice(0, 10),
      from: { total: bill.total, paid: Number(bill.paidAmount ?? (bill.paid ? bill.total : 0)) || 0, bf: bill.bf ?? 0 },
      to: { total, paid: money, bf: 0 },
      lines: items.map((i) => `${i.description} ${i.qty} ${i.unit} = ${i.amount}`), why,
    }
    if (!confirm) return { dryRun: true, plan }
    const { bf: _bf, bfPaid: _bfPaid, ...rest } = bill as any
    const notes = [String(bill.notes ?? '').trim(), `Put right ${new Date().toISOString().slice(0, 10)}: ${why.trim()}`].filter(Boolean).join(' ')
    const res = await postBillWith(ctx, {
      bill: {
        ...rest, notes, total, paid: money > 0, paidAmount: money,
        items: items.map((i, n) => ({ id: `${bill.id}-${n + 1}`, ...i, description: i.description.trim() })),
      },
      attachments: bill.attachments ?? [], keepAsBill: true,
    })
    return { saved: true, plan, voucherId: res.voucherId }
  },
})

/**
 * Links to stored files by their ids, to look at the photo a voucher holds
 * (its `attachments[].storageId`) from the command line, as `billFlow:photoUrls`
 * does for a bill card. A missing file comes back as null.
 */
export const fileUrls = internalQuery({
  args: { ids: v.array(v.id('_storage')) },
  handler: async (ctx, { ids }) => {
    if (ids.length > 500) throw new Error('At most 500 files a call.')
    return Promise.all(ids.map(async (id) => ({ id, url: await ctx.storage.getUrl(id) })))
  },
})

/** Upload links for photos kept on the shop PC (a statement page, a priced slip). */
export const uploadUrls = internalMutation({
  args: { count: v.number() },
  handler: async (ctx, { count }) => {
    const urls: string[] = []
    for (let i = 0; i < Math.min(Math.max(count, 0), 20); i++) urls.push(await ctx.storage.generateUploadUrl())
    return urls
  },
})

/**
 * Takes a second photo of the same paper off a bill (owner, 11 Dec 2026: "both
 * attached bills are same i wanna remove old one" ... "in all ledgers").
 * Off the bill card, its bill flows and its voucher. Unlike bills:removeImage,
 * the photo does not go back to the voucher queue: it is a copy, not a paper
 * waiting to be filed. Its file is deleted only when no other bill holds it.
 * Keep a copy of the photo before running it: docs/duplicate-photos.md.
 */
export const dropPhoto = internalMutation({
  args: { bill: v.string(), storageId: v.id('_storage'), confirm: v.optional(v.boolean()) },
  handler: async (ctx, { bill: number, storageId, confirm }) => {
    const bill = (await readBills(ctx)).find((b: any) => String(b?.number) === number.replace(/^BILL-/, ''))
    if (!bill) throw new Error(`There is no bill ${number}.`)
    const idOf = (a: any) => String(typeof a === 'string' ? a : a.storageId)
    const has = (docs: any[] = []) => docs.some((a) => idOf(a) === storageId)
    const without = (docs: any[] = []) => docs.filter((a) => idOf(a) !== storageId)
    const voucherId = bill.voucherId ? ctx.db.normalizeId('vouchers', String(bill.voucherId)) : null
    const voucher = voucherId ? await ctx.db.get(voucherId) : null
    const flows = (await ctx.db.query('billFlows').withIndex('by_bill', (q) => q.eq('billId', String(bill.id))).collect())
      .filter((f) => f.photos.includes(storageId))
    const plan = {
      bill: `BILL-${bill.number}`, party: bill.customerName,
      card: { before: (bill.attachments ?? []).length, after: without(bill.attachments).length },
      voucher: voucher ? { before: voucher.attachments.length, after: without(voucher.attachments).length } : null,
      flows: flows.length,
    }
    if (!has(bill.attachments) && !(voucher && has(voucher.attachments)) && !flows.length) throw new Error(`BILL-${bill.number} does not hold that photo.`)
    if (!confirm) return { dryRun: true, plan }
    const now = Date.now()
    if (has(bill.attachments)) await writeBills(ctx, [{ ...bill, attachments: without(bill.attachments), updatedAt: now }])
    if (voucher && has(voucher.attachments)) await ctx.db.patch(voucher._id, { attachments: without(voucher.attachments), updatedAt: now })
    for (const flow of flows) await ctx.db.patch(flow._id, { photos: flow.photos.filter((id) => id !== storageId), updatedAt: now,
      history: [...flow.history, { at: now, action: 'Second photo of the same paper taken off' }] })
    await deleteUnreferencedFiles(ctx, [storageId])
    return { removed: true, plan, fileDeleted: !(await ctx.db.system.get(storageId)) }
  },
})
