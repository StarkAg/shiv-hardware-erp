import { v } from 'convex/values'
import type { QueryCtx } from './_generated/server'
import { mutation, query } from './lib/guarded'

/**
 * The customer's screen, fed from the phone.
 *
 * The counter PC's own bill form reaches its customer screen without the
 * cloud (src/lib/customerDisplay.ts). A bill typed on the phone POS (the Shiv
 * Counter Android app) cannot, so the phone puts what its bill form shows
 * here, and the customer screen on the counter PC reads it. One row: only the
 * latest thing to show matters, never a history.
 *
 * Beside it, one row for each device with the customer screen open now
 * ("screen:<device>"), which says so every minute. A POS reads them and sends
 * its bill only while there is one (owner, 19 Dec 2026).
 */
const KEY = 'counter'

export const show = mutation({
  args: { state: v.any(), from: v.string() },
  handler: async (ctx, { state, from }) => {
    const at = Date.now()
    const row = await ctx.db.query('customerScreen').withIndex('by_key', (q) => q.eq('key', KEY)).first()
    if (row) await ctx.db.patch(row._id, { state, from, at })
    else await ctx.db.insert('customerScreen', { key: KEY, state, from, at })
    return at
  },
})

export const current = query({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db.query('customerScreen').withIndex('by_key', (q) => q.eq('key', KEY)).first()
    return row ? { state: row.state, from: row.from, at: row.at } : null
  },
})

const SCREEN = 'screen:'
/** A screen not heard from for a day was closed without saying so. */
const FORGET_MS = 24 * 60 * 60_000

const screenRows = (ctx: QueryCtx) =>
  ctx.db.query('customerScreen').withIndex('by_key', (q) => q.gte('key', SCREEN).lt('key', 'screen;')).take(50)

/** The customer screen is open on this device. Said as it opens and every minute after. */
export const opened = mutation({
  args: { device: v.string() },
  handler: async (ctx, { device }) => {
    const at = Date.now()
    const rows = await screenRows(ctx)
    for (const old of rows) if (old.from !== device && at - old.at > FORGET_MS) await ctx.db.delete(old._id)
    const row = rows.find((r) => r.from === device)
    if (row) await ctx.db.patch(row._id, { at })
    else await ctx.db.insert('customerScreen', { key: SCREEN + device, state: null, from: device, at })
  },
})

/** Closed, or put away. */
export const closed = mutation({
  args: { device: v.string() },
  handler: async (ctx, { device }) => {
    const row = await ctx.db.query('customerScreen').withIndex('by_key', (q) => q.eq('key', SCREEN + device)).first()
    if (row) await ctx.db.delete(row._id)
  },
})

/** Every device that said it is open, and when last; the reader judges which still are. */
export const screens = query({
  args: {},
  handler: async (ctx) => (await screenRows(ctx)).map((row) => ({ device: row.from, at: row.at })),
})
