import { describe, expect, it } from 'vitest'
import { dueSlip, dueSlipText, slipDate } from '../src/features/ledger/lib/dueSlip'

const day = (s: string) => Date.parse(`${s}T00:00:00`)
// Rows as the ledger gives them, the running balance worked out here.
const rows = (opening: number, list: [string, 'Dr' | 'Cr', number][]) => {
  let bal = opening
  return list.map(([d, side, amount]) => { bal += side === 'Dr' ? amount : -amount; return { date: day(d), side, amount, balance: bal } })
}

describe("the owner's due slip", () => {
  it('reads like the SP Enterprises slip: the open bills and their total', () => {
    const slip = dueSlip(rows(0, [['2026-10-31', 'Dr', 24111], ['2026-10-31', 'Dr', 19756], ['2026-11-01', 'Dr', 4900], ['2026-11-11', 'Dr', 2204]]))!
    expect(slip.lines.map((l) => [l.amount, slipDate(l.date!)])).toEqual([[24111, '31-10-26'], [19756, '31-10-26'], [4900, '01-11-26'], [2204, '11-11-26']])
    expect(slip.total).toBe(50971)
    expect(dueSlipText('M/s SP Enterprises', slip)).toBe('M/s SP Enterprises\n24,111 : 31-10-26\n19,756 : 31-10-26\n4,900 : 01-11-26\n2,204 : 11-11-26\nTotal 50,971')
  })

  it('starts after the last time the balance came to 0, and shows money taken since with a minus', () => {
    const slip = dueSlip(rows(0, [['2026-09-01', 'Dr', 5000], ['2026-09-02', 'Cr', 5000], ['2026-10-01', 'Dr', 8000], ['2026-10-05', 'Cr', 3000]]))!
    expect(slip.lines.map((l) => l.amount)).toEqual([8000, -3000])
    expect(slip.total).toBe(5000)
  })

  it('has nothing to show on a settled account', () => {
    expect(dueSlip(rows(0, [['2026-09-01', 'Dr', 5000], ['2026-09-02', 'Cr', 5000]]))).toBeNull()
    expect(dueSlip([])).toBeNull()
  })

  it('puts an old balance first when the account never came to 0', () => {
    const slip = dueSlip(rows(1200, [['2026-10-01', 'Dr', 800]]))!
    expect(slip.lines).toEqual([expect.objectContaining({ amount: 1200, opening: true }), expect.objectContaining({ amount: 800 })])
    expect(slip.total).toBe(2000)
  })

  it('counts up what the shop owes a supplier the same way', () => {
    const slip = dueSlip(rows(0, [['2026-10-01', 'Cr', 9000], ['2026-10-03', 'Dr', 4000]]))!
    expect(slip.lines.map((l) => l.amount)).toEqual([9000, -4000])
    expect(slip).toMatchObject({ total: 5000, side: 'Cr' })
  })
})
