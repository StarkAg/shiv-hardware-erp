import { v } from 'convex/values'
import { query } from './lib/guarded'
// Called by the QR short link and the shop site's guarantee page, servers with no
// trusted device: gated on the card's number AND its QR secret instead.
import { mutation as openMutation, type QueryCtx } from './_generated/server'
import { cardsForQr } from './documents'

/**
 * Scans of a guarantee card's QR.
 *
 * Every scan reaches the QR short link (qr-redirect/middleware.js), which records
 * it here before sending the customer on. Cards printed before the short link
 * carry the shop site's address instead, and that page records them (via: 'site').
 * A request that has already been counted carries a marker, so a scan that is
 * passed from one to the other is counted once.
 */

/** The same phone opening the card again within this is the same look, not a new scan. */
const SAME_LOOK_MS = 2 * 60 * 1000
/** A card scanned more than this in a day is someone refreshing, not customers. */
const MAX_PER_CARD_PER_DAY = 50

const clip = (s: string | undefined, n: number) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
  return t || undefined
}

export const record = openMutation({
  args: {
    number: v.string(),
    token: v.string(),
    via: v.union(v.literal('short'), v.literal('site')),
    device: v.string(),
    city: v.optional(v.string()),
    region: v.optional(v.string()),
    country: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Same gate as the card itself: without its secret nothing is written, and the
    // answer is the same either way, so this cannot be used to find cards.
    const card = (await cardsForQr(ctx as unknown as QueryCtx, args.number, args.token))[0]
    if (!card) return null
    const now = Date.now()
    const device = ['android', 'iphone'].includes(args.device) ? args.device : 'other'
    const city = clip(args.city, 60)

    const today = await ctx.db
      .query('guaranteeScans')
      .withIndex('by_card', (q) => q.eq('cardId', card._id).gt('at', now - 24 * 60 * 60 * 1000))
      .collect()
    if (today.length >= MAX_PER_CARD_PER_DAY) return null
    const last = today[today.length - 1]
    if (last && now - last.at < SAME_LOOK_MS && last.device === device && last.city === city) return null

    await ctx.db.insert('guaranteeScans', {
      cardId: card._id,
      localId: card.localId,
      number: card.number,
      at: now,
      via: args.via,
      device,
      city,
      region: clip(args.region, 60),
      country: clip(args.country, 4),
    })
    return null
  },
})

/** Per card (by its localId, the id in Guarantee History): how often, and when last. */
export const summary = query({
  args: {},
  handler: async (ctx) => {
    const out: Record<string, { count: number; last: number }> = {}
    for (const s of await ctx.db.query('guaranteeScans').withIndex('by_at').collect()) {
      const row = (out[s.localId] ??= { count: 0, last: 0 })
      row.count += 1
      row.last = Math.max(row.last, s.at)
    }
    return out
  },
})

/** One card's scans, newest first. */
export const forCard = query({
  args: { localId: v.string() },
  handler: async (ctx, { localId }) => {
    const card = await ctx.db
      .query('guaranteeDocuments')
      .withIndex('by_local_id', (q) => q.eq('localId', localId))
      .first()
    if (!card) return []
    return await ctx.db
      .query('guaranteeScans')
      .withIndex('by_card', (q) => q.eq('cardId', card._id))
      .order('desc')
      .take(100)
  },
})
