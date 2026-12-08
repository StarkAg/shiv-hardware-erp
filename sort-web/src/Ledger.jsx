/**
 * Every customer, and where their paper is.
 *
 * The third thing anybody standing at the table wants, after naming and
 * placing: whose packet is on which bookmark, and what is actually in it. A
 * count alone cannot settle "is this the last of his?" — so tapping a customer
 * opens every slip they have, oldest first, with the bookmark it is sitting on.
 *
 * Nearly read-only. It can take a bill back off a customer — because this
 * screen, with the photographs side by side under one name, is where a bill
 * filed to the wrong man is actually spotted — and merge one customer written
 * two ways, because a search here is where the two turn up side by side.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { send, useAnswers, useCached, useOutbox } from './local.js'
import { anyApi } from 'convex/server'
import PhotoViewer from './PhotoViewer.jsx'
import { clean } from './match.js'
import { CheckIcon, EditIcon, MergeIcon, RevertIcon } from './icons.jsx'

const money = (n) =>
  n === null || n === undefined ? null : `₹${Number(n).toLocaleString('en-IN')}`

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const day = (ms) => {
  const d = new Date(ms)
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`
}

/**
 * Search that forgives how a name was typed: case, spaces, dots and dashes do not
 * matter ("rajkumar" finds "Raj Kumar", "rk traders" finds "R. K. Traders"), and
 * the words can come in any order ("kumar raj").
 */
const squash = (s) => clean(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '')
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
const digits = (s) => String(s ?? '').replace(/\D/g, '')
const isNumber = (q) => /^[\d\s+()-]+$/.test(q) && digits(q).length >= 4
const byPhone = (r, q) => {
  if (!isNumber(q)) return false
  const d = digits(q).slice(-10)
  return [r.phone, r.phone2].some((p) => digits(p).slice(-10).includes(d))
}

const WHERE = {
  named: 'in the stack',
  slotted: 'on the table',
  waiting: 'waiting for a bookmark',
  filed: 'in the folder',
}

export default function Ledger() {
  const [photo, setPhoto] = useState(null)
  const [find, setFind] = useState('')
  const [open, setOpen] = useState(null)

  const rows = useCached(anyApi.filing.folders, {}, 'folders')
  const one = useQuery(anyApi.filing.partyBills, open ? { partyLedgerId: open } : 'skip')
  const revertBill = useMutation(anyApi.filing.revertBill)
  // Every customer account, so a search finds people with no paper yet too, and
  // "Add" never opens a second account for a name the books already have.
  const parties = useCached(anyApi.filing.parties, {}, 'parties')
  const { pending } = useOutbox()
  // Ticked off on any phone, kept in Convex until Reset.
  const marks = useCached(anyApi.filing.marks, {}, 'marks')
  const freeHold = useMutation(anyApi.filing.freeHold)
  // Same rename the panel uses: the new name goes everywhere the old one was
  // written, and a name another account already has is refused.
  const updateLedger = useMutation(anyApi.masters.updateLedger)
  const [editing, setEditing] = useState(null) // { name, place } while the form is open
  /**
   * Rename from the list (owner, 6 Dec 2026: "give a rename button"): the
   * Rename key beside Merge, then the name to change (straight to the form
   * when the search found one). Name, place and phone in one form, so the
   * numbers the search needs can be filled in while sorting.
   */
  const [renamePick, setRenamePick] = useState(false) // tap a name to rename it
  const [renaming, setRenaming] = useState(null) // { id, name, place, phone } while the form is open
  const [savingRename, setSavingRename] = useState(false)
  const [savingName, setSavingName] = useState(false)
  const searchBox = useRef(null)
  const doneBtn = useRef(null)
  const adding = false
  // The bookmark just given, shown large until Done.
  const [added, setAdded] = useState(null)

  /**
   * Merging one customer written two ways (owner, 6 Dec 2026: "Pradeep Gupta
   * Jee, Bazaar Tand" on S77 and "Pradeep Gupta Ji, Ramgarh" on S117, "merge
   * all these types"). Search finds both; Merge, tap the ones that are the
   * same customer, say which name stays. The server moves the rest onto that
   * name and its bookmark (filing.mergeCustomers), and the screen then says
   * which bookmarks to empty onto it.
   */
  const mergeCustomers = useMutation(anyApi.filing.merge)
  const [picked, setPicked] = useState(null) // the rows ticked for merging, while choosing
  const [keepId, setKeepId] = useState(null) // set while the "keep which name" sheet is open
  const [merging, setMerging] = useState(false)
  const [merged, setMerged] = useState(null) // the answer, shown large until Done

  const giveBack = async () => {
    if (!open) return
    setError('')
    try {
      const res = await freeHold({ partyLedgerId: open })
      if (res.freed) setSaid(`Bookmark ${one?.slotLabel ?? ''} given back`)
    } catch (e) {
      setError(String(e?.data ?? e?.message ?? e).split('\n')[0])
    }
  }
  const saveName = async () => {
    if (!open || !editing || savingName) return
    const name = editing.name.trim()
    if (!name) return setError('A name is needed')
    setSavingName(true)
    setError('')
    try {
      await updateLedger({ id: open, name, place: editing.place.trim() })
      setEditing(null)
      setSaid('Name saved')
    } catch (e) {
      setError(String(e?.data ?? e?.message ?? e).split('\n')[0])
    } finally {
      setSavingName(false)
    }
  }
  useEffect(() => setEditing(null), [open])

  const [sending, setSending] = useState(null)
  const [said, setSaid] = useState('')
  const [resetWord, setResetWord] = useState(null) // what's typed while the reset sheet is open
  const [error, setError] = useState('')

  const sendBack = async (b) => {
    if (!b || sending) return
    setSending(b.id)
    setSaid('')
    setError('')
    try {
      const result = await revertBill({ filingId: b.id })
      setSaid(result.reverted ? `${day(b.date)} sent back to Name` : 'This entry has already been removed')
    } catch (e) {
      setError(String(e?.data ?? e?.message ?? e).split('\n')[0])
    } finally {
      setSending(null)
    }
  }

  // Same 1.6 seconds as the naming flash, so the two screens feel like one app.
  useEffect(() => {
    if (!said) return undefined
    const t = setTimeout(() => setSaid(''), 1600)
    return () => clearTimeout(t)
  }, [said])

  const typed = find.trim()

  /**
   * Customers added on this phone whose account the server has not opened
   * yet: on the list straight away, with the number they were given here.
   */
  const label = (slot) => (slot == null ? null : `S${String(slot).padStart(2, '0')}`)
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
      else if (it.fn === 'filing:mark') map.set(String(it.args.partyLedgerId), it.at)
    }
    for (const r of listed) if (r.pending) map.set(String(r.partyLedgerId), Date.now())
    return map
  }, [marks, pending, listed])
  const lastTick = useMemo(() => {
    let best = null
    for (const [id, at] of ticks) if (!best || at > best.at) best = { id, at }
    return best?.id ?? null
  }, [ticks])
  // Tapping the name only ticks it (the bill is in the hand, the number is
  // on screen); tapping the bookmark opens the customer's page.
  const tap = (r) => {
    if (r.pending) return
    if (picked) return pick(r)
    if (renamePick) return startRename(r)
    send(anyApi.filing.mark, { partyLedgerId: r.partyLedgerId })
    // Straight back to an empty search for the next bill (owner, 6 Dec 2026:
    // "after I mark a name send me directly to search again and clear it").
    // Focused inside the tap, so the phone's keyboard comes up.
    setFind('')
    searchBox.current?.focus()
    searchBox.current?.scrollIntoView({ block: 'nearest' })
  }

  const isPicked = (r) => Boolean(picked?.some((p) => p.partyLedgerId === r.partyLedgerId))
  const pick = (r) =>
    setPicked((list) => (list.some((p) => p.partyLedgerId === r.partyLedgerId)
      ? list.filter((p) => p.partyLedgerId !== r.partyLedgerId)
      : [...list, r]))
  const startRename = (r) => {
    setRenamePick(false)
    setError('')
    setRenaming({ id: r.partyLedgerId, was: r.name, name: r.name, place: r.place ?? '', phone: r.phone ?? '' })
  }
  const renameKey = () => {
    const real = shown.filter((r) => !r.pending)
    if (real.length === 1) startRename(real[0])
    else setRenamePick(true)
  }
  const saveRename = async () => {
    if (!renaming || savingRename) return
    const name = renaming.name.trim().replace(/\s+/g, ' ')
    if (!name) return setError('A name is needed')
    const phone = renaming.phone.trim()
    if (phone && digits(phone).length < 10) return setError('A phone number has ten digits')
    setSavingRename(true)
    setError('')
    try {
      await updateLedger({ id: renaming.id, name, place: renaming.place.trim(), phone })
      setRenaming(null)
      setSaid('Saved')
      setFind('')
      searchBox.current?.focus()
    } catch (e) {
      setError(String(e?.data ?? e?.message ?? e).split('\n')[0])
    } finally {
      setSavingRename(false)
    }
  }

  const startMerge = () => {
    setError('')
    // Two found: those two are almost certainly what is being merged.
    const real = shown.filter((r) => !r.pending)
    setPicked(real.length === 2 ? real : [])
  }
  // The name that stays, unless changed: the one with the most bills, then the lower bookmark.
  const chooseKeep = () => {
    if (!picked || picked.length < 2) return
    const best = [...picked].sort((a, b) => (b.bills ?? 0) - (a.bills ?? 0) || (a.slot ?? 1e9) - (b.slot ?? 1e9))[0]
    setKeepId(best.partyLedgerId)
  }
  const doMerge = async () => {
    if (!picked || !keepId || merging) return
    setMerging(true)
    setError('')
    try {
      const res = await mergeCustomers({
        keep: keepId,
        absorb: picked.filter((p) => p.partyLedgerId !== keepId).map((p) => p.partyLedgerId),
      })
      setKeepId(null)
      setPicked(null)
      setMerged(res)
    } catch (e) {
      setKeepId(null)
      setError(`Not merged: ${String(e?.data ?? e?.message ?? e).split('\n')[0]}`)
    } finally {
      setMerging(false)
    }
  }
  const mergeDone = () => {
    setMerged(null)
    setFind('')
  }
  // Typed, not tapped: one stray OK used to wipe every phone's ticks.
  const resetSure = resetWord?.trim().toLowerCase() === 'confirm'
  const resetTicks = () => {
    if (!ticks.size || !resetSure) return
    setResetWord(null)
    send(anyApi.filing.resetMarks, {})
    setSaid('Ticks cleared')
  }

  // The server's number for a customer added here, said only when it differs.
  useAnswers(useCallback((item, result, failed) => {
    if (item.fn !== 'filing:addCustomer') return
    if (failed) return setError(`Not added: ${item.meta?.name ?? ''} — ${failed}`)
    if (result && item.meta && result.slot !== item.meta.slot) {
      setSaid(`${result.name} is ${result.slotLabel}, not ${label(item.meta.slot)}`)
      setAdded((a) => (a && a.name === item.meta.name ? { ...a, slot: result.slot, slotLabel: result.slotLabel } : a))
    }
  }, []))

  // Customers with paper or a bookmark, plus (while searching) every other account.
  const shown = useMemo(() => {
    const all = listed
    if (!typed) return all
    const onList = new Set(all.map((r) => r.partyLedgerId))
    const others = (parties ?? [])
      .filter((p) => !onList.has(p._id))
      .map((p) => ({ partyLedgerId: p._id, name: p.name, phone: p.phone, phone2: p.phone2, folder: null, bills: 0, unpriced: 0, slotLabel: null, noPaper: true }))
    const sq = squash(typed)
    const rank = (r) => (squash(r.name) === sq ? 0 : squash(r.name).startsWith(sq) || byPhone(r, typed) ? 1 : 2)
    return [...all, ...others]
      .filter((r) => (isNumber(typed) ? byPhone(r, typed) : matches(r.name, typed)))
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
  }, [listed, parties, typed])

  // The account this exact name already is (spacing and case aside), if any.
  const exact = typed ? shown.find((r) => squash(r.name) === squash(typed)) : null
  // Add is offered unless this exact name is already on the list with paper or a bookmark.
  // A phone number is a search, never a new customer's name.
  const canAdd = Boolean(typed) && !isNumber(typed) && (!exact || (exact.noPaper && !exact.slotLabel))

  /**
   * Instant: the number is worked out here (the lowest one nobody holds, the
   * way the server does it) and shown at once; the account is opened on the
   * server behind it, and its answer corrects the number if two phones raced.
   */
  const add = () => {
    if (!canAdd) return
    setError('')
    if (exact && !exact.pending && exact.slotLabel) return setAdded({ ...exact, already: true })
    const taken = new Set(listed.map((r) => r.slot).filter((n) => n != null))
    let slot = 1
    while (taken.has(slot)) slot += 1
    const name = exact ? exact.name : typed.replace(/\s+/g, ' ')
    send(anyApi.filing.addCustomer, exact && !exact.pending ? { partyLedgerId: exact.partyLedgerId } : { name }, undefined, { name, slot })
    setAdded({ name, slot, slotLabel: label(slot), already: false })
  }


  // Done: clear the search and put the cursor back for the next name. Focusing inside
  // the tap keeps the phone's keyboard coming up.
  const nextName = () => {
    setAdded(null)
    setFind('')
    searchBox.current?.focus()
  }

  useEffect(() => {
    if (added) doneBtn.current?.focus()
  }, [added])

  /**
   * Every sheet this customer has, in one flat run, oldest first — and where
   * each bill's first sheet lands in it.
   *
   * The viewer turns pages through this, so opening any bill and pressing on
   * walks the whole packet: sheet two of a bill, then the next bill, in the
   * order the list on screen is already in.
   */
  const shots = useMemo(() => {
    const flat = []
    const opensAt = new Map()
    for (const b of one?.bills ?? []) {
      const pages = b.photos?.length ? b.photos : b.photo ? [b.photo] : []
      if (!pages.length) continue
      opensAt.set(b.id, flat.length)
      pages.forEach((url, i) => {
        flat.push({
          url,
          label: pages.length > 1 ? `${day(b.date)} · sheet ${i + 1}` : day(b.date),
          // Which bill this sheet is of, so the viewer's send-back knows what
          // it is sending back without the row being on screen.
          billId: b.id,
          bill: b,
        })
      })
    }
    return { flat, opensAt }
  }, [one])

  /* ---------------- one customer ---------------- */
  if (open) {
    return (
      <div className="body">
        <div className="lg-head">
          <button className="linkbtn" onClick={() => setOpen(null)}>‹ All customers</button>
        </div>

        {one === undefined ? (
          <p className="pad hint">Loading…</p>
        ) : one === null ? (
          <p className="pad hint">That customer is gone.</p>
        ) : (
          <>
            <div className="lg-who">
              {editing ? (
                <form className="lg-edit" onSubmit={(e) => { e.preventDefault(); void saveName() }}>
                  <input
                    autoFocus
                    value={editing.name}
                    aria-label="Customer name"
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  />
                  <input
                    value={editing.place}
                    placeholder="Place"
                    aria-label="Place"
                    onChange={(e) => setEditing({ ...editing, place: e.target.value })}
                  />
                  <div className="lg-edit-acts">
                    <button type="button" className="btn ghost" disabled={savingName} onClick={() => setEditing(null)}>Cancel</button>
                    <button type="submit" className="btn go" disabled={savingName || !editing.name.trim()}>{savingName ? 'Saving…' : 'Save'}</button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="lg-name">
                    <h2>{one.name}</h2>
                    <button className="linkbtn" onClick={() => setEditing({ name: one.name, place: one.place ?? '' })}>Rename</button>
                  </div>
                  {one.place && <p className="hint">{one.place}</p>}
                </>
              )}
              <div className="lg-marks">
                {one.slotLabel && <span className="lg-slot">{one.slotLabel}</span>}
                {one.folder && (
                  <span className="lg-folder">
                    {one.folder.cabinet} / {one.folder.drawer} / {one.folder.no}
                  </span>
                )}
                {!one.slotLabel && !one.folder && (
                  <span className="hint">No bookmark and no folder yet</span>
                )}
                {/* No "Free bookmark": every customer holds one now (2026-10-04). */}
              </div>
              <p className="hint">
                {one.counts.all} {one.counts.all === 1 ? 'bill' : 'bills'}
                {one.counts.filed ? ` · ${one.counts.filed} filed` : ''}
                {one.counts.unpriced ? ` · ${one.counts.unpriced} unpriced` : ''}
              </p>
            </div>

            <div className="lg-bills">
              {one.bills.map((b) => (
                <div key={b.id} className="lg-bill">
                  {b.photo ? (
                    <button
                      className="lg-photo"
                      aria-label={`View bill from ${day(b.date)}`}
                      onClick={() => setPhoto(shots.opensAt.get(b.id) ?? 0)}
                    >
                      <img src={b.photo} alt="" loading="lazy" />
                      {b.photos?.length > 1 && <span className="lg-sheets">{b.photos.length}</span>}
                    </button>
                  ) : (
                    <div className="lg-nophoto" />
                  )}
                  <div className="lg-bill-of">
                    <b>{day(b.date)}</b>
                    <span className="hint">
                      {b.refNo ? `${b.refNo} · ` : ''}
                      {b.unpriced ? 'unpriced' : money(b.amount)}
                    </span>
                    <span className="hint">
                      {WHERE[b.stage] ?? b.stage}
                      {b.slotLabel ? ` · ${b.slotLabel}` : ''}
                      {b.stack ? ` · stack ${b.stack}` : ''}
                    </span>
                  </div>
                  {/* Beside the picture, because the picture is what tells you
                      it is the wrong man's bill. */}
                  <button
                    className="lg-undo"
                    aria-label={`Send the bill from ${day(b.date)} back to be named again`}
                    disabled={sending !== null}
                    onClick={() => sendBack(b)}
                  >
                    <RevertIcon />
                  </button>
                </div>
              ))}
              {!one.bills.length && <p className="pad hint">Nothing photographed for this customer.</p>}
            </div>
          </>
        )}
        {photo !== null && shots.flat.length > 0 && (
          <PhotoViewer
            shots={shots.flat}
            start={photo}
            onClose={() => setPhoto(null)}
            onRevert={(shot) => { setPhoto(null); sendBack(shot.bill) }}
            reverting={sending !== null}
          />
        )}

        {error && <p className="error pad" role="alert">{error}</p>}
        {said && <div className="flash" role="status">{said}</div>}
      </div>
    )
  }

  /* ---------------- everybody ---------------- */
  return (
    <div className="body">
      <div className="lg-head">
        <input
          ref={searchBox}
          className="field search"
          placeholder="Name or phone number…"
          aria-label="Find a customer by name or phone number, or add one"
          type="search"
          enterKeyHint="go"
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck="false"
          value={find}
          onChange={(e) => setFind(e.target.value)}
          onKeyDown={(e) => {
            // Enter adds only when nothing matches, so it never adds over a name on the list.
            if (e.key === 'Enter' && canAdd && !shown.length) { e.preventDefault(); add() }
          }}
        />
      </div>

      {canAdd && !picked && !renamePick && (
        <button className="lg-addrow" disabled={adding} onClick={add}>
          <b>+</b>
          <span>
            {exact ? <>Give <b>{exact.name}</b> a bookmark</> : <>Add <b>“{typed}”</b> and give a bookmark</>}
          </span>
        </button>
      )}

      {/* Two or more found: one key to make them one customer (owner, 6 Dec
          2026: "give some way to merge"), as big as Add so it is seen. */}
      {typed && !picked && !renamePick && shown.some((r) => !r.pending) && (
        <div className="lg-keys">
          <button className="lg-addrow lg-mergerow" onClick={renameKey}>
            <b><EditIcon size={18} /></b>
            <span>Rename</span>
          </button>
          {shown.filter((r) => !r.pending).length >= 2 && (
            <button className="lg-addrow lg-mergerow" onClick={startMerge}>
              <b><MergeIcon size={18} /></b>
              <span>Merge</span>
            </button>
          )}
        </div>
      )}

      {rows === undefined ? (
        <p className="pad hint">Loading…</p>
      ) : !shown.length ? (
        <p className="pad hint">
          {typed ? `Nobody matches “${typed}”.` : 'No customers yet. Type a name to add one.'}
        </p>
      ) : (
        <div className="lg-list">
          {shown.map((r) => (
            <div
              key={r.partyLedgerId}
              role="button"
              tabIndex={0}
              aria-pressed={picked ? isPicked(r) : undefined}
              className={`lg-row${r.pending ? ' pending' : ''}${picked || renamePick ? ' picking' : ''}${isPicked(r) ? ' picked' : ''}${!picked && ticks.has(String(r.partyLedgerId)) ? ' ticked' : ''}${!picked && lastTick === String(r.partyLedgerId) ? ' last' : ''}`}
              onClick={() => tap(r)}
              onKeyDown={(e) => { if (e.key === 'Enter') tap(r) }}
            >
              {picked && !r.pending && (
                <span className="lg-pick" aria-hidden="true">{isPicked(r) && <CheckIcon size={20} />}</span>
              )}
              <span className="lg-row-name">
                <b>{r.name}</b>
                <span className="hint">
                  {r.noPaper ? 'no bills yet' : `${r.bills} ${r.bills === 1 ? 'bill' : 'bills'}`}
                  {r.unpriced ? ` · ${r.unpriced} unpriced` : ''}
                  {r.folder ? ` · ${r.folder.cabinet}/${r.folder.drawer}/${r.folder.no}` : ''}
                  {isNumber(typed) ? ` · ${[r.phone, r.phone2].filter(Boolean).join(', ')}` : ''}
                </span>
              </span>
              {/* The bookmark they are holding — from the moment they were
                  named, not from when the paper reaches the table. Written by
                  the server so this and the customer's own page cannot
                  disagree about how a number is spelt. */}
              {!picked && ticks.has(String(r.partyLedgerId)) && <span className="lg-tick" aria-label="Ticked"><CheckIcon size={18} /></span>}
              {r.slotLabel && (
                <button
                  className="lg-slot"
                  aria-label={picked ? `Pick ${r.name}` : renamePick ? `Rename ${r.name}` : `Open ${r.name}`}
                  disabled={r.pending}
                  onClick={(e) => { e.stopPropagation(); if (picked) pick(r); else if (renamePick) startRename(r); else setOpen(r.partyLedgerId) }}
                >
                  {r.slotLabel}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Under the last name and faint: rarely wanted, easy to hit by mistake at the top. */}
      {ticks.size > 0 && !typed && !picked && !renamePick && (
        <div className="lg-ticks">
          <span>{ticks.size} ticked</span>
          <button className="linkbtn" onClick={() => setResetWord('')}>Reset ticks</button>
        </div>
      )}

      {renamePick && (
        <div className="lg-mergebar">
          <p className="hint">Tap the name to rename</p>
          <div className="ask-acts">
            <button className="btn ghost" onClick={() => setRenamePick(false)}>Cancel</button>
          </div>
        </div>
      )}

      {resetWord !== null && (
        <div className="full sheet" onClick={() => setResetWord(null)}>
          <form
            className="ask lg-rename"
            role="dialog"
            aria-label="Reset ticks"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => { e.preventDefault(); resetTicks() }}
          >
            <h3>Clear all {ticks.size} ticks?</h3>
            <p className="hint">Every phone starts fresh.</p>
            <label>
              <span>Type confirm</span>
              <input
                className="field"
                autoFocus
                value={resetWord}
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                spellCheck="false"
                onChange={(e) => setResetWord(e.target.value)}
              />
            </label>
            <div className="ask-acts">
              <button type="button" className="btn ghost" onClick={() => setResetWord(null)}>Cancel</button>
              <button type="submit" className="btn bin" disabled={!resetSure}>Reset</button>
            </div>
          </form>
        </div>
      )}

      {renaming && (
        <div className="full sheet" onClick={() => !savingRename && setRenaming(null)}>
          <form
            className="ask lg-rename"
            role="dialog"
            aria-label="Rename customer"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => { e.preventDefault(); void saveRename() }}
          >
            <h3>Rename</h3>
            <p className="hint">{renaming.was}</p>
            <label>
              <span>Name</span>
              <input
                className="field"
                autoFocus
                value={renaming.name}
                autoCapitalize="words"
                onChange={(e) => setRenaming({ ...renaming, name: e.target.value })}
              />
            </label>
            <label>
              <span>Place</span>
              <input
                className="field"
                value={renaming.place}
                autoCapitalize="words"
                onChange={(e) => setRenaming({ ...renaming, place: e.target.value })}
              />
            </label>
            <label>
              <span>Phone</span>
              <input
                className="field"
                type="tel"
                inputMode="tel"
                value={renaming.phone}
                onChange={(e) => setRenaming({ ...renaming, phone: e.target.value })}
              />
            </label>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="ask-acts">
              <button type="button" className="btn ghost" disabled={savingRename} onClick={() => setRenaming(null)}>Cancel</button>
              <button type="submit" className="btn must" disabled={savingRename || !renaming.name.trim()}>
                {savingRename ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {picked && (
        <div className="lg-mergebar">
          <p className="hint">
            {picked.length < 2 ? 'Tap the names that are one customer' : `${picked.length} picked`}
          </p>
          <div className="ask-acts">
            <button className="btn ghost" onClick={() => setPicked(null)}>Cancel</button>
            <button className="btn must" disabled={picked.length < 2} onClick={chooseKeep}>
              Merge {picked.length >= 2 ? picked.length : ''}
            </button>
          </div>
        </div>
      )}

      {picked && keepId && (
        <div className="full sheet" onClick={() => !merging && setKeepId(null)}>
          <div className="ask" role="dialog" aria-label="Keep which name" onClick={(e) => e.stopPropagation()}>
            <h3>Keep which name?</h3>
            <p className="hint">
              The others become this customer: their bills, payments and bookmark move to it, and
              their names come out of the books.
            </p>
            <div className="lg-keep" role="radiogroup" aria-label="Name to keep">
              {picked.map((r) => (
                <button
                  key={r.partyLedgerId}
                  role="radio"
                  aria-checked={keepId === r.partyLedgerId}
                  className={`lg-keep-row${keepId === r.partyLedgerId ? ' on' : ''}`}
                  disabled={merging}
                  onClick={() => setKeepId(r.partyLedgerId)}
                >
                  <span className="lg-pick" aria-hidden="true">{keepId === r.partyLedgerId && <CheckIcon size={20} />}</span>
                  <span className="lg-row-name">
                    <b>{r.name}</b>
                    <span className="hint">
                      {r.noPaper ? 'no bills yet' : `${r.bills} ${r.bills === 1 ? 'bill' : 'bills'}`}
                    </span>
                  </span>
                  {r.slotLabel && <span className="lg-slot">{r.slotLabel}</span>}
                </button>
              ))}
            </div>
            <div className="ask-acts">
              <button className="btn ghost" disabled={merging} onClick={() => setKeepId(null)}>Back</button>
              <button className="btn must" disabled={merging} onClick={() => void doMerge()}>
                {merging ? 'Merging…' : 'Merge'}
              </button>
            </div>
          </div>
        </div>
      )}

      {merged && (
        <div className="full sheet" onClick={mergeDone}>
          <div className="ask lg-added" role="dialog" aria-label="Customers merged" onClick={(e) => e.stopPropagation()}>
            <p className="hint">Merged into</p>
            {merged.slotLabel && <div className="lg-added-slot">{merged.slotLabel}</div>}
            <h3>{merged.name}</h3>
            {merged.freed.length > 0 && (
              <p className="lg-move">
                Put the bills on <b>{merged.freed.join(', ')}</b> onto <b>{merged.slotLabel}</b>.
                {merged.freed.length === 1 ? ' That bookmark is free now.' : ' Those bookmarks are free now.'}
              </p>
            )}
            {merged.folders.length > 0 && (
              <p className="lg-move">Empty folder <b>{merged.folders.join(', ')}</b> into this customer&apos;s folder.</p>
            )}
            <div className="ask-acts">
              <button className="btn go" autoFocus onClick={mergeDone}>Done</button>
            </div>
          </div>
        </div>
      )}

      {added && (
        <div className="full sheet" onClick={nextName}>
          <div className="ask lg-added" role="dialog" aria-label="Bookmark given" onClick={(e) => e.stopPropagation()}>
            <p className="hint">{added.already ? 'Already holds bookmark' : 'Bookmark'}</p>
            <div className="lg-added-slot">{added.slotLabel}</div>
            <h3>{added.name}</h3>
            <div className="ask-acts">
              <button
                ref={doneBtn}
                className="btn go"
                onClick={nextName}
                onKeyDown={(e) => { if (e.key === 'Escape') nextName() }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {error && <p className="error pad" role="alert">{error}</p>}
      {said && <div className="flash" role="status">{said}</div>}
    </div>
  )
}
