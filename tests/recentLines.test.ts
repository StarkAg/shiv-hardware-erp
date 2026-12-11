import { describe, expect, it } from 'vitest'
import { recentLines } from '../src/features/ledger/lib/recent'

// Balances never 0, so only the latest-lines fold applies.
const entry = (n: number) => ({ kind: 'entry', key: `e${n}`, r: { balance: (n + 1) * 100 } })
const zero = (key: string) => ({ kind: 'entry', key, r: { balance: 0 } })

describe('the latest lines of a long account', () => {
  it('leaves a short account alone', () => {
    const stream = Array.from({ length: 39 }, (_, i) => entry(i))
    expect(recentLines(stream)).toEqual({ shown: stream, older: [], before: null, settled: false })
  })

  it('keeps the newest and says what the balance was before them', () => {
    const stream = Array.from({ length: 421 }, (_, i) => entry(i))
    const { shown, older, before, settled } = recentLines(stream)
    expect(shown).toHaveLength(30)
    expect(shown.at(-1)).toBe(stream[420])
    expect(older).toHaveLength(391)
    expect(before).toEqual({ balance: 39100 })
    expect(settled).toBe(false)
  })

  it('never hides something still waiting, however old', () => {
    const pending = { kind: 'pending', key: 'p' }
    const open = { kind: 'received', key: 'g1', g: { open: true } }
    const billed = { kind: 'received', key: 'g2', g: { open: false } }
    const stream = [pending, open, billed, ...Array.from({ length: 100 }, (_, i) => entry(i))]
    const { shown, older } = recentLines(stream)
    expect(shown.slice(0, 2)).toEqual([pending, open])
    expect(shown).toHaveLength(32)
    expect(older).toContain(billed)
  })
})

describe('settled lines, cleared bill by bill', () => {
  it('hides everything up to the last time the balance came to 0', () => {
    const stream = [entry(1), zero('z1'), entry(2), entry(3), zero('z2'), entry(4), entry(5)]
    const { shown, older, before, settled } = recentLines(stream)
    expect(shown.map((x) => x.key)).toEqual(['e4', 'e5'])
    expect(older).toHaveLength(5)
    expect(before).toEqual({ balance: 0 })
    expect(settled).toBe(true)
  })

  it('hides a fully settled account down to nothing, and a single settled line too', () => {
    expect(recentLines([entry(1), zero('z')]).shown).toEqual([])
    expect(recentLines([zero('z'), entry(1)]).shown.map((x) => x.key)).toEqual(['e1'])
  })

  it('keeps a still-waiting bill in view even before the 0', () => {
    const pending = { kind: 'pending', key: 'p' }
    const { shown } = recentLines([pending, entry(1), zero('z'), entry(2)])
    expect(shown.map((x) => x.key)).toEqual(['p', 'e2'])
  })

  it('a long open chain after the 0 still shows only its latest lines', () => {
    const stream = [entry(0), zero('z'), ...Array.from({ length: 60 }, (_, i) => entry(i + 1))]
    const { shown, settled } = recentLines(stream)
    expect(shown).toHaveLength(30)
    expect(settled).toBe(false)
  })
})
