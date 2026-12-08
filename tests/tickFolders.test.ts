/// <reference types="vite/client" />
/** Ticks moved into a folder: the ledger comes back clean, the names stay readable. */
import { convexTest } from './trustedConvex'
import { expect, it } from 'vitest'
import schema from '../convex/schema'
import { api, internal } from '../convex/_generated/api'

const modules = import.meta.glob('../convex/**/*.ts')

it('puts the ticks away, newest folder first, and never makes an empty one', async () => {
  const t = convexTest(schema, modules)
  await t.run(async (ctx) => {
    await ctx.db.insert('groups', { name: 'Sundry Debtors', nature: 'asset', normalSide: 'Dr', sort: 0 })
  })
  expect(await t.mutation(api.filing.saveMarks, {})).toEqual({ moved: 0 })

  await t.mutation(api.filing.addCustomer, { name: 'Suresh Traders' })
  await t.mutation(api.filing.addCustomer, { name: 'Anil Kumar' })
  expect(await t.mutation(api.filing.saveMarks, {})).toEqual({ moved: 2 })
  expect(await t.query(api.filing.marks, {})).toEqual([])

  await t.mutation(api.filing.addCustomer, { name: 'Mohan Lal' })
  await t.mutation(api.filing.saveMarks, {})
  const folders = await t.query(api.filing.tickFolders, {})
  expect(folders.map((f) => [f.no, f.names])).toEqual([
    [2, ['Mohan Lal']],
    [1, ['Anil Kumar', 'Suresh Traders']],
  ])
})

it('loads a folder back beside the new ticks, following a merged customer', async () => {
  const t = convexTest(schema, modules)
  await t.run(async (ctx) => {
    await ctx.db.insert('groups', { name: 'Sundry Debtors', nature: 'asset', normalSide: 'Dr', sort: 0 })
  })
  const id = (name: string) => t.run(async (ctx) => (await ctx.db.query('ledgers').collect()).find((l) => l.name === name)!._id)

  await t.mutation(api.filing.addCustomer, { name: 'Dileep Kumar' })
  await t.mutation(api.filing.addCustomer, { name: 'Anil Kumar' })
  await t.mutation(api.filing.saveMarks, {})
  await t.mutation(api.filing.addCustomer, { name: 'Dilip Kumar' })
  const keep = await id('Dilip Kumar')
  await t.mutation(internal.filing.mergeCustomers, { keep, absorb: [await id('Dileep Kumar')] })

  const [folder] = await t.query(api.filing.tickFolders, {})
  expect(folder.names).toEqual(['Anil Kumar', 'Dilip Kumar'])
  expect(await t.mutation(api.filing.loadMarks, { folderId: folder.id })).toEqual({ loaded: 1 })
  const ticked = (await t.query(api.filing.marks, {})).map((m) => m.partyLedgerId)
  expect(ticked.sort()).toEqual([keep, await id('Anil Kumar')].sort())
  expect(await t.query(api.filing.tickFolders, {})).toHaveLength(1)
})
