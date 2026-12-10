import { v } from 'convex/values'
import { mutation, query } from './lib/guarded'
import { internalQuery, type QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'

/**
 * Each sale bill to the customer's own WhatsApp chat, from the shop's number.
 *
 * The shop has always kept its bills on WhatsApp, each in the party's chat.
 * The books keep every bill too, so the books stay the record and WhatsApp is
 * where a copy goes: the shop PC (print-server, signed in to the shop's
 * WhatsApp) asks here for the sales that are due, sends each one, and says
 * how it went.
 *
 * - Only sales, priced or not: a bill not priced yet goes as it is, its
 *   photo (the owner asked for that). A
 *   supplier's bill came from the supplier; it stays in the books.
 * - Only bills made after the sending was switched on: older ones are shared
 *   by hand, a party at a time (Share all bills in Shiv Accounts), because
 *   sending hundreds at once is what gets a WhatsApp number blocked.
 * - A bill waits a while after it was last saved (the shop PC says how long),
 *   so one typed wrong can be put right or deleted before it goes. A deleted
 *   bill is in the trash, not in the vouchers, and is never sent.
 * - Only the photos taken of a bill go, as they are. A computer-made bill is
 *   never sent (the owner, 3 Dec 2026): not one typed in the panel and drawn,
 *   nor a PDF. A sale with no photo waits until one is attached. Quotations
 *   are the exception: they are made here and only sent when asked for.
 *
 * - A new customer's first bill of one or two items is not sent (the owner,
 *   4 Dec 2026): `due` marks a first bill (firstBill), the sender has its
 *   items counted (ai.itemRows) and records it as skipped.
 *
 * Sent once: a row here per bill says it went, or why it did not (no mobile,
 * not on WhatsApp), and a failed one is tried again a few times.
 */

const SETTINGS_KEY = 'shop'
const TRIES = 3
const DAY = 86_400_000
const IST = 19_800_000
/** Midnight in India, before a moment. */
const dayStart = (ms: number) => Math.floor((ms + IST) / DAY) * DAY - IST

const bare = (name: string | undefined) => String(name ?? '').replace(/^m\/s\.?\s+/i, '').trim()
const label = (abbr: string, no: number) => `${abbr}-${String(no).padStart(4, '0')}`
// W/B and No Name are walk-in accounts: each represents many people, not one
// WhatsApp contact. The buyer's number is asked for at the time of sending.
const isWalkIn = (name: string | undefined) => /^(w\/?b|no ?name)$/i.test(bare(name))
const mobile = (phone: string | undefined) => String(phone ?? '').replace(/\D/g, '')
const hasMobile = (phone: string | undefined) => /\d{10}/.test(mobile(phone))
/**
 * The mobile numbers written in a bill's note, as typed off the slip. Only ever
 * offered to the person sending: the automatic sender never uses one.
 */
const slipPhones = (note: string | undefined) => [...new Set(
  [...String(note ?? '').matchAll(/(?<!\d)(?:\+?91[\s-]?|0)?([6-9]\d{4}[\s-]?\d{5})(?!\d)/g)].map((m) => mobile(m[1])),
)]

type Attachment = Doc<'vouchers'>['attachments'][number]

/** "QTN-4" for quotation Q-4, as the bill screen's quotation list labels it. */
const quoteLabel = (number: unknown) => `QTN-${String(number ?? '').replace(/^Q-/, '')}`

type QuoteBill = { id: string; kind?: string; number?: string; date: string; total?: number; customerName?: string; customerPhone?: string; attachments?: unknown[]; deleted?: boolean; workOrder?: boolean }
/**
 * An open quotation to a customer. A mechanic's visit order is kept as a
 * quotation with no price yet (workOrder): it is the shop's own paper, not one.
 */
const isOpenQuote = (bill: QuoteBill | undefined): bill is QuoteBill =>
  !!bill && bill.kind === 'quotation' && !bill.deleted && !bill.workOrder
/** An open quotation, by its bill id; null once it is deleted or sold. */
async function quoteBill(ctx: QueryCtx, billId: string): Promise<QuoteBill | null> {
  const row = await ctx.db.query('bills').withIndex('by_bill', (q) => q.eq('billId', billId)).unique()
  const bill = row?.bill as QuoteBill | undefined
  return isOpenQuote(bill) ? bill : null
}
async function photosOf(ctx: QueryCtx, docs: Attachment[]) {
  const out = []
  for (const d of docs) {
    const storageId = typeof d === 'string' ? d : d.storageId
    const meta = await ctx.db.system.get(storageId)
    const url = await ctx.storage.getUrl(storageId)
    if (url) out.push({ url, contentType: meta?.contentType ?? null, kind: typeof d === 'string' ? 'bill' : d.kind })
  }
  return out
}

/** The photos taken of a bill: what is sent of a voucher. A PDF is computer-made. */
async function takenPhotos(ctx: QueryCtx, vch: Doc<'vouchers'>) {
  return (await photosOf(ctx, vch.attachments)).filter((p) => !/pdf/i.test(p.contentType ?? ''))
}
const NO_PHOTO = 'No photo of the bill'

/**
 * The papers a customer can be sent by hand: a sale and the receipts, refunds
 * and returns that go with it. The automatic sender stays with sales only. A
 * purchase or a payment out is the shop's own paper with a supplier.
 */
const SENDABLE = new Set(['Sale', 'Receipt', 'Refund', 'Advance', 'Goods Return', 'Discount'])
async function typesOf(ctx: QueryCtx) {
  return new Map((await ctx.db.query('voucherTypes').collect()).map((t) => [String(t._id), t]))
}

/**
 * A new customer's first bill: nothing earlier in the books for them, and their
 * account opened about the time of this sale, not one carried over with an
 * opening balance or made long before. A bill is often typed days after the
 * sale and its account made a few days before it (4 Dec 2026: 4 to 8 days),
 * so the account is measured against the sale's date, with 10 days' room.
 */
async function isFirstBill(ctx: QueryCtx, vch: Doc<'vouchers'>, party: Doc<'ledgers'>) {
  if (party.openingBalance) return false
  if (party._creationTime < vch.date - 10 * DAY) return false
  const theirs = await ctx.db.query('vouchers').withIndex('by_party', (q) => q.eq('partyLedgerId', party._id)).collect()
  return !theirs.some((o) => o._id !== vch._id && o.createdAt < vch.createdAt)
}

/** The photos of one sale, for counting its items (ai.itemRows). */
export const billPhotos = internalQuery({
  args: { voucherId: v.id('vouchers') },
  handler: async (ctx, { voucherId }) => {
    const vch = await ctx.db.get(voucherId)
    return vch ? (await takenPhotos(ctx, vch)).map((p) => p.url) : []
  },
})

/** Why a bill was marked sent by hand. Only "Already sent" says it reached WhatsApp. */
const markReason = v.optional(v.union(v.literal('Already sent'), v.literal('O/A'), v.literal('W/B'), v.literal('No WhatsApp')))
const reached = (row: { status: string; reason?: string }) =>
  row.status === 'sent' && row.reason !== 'O/A' && row.reason !== 'W/B' && row.reason !== 'No WhatsApp'

/** Put back by hand and still to go: waiting, or failed with tries left. */
const isPutBack = (row: Doc<'billWhatsApp'>) =>
  row.status === 'queued' || (row.requeued === true && row.status === 'failed' && row.attempts < TRIES)

async function settingsOf(ctx: QueryCtx) {
  return await ctx.db.query('settings').withIndex('by_key', (q) => q.eq('key', SETTINGS_KEY)).unique()
}

/**
 * The sales due to go, for the shop PC: sales saved after the sending
 * was switched on and not touched since `before`, to a customer with a phone,
 * not yet sent. With them, whether sending is on and how many went today.
 */
export const due = query({
  args: { before: v.number(), limit: v.optional(v.number()) },
  handler: async (ctx, { before, limit = 1 }) => {
    const settings = await settingsOf(ctx)
    const on = settings?.billWhatsAppOn === true
    const from = settings?.billWhatsAppFrom ?? 0
    const sentToday = (
      await ctx.db.query('billWhatsApp').withIndex('by_at', (q) => q.gte('at', dayStart(before))).collect()
    ).filter(reached).length
    // A person may choose one waiting bill to go now without enabling the
    // automatic sender. The request lives in the same one-row-per-voucher log
    // that records an actual send, so every device and the service see it.
    const rows = await ctx.db.query('billWhatsApp').collect()
    const requests = rows.filter((row) => row.status === 'requested')
    // Walk-in numbers already sent a bill: a walk-in is new until then.
    const walkInsSent = new Set(rows.filter((row) => reached(row) && row.requestedPhone).map((row) => mobile(row.requestedPhone).slice(-10)))
    const requested = new Set(requests.map((row) => String(row.voucherId)))
    // One asked for ahead of time waits for its hour (the service asks again
    // every half minute, so no computer in the shop has to be on for it).
    const ready = requests.filter((row) => (row.notBefore ?? 0) <= Date.now())
    // Quotations asked for by hand go first, in the order they were asked.
    const quoteAsks = (await ctx.db.query('quoteWhatsApp').collect())
      .filter((row) => row.status === 'requested')
      .sort((a, b) => a.at - b.at)

    if ((!on || !from) && requested.size === 0 && !quoteAsks.length && !(on && rows.some(isPutBack))) return { on, sentToday, items: [] }

    const items = []
    for (const ask of quoteAsks) {
      if (items.length >= limit) break
      const bill = await quoteBill(ctx, ask.billId)
      if (!bill || !/\d{10}/.test(mobile(ask.requestedPhone))) continue
      const photos = await photosOf(ctx, (bill.attachments ?? []) as Attachment[])
      items.push({
        billId: ask.billId,
        label: quoteLabel(bill.number),
        kind: 'Quotation',
        date: Date.parse(bill.date),
        amount: typeof bill.total === 'number' ? bill.total : null,
        name: bare(bill.customerName),
        phone: ask.requestedPhone,
        photos,
        bill: photos.length ? null : bill,
        tries: ask.attempts,
        onDemand: true,
        newChat: ask.greet === true,
        shared: false,
      })
    }

    const types = await typesOf(ctx)
    const sale = [...types.values()].find((t) => t.name === 'Sale')
    if (!sale) return { on, sentToday, items: [] }
    // Asked for by hand: looked up one by one, so a sale from before the
    // sending was switched on can go too, and a receipt (Older bills on the
    // panel's page).
    const asked = (await Promise.all(ready.map((row) => ctx.db.get(row.voucherId))))
      .filter((vch): vch is Doc<'vouchers'> => !!vch && SENDABLE.has(types.get(String(vch.typeId))?.name ?? ''))
      .sort((a, b) => a.createdAt - b.createdAt)
    // The automatic queue: only sales made after it was switched on, read by when
    // they were typed: a slip can carry a date weeks old.
    const automatic = on && from ? (
      await ctx.db.query('vouchers').withIndex('by_creation_time', (q) => q.gte('_creationTime', from - DAY)).collect()
    ).filter((vch) => vch.typeId === sale._id && vch.createdAt >= from &&
      !requested.has(String(vch._id)) && Math.max(vch.createdAt, vch.updatedAt) <= before)
      .sort((a, b) => a.createdAt - b.createdAt) : []
    // One put back by hand from before the sending was switched on is not in
    // that read: it is looked up by its row.
    const inAutomatic = new Set(automatic.map((vch) => String(vch._id)))
    const putBack = on ? (await Promise.all(
      rows.filter((row) => isPutBack(row) && !inAutomatic.has(String(row.voucherId))).map((row) => ctx.db.get(row.voucherId)),
    )).filter((vch): vch is Doc<'vouchers'> => !!vch && SENDABLE.has(types.get(String(vch.typeId))?.name ?? '') &&
      Math.max(vch.createdAt, vch.updatedAt) <= before) : []
    // A specifically requested bill comes before the automatic queue.
    const candidates = [...asked, ...putBack, ...automatic]

    for (const vch of candidates) {
      if (items.length >= limit) break
      const done = await ctx.db.query('billWhatsApp').withIndex('by_voucher', (q) => q.eq('voucherId', vch._id)).unique()
      const onDemand = done?.status === 'requested'
      if (done && !onDemand && done.status !== 'queued' && (done.status !== 'failed' || done.attempts >= TRIES)) continue
      const party = await ctx.db.get(vch.partyLedgerId)
      const phone = onDemand ? done?.requestedPhone ?? party?.phone : party?.phone
      // A shared walk-in account is never sent automatically. Its one-off
      // request has the actual buyer's number supplied from the panel.
      if (!party || (isWalkIn(party.name) && !onDemand) || !/\d{10}/.test(mobile(phone))) continue
      const photos = await takenPhotos(ctx, vch)
      // With no photo a sale waits for one. Asked for by hand, it is handed over
      // with nothing to send, and the sender records that it was not sent.
      if (!photos.length && !onDemand) continue
      const type = types.get(String(vch.typeId))!
      items.push({
        voucherId: vch._id,
        label: label(type.abbr, vch.voucherNo),
        // Sale, Receipt…: the note under it says which.
        kind: type.name,
        date: vch.date,
        amount: vch.amount ?? null,
        name: bare(party.name),
        phone,
        photos,
        bill: null,
        tries: done?.attempts ?? 0,
        onDemand,
        // Only when the counter said so for this send: the sender cannot see
        // which numbers the owner already has a chat with.
        newChat: onDemand && done?.greet === true,
        shared: isWalkIn(party.name),
        // A new customer's first bill: one of one or two items is not sent
        // (the sender counts them), asked for by hand or not. A walk-in is
        // new while their number has not been sent a bill.
        firstBill: done?.requeued ? false : isWalkIn(party.name)
          ? !walkInsSent.has(mobile(phone).slice(-10))
          : await isFirstBill(ctx, vch, party),
      })
    }
    return { on, sentToday, items }
  },
})

/** How a bill's sending went, from the shop PC: a voucher's, or a quotation's by its bill. */
export const record = mutation({
  args: {
    voucherId: v.optional(v.id('vouchers')),
    billId: v.optional(v.string()),
    status: v.union(v.literal('sent'), v.literal('skipped'), v.literal('failed')),
    to: v.optional(v.string()),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, { voucherId, billId, status, to, reason }) => {
    const at = Date.now()
    const fields = { status, at, ...(to ? { to } : {}), reason: reason?.slice(0, 300) }
    if (billId) {
      const row = await ctx.db.query('quoteWhatsApp').withIndex('by_bill', (q) => q.eq('billId', billId)).unique()
      if (row) await ctx.db.patch(row._id, { ...fields, attempts: row.attempts + 1 })
      else await ctx.db.insert('quoteWhatsApp', { billId, ...fields, attempts: 1 })
      return
    }
    if (!voucherId) throw new Error('Say which bill this was.')
    const row = await ctx.db.query('billWhatsApp').withIndex('by_voucher', (q) => q.eq('voucherId', voucherId)).unique()
    if (row) await ctx.db.patch(row._id, { ...fields, attempts: row.attempts + 1 })
    else await ctx.db.insert('billWhatsApp', { voucherId, ...fields, attempts: 1 })
  },
})

/**
 * Sending switched on or off. Switched on, it sends the bills made from that
 * moment: the ones before it are not sent by this.
 */
export const setOn = mutation({
  args: { on: v.boolean() },
  handler: async (ctx, { on }) => {
    const row = await settingsOf(ctx)
    const now = Date.now()
    const fields = on
      ? { billWhatsAppOn: true, billWhatsAppFrom: row?.billWhatsAppOn ? row.billWhatsAppFrom ?? now : now }
      : { billWhatsAppOn: false }
    if (row) await ctx.db.patch(row._id, { ...fields, updatedAt: now })
    else await ctx.db.insert('settings', { key: SETTINGS_KEY, ...fields, updatedAt: now })
  },
})

/** Where the sending stands: switched on since when, and what went lately. */
export const status = query({
  args: {},
  handler: async (ctx) => {
    const settings = await settingsOf(ctx)
    const recent = await ctx.db.query('billWhatsApp').withIndex('by_at').order('desc').take(30)
    return {
      on: settings?.billWhatsAppOn === true,
      from: settings?.billWhatsAppFrom ?? null,
      recent: await Promise.all(recent.map(async (r) => {
        const vch = await ctx.db.get(r.voucherId)
        const party = vch ? await ctx.db.get(vch.partyLedgerId) : null
        return { voucherId: r.voucherId, status: r.status, at: r.at, to: r.to ?? '', reason: r.reason ?? '', attempts: r.attempts, name: bare(party?.name), voucherNo: vch?.voucherNo ?? null }
      })),
    }
  },
})

/**
 * The panel's WhatsApp page: whether sending is on, the sales still to go
 * (and why one cannot), and what was sent, skipped or failed lately.
 */
export const queue = query({
  args: {},
  handler: async (ctx) => {
    const settings = await settingsOf(ctx)
    const from = settings?.billWhatsAppFrom ?? null
    const types = await typesOf(ctx)
    const sale = [...types.values()].find((t) => t.name === 'Sale')
    const labelOf = (vch: Doc<'vouchers'>) => label(types.get(String(vch.typeId))?.abbr ?? '', vch.voucherNo)
    const waiting = []
    if (sale) {
      const recent = from ? (
        await ctx.db.query('vouchers').withIndex('by_creation_time', (q) => q.gte('_creationTime', from - DAY)).collect()
      ).filter((vch) => vch.typeId === sale._id && vch.createdAt >= from) : []
      // An older bill asked for by hand waits here too until it has gone.
      const seen = new Set(recent.map((vch) => String(vch._id)))
      const asked = (await Promise.all(
        (await ctx.db.query('billWhatsApp').collect())
          .filter((row) => (row.status === 'requested' || isPutBack(row)) && !seen.has(String(row.voucherId)))
          .map((row) => ctx.db.get(row.voucherId)),
      )).filter((vch): vch is Doc<'vouchers'> => !!vch && SENDABLE.has(types.get(String(vch.typeId))?.name ?? ''))
      const candidates = [...recent, ...asked].sort((a, b) => b.createdAt - a.createdAt)
      for (const vch of candidates) {
        const done = await ctx.db.query('billWhatsApp').withIndex('by_voucher', (q) => q.eq('voucherId', vch._id)).unique()
        if (done && done.status !== 'requested' && done.status !== 'queued' && (done.status !== 'failed' || done.attempts >= TRIES)) continue
        const party = await ctx.db.get(vch.partyLedgerId)
        const shared = isWalkIn(party?.name)
        // No number to use from the account: one is typed when it is sent.
        const ask = shared || !hasMobile(party?.phone)
        const sendable = (await takenPhotos(ctx, vch)).length > 0
        waiting.push({
          voucherId: vch._id,
          partyLedgerId: vch.partyLedgerId,
          label: labelOf(vch),
          name: bare(party?.name),
          phone: shared ? '' : party?.phone ?? '',
          amount: vch.amount ?? null,
          savedAt: Math.max(vch.createdAt, vch.updatedAt),
          // Why it is not going yet, when something stops it.
          held: !sendable ? NO_PHOTO : ask && !shared ? 'No mobile number on the account' : null,
          // Whether it can be sent by hand, with a number typed if need be.
          sendable,
          needsRecipient: ask,
          slipPhones: ask ? slipPhones(vch.narration) : [],
          tries: done?.attempts ?? 0,
          lastError: done?.status === 'failed' ? done.reason ?? '' : '',
          requested: done?.status === 'requested',
          notBefore: done?.status === 'requested' ? done.notBefore ?? null : null,
        })
      }
    }
    const recent = (await ctx.db.query('billWhatsApp').withIndex('by_at').order('desc').take(60))
      .filter((row) => row.status !== 'requested' && row.status !== 'queued')
    return {
      on: settings?.billWhatsAppOn === true,
      from,
      waiting,
      recent: await Promise.all(recent.map(async (r) => {
        const vch = await ctx.db.get(r.voucherId)
        const party = vch ? await ctx.db.get(vch.partyLedgerId) : null
        return {
          voucherId: r.voucherId, status: r.status, at: r.at, reason: r.reason ?? '', attempts: r.attempts, markedSent: r.markedSent === true,
          name: bare(party?.name), label: vch ? labelOf(vch) : 'Deleted bill',
          amount: vch?.amount ?? null,
        }
      })),
    }
  },
})

/** What one bill will go as, to look at before pressing Send: the photos taken of it. */
export const preview = query({
  args: { voucherId: v.id('vouchers') },
  handler: async (ctx, { voucherId }) => {
    const vch = await ctx.db.get(voucherId)
    if (!vch) return null
    const party = await ctx.db.get(vch.partyLedgerId)
    // The account's number, shown in the Send dialog beside the bill.
    return { photos: await takenPhotos(ctx, vch), date: vch.date, phone: isWalkIn(party?.name) ? '' : party?.phone ?? '' }
  },
})

/**
 * One customer's sales, newest first, for sending a bill from before the
 * automatic sending began, one at a time: each with what happened to it on
 * WhatsApp, if anything.
 */
export const older = query({
  args: { partyLedgerId: v.id('ledgers') },
  handler: async (ctx, { partyLedgerId }) => {
    const types = await typesOf(ctx)
    const party = await ctx.db.get(partyLedgerId)
    const papers = (await ctx.db.query('vouchers').withIndex('by_party', (q) => q.eq('partyLedgerId', partyLedgerId)).collect())
      .filter((vch) => SENDABLE.has(types.get(String(vch.typeId))?.name ?? ''))
      .sort((a, b) => b.date - a.date || b.createdAt - a.createdAt)
    return await Promise.all(papers.map(async (vch) => {
      const done = await ctx.db.query('billWhatsApp').withIndex('by_voucher', (q) => q.eq('voucherId', vch._id)).unique()
      const type = types.get(String(vch.typeId))!
      return {
        voucherId: vch._id,
        label: label(type.abbr, vch.voucherNo),
        kind: type.name,
        hasPicture: (await takenPhotos(ctx, vch)).length > 0,
        date: vch.date,
        amount: vch.amount ?? null,
        name: bare(party?.name),
        phone: party?.phone ?? '',
        needsRecipient: isWalkIn(party?.name) || !hasMobile(party?.phone),
        slipPhones: isWalkIn(party?.name) || !hasMobile(party?.phone) ? slipPhones(vch.narration) : [],
        final: vch.status === 'final',
        status: done?.status ?? null,
        at: done?.at ?? null,
        markedSent: done?.markedSent === true,
        reason: done?.reason ?? '',
      }
    }))
  },
})

/** A bill sent, skipped or given up on, put back in the waiting list to go again. */
export const requeue = mutation({
  args: { voucherId: v.id('vouchers') },
  handler: async (ctx, { voucherId }) => {
    const row = await ctx.db.query('billWhatsApp').withIndex('by_voucher', (q) => q.eq('voucherId', voucherId)).unique()
    if (!row || row.status === 'requested' || row.status === 'queued') return
    await ctx.db.patch(row._id, { status: 'queued', requeued: true, attempts: 0, at: Date.now(), reason: undefined, markedSent: undefined, greet: undefined, notBefore: undefined })
  },
})

/**
 * Takes back a mark by hand made a moment ago. A bill the automatic sender
 * would have anyway is left as it was, still under its rules (a new customer's
 * small first bill is not sent); an older one goes back as put in the queue.
 */
export const unmark = mutation({
  args: { voucherId: v.id('vouchers') },
  handler: async (ctx, { voucherId }) => {
    const row = await ctx.db.query('billWhatsApp').withIndex('by_voucher', (q) => q.eq('voucherId', voucherId)).unique()
    if (!row?.markedSent) return
    const from = (await settingsOf(ctx))?.billWhatsAppFrom
    const voucher = await ctx.db.get(voucherId)
    const type = voucher ? await ctx.db.get(voucher.typeId) : null
    if (from && voucher && type?.name === 'Sale' && voucher.createdAt >= from && !row.requeued) await ctx.db.delete(row._id)
    else await ctx.db.patch(row._id, { status: 'queued', requeued: true, attempts: 0, at: Date.now(), reason: undefined, markedSent: undefined })
  },
})

/** As requeue but forgetting the row: kept for a panel opened before it. */
export const sendAgain = mutation({
  args: { voucherId: v.id('vouchers') },
  handler: async (ctx, { voucherId }) => {
    const row = await ctx.db.query('billWhatsApp').withIndex('by_voucher', (q) => q.eq('voucherId', voucherId)).unique()
    if (row) await ctx.db.delete(row._id)
  },
})

/**
 * Explicitly send one eligible waiting sale, without enabling automatic
 * WhatsApp bills. The linked service picks this request up immediately.
 */
export const requestNow = mutation({
  args: { voucherId: v.id('vouchers'), phone: v.optional(v.string()), newNumber: v.optional(v.boolean()), notBefore: v.optional(v.number()) },
  handler: async (ctx, { voucherId, phone, newNumber, notBefore }) => {
    // Any sale or receipt, however old: a person asked for this one. Only the
    // automatic sender is held to the sales made after it was switched on.
    const voucher = await ctx.db.get(voucherId)
    const type = voucher ? await ctx.db.get(voucher.typeId) : null
    if (!voucher || !SENDABLE.has(type?.name ?? '')) throw new Error('Only a customer\'s bill or receipt can be sent on WhatsApp.')
    const party = await ctx.db.get(voucher.partyLedgerId)
    const ask = isWalkIn(party?.name) || !hasMobile(party?.phone)
    const requestedPhone = mobile(phone)
    // The Send dialog shows the number beside the bill to check: one put right
    // there goes for this bill only, the account's number stays (owner, 10 Dec 2026).
    if ((ask || requestedPhone) && !/^(91|0)?\d{10}$/.test(requestedPhone)) throw new Error('Enter this customer\'s 10-digit WhatsApp number.')

    if (!(await takenPhotos(ctx, voucher)).length) throw new Error('This bill has no photo. Only a photo of the bill is sent on WhatsApp.')

    const row = await ctx.db.query('billWhatsApp').withIndex('by_voucher', (q) => q.eq('voucherId', voucherId)).unique()
    if (row?.status === 'requested') throw new Error('This bill is already being sent.')
    // A bill already sent goes again only when asked: an older bill picked
    // from its party's list is asked for on purpose, so the earlier row gives way.
    const fields = { status: 'requested' as const, attempts: 0, at: Date.now(), greet: newNumber === true, notBefore, reason: undefined, markedSent: undefined, requestedPhone: requestedPhone || undefined }
    if (row) await ctx.db.patch(row._id, fields)
    else await ctx.db.insert('billWhatsApp', { voucherId, ...fields })
  },
})

/** Records a bill shared outside this sender, so it leaves the waiting list. */
export const markSent = mutation({
  args: { voucherId: v.id('vouchers'), reason: markReason },
  handler: async (ctx, { voucherId, reason = 'Already sent' }) => {
    const settings = await settingsOf(ctx)
    const from = settings?.billWhatsAppFrom
    const [sale, voucher] = await Promise.all([
      ctx.db.query('voucherTypes').withIndex('by_name', (q) => q.eq('name', 'Sale')).unique(),
      ctx.db.get(voucherId),
    ])
    const row = await ctx.db.query('billWhatsApp').withIndex('by_voucher', (q) => q.eq('voucherId', voucherId)).unique()
    // In the list: a sale made since the sending was switched on, or any paper
    // with a row here (one put back or asked for by hand, however old).
    const automatic = !!from && !!sale && voucher?.typeId === sale._id && voucher.createdAt >= from
    if (!voucher || (!row && !automatic)) throw new Error('This bill is not in the WhatsApp sending list.')
    if (row?.status === 'sent') return
    const fields = { status: 'sent' as const, attempts: row?.attempts ?? 0, at: Date.now(), reason, markedSent: true }
    if (row) await ctx.db.patch(row._id, fields)
    else await ctx.db.insert('billWhatsApp', { voucherId, ...fields })
  },
})

/** The bills sent lately, voucher and when: the panel's day book marks them. */
export const sent = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query('billWhatsApp').withIndex('by_at').order('desc').take(3000)
    return rows.filter(reached).map((r) => ({ voucherId: r.voucherId, at: r.at }))
  },
})

/** When each of these vouchers went to WhatsApp, for the screens that show a bill. */
export async function sentAt(ctx: QueryCtx, voucherIds: Id<'vouchers'>[]) {
  const out = new Map<string, number>()
  for (const id of new Set(voucherIds)) {
    const row = await ctx.db.query('billWhatsApp').withIndex('by_voucher', (q) => q.eq('voucherId', id)).unique()
    if (row && reached(row)) out.set(String(id), row.at)
  }
  return out
}

/**
 * The open quotations, newest first, for sending one by hand: each with the
 * customer's number and what happened to it on WhatsApp, if anything. A
 * quotation is never sent on its own.
 */
export const quotes = query({
  args: {},
  handler: async (ctx) => {
    const open = (await ctx.db.query('bills').collect())
      .map((row) => row.bill as QuoteBill)
      .filter(isOpenQuote)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    return await Promise.all(open.map(async (bill) => {
      const done = await ctx.db.query('quoteWhatsApp').withIndex('by_bill', (q) => q.eq('billId', bill.id)).unique()
      return {
        billId: bill.id,
        label: quoteLabel(bill.number),
        name: bare(bill.customerName),
        phone: bill.customerPhone ?? '',
        date: bill.date,
        amount: typeof bill.total === 'number' ? bill.total : null,
        status: done?.status ?? null,
        at: done?.at ?? null,
        reason: done?.reason ?? '',
        markedSent: done?.markedSent === true,
      }
    }))
  },
})

/** Records a quotation shared outside this sender, so it shows as sent. */
export const markQuoteSent = mutation({
  args: { billId: v.string(), reason: markReason },
  handler: async (ctx, { billId, reason = 'Already sent' }) => {
    if (!(await quoteBill(ctx, billId))) throw new Error('This quotation is no longer open: it was deleted or sold.')
    const row = await ctx.db.query('quoteWhatsApp').withIndex('by_bill', (q) => q.eq('billId', billId)).unique()
    if (row?.status === 'requested') throw new Error('This quotation is being sent now.')
    if (row?.status === 'sent') return
    const fields = { status: 'sent' as const, attempts: row?.attempts ?? 0, at: Date.now(), reason, markedSent: true }
    if (row) await ctx.db.patch(row._id, fields)
    else await ctx.db.insert('quoteWhatsApp', { billId, ...fields })
  },
})

/** What one quotation will go as: its photos, or the quotation drawn as it prints. */
export const quotePreview = query({
  args: { billId: v.string() },
  handler: async (ctx, { billId }) => {
    const bill = await quoteBill(ctx, billId)
    if (!bill) return null
    const photos = await photosOf(ctx, (bill.attachments ?? []) as Attachment[])
    return { photos, bill: photos.length ? null : bill }
  },
})

/** Send one quotation to the customer's WhatsApp: the number typed, else the one on it. */
export const requestQuote = mutation({
  args: { billId: v.string(), phone: v.optional(v.string()), newNumber: v.optional(v.boolean()) },
  handler: async (ctx, { billId, phone, newNumber }) => {
    const bill = await quoteBill(ctx, billId)
    if (!bill) throw new Error('This quotation is no longer open: it was deleted or sold.')
    const requestedPhone = mobile(phone) || mobile(bill.customerPhone)
    if (!/\d{10}/.test(requestedPhone)) throw new Error('Enter the customer\'s 10-digit WhatsApp number.')
    const row = await ctx.db.query('quoteWhatsApp').withIndex('by_bill', (q) => q.eq('billId', billId)).unique()
    if (row?.status === 'requested') throw new Error('This quotation is already being sent.')
    const fields = { status: 'requested' as const, attempts: 0, at: Date.now(), greet: newNumber === true, requestedPhone, reason: undefined, markedSent: undefined }
    if (row) await ctx.db.patch(row._id, fields)
    else await ctx.db.insert('quoteWhatsApp', { billId, ...fields })
  },
})
