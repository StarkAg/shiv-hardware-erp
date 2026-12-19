import { expect, test } from 'vitest'
import { cardMobiles, withCardMobiles } from '../src/lib/cardMobiles'
import { buildCardHtml } from '../print-server/card-html.mjs'

test('a card with one number is kept as it always was', () => {
  expect(withCardMobiles({ name: 'A', mobile: '9000000001' })).toEqual({ name: 'A', mobile: '9000000001' })
  expect('otherMobiles' in withCardMobiles({ mobile: '9000000001', otherMobiles: ['', '9000000001'] })).toBe(false)
})

test('more numbers: blanks and repeats go, an empty first box is filled', () => {
  expect(withCardMobiles({ mobile: '', otherMobiles: ['9000000002', '', '9000000003'] })).toEqual({ mobile: '9000000002', otherMobiles: ['9000000003'] })
  expect(cardMobiles(null)).toEqual([])
})

test('the printed card has every number on its Mob line', async () => {
  const card = { date: '2026-12-19', items: [], customer: { name: 'A', mobile: '9000000001', otherMobiles: ['9000000002'] } }
  expect(await buildCardHtml(card)).toContain('Mob - 9000000001, 9000000002')
  expect(await buildCardHtml({ ...card, customer: { name: 'A', mobile: '9000000001' } })).toContain('Mob - 9000000001<')
})
