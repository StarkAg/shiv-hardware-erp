/**
 * Bill Photos: every bill photographed today and the two days before, laid
 * out as pictures, one day at a time. A tap opens the bill full screen, and a
 * swipe turns its pages, then on to the next bill of the same day.
 *
 * The day is the day the camera took the picture (the file's own time in
 * storage), not the date typed on the voucher: what is asked here is "what
 * did we shoot yesterday", and a bill dated the 1st that was shot on the 3rd
 * belongs to the 3rd. The days are read in this phone's own time, which in
 * the shop is India time.
 *
 * A bill shot as several pages is one tile, with its page count on it: the
 * photos filed on one voucher are its pages (owner's ask, 4 Dec 2026). And
 * each day's purchase bills and payment receipts sit in one folder tile,
 * "Bikri kagaz", the name the owner chose the same day, so the loose grid is
 * the sale side.
 *
 * The list comes from photos.taken, the same query the panel's Photos page
 * uses. It is read once when the app opens, again when it comes back to the
 * front and on Refresh, rather than kept live: that query covers every photo
 * the shop has, and re-sending all of it on every bill saved anywhere would
 * cost a phone far more than the three days it shows.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useConvex } from 'convex/react'
import { anyApi } from 'convex/server'
import Viewer from './Viewer.jsx'
import { timeOf } from './format.js'

const DAYS = 3
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const FOLDER = 'Bikri kagaz'

/**
 * The last list loaded is kept on the phone, only the three days shown, so the
 * app opens at once on the photos it had (themselves kept by sw.js) while the
 * fresh list comes in behind.
 */
const SAVED = 'shiv-gallery:last:v1'
function savedShots() {
  try { return JSON.parse(localStorage.getItem(SAVED))?.shots ?? null } catch { return null }
}
function saveShots(shots, since) {
  try { localStorage.setItem(SAVED, JSON.stringify({ shots: shots.filter((s) => s.at >= since) })) } catch { /* full: only a speed-up */ }
}
/** Purchase and payment, told apart by the voucher's label: PUR-0123, PAY-0045. */
const inFolder = (bill) => bill.labels.length > 0 && bill.labels.every((l) => /^(PUR|PAY)-/.test(l))

const midnight = (ms) => {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Today and the two days before, newest first, each as its local midnight. */
function lastDays(now) {
  const out = []
  const d = new Date(midnight(now))
  for (let i = 0; i < DAYS; i++) {
    out.push(d.getTime())
    d.setDate(d.getDate() - 1)
  }
  return out
}

const dayName = (start, i) => {
  const d = new Date(start)
  const date = `${d.getDate()} ${MONTHS[d.getMonth()]}`
  return { top: i === 0 ? 'Today' : i === 1 ? 'Yesterday' : WEEKDAYS[d.getDay()], date }
}

/**
 * One day's photos as bills.
 *
 * The photos on one voucher are one bill's pages, in the order they were
 * shot. And the shop often files the same photo on more than one voucher: a
 * sale and the receipt for it, or a sale and the extra goods with it. Shown
 * per voucher, the same paper came up as two or three tiles side by side
 * (4 Dec 2026). So vouchers that share any photo are one bill here, its pages
 * each photo once, and it names every voucher it was filed on.
 *
 * A photo still in the phone's inbox belongs to no voucher yet, so it is a
 * bill of its own. Newest bill first, as a phone's own gallery is.
 */
function toBills(shots) {
  const entryKey = (s) => s.voucherId ? `v:${s.voucherId}`
    : s.filed === 'trash' && s.vchLabel ? `t:${s.vchLabel}:${s.partyLedgerId}`
      : `s:${s.storageId}`

  // Join vouchers that share a photo (union-find over entry keys).
  const parent = new Map()
  const find = (k) => {
    while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k) }
    return k
  }
  const join = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(rb, ra) }
  const ownerOf = new Map()
  for (const s of shots) {
    const k = entryKey(s)
    if (!parent.has(k)) parent.set(k, k)
    const first = ownerOf.get(s.storageId)
    if (first) join(first, k)
    else ownerOf.set(s.storageId, k)
  }

  const byRoot = new Map()
  for (const s of shots) {
    const root = find(entryKey(s))
    let bill = byRoot.get(root)
    if (!bill) { bill = { key: root, pages: [], entries: new Map() }; byRoot.set(root, bill) }
    if (!bill.pages.some((p) => p.storageId === s.storageId)) bill.pages.push(s)
    const ek = entryKey(s)
    if (!bill.entries.has(ek)) bill.entries.set(ek, s)
  }

  const bills = [...byRoot.values()].map((b) => {
    const entries = [...b.entries.values()]
    // What the tile and the viewer name: a live voucher before a deleted one.
    const main = entries.find((e) => e.filed === 'voucher') ?? entries[0]
    b.pages.sort((x, y) => x.at - y.at)
    return {
      key: b.key,
      pages: b.pages,
      at: b.pages[b.pages.length - 1].at,
      filed: main.filed,
      party: main.party,
      amount: main.amount,
      refNo: main.refNo,
      note: main.note,
      vchLabel: main.vchLabel,
      labels: entries.map((e) => e.vchLabel).filter(Boolean),
    }
  })
  return bills.sort((x, y) => y.at - x.at)
}

export default function App() {
  const convex = useConvex()
  const [shots, setShots] = useState(savedShots)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [day, setDay] = useState(0)
  const [folder, setFolder] = useState(false)
  const [open, setOpen] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const all = await convex.query(anyApi.photos.taken, {})
      const t = Date.now()
      setShots(all)
      setNow(t)
      saveShots(all, lastDays(t)[DAYS - 1])
    } catch (e) {
      setError(e?.data?.message || 'Could not load the photos. Check the signal and press Refresh.')
    } finally {
      setLoading(false)
    }
  }, [convex])

  useEffect(() => { load() }, [load])

  // Back to the front after a while: today may have more bills, or be tomorrow.
  useEffect(() => {
    const seen = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [load])

  const days = useMemo(() => lastDays(now), [now])

  const byDay = useMemo(() => {
    const lists = days.map(() => [])
    for (const s of shots ?? []) {
      const i = days.indexOf(midnight(s.at))
      if (i >= 0) lists[i].push(s)
    }
    return lists.map(toBills)
  }, [shots, days])

  const dayBills = byDay[day] ?? []
  const folderBills = dayBills.filter(inFolder)
  const loose = dayBills.filter((b) => !inFolder(b))
  // Inside the folder, its bills are the grid and what the viewer turns through.
  const list = folder ? folderBills : loose
  const pickDay = (i) => { setDay(i); setFolder(false) }
  const name = dayName(days[day], day)

  return (
    <div className="app">
      <header className="bar">
        <div className="brandrow">
          <img className="logo" src="/logo.png" alt="" />
          <div>
            <h1>Shiv Hardware</h1>
            <span className="caption">Bill Photos</span>
          </div>
        </div>
        <button className="key ghost refresh" onClick={load} disabled={loading} aria-label="Refresh">
          <RefreshIcon spin={loading} />
        </button>
      </header>

      <nav className="days" aria-label="Day">
        {days.map((start, i) => {
          const n = dayName(start, i)
          return (
            <button key={start} className={`day${i === day ? ' on' : ''}`}
              aria-current={i === day ? 'true' : undefined} onClick={() => pickDay(i)}>
              <span className="day-top">{n.top}</span>
              <span className="day-date">{n.date}</span>
              <span className="day-count">{shots ? byDay[i].length : '-'}</span>
            </button>
          )
        })}
      </nav>

      <main className="grid-wrap">
        {error && <p className="note stop" role="alert">{error}</p>}
        {!shots && !error && <p className="note">Loading the photos...</p>}
        {folder && (
          <button className="key ghost folder-back" onClick={() => setFolder(false)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5 8 12l7 7" /></svg>
            {FOLDER}
            <span className="folder-n">{folderBills.length}</span>
          </button>
        )}
        {shots && dayBills.length === 0 && <p className="note">No bill was photographed on this day.</p>}
        {(list.length > 0 || (!folder && folderBills.length > 0)) && (
          <ul className="grid">
            {!folder && folderBills.length > 0 && (
              <li>
                <button className="tile folder" onClick={() => setFolder(true)}
                  aria-label={`Open ${FOLDER}, ${folderBills.length} bills`}>
                  <span className="folder-pics">
                    {folderBills.slice(0, 4).map((b) => (
                      <img key={b.key} src={b.pages[0].url} alt="" loading="lazy" decoding="async" draggable="false" />
                    ))}
                  </span>
                  <span className="tile-tag folder-tag">
                    <b>{FOLDER}</b>
                    <span>{folderBills.length} purchase, payment</span>
                  </span>
                </button>
              </li>
            )}
            {list.map((b, i) => (
              <li key={b.key}>
                <button className="tile" onClick={() => setOpen(i)} aria-label={`Open bill ${i + 1} of ${list.length}`}>
                  <img src={b.pages[0].url} alt="" loading="lazy" decoding="async" draggable="false" />
                  {b.pages.length > 1 && <span className="pages-n">{b.pages.length} pages</span>}
                  <span className={`tile-tag ${b.filed}`}>
                    <b>{timeOf(b.at)}</b>
                    <span>{b.filed === 'inbox' ? 'Not filed' : b.filed === 'trash' ? 'Deleted' : b.party}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>

      {open !== null && list.length > 0 && (
        <Viewer bills={list} start={open} title={folder ? FOLDER : name.top} onClose={() => setOpen(null)} />
      )}
    </div>
  )
}

function RefreshIcon({ spin }) {
  return (
    <svg className={spin ? 'spin' : ''} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
    </svg>
  )
}
