/** The number pad's rules for a size box (components/PosNumberPad), apart from the screen so they can be tested. */

/**
 * Whether a box with data-pos-next has all its figures, so the pad moves on
 * to the next box by itself (owner, 29 Nov 2026: two figures in inches, one
 * in the soot or in feet):
 *   "in"  two figures (72, 84, 36), or three when the first is 1 (108, 120:
 *         a window can be that wide), so a 1 never moves on alone
 *   "ft"  one figure (8, 7, 6), or two when the first is 1 (10, 12)
 *   "1"   that many figures (the soot, 0 to 7)
 * Next still moves on at any time, for an 18-inch side.
 */
export function fullAfter(rule: string | undefined, typed: string) {
  if (!rule || !/^\d+$/.test(typed)) return false
  if (rule === 'in') return typed.length >= (typed.startsWith('1') ? 3 : 2)
  if (rule === 'ft') return typed.length >= (typed.startsWith('1') ? 2 : 1)
  const n = Number(rule)
  return n > 0 && typed.length >= n
}

/**
 * Whether a figure can go in the box. Only a one-figure box says no: the soot
 * is 0 to 7, and an 8 or a 9 there used to be taken as 7 without a word.
 */
export function figureAllowed(rule: string | undefined, max: string, figure: string) {
  return rule !== '1' || max === '' || Number(figure) <= Number(max)
}
