import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { backForCard, copyMessage, type CardBack } from '../src/lib/cardCopy'

const backs = JSON.parse(readFileSync(new URL('../src/features/guarantee/cardBacks.json', import.meta.url), 'utf8')) as CardBack[]
const card = (brandName: string, guaranteeYears: number) =>
  ({ number: 'GC-2026-0001', customer: { name: 'Asha Devi' }, items: [{ brandName, guaranteeYears }] }) as any

test('a card gets the back of its brand and its years', () => {
  expect(backForCard(card('Signature Gold Solid', 10), backs)?.name).toBe('Signature 10Yrs')
  expect(backForCard(card('Grace', 7), backs)?.name).toBe('Grace 7Yrs')
  expect(backForCard(card('MILTON SUPER', 5), backs)?.name).toBe('Milton Super 5Yrs')
  // The lines hold model numbers: the brand the card was priced under names the design.
  expect(backForCard(card('9165 CU', 10), backs, 'DDoor Sunmica')?.name).toBe('DDoor 10Yrs')
})

test('never a back that promises other years, nor one of another brand', () => {
  expect(backForCard(card('Grace', 10), backs)).toBe(undefined)
  expect(backForCard(card('Arya Membrane', 10), backs)).toBe(undefined)
  expect(backForCard(card('', 10), backs)).toBe(undefined)
})

test('the message carries the link, and none for a card without its secret', () => {
  expect(copyMessage(card('Grace', 7), 'https://x/y')).toMatch(/Asha Devi, this is .*GC-2026-0001[\s\S]*https:\/\/x\/y/)
  expect(copyMessage(card('Grace', 7), '')).not.toMatch(/http|here/)
})
