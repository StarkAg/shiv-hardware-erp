import { expect, test } from 'vitest'
import { commissionOn } from '../src/lib/commission'

test('commission is the percent of the total, to the rupee', () => {
  expect(commissionOn(961, '5')).toBe(48)
  expect(commissionOn(22656, '2.5')).toBe(566)
  expect(commissionOn(961, '')).toBe(0)
  expect(commissionOn(961, '2.')).toBe(19)
  expect(commissionOn(961, '250')).toBe(0)
})
