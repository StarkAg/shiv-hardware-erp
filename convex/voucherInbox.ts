import { internalMutation, internalQuery } from './_generated/server'
import type { MutationCtx, QueryCtx } from './_generated/server'
import { mutation, query } from './lib/guarded'
import { v } from 'convex/values'
import { internal } from './_generated/api'
import { nextVoucherPhotoNo } from './lib/numbering'
import { deleteUnreferencedFiles } from './lib/attachmentFiles'
import { postBillWith } from './billLedger'
import { findParty } from './lib/parties'
import { readBills, writeBills } from './lib/billRows'
import type { Id } from './_generated/dataModel'

/**
 * A reading asked for by hand (Read again) waits until the bill has been quiet
 * this long: a bill of three sheets is shot as three photos a few seconds apart.
 */
const QUIET_MS = 12_000

/** What a tile and the bill form are told about a reading. */
function readOf(row: any) {
  if (!row) return undefined
  return { status: row.status, pages: row.pages, error: row.error, ...(row.draft ?? {}) }
}

/** Photos waiting for the voucher editor, separate from the sorting backlog. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query('voucherInbox').withIndex('by_at').order('desc').collect()
    const reads = new Map((await ctx.db.query('voucherReads').collect()).map((r) => [r.groupId, r]))
    return Promise.all(rows.map(async (row) => ({
      _id: row._id,
      storageId: row.storageId,
      groupId: row.groupId,
      queueNo: row.queueNo,
      at: row.at,
      url: await ctx.storage.getUrl(row.storageId),
      read: readOf(reads.get(row.groupId)),
    })))
  },
})

async function groupRows(ctx: QueryCtx, groupId: string) {
  return (await ctx.db.query('voucherInbox').withIndex('by_group', (q) => q.eq('groupId', groupId)).collect())
    .sort((a, b) => a.at - b.at)
}

async function readRow(ctx: QueryCtx, groupId: string) {
  return ctx.db.query('voucherReads').withIndex('by_group', (q) => q.eq('groupId', groupId)).unique()
}

/** A bill whose photos have all gone (filed, split or thrown away) has no reading either. */
async function dropReadIfEmpty(ctx: MutationCtx, groupId: string) {
  if ((await groupRows(ctx, groupId)).length) return
  const read = await readRow(ctx, groupId)
  if (read) await ctx.db.delete(read._id)
  const ask = await askRow(ctx, groupId)
  if (ask) await ctx.db.delete(ask._id)
}

async function askRow(ctx: QueryCtx, groupId: string) {
  return ctx.db.query('queueAsks').withIndex('by_group', (q) => q.eq('groupId', groupId)).unique()
}

/* ------------------------------------------------------------------ */
/* Questions to the owner (the Scan app's Review screen)               */
/* ------------------------------------------------------------------ */

/**
 * Claude asks the owner about a bill it could not post, from the command line
 * (deploy key): `npm run queue -- ask <photo nos> --q "…" --why "…" --choices "a|b"`.
 * Asking again replaces the question and clears any answer.
 */
export const ask = internalMutation({
  args: {
    groupId: v.string(),
    question: v.string(),
    why: v.optional(v.string()),
    choices: v.optional(v.array(v.string())),
    party: v.optional(v.string()),
    amount: v.optional(v.string()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { groupId, question, why, choices = [], party, amount, note }) => {
    if (!(await groupRows(ctx, groupId)).length) throw new Error('That bill is not in the voucher queue.')
    if (!question.trim()) throw new Error('A question is needed.')
    const fields = {
      groupId, question: question.trim(), why: why?.trim() || undefined,
      choices: choices.map((c) => c.trim()).filter(Boolean),
      party: party?.trim() || undefined, amount: amount?.trim() || undefined, note: note?.trim() || undefined,
      answer: undefined, answeredAt: undefined, at: Date.now(),
    }
    const old = await askRow(ctx, groupId)
    if (old) await ctx.db.replace(old._id, { ...fields, bucket: old.bucket })
    else await ctx.db.insert('queueAsks', fields)
    return groupId
  },
})

/**
 * Sets a bill aside in a Doubt bucket (`npm run queue -- doubt <photo nos>
 * --bucket "…"`): parked, not posted, shown on the Review screen's Doubt tab.
 * A bill with no question yet gets the note as its question.
 */
export const doubt = internalMutation({
  args: { groupId: v.string(), bucket: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, { groupId, bucket, note }) => {
    if (!(await groupRows(ctx, groupId)).length) throw new Error('That bill is not in the voucher queue.')
    const name = bucket.trim()
    if (!name) throw new Error('A bucket name is needed.')
    const old = await askRow(ctx, groupId)
    if (old) {
      await ctx.db.patch(old._id, { bucket: name, ...(note?.trim() ? { note: note.trim() } : {}) })
    } else {
      await ctx.db.insert('queueAsks', {
        groupId, question: note?.trim() || `Set aside in doubt: ${name}`, choices: [],
        note: note?.trim() || undefined, bucket: name, at: Date.now(),
      })
    }
  },
})

/** Takes a bill out of its Doubt bucket, back among the questions to answer. */
export const undoubt = internalMutation({
  args: { groupId: v.string() },
  handler: async (ctx, { groupId }) => {
    const old = await askRow(ctx, groupId)
    if (old?.bucket) await ctx.db.patch(old._id, { bucket: undefined })
  },
})

/** Takes a question back (the bill was settled another way). */
export const unask = internalMutation({
  args: { groupId: v.string() },
  handler: async (ctx, { groupId }) => {
    const old = await askRow(ctx, groupId)
    if (old) await ctx.db.delete(old._id)
  },
})

/** The Review screen: every question still open, oldest bill first, with its photos. */
export const asks = query({
  args: {},
  handler: async (ctx) => {
    const out = []
    for (const a of await ctx.db.query('queueAsks').collect()) {
      const rows = await groupRows(ctx, a.groupId)
      if (!rows.length) continue
      const photos = await Promise.all(rows.map(async (r) => ({ queueNo: r.queueNo ?? null, url: await ctx.storage.getUrl(r.storageId) })))
      out.push({
        groupId: a.groupId, question: a.question, why: a.why ?? '', choices: a.choices,
        party: a.party ?? '', amount: a.amount ?? '', note: a.note ?? '',
        answer: a.answer ?? '', answeredAt: a.answeredAt ?? null, bucket: a.bucket ?? '', shotAt: rows[0].at,
        photos: photos.filter((p) => p.url),
      })
    }
    return out.sort((x, y) => x.shotAt - y.shotAt)
  },
})

/** The owner's answer, sent from the Review screen; the queue watch reads it in queueReview. */
export const answer = mutation({
  args: { groupId: v.string(), answer: v.string() },
  handler: async (ctx, { groupId, answer }) => {
    const row = await askRow(ctx, groupId)
    if (!row) throw new Error('That question has been taken back.')
    const text = answer.trim().slice(0, 1000)
    if (!text) throw new Error('Write or pick an answer first.')
    await ctx.db.patch(row._id, { answer: text, answeredAt: Date.now() })
  },
})

export const add = mutation({
  args: { storageId: v.id('_storage'), groupId: v.string() },
  handler: async (ctx, { storageId, groupId }) => {
    if (!groupId.trim()) throw new Error('This bill photo needs a bill group.')
    const file = await ctx.db.system.get(storageId)
    if (!file) throw new Error('The uploaded bill photo was not found.')
    if (file.contentType && !file.contentType.startsWith('image/')) {
      throw new Error('Upload a bill photo as an image.')
    }
    const queueNo = await nextVoucherPhotoNo(ctx)
    // No AI reading any more (owner, 8 Dec 2026: "remove this automatic AI API,
    // now you will post yourself"): Claude reads each photo by eye and posts it
    // from the command line (docs/post-all.md). A tile's Read again still asks
    // for one reading by hand.
    return ctx.db.insert('voucherInbox', { storageId, groupId, queueNo, at: Date.now() })
  },
})

/** Assign numbers to photos that arrived before queue numbering was added. */
export const numberExisting = internalMutation({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query('voucherInbox').withIndex('by_at').order('asc').collect()
    let numbered = 0
    for (const row of rows) {
      if (row.queueNo !== undefined) continue
      await ctx.db.patch(row._id, { queueNo: await nextVoucherPhotoNo(ctx) })
      numbered += 1
    }
    return numbered
  },
})

/** The bill now owns the stored file; remove only its waiting row. */
export const claim = mutation({
  args: { id: v.id('voucherInbox') },
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id)
    if (!row) return
    await ctx.db.delete(id)
    await dropReadIfEmpty(ctx, row.groupId)
  },
})

/**
 * Every photo a saved bill took, off both queues in one go. One at a time,
 * each its own round trip, a bill of several pages left the last of them
 * under From the phone for seconds after Save. A row already gone (claimed
 * from another counter) is no failure: it is off the queue, which is the point.
 */
export const claimAll = mutation({
  args: { ids: v.array(v.id('voucherInbox')), legacyIds: v.optional(v.array(v.id('inbox'))) },
  handler: async (ctx, { ids, legacyIds = [] }) => {
    const groups = new Set<string>()
    for (const id of ids) {
      const row = await ctx.db.get(id)
      if (!row) continue
      groups.add(row.groupId)
      await ctx.db.delete(id)
    }
    for (const id of legacyIds) {
      if (await ctx.db.get(id)) await ctx.db.delete(id)
    }
    for (const groupId of groups) await dropReadIfEmpty(ctx, groupId)
  },
})

/**
 * Pages shot as one bill that are really separate bills: each gets a group of
 * its own, so each waits as its own photo to be filed against its own voucher.
 * The reading of them together is dropped; none is read again (no AI reading
 * since 8 Dec 2026, see add).
 */
export const split = mutation({
  args: { ids: v.array(v.id('voucherInbox')) },
  handler: async (ctx, { ids }) => {
    const old = new Set<string>()
    for (const id of ids) {
      const row = await ctx.db.get(id)
      if (!row) continue
      old.add(row.groupId)
      await ctx.db.patch(id, { groupId: `${row.groupId}~${id}` })
    }
    for (const groupId of old) {
      const read = await readRow(ctx, groupId)
      if (read) await ctx.db.delete(read._id)
    }
  },
})

/** A queue photo off the queue and into its trash, file and all, for 30 days. */
async function toTrash(ctx: MutationCtx, row: { _id: any; storageId: any; at: number; groupId: string; queueNo?: number }, why?: string) {
  await ctx.db.insert('voucherInboxTrash', {
    storageId: row.storageId, at: row.at, groupId: row.groupId,
    ...(row.queueNo == null ? {} : { queueNo: row.queueNo }),
    discardedAt: Date.now(), ...(why?.trim() ? { why: why.trim() } : {}),
  })
  await ctx.db.delete(row._id)
}

const TRASH_DAYS = 30

export const discard = mutation({
  args: { id: v.id('voucherInbox'), why: v.optional(v.string()) },
  handler: async (ctx, { id, why }) => {
    const row = await ctx.db.get(id)
    if (!row) return
    await toTrash(ctx, row, why)
    await dropReadIfEmpty(ctx, row.groupId)
  },
})

/** The queue's trash, newest first: what was discarded in the last 30 days. */
export const trash = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query('voucherInboxTrash').withIndex('by_discarded').order('desc').collect()
    return Promise.all(rows.map(async (row) => ({
      _id: row._id, groupId: row.groupId, queueNo: row.queueNo, at: row.at,
      discardedAt: row.discardedAt, why: row.why ?? '',
      url: await ctx.storage.getUrl(row.storageId),
    })))
  },
})

/** A discarded photo back on the queue, with its number and its bill. */
export const restore = mutation({
  args: { id: v.id('voucherInboxTrash') },
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id)
    if (!row) throw new Error('That photo is no longer in the trash.')
    const back = await ctx.db.insert('voucherInbox', {
      storageId: row.storageId, at: row.at, groupId: row.groupId,
      ...(row.queueNo == null ? {} : { queueNo: row.queueNo }),
    })
    await ctx.db.delete(id)
    return back
  },
})

/** Every night: trash older than 30 days is gone for good, files included. */
export const purgeTrash = internalMutation({
  args: {},
  handler: async (ctx) => {
    const before = Date.now() - TRASH_DAYS * 24 * 60 * 60 * 1000
    const old = await ctx.db.query('voucherInboxTrash').withIndex('by_discarded', (q) => q.lt('discardedAt', before)).collect()
    for (const row of old) await ctx.db.delete(row._id)
    await deleteUnreferencedFiles(ctx, old.map((r) => r.storageId))
    return { purged: old.length }
  },
})

/** "Read again" on a tile: a failed or wrong reading is put through once more. */
export const readAgain = mutation({
  args: { groupId: v.string() },
  handler: async (ctx, { groupId }) => {
    if (!(await groupRows(ctx, groupId)).length) return
    const read = await readRow(ctx, groupId)
    if (read) await ctx.db.patch(read._id, { status: 'reading', error: undefined, at: Date.now() })
    await ctx.scheduler.runAfter(0, internal.ai.readVoucher, { groupId, force: true })
  },
})

/**
 * Bills already waiting when the reader was switched on, or whose reading
 * failed: each is read, a few seconds apart so a long queue does not meet a
 * rate limit. Run once from the command line: npx convex run voucherInbox:readBacklog
 */
export const readBacklog = internalMutation({
  args: { failedToo: v.optional(v.boolean()) },
  handler: async (ctx, { failedToo }) => {
    const rows = await ctx.db.query('voucherInbox').collect()
    const reads = new Map((await ctx.db.query('voucherReads').collect()).map((r) => [r.groupId, r]))
    const groups = [...new Set(rows.map((r) => r.groupId))].filter((g) => {
      const read = reads.get(g)
      return !read || (failedToo && read.status === 'failed')
    })
    groups.forEach((groupId, i) => {
      void ctx.scheduler.runAfter(i * 4_000, internal.ai.readVoucher, { groupId, force: true })
    })
    return groups.length
  },
})

/* ------------------------------------------------------------------ */
/* the reading itself (convex/ai.ts readVoucher)                       */
/* ------------------------------------------------------------------ */

/**
 * Starts a reading: the page URLs, or null when there is nothing to do —
 * the bill is gone, a page landed too recently (that page's own read will
 * come), or it was already read with every page it has now.
 */
export const startRead = internalMutation({
  args: { groupId: v.string(), force: v.optional(v.boolean()) },
  handler: async (ctx, { groupId, force }) => {
    const rows = await groupRows(ctx, groupId)
    if (!rows.length) return null
    const now = Date.now()
    if (!force && now - rows[rows.length - 1].at < QUIET_MS) return null
    const read = await readRow(ctx, groupId)
    if (!force && read && read.pages === rows.length && read.status !== 'failed') return null
    const pages: string[] = []
    for (const row of rows) {
      const url = await ctx.storage.getUrl(row.storageId)
      if (url) pages.push(url)
    }
    if (!pages.length) return null
    const fields = { groupId, pages: rows.length, status: 'reading' as const, error: undefined, at: now }
    if (read) await ctx.db.patch(read._id, fields)
    else await ctx.db.insert('voucherReads', fields)
    return { pages }
  },
})

/** Lower case, no M/s, no jee, letters and digits only: how two spellings are compared. */
function fold(name: string) {
  return name
    .toLowerCase()
    .replace(/^\s*m\s*\/?\s*s\.?\s+/, '')
    .replace(/\b(jee|ji)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const MONEY = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null)

/**
 * Saves what the AI read, with the party put on an account of the books when
 * the name is one (the reader returns listed names as "Name (Place)").
 */
export const saveRead = internalMutation({
  args: {
    groupId: v.string(),
    pages: v.number(),
    draft: v.any(),
    /**
     * From the AI settling a bill the first reading held back (ai:settleVoucher):
     * what it decided and why, and whether the party is a new one to open.
     */
    settled: v.optional(v.object({ newParty: v.boolean(), note: v.string() })),
  },
  handler: async (ctx, { groupId, pages, draft, settled }) => {
    const read = await readRow(ctx, groupId)
    if (!read) return
    const d = draft ?? {}
    const groups = await ctx.db.query('groups').collect()
    const side = new Map<string, 'customer' | 'supplier'>()
    for (const g of groups) {
      if (g.name === 'Sundry Debtors') side.set(g._id as string, 'customer')
      if (g.name === 'Sundry Creditors') side.set(g._id as string, 'supplier')
    }
    const ledgers = (await ctx.db.query('ledgers').collect()).filter((l) => l.active && side.has(l.groupId as string))
    const said = String(d.party ?? '').trim()
    const want = fold(said)
    const wantBare = fold(said.replace(/\s*\([^)]*\)\s*$/, ''))
    const account = want
      ? ledgers.find((l) => fold(l.place ? `${l.name} (${l.place})` : l.name) === want)
        ?? ledgers.find((l) => fold(l.name) === want)
        ?? ledgers.find((l) => fold(l.name) === wantBare)
      : undefined
    const kinds = ['sale', 'purchase', 'receipt', 'payment']
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(d.date ?? '')) ? String(d.date) : ''
    await ctx.db.patch(read._id, {
      pages,
      status: 'ready',
      error: undefined,
      at: Date.now(),
      draft: {
        kind: kinds.includes(d.kind) ? d.kind : 'unclear',
        party: account ? account.name : said.replace(/\s*\([^)]*\)\s*$/, ''),
        account: account ? side.get(account.groupId as string) : undefined,
        date,
        refNo: String(d.refNo ?? '').trim(),
        total: MONEY(d.total),
        paid: MONEY(d.paid),
        goodsReturn: MONEY(d.goodsReturn),
        settlement: ['on_account', 'settled'].includes(d.settlement) ? d.settlement : 'unknown',
        continuation: !!d.isContinuation,
        notes: String(d.notes ?? '').slice(0, 200),
        confidence: typeof d.confidence === 'number' ? d.confidence : null,
        // Settled by the AI: a new party only when no account matched after all.
        ...(settled ? { settled: true, newParty: settled.newParty && !account, aiNote: settled.note.slice(0, 300) } : {}),
      },
    })
  },
})

/**
 * What ai:settleVoucher is given for one bill: its pages, when the first was
 * shot (the date, when none is written), the first reading, and every party
 * account with the side it is on.
 */
export const settleInput = internalQuery({
  args: { groupId: v.string() },
  handler: async (ctx, { groupId }) => {
    const rows = await groupRows(ctx, groupId)
    if (!rows.length) return null
    const read = await readRow(ctx, groupId)
    const groups = await ctx.db.query('groups').collect()
    const side = new Map<string, string>()
    for (const g of groups) {
      if (g.name === 'Sundry Debtors') side.set(g._id as string, 'customer')
      if (g.name === 'Sundry Creditors') side.set(g._id as string, 'supplier')
    }
    const accounts = (await ctx.db.query('ledgers').collect())
      .filter((l) => l.active && side.has(l.groupId as string))
      .map((l) => `${l.place ? `${l.name} (${l.place})` : l.name} — ${side.get(l.groupId as string)}`)
      .sort()
    return { shotAt: rows[0].at, first: read?.draft ?? null, firstError: read?.error ?? null, accounts }
  },
})

export const failRead = internalMutation({
  args: { groupId: v.string(), error: v.string() },
  handler: async (ctx, { groupId, error }) => {
    const read = await readRow(ctx, groupId)
    if (read) await ctx.db.patch(read._id, { status: 'failed', error: error.slice(0, 300), at: Date.now() })
  },
})

/* ------------------------------------------------------------------ */
/* "Post all", done from the command line                              */
/* ------------------------------------------------------------------ */

/**
 * Every bill waiting in the voucher queue, a bill to a group, oldest first:
 * its photos, when they were shot, and what the reader made of it. For
 * posting the queue by hand from the command line, each bill looked at
 * against its photo first (docs/post-all.md):
 *
 *   npx convex run --prod voucherInbox:queueReview
 */
export const queueReview = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query('voucherInbox').withIndex('by_at').order('asc').collect()
    const reads = new Map((await ctx.db.query('voucherReads').collect()).map((r) => [r.groupId, r]))
    const asked = new Map((await ctx.db.query('queueAsks').collect()).map((a) => [a.groupId, a]))
    const groups = new Map<string, { groupId: string; queueNo?: number; shotAt: number; photos: string[]; read: unknown; ask?: unknown }>()
    for (const row of rows) {
      const a = asked.get(row.groupId)
      const g = groups.get(row.groupId) ?? {
        groupId: row.groupId, queueNo: row.queueNo, shotAt: row.at, photos: [] as string[], read: readOf(reads.get(row.groupId)) as unknown,
        ...(a ? { ask: { question: a.question, answer: a.answer ?? null, answeredAt: a.answeredAt ?? null, bucket: a.bucket ?? null } } : {}),
      }
      const url = await ctx.storage.getUrl(row.storageId)
      if (url) g.photos.push(url)
      groups.set(row.groupId, g)
    }
    return [...groups.values()]
  },
})

/**
 * One bill from the queue into the books, as the bill form's Save would post
 * it (billLedger.postBillWith), with its photos, and off the queue. The
 * figures are given here, as checked against the photo, not taken from the
 * reading. A dry run without `confirm: true` only says what would be posted
 * and whether the party is an account already or would be opened.
 *
 *   npx convex run --prod voucherInbox:postQueued '{"groupId":"…","kind":"purchase","party":"…","date":"2026-11-28","amount":4250}'
 */
export const postQueued = internalMutation({
  args: {
    groupId: v.string(),
    kind: v.union(v.literal('sale'), v.literal('purchase'), v.literal('receipt'), v.literal('payment'), v.literal('return')),
    party: v.string(),
    date: v.string(),
    amount: v.number(),
    refNo: v.optional(v.string()),
    /** Paid at the counter on a sale or purchase (all of it when it equals the amount). */
    paid: v.optional(v.number()),
    /** How the money moved: cash to the Cash account, upi or online to Bank. Default upi, as the bill form. */
    mode: v.optional(v.union(v.literal('cash'), v.literal('upi'), v.literal('online'))),
    notes: v.optional(v.string()),
    /**
     * The round-off written under a sale or purchase's total ("-56"): a Roundup
     * line, as the bill form writes it. `amount` is the total before it.
     */
    roundoff: v.optional(v.number()),
    /** The party's mobile number, for an account this opens. */
    phone: v.optional(v.string()),
    /**
     * Goods delivered with no price on the slip (a challan): with `amount` 0 on a
     * purchase, the server files it as Goods Received (GRN, under Bills to Come),
     * as Save does with an unpriced purchase, to be priced when the bill comes.
     */
    goods: v.optional(v.array(v.object({ description: v.string(), qty: v.number(), unit: v.string() }))),
    /**
     * Why this is a second bill and not the one already in the books, when the
     * account has the same amount within three days. Without it such a bill is
     * not posted (owner, 11 Dec 2026: "never double while posting").
     */
    notDuplicate: v.optional(v.string()),
    confirm: v.optional(v.boolean()),
  },
  handler: async (ctx, a) => {
    const rows = await groupRows(ctx, a.groupId)
    if (!rows.length) throw new Error('That bill is not in the voucher queue.')
    const party = a.party.trim()
    if (!party) throw new Error('A party is needed.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date)) throw new Error('The date must be YYYY-MM-DD.')
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now())
    if (a.date > today) throw new Error(`The date ${a.date} is after today (${today}).`)
    const goods = (a.goods ?? []).filter((g) => g.description.trim() && g.qty > 0)
    // Goods with no price: from a supplier, Goods Received (GRN); to a
    // customer, a pending sale; back from a customer, a pending goods return.
    // The pending ones are priced on the panel later (10 Dec 2026: old credit
    // slips written without prices, posted on their own dates).
    if (goods.length && a.kind !== 'purchase' && a.kind !== 'sale' && a.kind !== 'return') throw new Error('Goods without a price are a purchase (GRN), a sale or a goods return.')
    if (goods.length && a.amount !== 0) throw new Error('Goods without a price are filed without an amount: give amount 0.')
    if (goods.length) {
      const account = await findParty(ctx, party)
      if (!account && a.kind !== 'sale') throw new Error(`"${party}" is not an account in the books: an unpriced ${a.kind === 'return' ? 'return' : 'delivery'} is filed only against an account already there.`)
      const id = `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
      const attachments = rows.map((r) => ({ storageId: r.storageId, kind: 'bill' as const }))
      const bill = {
        id, number: '', ...(a.kind === 'sale' ? {} : { kind: a.kind }), date: a.date, customerName: party,
        customerPhone: (a.phone ?? '').replace(/\D/g, '').slice(-10), ref: (a.refNo ?? '').trim(),
        items: goods.map((g, i) => ({ id: `${id}-${i + 1}`, description: g.description.trim(), qty: g.qty, unit: g.unit.trim() || 'Pc', amount: 0 })),
        total: 0, paid: false, paymentMode: a.mode ?? 'upi', upiRef: '', notes: (a.notes ?? '').trim(), attachments,
      }
      const plan = {
        kind: a.kind === 'purchase' ? 'goods received (GRN)' : `${a.kind === 'sale' ? 'sale' : 'goods return'}, unpriced (pending)`, party,
        partyIs: account ? `the account ${account.name}` : 'NEW, an account will be opened', date: a.date, goods: goods.map((g) => `${g.qty} ${g.unit} ${g.description}`), ref: bill.ref, pages: rows.length }
      if (!a.confirm) return { dryRun: true, plan }
      const res = await postBillWith(ctx, { bill, attachments, keepAsBill: true, expectedRev: null })
      for (const row of rows) await ctx.db.delete(row._id)
      await dropReadIfEmpty(ctx, a.groupId)
      return { posted: true, plan, number: res.number, voucherId: res.voucherId, kind: res.bill?.kind }
    }
    const gross = Math.round(a.amount * 100) / 100
    if (!(gross > 0)) throw new Error('The amount must be more than 0.')

    const money = a.kind === 'receipt' || a.kind === 'payment'
    const roundoff = money ? 0 : Math.round((a.roundoff ?? 0) * 100) / 100
    if (Math.abs(roundoff) >= 100) throw new Error('A round-off of 100 or more is not a round-off.')
    // What the voucher is for: the total after its round-off.
    const amount = Math.round((gross + roundoff) * 100) / 100
    const paid = money ? 0 : Math.min(Math.max(0, a.paid ?? 0), amount)
    const attachments = rows.map((r) => ({ storageId: r.storageId, kind: money ? ('receipt' as const) : ('bill' as const) }))
    const id = `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
    const blankLine = { id: `${id}-1`, description: '', qty: 1, unit: 'Pc', amount: 0 }
    const roundLine = { id: `${id}-2`, description: 'Roundup', isRoundup: true, qty: 1, unit: 'Pc', amount: roundoff }
    // The same bill the bill form makes from a reading (BillBuilder fillFromRead).
    const bill = {
      id,
      number: '',
      ...(a.kind === 'sale' ? {} : { kind: a.kind }),
      date: a.date,
      customerName: party,
      customerPhone: (a.phone ?? '').replace(/\D/g, '').slice(-10),
      ref: (a.refNo ?? '').trim(),
      items: money
        ? [blankLine]
        : [{ ...blankLine, description: 'Bill', amountOnly: true, amount: gross }, ...(roundoff ? [roundLine] : [])],
      total: amount,
      ...(money ? { moneyAmount: amount } : {}),
      paid: money ? false : paid >= amount,
      ...(!money && paid ? { paidAmount: paid } : {}),
      paymentMode: a.mode ?? 'upi',
      upiRef: '',
      notes: (a.notes ?? '').trim(),
      attachments,
    }
    const account = await findParty(ctx, party)
    // Already in the books? The same account, the same amount, within three days
    // either side: entered by hand at the counter, or posted from here before.
    const dayMs = Date.parse(`${a.date}T00:00:00Z`)
    const near = account
      ? (await ctx.db.query('vouchers').withIndex('by_date', (q) => q.gte('date', dayMs - 3 * 86_400_000).lte('date', dayMs + 3 * 86_400_000)).collect())
          .filter((vch) => vch.partyLedgerId === account._id && Math.abs((vch.amount ?? 0) - amount) < 0.01)
      : []
    const plan = {
      kind: a.kind, party, partyIs: account ? `the account ${account.name}` : 'NEW, an account will be opened',
      date: a.date, amount, ...(roundoff ? { roundoff, gross } : {}), paid: money ? amount : paid, mode: bill.paymentMode, ref: bill.ref, pages: rows.length,
      ...(near.length ? { possibleDuplicate: near.map((vch) => `${vch.refNo || vch.narration || vch._id} on ${new Date(vch.date).toISOString().slice(0, 10)}`) } : {}),
    }
    if (!a.confirm) return { dryRun: true, plan }
    // Never posted twice (owner, 11 Dec 2026, after Rishikesh Kumar's slip 59
    // went in on 5 and 7 Sep): newer photos of a bill already in the books
    // replace its photos instead (swapPhotos).
    if (near.length && !a.notDuplicate?.trim()) {
      throw new Error(`Already in the books: ${plan.possibleDuplicate!.join(', ')}. Not posted again. ` +
        'Newer photos of that bill: voucherInbox:swapPhotos. A second bill of the same amount: pass notDuplicate with why.')
    }

    const res = await postBillWith(ctx, { bill, attachments, keepAsBill: true, expectedRev: null })
    // Off the queue: the voucher owns the photos now.
    for (const row of rows) await ctx.db.delete(row._id)
    await dropReadIfEmpty(ctx, a.groupId)
    return { posted: true, plan, number: res.number, voucherId: res.voucherId }
  },
})

/**
 * Newer photos of a bill already in the books (owner, 11 Dec 2026: "always keep
 * latest pic set in a sale, never double while posting"). The queue's set
 * becomes the bill's photos, on its card, its voucher and its bill flows; the
 * older set comes off, and its files are deleted where nothing else holds them.
 * The figures are not touched. Without `confirm: true` it only says what it would do.
 *
 *   npx convex run --prod voucherInbox:swapPhotos '{"groupId":"…","bill":"59"}'
 */
export const swapPhotos = internalMutation({
  args: { groupId: v.string(), bill: v.string(), confirm: v.optional(v.boolean()) },
  handler: async (ctx, { groupId, bill: number, confirm }) => {
    const rows = await groupRows(ctx, groupId)
    if (!rows.length) throw new Error('That bill is not in the voucher queue.')
    const bill = (await readBills(ctx)).find((b: any) => String(b?.number) === number.replace(/^BILL-/, ''))
    if (!bill) throw new Error(`There is no bill ${number}.`)
    const voucherId = bill.voucherId ? ctx.db.normalizeId('vouchers', String(bill.voucherId)) : null
    const voucher = voucherId ? await ctx.db.get(voucherId) : null
    const kind = bill.kind === 'receipt' || bill.kind === 'payment' ? 'receipt' as const : 'bill' as const
    const attachments = rows.map((r) => ({ storageId: r.storageId, kind }))
    const idOf = (a: any) => String(typeof a === 'string' ? a : a.storageId)
    const older = [...new Set([...(bill.attachments ?? []), ...(voucher?.attachments ?? [])].map(idOf))]
      .filter((id) => !attachments.some((a) => a.storageId === id))
    const plan = { bill: `BILL-${bill.number}`, party: bill.customerName, date: bill.date, total: bill.total,
      photos: { before: (bill.attachments ?? []).length, after: attachments.length }, olderTakenOff: older.length }
    if (!confirm) return { dryRun: true, plan }
    const now = Date.now()
    await writeBills(ctx, [{ ...bill, attachments, updatedAt: now }])
    if (voucher) await ctx.db.patch(voucher._id, { attachments, updatedAt: now })
    const flows = await ctx.db.query('billFlows').withIndex('by_bill', (q) => q.eq('billId', String(bill.id))).collect()
    for (const flow of flows) await ctx.db.patch(flow._id, { photos: attachments.map((a) => a.storageId), updatedAt: now,
      history: [...flow.history, { at: now, action: 'Newer photos put on in place of the older ones' }] })
    for (const row of rows) await ctx.db.delete(row._id)
    await dropReadIfEmpty(ctx, groupId)
    await deleteUnreferencedFiles(ctx, older as Id<'_storage'>[])
    return { swapped: true, plan }
  },
})

/**
 * A bill in the queue that is a duplicate (owner, 29 Nov 2026: "you can delete
 * any duplicates"): the same photo again, or a bill already in the books with
 * its own photos. Its rows come off the queue, and its files are deleted only
 * where no voucher, bill or other row uses them. A dry run without
 * `confirm: true` says, for each photo, whether a voucher already holds it.
 *
 *   npx convex run --prod voucherInbox:discardQueued '{"groupId":"…","why":"…"}'
 */
export const discardQueued = internalMutation({
  args: { groupId: v.string(), why: v.string(), confirm: v.optional(v.boolean()) },
  handler: async (ctx, { groupId, why, confirm }) => {
    const rows = await groupRows(ctx, groupId)
    if (!rows.length) throw new Error('That bill is not in the voucher queue.')
    if (!why.trim()) throw new Error('Say why it is a duplicate.')
    if (!confirm) return { dryRun: true, pages: rows.length, why }
    for (const row of rows) await toTrash(ctx, row, why)
    await dropReadIfEmpty(ctx, groupId)
    return { discarded: rows.length, why }
  },
})
