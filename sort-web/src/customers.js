/**
 * Who the customers are, who is ticked green, and how a typed name finds one.
 * Shared by the Ledger and Boxes so a name cannot be green on one and not the
 * other.
 */
import { useMemo } from 'react'
import { anyApi } from 'convex/server'
import { useCached, useOutbox } from './local.js'
import { clean } from './match.js'

/**
 * Search that forgives how a name was typed: case, spaces, dots and dashes do not
 * matter ("rajkumar" finds "Raj Kumar", "rk traders" finds "R. K. Traders"), and
 * the words can come in any order ("kumar raj").
 */
export const squash = (s) => clean(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '')
const words = (s) => clean(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
const matches = (name, q) => {
  const n = squash(name)
  const sq = squash(q)
  return !sq || n.includes(sq) || words(q).every((w) => n.includes(w))
}

/**
 * A number typed in the search finds the customer by their phone (owner, 6 Dec
 * 2026: "allow to search via contact number"): four digits or more, spaces and
 * +91 aside, anywhere in either of their numbers.
 */
export const digits = (s) => String(s ?? '').replace(/\D/g, '')
export const isNumber = (q) => /^[\d\s+()-]+$/.test(q) && digits(q).length >= 4
const byPhone = (r, q) => {
  if (!isNumber(q)) return false
  const d = digits(q).slice(-10)
  return [r.phone, r.phone2].some((p) => digits(p).slice(-10).includes(d))
}

export const label = (slot) => (slot == null ? null : `S${String(slot).padStart(2, '0')}`)

/** The lowest bookmark nobody holds, the way the server works it out. */
export const nextSlot = (listed) => {
  const taken = new Set(listed.map((r) => r.slot).filter((n) => n != null))
  let slot = 1
  while (taken.has(slot)) slot += 1
  return slot
}

/** Customers with paper or a bookmark, plus (while searching) every other account. */
export function search(listed, parties, typed) {
  if (!typed) return listed
  const onList = new Set(listed.map((r) => r.partyLedgerId))
  const justAdded = new Set(listed.filter((r) => r.pending).map((r) => squash(r.name)))
  const others = (parties ?? [])
    .filter((p) => !onList.has(p._id) && !justAdded.has(squash(p.name)))
    .map((p) => ({ partyLedgerId: p._id, name: p.name, phone: p.phone, phone2: p.phone2, folder: null, bills: 0, unpriced: 0, slotLabel: null, noPaper: true }))
  const sq = squash(typed)
  const rank = (r) => (squash(r.name) === sq ? 0 : squash(r.name).startsWith(sq) || byPhone(r, typed) ? 1 : 2)
  return [...listed, ...others]
    .filter((r) => (isNumber(typed) ? byPhone(r, typed) : matches(r.name, typed)))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
}

export function useCustomers() {
  const rows = useCached(anyApi.filing.folders, {}, 'folders')
  // Every customer account, so a search finds people with no paper yet too, and
  // "Add" never opens a second account for a name the books already have.
  const parties = useCached(anyApi.filing.parties, {}, 'parties')
  // Ticked off on any phone, kept in Convex until Reset.
  const marks = useCached(anyApi.filing.marks, {}, 'marks')
  const { pending } = useOutbox()

  /**
   * Customers added on this phone whose account the server has not opened
   * yet: on the list straight away, with the number they were given here.
   */
  const listed = useMemo(() => {
    const all = rows ?? []
    const have = new Set(all.map((r) => squash(r.name)))
    const fresh = pending
      .filter((it) => it.fn === 'filing:addCustomer' && it.meta && !have.has(squash(it.meta.name)))
      .map((it) => ({
        partyLedgerId: `pending:${it.id}`, name: it.meta.name, folder: null, bills: 0, unpriced: 0,
        slot: it.meta.slot, slotLabel: label(it.meta.slot), noPaper: true, pending: true,
      }))
    return [...all, ...fresh].sort((a, b) => a.name.localeCompare(b.name))
  }, [rows, pending])

  /**
   * Who is ticked: the server's list, with this phone's own taps and resets
   * still on their way laid over it in the order they were made. A customer
   * added here is ticked at once (the server ticks them when it opens the
   * account).
   */
  const ticks = useMemo(() => {
    let map = new Map((marks ?? []).map((m) => [String(m.partyLedgerId), m.at]))
    for (const it of pending) {
      if (it.fn === 'filing:resetMarks') map = new Map()
      else if (it.fn === 'filing:mark' || (it.fn === 'filing:addCustomer' && it.args.partyLedgerId)) {
        map.set(String(it.args.partyLedgerId), it.at)
      }
    }
    for (const r of listed) if (r.pending) map.set(String(r.partyLedgerId), Date.now())
    return map
  }, [marks, pending, listed])

  const ready = rows !== undefined && parties !== undefined && marks !== undefined
  return { rows, parties, listed, ticks, ready }
}
