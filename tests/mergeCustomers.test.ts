/// <reference types="vite/client" />
/**
 * Two customers the shop says are one, merged for the Bill Names Ledger
 * (filing.mergeCustomers, run by hand): "Pradeep Gupta Jee, Bazaar Tand" on one bookmark
 * and "Pradeep Gupta Ji, Ramgarh" on another.
 *
 * The kept one keeps their name and bookmark, the other's slips move onto it,
 * the other's bookmark comes free, and the books end up with one account.
 */
import { convexTest } from './trustedConvex'
import { describe, expect, it } from 'vitest'
import schema from '../convex/schema'
import { api, internal } from '../convex/_generated/api'

const modules = import.meta.glob('../convex/**/*.ts')

async function shop() {
  const t = convexTest(schema, modules)
  await t.run(async (ctx) => {
    const debtors = await ctx.db.insert('groups', { name: 'Sundry Debtors', nature: 'asset', normalSide: 'Dr', sort: 0 })
    const income = await ctx.db.insert('groups', { name: 'Sales Accounts', nature: 'income', normalSide: 'Cr', sort: 1 })
    const led = { openingBalance: 0, openingSide: 'Dr' as const, openingAsOf: 1, active: true, createdAt: 1, updatedAt: 1 }
    await ctx.db.insert('ledgers', { ...led, name: 'Sales', groupId: income, openingSide: 'Cr' as const })
    await ctx.db.insert('voucherTypes', { name: 'Sale', abbr: 'SAL', sort: 0 })
  })
  return t
}

const shoot = (t: ReturnType<typeof convexTest>, at: number) =>
  t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob([`slip-${at}`], { type: 'image/jpeg' }))
    return ctx.db.insert('inbox', { storageId, at })
  })

const ledgerNamed = (t: ReturnType<typeof convexTest>, name: string) =>
  t.run(async (ctx) => (await ctx.db.query('ledgers').collect()).find((l) => l.name === name)?._id ?? null)

describe('merging two customers on the Bill Names Ledger', () => {
  it('puts every slip on the kept bookmark and leaves one account', async () => {
    const t = await shop()
    // Bazaar Tand is named first (S01), Ramgarh second (S02), Ramgarh twice.
    await t.mutation(api.filing.nameIt, { inboxId: await shoot(t, 1000), partyName: 'Pradeep Gupta Jee, Bazaar Tand' })
    await t.mutation(api.filing.nameIt, { inboxId: await shoot(t, 2000), partyName: 'Pradeep Gupta Ji, Ramgarh' })
    await t.mutation(api.filing.nameIt, { inboxId: await shoot(t, 3000), partyName: 'Pradeep Gupta Ji, Ramgarh' })
    const keep = (await ledgerNamed(t, 'Pradeep Gupta Jee, Bazaar Tand'))!
    const gone = (await ledgerNamed(t, 'Pradeep Gupta Ji, Ramgarh'))!
    const before = await t.query(api.filing.folders, {})
    expect(before.map((r) => r.slotLabel).sort()).toEqual(['S01', 'S02'])

    const res = await t.mutation(internal.filing.mergeCustomers, { keep, absorb: [gone] })
    expect(res).toMatchObject({ name: 'Pradeep Gupta Jee, Bazaar Tand', slotLabel: 'S01', freed: ['S02'] })

    const after = await t.query(api.filing.folders, {})
    expect(after.map((r) => [r.name, r.bills, r.slotLabel])).toEqual([['Pradeep Gupta Jee, Bazaar Tand', 3, 'S01']])
    expect(await ledgerNamed(t, 'Pradeep Gupta Ji, Ramgarh')).toBeNull()
    const vouchers = await t.run((ctx) => ctx.db.query('vouchers').collect())
    expect(vouchers.every((v) => v.partyLedgerId === keep)).toBe(true)
    const rows = await t.run((ctx) => ctx.db.query('filing').collect())
    expect(rows.every((r) => r.partyLedgerId === keep && (r.slot === undefined || r.slot === 1))).toBe(true)

    // The freed number goes to the next new customer.
    const next = await t.mutation(api.filing.addCustomer, { name: 'Suresh Traders' })
    expect(next.slotLabel).toBe('S02')
  })

  it('moves a bookmark held by name, and a tick, when the kept one has none', async () => {
    const t = await shop()
    await t.mutation(api.filing.addCustomer, { name: 'K S N Public School Binjhar' })
    await t.mutation(api.filing.addCustomer, { name: 'M/s KSN Public School, Bingtar' })
    const keep = (await ledgerNamed(t, 'K S N Public School Binjhar'))!
    const gone = (await ledgerNamed(t, 'M/s KSN Public School, Bingtar'))!

    const res = await t.mutation(internal.filing.mergeCustomers, { keep, absorb: [gone] })
    expect(res).toMatchObject({ slotLabel: 'S01', freed: ['S02'] })
    const state = await t.run(async (ctx) => ({
      holds: await ctx.db.query('filingHolds').collect(),
      marks: await ctx.db.query('sortMarks').collect(),
    }))
    expect(state.holds.map((h) => [h.partyLedgerId, h.slot])).toEqual([[keep, 1]])
    expect(state.marks.map((m) => m.partyLedgerId)).toEqual([keep])
  })

  it("keeps the tick when only the absorbed one was ticked, at its time", async () => {
    const t = await shop()
    await t.mutation(api.filing.addCustomer, { name: "Dileep Kumar Ji, Cantonment" })
    await t.mutation(api.filing.addCustomer, { name: "Dilip Kumar Ji, Cantonment" })
    const keep = (await ledgerNamed(t, "Dileep Kumar Ji, Cantonment"))!
    const gone = (await ledgerNamed(t, "Dilip Kumar Ji, Cantonment"))!
    await t.mutation(api.filing.resetMarks, {})
    await t.mutation(api.filing.mark, { partyLedgerId: gone })
    const at = (await t.run((ctx) => ctx.db.query("sortMarks").collect()))[0].at

    const dry = await t.mutation(internal.filing.mergeCustomers, { keep, absorb: [gone], dryRun: true })
    expect(dry.dryRun).toBe(true)
    expect(await ledgerNamed(t, "Dilip Kumar Ji, Cantonment")).not.toBeNull()

    await t.mutation(internal.filing.mergeCustomers, { keep, absorb: [gone] })
    const marks = await t.run((ctx) => ctx.db.query("sortMarks").collect())
    expect(marks.map((m) => [m.partyLedgerId, m.at])).toEqual([[keep, at]])
  })

  it("gives back the absorbed one's bookmark held by name when the kept one has paper", async () => {
    const t = await shop()
    await t.mutation(api.filing.nameIt, { inboxId: await shoot(t, 1000), partyName: "Parmanand Singh Ji, RMG" })
    await t.mutation(api.filing.addCustomer, { name: "Pramanand Singh Ji, RMG" })
    const keep = (await ledgerNamed(t, "Parmanand Singh Ji, RMG"))!
    const gone = (await ledgerNamed(t, "Pramanand Singh Ji, RMG"))!
    const res = await t.mutation(internal.filing.mergeCustomers, { keep, absorb: [gone] })
    expect(res).toMatchObject({ slotLabel: "S01", freed: ["S02"] })
    expect((await t.run((ctx) => ctx.db.query("filingHolds").collect())).map((h) => h.slot)).not.toContain(2)
    expect((await t.mutation(internal.filing.dropStaleHolds, {})).dropped).toEqual([])
  })

  it("merges from the Ledger screen too (filing.merge)", async () => {
    const t = await shop()
    await t.mutation(api.filing.nameIt, { inboxId: await shoot(t, 1000), partyName: "M/s Hardware Home" })
    await t.mutation(api.filing.nameIt, { inboxId: await shoot(t, 2000), partyName: "Hardware Home RMG" })
    const keep = (await ledgerNamed(t, "M/s Hardware Home"))!
    const gone = (await ledgerNamed(t, "Hardware Home RMG"))!
    const res = await t.mutation(api.filing.merge, { keep, absorb: [gone] })
    expect(res).toMatchObject({ name: "M/s Hardware Home", slotLabel: "S01", freed: ["S02"] })
    const after = await t.query(api.filing.folders, {})
    expect(after.map((r) => [r.name, r.bills, r.slotLabel])).toEqual([["M/s Hardware Home", 2, "S01"]])
  })

  it('refuses merging a customer into themselves', async () => {
    const t = await shop()
    await t.mutation(api.filing.addCustomer, { name: 'Raj Kumar' })
    const keep = (await ledgerNamed(t, 'Raj Kumar'))!
    await expect(t.mutation(internal.filing.mergeCustomers, { keep, absorb: [keep] })).rejects.toThrow('second customer')
  })
})
