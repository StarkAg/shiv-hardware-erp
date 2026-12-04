/**
 * One day's bills, full screen, swiped through like a phone's gallery.
 *
 * A bill of several pages is one bill: its pages come one after another, and
 * the top line says which page of which bill is showing. A swipe past a bill's
 * last page goes on to the next bill.
 *
 * The slides are a native horizontal scroller that snaps to each picture, so
 * the swipe is the phone's own (smooth, with its own momentum) rather than a
 * gesture written here. Which page is showing is read back from the scroll
 * position. The side arrows turn too, on the phone as on the laptop (the owner
 * asked for them on the phone, 4 Dec 2026), as do the arrow keys.
 *
 * Only the page showing and its neighbours load their image, so opening a
 * day of fifty bills does not pull fifty full-size photos over the shop wifi.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { rupees, timeOf } from './format.js'

export default function Viewer({ bills, start, title, onClose }) {
  const dialog = useRef(null)
  const track = useRef(null)

  // Every page of every bill in order, each knowing its bill and place.
  const pages = useMemo(() => bills.flatMap((bill, b) =>
    bill.pages.map((shot, p) => ({ shot, bill, b, p }))), [bills])
  const first = Math.max(0, pages.findIndex((pg) => pg.b === start))
  const [at, setAt] = useState(first)

  useEffect(() => {
    const el = dialog.current
    el.showModal()
    // Straight to the tapped bill, with no slide across the ones before it.
    const t = track.current
    t.scrollLeft = first * t.clientWidth
    // The phone's back button closes the picture, as in its own gallery,
    // rather than leaving the app: opening adds a step to the history.
    history.pushState({ viewer: true }, '')
    const back = () => onClose()
    window.addEventListener('popstate', back)
    return () => {
      window.removeEventListener('popstate', back)
      el.close()
    }
  }, [])

  // Close and Escape take that step back off, which closes through popstate.
  const close = () => {
    if (history.state?.viewer) history.back()
    else onClose()
  }

  const onScroll = () => {
    const t = track.current
    const i = Math.round(t.scrollLeft / t.clientWidth)
    if (i !== at && i >= 0 && i < pages.length) setAt(i)
  }

  const go = (step) => {
    const i = at + step
    if (i < 0 || i >= pages.length) return
    const t = track.current
    t.scrollTo({ left: i * t.clientWidth, behavior: 'smooth' })
  }

  useEffect(() => {
    const key = (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const here = pages[at]
  const bill = here?.bill
  const many = bill && bill.pages.length > 1

  return (
    <dialog ref={dialog} className="viewer" aria-label="Bill photos"
      onCancel={(e) => { e.preventDefault(); close() }}>
      <div className="viewer-top">
        <button className="key ghost" onClick={close} autoFocus aria-label="Close">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
            strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          Close
        </button>
        {here && (
          <span className="viewer-count">
            {title} · {here.b + 1} of {bills.length}
            {many && <span className="viewer-page">Page {here.p + 1} of {bill.pages.length}</span>}
          </span>
        )}
      </div>

      <div className="track" ref={track} onScroll={onScroll}>
        {pages.map((pg, i) => (
          <div className="slide" key={`${pg.bill.key}-${pg.p}`}>
            {Math.abs(i - at) <= 1
              ? <img src={pg.shot.url} alt={`Bill ${pg.b + 1}, page ${pg.p + 1}`} draggable="false" />
              : <span className="slide-wait" />}
          </div>
        ))}
      </div>

      {pages.length > 1 && (
        <>
          <button className="turn back" aria-label="Previous page" disabled={at === 0} onClick={() => go(-1)}>
            <Chevron d="M15 5 8 12l7 7" />
          </button>
          <button className="turn on" aria-label="Next page" disabled={at === pages.length - 1} onClick={() => go(1)}>
            <Chevron d="m9 5 7 7-7 7" />
          </button>
        </>
      )}

      {bill && (
        <div className="viewer-foot">
          <div className="foot-line">
            <b>{bill.filed === 'inbox' ? 'Not filed yet' : bill.party}</b>
            {bill.amount != null && <span className="money">{rupees(bill.amount)}</span>}
          </div>
          <div className="foot-small">
            {bill.caption ?? <>Shot {timeOf(here.shot.at)}</>}
            {bill.labels.length > 0 && <> · {bill.labels.join(', ')}</>}
            {bill.refNo && <> · Bill {bill.refNo}</>}
            {bill.filed === 'trash' && <> · <span className="gone">deleted</span></>}
            {bill.note && bill.filed !== 'trash' && <> · {bill.note}</>}
          </div>
        </div>
      )}
    </dialog>
  )
}

function Chevron({ d }) {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  )
}
