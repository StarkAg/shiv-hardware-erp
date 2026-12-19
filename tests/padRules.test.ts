import { describe, expect, it } from 'vitest'
import { figureAllowed, fullAfter } from '../src/lib/padRules'

describe('number pad size boxes', () => {
  it('moves on when a size is whole', () => {
    expect(fullAfter('in', '84')).toBe(true)
    expect(fullAfter('in', '8')).toBe(false)
    expect(fullAfter('in', '10')).toBe(false)
    expect(fullAfter('in', '108')).toBe(true)
    expect(fullAfter('ft', '8')).toBe(true)
    expect(fullAfter('ft', '1')).toBe(false)
    expect(fullAfter('1', '0')).toBe(true)
    expect(fullAfter(undefined, '84')).toBe(false)
  })
  it('takes no 8 or 9 in the soot', () => {
    expect(figureAllowed('1', '7', '7')).toBe(true)
    expect(figureAllowed('1', '7', '8')).toBe(false)
    expect(figureAllowed('in', '', '9')).toBe(true)
    expect(figureAllowed(undefined, '100', '9')).toBe(true)
  })
})
