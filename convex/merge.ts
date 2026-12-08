import { v, ConvexError } from 'convex/values'
import { readBills, writeBills } from './lib/billRows'
import { internalMutation } from './_generated/server'
import type { MutationCtx } from './_generated/server'
import type { Doc } from './_generated/dataModel'
import { round2 } from './lib/money'
import { record } from './lib/history'

/**
 * Two accounts the shop has said are one party, made one.
 *
 * `mergeDuplicateParties` finds duplicates by name on its own; this merges the
 * pairs named — "M/s W/B" into "M/s WB" — because which accounts are the same
 * person is the shop's call, not a spelling rule's.
 *
 * Everything that points at the absorbed account is pointed at the kept one:
 * voucher lines, vouchers, the bin (a deleted voucher and its lines, so a
 * restore lands on an account that exists), statements on file, lessons,
 * scanned bill lines, cash entries, workshop jobs, a staff pay profile, the
 * Bill Names app's paper (its filing rows, a bookmark held by name, a tick),
 * and the bills and binned bills that remember the account. The two opening
 * balances are added together, a phone, place, GSTIN, Aadhaar, folder or tag
 * only the absorbed one had is kept, and the absorbed account is deleted.
 *
 * Accounts on two sides of the books are refused: a customer and a supplier
 * of one name are two accounts on purpose. Run with dryRun first.
 *
 * Customers on the Bill Names app are merged with `filing.mergeCustomers`
 * (run from the CLI, there is no button: owner, 6 Dec 2026), which first puts the absorbed customer's paper on the kept one's bookmark
 * and then calls `mergeAccounts` here.
 */

const signedOpening = (l: Doc<'ledgers'>) => (l.openingSide === 'Cr' ? -l.openingBalance : l.openingBalance)

async function account(ctx: MutationCtx, ref: string): Promise<Doc<'ledgers'>> {
  const id = ctx.db.normalizeId('ledgers', ref)
  const byId = id ? await ctx.db.get(id) : null
  if (byId) return byId
  const byName = await ctx.db
    .query('ledgers')
    .withIndex('by_name', (q) => q.eq('name', ref))
    .unique()
  if (!byName) throw new ConvexError(`No account "${ref}".`)
  return byName
}

export type Merged = {
  kept: string
  absorbed: string
  entries: number
  vouchers: number
  trash: number
  papers: number
  billLines: number
  cash: number
  lessons: number
  filing: number
  opening: string
}

/**
 * Folds each `gone` account into its `keep`, in order. The accounts are read
 * again before each pair, so a chain (A into B, then B into C) works.
 */
export async function mergeAccounts(
  ctx: MutationCtx,
  pairs: { keep: Doc<'ledgers'>; gone: Doc<'ledgers'> }[],
  dryRun = false,
  why = '',
): Promise<Merged[]> {
  const merged: Merged[] = []
  const remap = new Map<string, string>()

  for (const pair of pairs) {
    const keep = (await ctx.db.get(pair.keep._id)) ?? pair.keep
    const gone = (await ctx.db.get(pair.gone._id)) ?? pair.gone
    if (keep._id === gone._id) throw new ConvexError(`"${keep.name}" cannot be merged into itself.`)
    if (keep.groupId !== gone.groupId) {
      throw new ConvexError(`"${keep.name}" and "${gone.name}" are on different sides of the books.`)
    }

    const moved = { entries: 0, vouchers: 0, trash: 0, papers: 0, billLines: 0, cash: 0, lessons: 0, filing: 0 }
    const write = async (fn: () => Promise<unknown>) => {
      if (!dryRun) await fn()
    }

    for (const row of await ctx.db.query('voucherEntries').withIndex('by_ledger', (q) => q.eq('ledgerId', gone._id)).collect()) {
      moved.entries++
      await write(() => ctx.db.patch(row._id, { ledgerId: keep._id }))
    }
    for (const row of await ctx.db.query('vouchers').withIndex('by_party', (q) => q.eq('partyLedgerId', gone._id)).collect()) {
      moved.vouchers++
      await write(() => ctx.db.patch(row._id, { partyLedgerId: keep._id }))
    }
    for (const row of await ctx.db.query('trash').collect()) {
      const hit = row.partyLedgerId === gone._id || row.entries.some((e) => e.ledgerId === gone._id)
      if (!hit) continue
      moved.trash++
      await write(() =>
        ctx.db.patch(row._id, {
          partyLedgerId: row.partyLedgerId === gone._id ? keep._id : row.partyLedgerId,
          entries: row.entries.map((e) => (e.ledgerId === gone._id ? { ...e, ledgerId: keep._id } : e)),
        }),
      )
    }
    for (const row of await ctx.db.query('papers').withIndex('by_ledger', (q) => q.eq('ledgerId', gone._id)).collect()) {
      moved.papers++
      await write(() => ctx.db.patch(row._id, { ledgerId: keep._id }))
    }
    for (const row of await ctx.db.query('billLines').withIndex('by_party', (q) => q.eq('partyLedgerId', gone._id)).collect()) {
      moved.billLines++
      await write(() => ctx.db.patch(row._id, { partyLedgerId: keep._id }))
    }
    for (const row of await ctx.db.query('cashEntries').collect()) {
      if (row.ledgerId !== gone._id) continue
      moved.cash++
      await write(() => ctx.db.patch(row._id, { ledgerId: keep._id }))
    }
    for (const row of await ctx.db.query('lessons').collect()) {
      if (row.ledgerId !== gone._id) continue
      moved.lessons++
      await write(() => ctx.db.patch(row._id, { ledgerId: keep._id }))
    }
    for (const row of await ctx.db.query('workshopJobs').collect()) {
      if (row.ledgerId !== gone._id) continue
      await write(() => ctx.db.patch(row._id, { ledgerId: keep._id }))
    }
    for (const row of await ctx.db.query('staffPayProfiles').collect()) {
      if (row.ledgerId !== gone._id) continue
      await write(() => ctx.db.patch(row._id, { ledgerId: keep._id }))
    }

    // The Bill Names app: the paper follows the account. A bookmark held by
    // name, or a tick, goes over only when the kept one has none of its own.
    for (const row of await ctx.db.query('filing').withIndex('by_party', (q) => q.eq('partyLedgerId', gone._id)).collect()) {
      moved.filing++
      await write(() => ctx.db.patch(row._id, { partyLedgerId: keep._id }))
    }
    {
      const theirs = await ctx.db.query('filingHolds').withIndex('by_party', (q) => q.eq('partyLedgerId', gone._id)).collect()
      const ours = await ctx.db.query('filingHolds').withIndex('by_party', (q) => q.eq('partyLedgerId', keep._id)).first()
      for (const [i, row] of theirs.entries()) {
        await write(() => (ours || i > 0 ? ctx.db.delete(row._id) : ctx.db.patch(row._id, { partyLedgerId: keep._id })))
      }
    }
    // A tick on either stays a tick on the merged customer (owner, 6 Dec
    // 2026: "retain marked if merged"), at the later of the two times, so the
    // one marked last is still the one shown as last.
    {
      const theirs = await ctx.db.query('sortMarks').withIndex('by_party', (q) => q.eq('partyLedgerId', gone._id)).collect()
      const ours = await ctx.db.query('sortMarks').withIndex('by_party', (q) => q.eq('partyLedgerId', keep._id)).first()
      const latest = Math.max(ours?.at ?? 0, ...theirs.map((m) => m.at))
      for (const row of theirs) await write(() => ctx.db.delete(row._id))
      if (theirs.length) {
        await write(() => (ours ? ctx.db.patch(ours._id, { at: latest }) : ctx.db.insert('sortMarks', { partyLedgerId: keep._id, at: latest }).then(() => undefined)))
      }
    }

    // A tick put away in a folder follows the account too, so loading the
    // folder later still ticks this customer, once.
    for (const folder of await ctx.db.query('sortTickFolders').collect()) {
      if (!folder.ticks.some((t) => t.partyLedgerId === gone._id)) continue
      const both = folder.ticks.some((t) => t.partyLedgerId === keep._id)
      const ticks = both
        ? folder.ticks.filter((t) => t.partyLedgerId !== gone._id)
        : folder.ticks.map((t) => (t.partyLedgerId === gone._id ? { ...t, partyLedgerId: keep._id } : t))
      await write(() => ctx.db.patch(folder._id, { ticks }))
    }

    // An opening balance on either is the party's money.
    const opening = round2(signedOpening(keep) + signedOpening(gone))
    merged.push({
      kept: keep.name,
      absorbed: gone.name,
      ...moved,
      opening: `${Math.abs(opening)} ${opening < 0 ? 'Cr' : 'Dr'}`,
    })
    remap.set(gone._id as string, keep._id as string)

    if (dryRun) continue
    const tags = [...new Set([...(keep.tags ?? []), ...(gone.tags ?? [])])]
    await ctx.db.patch(keep._id, {
      openingBalance: Math.abs(opening),
      openingSide: opening < 0 ? ('Cr' as const) : ('Dr' as const),
      ...(!keep.phone && gone.phone ? { phone: gone.phone } : {}),
      ...(!keep.phone2 && gone.phone2 && gone.phone2 !== (keep.phone ?? gone.phone) ? { phone2: gone.phone2 } : {}),
      ...(!keep.place && gone.place ? { place: gone.place } : {}),
      ...(!keep.gstin && gone.gstin ? { gstin: gone.gstin } : {}),
      ...(!keep.aadhaar && gone.aadhaar ? { aadhaar: gone.aadhaar } : {}),
      ...(!keep.folder && gone.folder ? { folder: gone.folder } : {}),
      ...(tags.length ? { tags } : {}),
      updatedAt: Date.now(),
    })
    await ctx.db.delete(gone._id)
  }

  if (!dryRun && remap.size) {
    const now = Date.now()
    // The counter's copy of a bill remembers its account; it follows, stamped
    // newer so a device holding the old copy takes this one.
    const moved = (await readBills(ctx))
      .filter((b: any) => b?.ledgerId && remap.has(b.ledgerId))
      .map((b: any) => ({ ...b, ledgerId: remap.get(b.ledgerId), updatedAt: now }))
    if (moved.length) await writeBills(ctx, moved)
    for (const row of await ctx.db.query('billsTrash').collect()) {
      const ledgerId = row.bill?.ledgerId
      if (ledgerId && remap.has(ledgerId)) {
        await ctx.db.patch(row._id, { bill: { ...row.bill, ledgerId: remap.get(ledgerId) } })
      }
    }
    await record(
      ctx,
      'ledger.merge-duplicates',
      `Merged ${merged.map((m) => `${m.absorbed} into ${m.kept}`).join('; ')}${why}`,
      { detail: merged },
    )
  }

  return merged
}

export const accounts = internalMutation({
  args: {
    pairs: v.array(v.object({ keep: v.string(), absorb: v.string() })),
    dryRun: v.optional(v.boolean()),
  },
  handler: async (ctx, { pairs, dryRun }) => {
    const resolved = []
    for (const pair of pairs) resolved.push({ keep: await account(ctx, pair.keep), gone: await account(ctx, pair.absorb) })
    const merged = await mergeAccounts(ctx, resolved, Boolean(dryRun))
    return { dryRun: Boolean(dryRun), merged }
  },
})
