/// <reference types="vite/client" />
/** Ticks moved into a folder: the ledger comes back clean, the names stay readable. */
import { convexTest } from './trustedConvex'
import { expect, it } from 'vitest'
import schema from '../convex/schema'
import { api } from '../convex/_generated/api'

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
