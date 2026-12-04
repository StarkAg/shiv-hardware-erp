/**
 * One day's bills, full screen, swiped through like a phone's gallery.
 *
 * The slides are a native horizontal scroller that snaps to each picture, so
 * the swipe is the phone's own (smooth, with its own momentum) rather than a
 * gesture written here. Which bill is showing is read back from the scroll
 * position. Pinching zooms the page as anywhere else; Close, the arrow keys
 * and the side buttons are for the laptop.
 *
 * Only the picture showing and its neighbours load their image, so opening a
 * day of fifty bills does not pull fifty full-size photos over the shop wifi.
 */
import { useEffect, useRef, useState } from 'react'
import { rupees, timeOf } from './format.js'

export default function Viewer({ list, start, title, onClose }) {
  const dialog = useRef(null)
  const track = useRef(null)
  const [at, setAt] = useState(start)

  useEffect(() => {
    const el = dialog.current
    el.showModal()
    // Straight to the tapped bill, with no slide across the ones before it.
    const t = track.current
    t.scrollLeft = start * t.clientWidth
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
    if (i !== at && i >= 0 && i < list.length) setAt(i)
  }

  const go = (step) => {
    const i = at + step
    if (i < 0 || i >= list.length) return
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

  const shot = list[at]

  return (
    <dialog ref={dialog} className="viewer" aria-label="Bill photos"
      onCancel={(e) => { e.preventDefault(); close() }}>
      <div className="viewer-top">
        <button className="key ghost" onClick={close} autoFocus aria-label="Close">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
            strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          Close
        </button>
        <span className="viewer-count">{title.top} · {at + 1} of {list.length}</span>
      </div>

      <div className="track" ref={track} onScroll={onScroll}>
        {list.map((s, i) => (
          <div className="slide" key={`${s.storageId}-${s.voucherId ?? s.filed}`}>
            {Math.abs(i - at) <= 1
              ? <img src={s.url} alt={`Bill ${i + 1}`} draggable="false" />
              : <span className="slide-wait" />}
          </div>
        ))}
      </div>

      {list.length > 1 && (
        <>
          <button className="turn back" aria-label="Previous bill" disabled={at === 0} onClick={() => go(-1)}>
            <Chevron d="M15 5 8 12l7 7" />
          </button>
          <button className="turn on" aria-label="Next bill" disabled={at === list.length - 1} onClick={() => go(1)}>
            <Chevron d="m9 5 7 7-7 7" />
          </button>
        </>
      )}

      {shot && (
        <div className="viewer-foot">
          <div className="foot-line">
            <b>{shot.filed === 'inbox' ? 'Not filed yet' : shot.party}</b>
            {shot.amount != null && <span className="money">{rupees(shot.amount)}</span>}
          </div>
          <div className="foot-small">
            Shot {timeOf(shot.at)}
            {shot.vchLabel && <> · {shot.vchLabel}</>}
            {shot.refNo && <> · Bill {shot.refNo}</>}
            {shot.filed === 'trash' && <> · <span className="gone">deleted</span></>}
            {shot.note && shot.filed !== 'trash' && <> · {shot.note}</>}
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
