/// <reference types="vite/client" />
/**
 * The rent screen's Charge and monthly figure, run from the command line
 * (monthly:chargeRent, monthly:setRent).
 */
import { convexTest } from './trustedConvex'
import { afterEach, describe, expect, it, vi } from 'vitest'
import schema from '../convex/schema'
import { internal } from '../convex/_generated/api'

const modules = import.meta.glob('../convex/**/*.ts')

/** The shop's clock, for what the books refuse before a day has come. */
const clockAt = (ms: number) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(ms) }
afterEach(() => { vi.useRealTimers() })

async function premises() {
  const t = convexTest(schema, modules)
  await t.run(async (ctx) => {
    const rent = await ctx.db.insert('groups', { name: 'Rent Payable', nature: 'liability', normalSide: 'Cr', sort: 9 })
    const ledger = { groupId: rent, openingBalance: 0, openingSide: 'Cr' as const, openingAsOf: 1, active: true, createdAt: 1, updatedAt: 1 }
    await ctx.db.insert('ledgers', { ...ledger, name: 'Advo Pramod Singh', monthly: 40000 })
    await ctx.db.insert('ledgers', { ...ledger, name: 'Front Godown', monthly: 26200 })
  })
  return t
}

const owed = (t: ReturnType<typeof convexTest>) =>
  t.run(async (ctx) => {
    const out: Record<string, number> = {}
    for (const e of await ctx.db.query('voucherEntries').collect()) {
      const l = (await ctx.db.get(e.ledgerId))!
      if (l.name === 'Rent') continue
      out[l.name] = (out[l.name] ?? 0) + (e.side === 'Cr' ? e.amount : -e.amount)
    }
    return out
  })

describe('rent from the command line', () => {
  it('charges a month on every premises once, and a dry run changes nothing', async () => {
    const t = await premises()
    const look = await t.mutation(internal.monthly.chargeRent, { month: '2026-11', dryRun: true })
    expect(look.plan).toEqual([
      { name: 'Advo Pramod Singh', amount: 40000, already: false },
      { name: 'Front Godown', amount: 26200, already: false },
    ])
    expect(await owed(t)).toEqual({})

    expect(await t.mutation(internal.monthly.chargeRent, { month: '2026-11', dryRun: false }))
      .toMatchObject({ month: 'Nov 2026', posted: ['Advo Pramod Singh', 'Front Godown'], total: 66200 })
    expect((await t.mutation(internal.monthly.chargeRent, { month: '2026-11', dryRun: false })).posted).toEqual([])
    expect(await owed(t)).toEqual({ 'Advo Pramod Singh': 40000, 'Front Godown': 26200 })
  })

  it('charges only the premises named', async () => {
    const t = await premises()
    await t.mutation(internal.monthly.chargeRent, { month: '2026-10', only: ['Front Godown'], dryRun: false })
    expect(await owed(t)).toEqual({ 'Front Godown': 26200 })
    await expect(t.mutation(internal.monthly.chargeRent, { month: '2026-10', only: ['Nobody'], dryRun: false }))
      .rejects.toThrow('not a rent account')
  })

  it('refuses a month before its last day, and dates a month its last day', async () => {
    const t = await premises()
    // 16 Dec 2026, noon in the shop.
    clockAt(Date.UTC(2026, 11, 16, 6, 30))
    await expect(t.mutation(internal.monthly.chargeRent, { month: '2026-12', dryRun: false }))
      .rejects.toThrow('on 31 Dec 2026')
    expect(await owed(t)).toEqual({})
    // The last day itself, early morning in the shop (still 30 Dec in UTC).
    clockAt(Date.UTC(2026, 11, 30, 20, 0))
    await t.mutation(internal.monthly.chargeRent, { month: '2026-12', only: ['Front Godown'], dryRun: false })
    const dates = await t.run(async (ctx) => (await ctx.db.query('vouchers').collect()).map((v) => v.date))
    expect(dates).toEqual([Date.UTC(2026, 11, 31)])
  })

  it('takes a month posted early off the books, to the Trash', async () => {
    const t = await premises()
    await t.mutation(internal.monthly.chargeRent, { month: '2026-11', dryRun: false })
    await t.mutation(internal.monthly.chargeRent, { month: '2026-10', only: ['Front Godown'], dryRun: false })
    const look = await t.mutation(internal.monthly.removeRent, { month: '2026-11', only: ['Advo Pramod Singh'], dryRun: true })
    expect(look.removed).toMatchObject([{ name: 'Advo Pramod Singh', amount: 40000, date: '2026-11-30' }])
    expect(await owed(t)).toEqual({ 'Advo Pramod Singh': 40000, 'Front Godown': 52400 })

    await t.mutation(internal.monthly.removeRent, { month: '2026-11', only: ['Advo Pramod Singh'], dryRun: false })
    expect(await owed(t)).toEqual({ 'Front Godown': 52400 })
    expect(await t.run(async (ctx) => (await ctx.db.query('trash').collect()).map((r) => r.refNo))).toEqual(['Nov 2026'])
    // The month can go on again at its end.
    expect((await t.mutation(internal.monthly.chargeRent, { month: '2026-11', dryRun: false })).posted)
      .toEqual(['Advo Pramod Singh'])
  })

  it('posts the month by itself on its last night only, and only once', async () => {
    const t = await premises()
    // 11:30 pm in the shop is 18:00 UTC.
    const night = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 18, 0)
    expect(await t.mutation(internal.monthly.rentMonthEnd, { now: night(2026, 12, 30) })).toEqual({ lastDay: false })
    expect(await owed(t)).toEqual({})
    clockAt(night(2026, 12, 31))
    expect(await t.mutation(internal.monthly.rentMonthEnd, { now: night(2026, 12, 31) }))
      .toMatchObject({ lastDay: true, month: 'Dec 2026', posted: ['Advo Pramod Singh', 'Front Godown'], total: 66200 })
    expect((await t.mutation(internal.monthly.rentMonthEnd, { now: night(2026, 12, 31) })).posted).toEqual([])
    expect(await owed(t)).toEqual({ 'Advo Pramod Singh': 40000, 'Front Godown': 26200 })
    const dates = await t.run(async (ctx) => (await ctx.db.query('vouchers').collect()).map((v) => [v.refNo, v.date]))
    expect(dates).toEqual([['Dec 2026', Date.UTC(2026, 11, 31)], ['Dec 2026', Date.UTC(2026, 11, 31)]])
    expect(await t.mutation(internal.monthly.rentMonthEnd, { now: night(2026, 2, 27) })).toEqual({ lastDay: false })
    expect(await t.mutation(internal.monthly.rentMonthEnd, { now: night(2026, 2, 28) }))
      .toMatchObject({ lastDay: true, month: 'Feb 2026' })
  })

  it('changes the rent for months charged after it, not before', async () => {
    const t = await premises()
    await t.mutation(internal.monthly.chargeRent, { month: '2026-11', only: ['Advo Pramod Singh'], dryRun: false })
    expect(await t.mutation(internal.monthly.setRent, { name: 'Advo Pramod Singh', monthly: 44500, dryRun: true }))
      .toMatchObject({ changed: false, plan: { from: 40000, to: 44500 } })
    expect(await t.mutation(internal.monthly.setRent, { name: 'Advo Pramod Singh', monthly: 44500, dryRun: false }))
      .toMatchObject({ changed: true })
    clockAt(Date.UTC(2026, 11, 31, 6))
    await t.mutation(internal.monthly.chargeRent, { month: '2026-12', only: ['Advo Pramod Singh'], dryRun: false })
    expect(await owed(t)).toEqual({ 'Advo Pramod Singh': 84500 })
  })
})
