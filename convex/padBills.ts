import { v } from 'convex/values'
import { mutation, query } from './lib/guarded'

/**
 * The letterhead pad's Advance history (Counter > Pad bill), shared by every
 * device. Each device keeps its own copy too, so a sheet typed offline is sent
 * when the internet comes back; `updatedAt` says which copy is newer.
 */

const sheet = {
  sheetId: v.string(),
  date: v.string(),
  refNo: v.string(),
  billNo: v.string(),
  customer: v.string(),
  place: v.string(),
  phone: v.string(),
  extra: v.string(),
  lines: v.string(),
  advance: v.string(),
  updatedAt: v.number(),
}

/** Every sheet, oldest first (the page shows the newest at the top). */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query('padBills').withIndex('by_created').order('asc').take(2000)
    return rows.map(({ _id, _creationTime, createdAt, ...row }) => row)
  },
})

/** One sheet, added or changed. A copy older than the one saved is left out. */
export const save = mutation({
  args: sheet,
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('padBills')
      .withIndex('by_sheet', (q) => q.eq('sheetId', args.sheetId))
      .first()
    if (!existing) {
      await ctx.db.insert('padBills', { ...args, createdAt: Date.now() })
      return
    }
    if (existing.updatedAt > args.updatedAt) return
    await ctx.db.patch(existing._id, args)
  },
})

/** A sheet deleted from the history, on every device. */
export const remove = mutation({
  args: { sheetId: v.string() },
  handler: async (ctx, { sheetId }) => {
    const existing = await ctx.db
      .query('padBills')
      .withIndex('by_sheet', (q) => q.eq('sheetId', sheetId))
      .first()
    if (existing) await ctx.db.delete(existing._id)
  },
})
