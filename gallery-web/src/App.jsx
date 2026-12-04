/**
 * Bill Photos: every bill photographed today and the two days before, laid
 * out as pictures, one day at a time. A tap opens the picture full screen,
 * and a swipe turns to the next bill of the same day.
 *
 * The day is the day the camera took the picture (the file's own time in
 * storage), not the date typed on the voucher: what is asked here is "what
 * did we shoot yesterday", and a bill dated the 1st that was shot on the 3rd
 * belongs to the 3rd. The days are read in this phone's own time, which in
 * the shop is India time.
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

export default function App() {
  const convex = useConvex()
  const [shots, setShots] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [day, setDay] = useState(0)
  const [open, setOpen] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const all = await convex.query(anyApi.photos.taken, {})
      setShots(all)
      setNow(Date.now())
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
    // Newest first, as a phone's own gallery is.
    for (const l of lists) l.sort((a, b) => b.at - a.at)
    return lists
  }, [shots, days])

  const list = byDay[day] ?? []

  return (
    <div className="app">
      <header className="bar">
        <div>
          <h1>Bill Photos</h1>
          <span className="caption">Shiv Hardware</span>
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
              aria-current={i === day ? 'true' : undefined} onClick={() => setDay(i)}>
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
        {shots && list.length === 0 && <p className="note">No bill was photographed on this day.</p>}
        {list.length > 0 && (
          <ul className="grid">
            {list.map((s, i) => (
              <li key={`${s.storageId}-${s.voucherId ?? s.filed}`}>
                <button className="tile" onClick={() => setOpen(i)} aria-label={`Open bill ${i + 1} of ${list.length}`}>
                  <img src={s.url} alt="" loading="lazy" decoding="async" draggable="false" />
                  <span className={`tile-tag ${s.filed}`}>
                    <b>{timeOf(s.at)}</b>
                    <span>{s.filed === 'inbox' ? 'Not filed' : s.filed === 'trash' ? 'Deleted' : s.party}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>

      {open !== null && list.length > 0 && (
        <Viewer list={list} start={open} title={dayName(days[day], day)} onClose={() => setOpen(null)} />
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
