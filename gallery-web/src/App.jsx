/**
 * Bill Photos: every bill photographed today and the two days before, laid
 * out as pictures, one day at a time. A tap opens the bill full screen, and a
 * swipe turns its pages, then on to the next bill of the same day.
 *
 * The day is the bill's own date, the date on the voucher (owner, 6 Dec
 * 2026: "show today if only today bills are entered, otherwise show
 * yesterday"): yesterday's slips photographed and entered this morning sit
 * under Yesterday, with the Day Paper of the same day. A photo not filed on a
 * voucher yet has no date of its own, so it goes by the day the camera took
 * it. The days are read in this phone's own time, which in the shop is India
 * time.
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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useConvex } from 'convex/react'
import { anyApi } from 'convex/server'
import Viewer from './Viewer.jsx'
import OtherDate from './OtherDate.jsx'
import { drawDayPaper } from './dayPaper.js'
import { onReady, prepare, stackNow } from './stack.js'

const DAYS = 3
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const FOLDER = 'Bikri kagaz'

/** A tile has room for the name, not the "M/s" in front of it; the viewer keeps it whole. */
const shortName = (name) => (name ?? '').replace(/^\s*m\/s\.?\s*/i, '')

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
  try { localStorage.setItem(SAVED, JSON.stringify({ shots: shots.filter((s) => dayOf(s) >= since) })) } catch { /* full: only a speed-up */ }
}
/** Purchase, payment and goods received (GRN), told apart by the voucher's label: PUR-0123, PAY-0045, GRN-0012. GRN added at the owner's ask, 4 Dec 2026; purchase returns (PRN, and GR, Goods Return, which is booked to Purchase Return) the same day. */
const inFolder = (bill) => bill.labels.length > 0 && bill.labels.every((l) => /^(PUR|PAY|GRN|PRN|GR)-/.test(l))

const midnight = (ms) => {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/**
 * The day a photo belongs to, as a local midnight: its voucher's date (kept as
 * that date's UTC midnight), or, for one not filed yet, the day it was taken.
 */
const dayOf = (s) => {
  if (s.date == null) return midnight(s.at)
  const d = new Date(s.date)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime()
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
 * Each sale (and each purchase) is its own tile, with the photos filed on it
 * as its pages, in the order they were shot; the owner wants every sale apart
 * (4 Dec 2026). A receipt or payment is often filed with the very same photo
 * as the sale it pays for, and shown on its own it repeated that paper as a
 * second tile; so one whose photos are all on a bill already is folded into
 * that bill, which names it too. One with a photo of its own keeps a tile.
 *
 * A photo still in the phone's inbox belongs to no voucher yet, so it is a
 * bill of its own. Newest bill first, as a phone's own gallery is.
 */
const IS_BILL = /^(SAL|PUR|GRN)-/

function toBills(shots) {
  const entryKey = (s) => s.voucherId ? `v:${s.voucherId}`
    : s.filed === 'trash' && s.vchLabel ? `t:${s.vchLabel}:${s.partyLedgerId}`
      : `s:${s.storageId}`

  const entries = new Map()
  for (const s of shots) {
    const k = entryKey(s)
    let e = entries.get(k)
    if (!e) { e = { key: k, head: s, pages: [] }; entries.set(k, e) }
    if (!e.pages.some((p) => p.storageId === s.storageId)) e.pages.push(s)
  }

  const bills = []
  const billOf = new Map()   // storageId -> the first bill that shows it
  const make = (e) => {
    e.pages.sort((x, y) => x.at - y.at)
    const h = e.head
    const bill = {
      key: e.key, pages: e.pages, at: e.pages[e.pages.length - 1].at,
      filed: h.filed, party: h.party, amount: h.amount, refNo: h.refNo, note: h.note,
      vchLabel: h.vchLabel, labels: h.vchLabel ? [h.vchLabel] : [],
    }
    bills.push(bill)
    for (const p of e.pages) if (!billOf.has(p.storageId)) billOf.set(p.storageId, bill)
  }

  const all = [...entries.values()]
  // Sales and purchases first, so a receipt finds its sale already there.
  for (const e of all) if (IS_BILL.test(e.head.vchLabel ?? '')) make(e)
  for (const e of all) {
    if (IS_BILL.test(e.head.vchLabel ?? '')) continue
    const host = e.pages.every((p) => billOf.has(p.storageId)) ? billOf.get(e.pages[0].storageId) : null
    if (host && e.head.vchLabel) host.labels.push(e.head.vchLabel)
    else if (!host) make(e)
  }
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
  // The day's Day Paper as a picture, for the folder: { day, url }.
  const [paper, setPaper] = useState(null)
  // Where the Day Paper stands for the day shown: { day, state: 'loading' | 'none' | 'error', error }.
  const [paperState, setPaperState] = useState(null)
  const [open, setOpen] = useState(null)
  // A date picked past the three days (after the authenticator code), as its midnight.
  const [extra, setExtra] = useState(null)
  // Other date is hidden, an Easter egg (owner's ask, 4 Dec 2026): five quick
  // taps on the logo show it, till the app is closed.
  const [egg, setEgg] = useState(false)
  const taps = useRef([])
  const tapLogo = () => {
    const t = Date.now()
    taps.current = [...taps.current.filter((x) => t - x < 2000), t]
    if (taps.current.length >= 5) { taps.current = []; setEgg(true); navigator.vibrate?.(30) }
  }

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

  const days = useMemo(() => {
    const ds = lastDays(now)
    return extra != null && !ds.includes(extra) ? [...ds, extra] : ds
  }, [now, extra])

  const byDay = useMemo(() => {
    const lists = days.map(() => [])
    for (const s of shots ?? []) {
      const i = days.indexOf(dayOf(s))
      if (i >= 0) lists[i].push(s)
    }
    return lists.map(toBills)
  }, [shots, days])

  // A tile shows its bill's joined picture once it is made (owner's ask, 4 Dec 2026).
  const [, setMade] = useState(0)
  useEffect(() => onReady(() => setMade((n) => n + 1)), [])

  // Every bill of the three days joined ahead, the day on screen first, so
  // opening one shows it at once (src/stack.js prepare).
  useEffect(() => {
    if (!shots) return
    prepare([...(byDay[day] ?? []), ...byDay.filter((_, i) => i !== day).flat()])
  }, [byDay, day, shots])

  const dayBills = byDay[day] ?? []
  const paperBill = paper && paper.day === days[day] ? {
    key: 'day-paper', isPaper: true,
    pages: [{ storageId: 'day-paper', url: paper.url, at: days[day] }],
    at: days[day], filed: 'voucher', party: 'Day Paper', amount: null, refNo: '', note: '',
    labels: [], caption: `From the books, ${dayName(days[day], day).date}`,
  } : null
  // The Day Paper first, then the day's purchase, payment and GRN papers.
  const folderBills = [...(paperBill ? [paperBill] : []), ...dayBills.filter(inFolder)]
  const loose = dayBills.filter((b) => !inFolder(b))
  // Inside the folder, its bills are the grid and what the viewer turns through.
  const list = folder ? folderBills : loose
  const pickDay = (i) => { setDay(i); setFolder(false) }

  // Drawn again whenever the day or the list changes (a fresh load is a new
  // `now`), so today's sheet keeps up with what was entered since.
  useEffect(() => {
    if (!shots) return undefined
    let gone = false
    const from = days[day]
    setPaperState((old) => (paper?.day === from ? old : { day: from, state: 'loading' }))
    convex.query(anyApi.reports.dayBook, { from, to: from + 86_399_999 })
      .then(async (vouchers) => {
        if (gone) return
        if (!vouchers?.length) { setPaperState({ day: from, state: 'none' }); return }
        const url = await drawDayPaper(vouchers, `${dayName(from, day).top}, ${new Date(from).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`)
        if (gone) { URL.revokeObjectURL(url); return }
        setPaper((old) => { if (old) URL.revokeObjectURL(old.url); return { day: from, url } })
        setPaperState(null)
      })
      // Said in the folder, not swallowed: a missing sheet with no reason is a puzzle.
      .catch((e) => { if (!gone) setPaperState({ day: from, state: 'error', error: e?.data?.message || e?.message || String(e) }) })
    return () => { gone = true }
  }, [convex, shots, days, day])
  const name = dayName(days[day], day)

  return (
    <div className="app">
      <header className="bar">
        <div className="brandrow">
          <img className="logo" src="/logo.png" alt="" onClick={tapLogo} draggable="false" />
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
        {days.slice(0, DAYS).map((start, i) => {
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
      {(egg || extra != null) && <OtherDate picked={days[DAYS] ?? null} on={day === DAYS} count={shots && days[DAYS] ? byDay[DAYS].length : null}
        onPick={(d) => {
          const i = lastDays(Date.now()).indexOf(d)
          if (i >= 0) { setExtra(null); pickDay(i) } else { setExtra(d); pickDay(DAYS) }
        }}
        onShow={() => pickDay(DAYS)} />}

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
        {folder && !paperBill && paperState?.day === days[day] && (
          <p className={`note${paperState.state === 'error' ? ' stop' : ''}`} role="status">
            {paperState.state === 'loading' ? 'Day Paper: drawing it from the books...'
              : paperState.state === 'none' ? 'Day Paper: nothing entered in the books for this day.'
                : `Day Paper could not load: ${paperState.error}`}
          </p>
        )}
        {shots && dayBills.length === 0 && <p className="note">No bill was photographed on this day.</p>}
        {(list.length > 0 || (!folder && folderBills.length > 0)) && (
          <ul className="grid">
            {!folder && folderBills.length > 0 && (
              <li>
                <button className="tile folder" onClick={() => setFolder(true)}
                  aria-label={`Open ${FOLDER}, ${folderBills.length} bills`}>
                  <span className="folder-sign" aria-hidden="true">
                    <svg viewBox="0 0 100 80" width="78%">
                      <path d="M4 10 H38 L46 20 H96 V76 H4 Z" fill="#0e1318" />
                      <rect x="4" y="28" width="92" height="48" fill="#ffcc00" />
                      {/* The count in the middle of the yellow (owner's ask, 4 Dec 2026). */}
                      <text x="50" y="52" textAnchor="middle" dominantBaseline="central" className="folder-count">
                        {folderBills.length}
                      </text>
                    </svg>
                  </span>
                  <span className="tile-tag folder-tag">
                    <b>{FOLDER}</b>
                  </span>
                </button>
              </li>
            )}
            {list.map((b, i) => (
              <li key={b.key}>
                <button className="tile" onClick={() => setOpen(i)} aria-label={`Open bill ${i + 1} of ${list.length}`}>
                  {(() => {
                    const joined = b.isPaper ? null : stackNow(b)
                    return <img className={joined ? 'joined' : undefined} src={joined ?? b.pages[0].url} alt="" loading="lazy" decoding="async" draggable="false" />
                  })()}
                  {b.pages.length > 1 && <span className="pages-n">{b.pages.length} pages</span>}
                  {/* The name (up to two lines), then the amount under it on the left; every
                      label one height; no time. The owner's tile label, 4 Dec 2026 (DESIGN.md). */}
                  <span className={`tile-tag ${b.isPaper ? 'paper' : b.filed}`}>
                    <span className="tile-name">
                      {b.isPaper ? 'Day Paper' : b.filed === 'inbox' ? 'Not filed' : b.filed === 'trash' ? 'Deleted' : shortName(b.party)}
                    </span>
                    <b className="tile-amt">{b.amount != null ? `Rs ${Number(b.amount).toLocaleString('en-IN')}` : ' '}</b>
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
