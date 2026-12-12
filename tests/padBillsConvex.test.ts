import { convexTest } from './trustedConvex'
import { describe, expect, it } from 'vitest'
import schema from '../convex/schema'
import { api } from '../convex/_generated/api'

const modules = import.meta.glob('../convex/**/*.ts')

const sheet = (sheetId: string, customer: string, updatedAt: number) => ({
  sheetId, date: '2026-12-12', refNo: '', billNo: '', customer, place: '', phone: '', extra: '', lines: '', advance: '500', updatedAt,
})

describe('the shared Advance history in Convex', () => {
  it('adds a sheet, changes it, and keeps them in the order made', async () => {
    const t = convexTest(schema, modules)
    await t.mutation(api.padBills.save, sheet('a', 'First', 1))
    await t.mutation(api.padBills.save, sheet('b', 'Second', 2))
    await t.mutation(api.padBills.save, sheet('a', 'First, fixed', 3))
    const list = await t.query(api.padBills.list, {})
    expect(list.map((row) => [row.sheetId, row.customer])).toEqual([['a', 'First, fixed'], ['b', 'Second']])
  })

  it('leaves out a copy older than the one saved', async () => {
    const t = convexTest(schema, modules)
    await t.mutation(api.padBills.save, sheet('a', 'Newer', 9))
    await t.mutation(api.padBills.save, sheet('a', 'Late from an offline phone', 4))
    expect((await t.query(api.padBills.list, {}))[0].customer).toBe('Newer')
  })

  it('deletes a sheet for every device, and a second delete does nothing', async () => {
    const t = convexTest(schema, modules)
    await t.mutation(api.padBills.save, sheet('a', 'Gone', 1))
    await t.mutation(api.padBills.remove, { sheetId: 'a' })
    await t.mutation(api.padBills.remove, { sheetId: 'a' })
    expect(await t.query(api.padBills.list, {})).toEqual([])
  })
})
