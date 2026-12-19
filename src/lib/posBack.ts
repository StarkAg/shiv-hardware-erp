import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ALL_ROWS, owns } from '../components/counterNav'

/**
 * Back, at the top left of every POS screen (components/PosBar; owner,
 * 19 Dec 2026: "back button in each screen around top").
 *
 * It goes to the screen before, kept in a short list of its own rather than the
 * browser's history: a bill that is saved puts its list in its own place there,
 * so the browser's Back would show that list twice. Coming again to a screen
 * already passed drops what came after it, so Back never goes round in a ring.
 * Opened straight on a screen, Back goes to the tiles.
 */
const HOME = '/pos'
let trail = [{ key: HOME, path: HOME }]
/** A screen that has something to keep or ask before it is left (useOwnBack). */
let own: (() => void) | null = null

/** One screen, whatever tab or row of it the address names. */
function screenOf(pathname: string) {
  const [first, second, third] = pathname.split('/').filter(Boolean)
  if (first === 'quote' || first === 'product') return 'quote'
  if (first === 'bills') return 'bills'
  if (first === 'aluminium-rates') return first
  if (first === 'inventory') return third ? 'inventory/open' : first
  if (first === 'rates') return second ? 'rates/open' : first
  return pathname
}

const NAMES: [RegExp, string][] = [
  [/^\/bill-list/, 'Bills'],
  [/^\/day/, 'Day Book'],
  [/^\/bills/, 'Bill'],
  [/^\/quote-options/, 'Quotation'],
  [/^\/(quote|product)/, 'Quotation'],
  [/^\/guarantee\/(card|a4)/, 'Guarantee card'],
  [/^\/guarantee\/list/, 'Cards to make'],
  [/^\/guarantee\/select-bill/, 'Pick a bill'],
  [/^\/guarantee\/bill\//, 'Cards from a bill'],
  [/^\/customers/, 'Customers'],
]
/** The screen's name beside Back. */
export const screenName = (pathname: string) =>
  NAMES.find(([at]) => at.test(pathname))?.[1] ?? ALL_ROWS.find((row) => owns(row.to, pathname))?.label ?? ''

/** To the screen before, at once. */
export function useLeaveScreen() {
  const navigate = useNavigate()
  return () => navigate(trail[trail.length - 2]?.path ?? HOME, { replace: true })
}

/** The Back key's (PosBar, which keeps the trail): the screen's own way out first. */
export function usePosBack() {
  const { pathname, search } = useLocation()
  useEffect(() => {
    const here = { key: screenOf(pathname), path: pathname + search }
    const at = trail.findIndex((t) => t.key === here.key)
    trail = [...(at < 0 ? trail : trail.slice(0, at)), here]
  }, [pathname, search])
  const leave = useLeaveScreen()
  return () => (own ?? leave)()
}

/** While this is on the screen, the Back key does `then` instead of leaving. */
export function OwnBack({ then }: { then: () => void }) {
  const latest = useRef(then)
  latest.current = then
  useEffect(() => {
    const mine = () => latest.current()
    own = mine
    return () => { if (own === mine) own = null }
  }, [])
  return null
}
