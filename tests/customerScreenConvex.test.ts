import { convexTest } from './trustedConvex'
import { describe, expect, it } from 'vitest'
import schema from '../convex/schema'
import { api } from '../convex/_generated/api'

const modules = import.meta.glob('../convex/**/*.ts')

describe('which customer screens are open', () => {
  it('lists a screen once however often it speaks, and drops it when it closes', async () => {
    const t = convexTest(schema, modules)
    expect(await t.query(api.customerScreen.screens, {})).toEqual([])
    await t.mutation(api.customerScreen.opened, { device: 'phone1' })
    await t.mutation(api.customerScreen.opened, { device: 'phone1' })
    await t.mutation(api.customerScreen.opened, { device: 'tablet' })
    expect((await t.query(api.customerScreen.screens, {})).map((s) => s.device)).toEqual(['phone1', 'tablet'])
    await t.mutation(api.customerScreen.closed, { device: 'phone1' })
    await t.mutation(api.customerScreen.closed, { device: 'phone1' })
    expect((await t.query(api.customerScreen.screens, {})).map((s) => s.device)).toEqual(['tablet'])
  })

  it('keeps the bill on show apart from the screens', async () => {
    const t = convexTest(schema, modules)
    await t.mutation(api.customerScreen.opened, { device: 'phone1' })
    expect(await t.query(api.customerScreen.current, {})).toBeNull()
    await t.mutation(api.customerScreen.show, { state: { mode: 'idle' }, from: 'pos' })
    expect((await t.query(api.customerScreen.current, {}))?.from).toBe('pos')
    expect(await t.query(api.customerScreen.screens, {})).toHaveLength(1)
  })
})
