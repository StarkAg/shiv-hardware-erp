import { useEffect, useRef, useState } from 'react'

/*
 * A queue photo opened full screen (owner, 11 Dec 2026: "make it easy to swipe
 * between bills and zoom"). Swipe left or right for the next or last photo,
 * in the order the list shows them; pinch, or tap twice, to zoom; drag to move
 * about while zoomed. On a computer: the arrow keys, Esc, and the wheel to zoom.
 */
const MAX = 6
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const label = (n) => String(n).padStart(4, '0')

export default function Viewer({ photos, start, onClose }) {
  const [at, setAt] = useState(start)
  const [view, setView] = useState({ s: 1, x: 0, y: 0 })
  // While a finger moves a photo that is not zoomed: how far, to slide it.
  const [slide, setSlide] = useState(0)
  const touch = useRef(null)
  const lastTap = useRef(0)
  const photo = photos[at]

  const go = (step) => {
    const next = at + step
    if (next < 0 || next >= photos.length) return
    setAt(next)
    setView({ s: 1, x: 0, y: 0 })
  }

  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  // The photo it belongs to vanished (posted or discarded meanwhile).
  useEffect(() => { if (!photo) onClose() }, [photo, onClose])
  if (!photo) return null

  const gap = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)

  const onTouchStart = (e) => {
    const t = e.touches
    if (t.length === 2) {
      touch.current = { pinch: gap(t), s: view.s, x: view.x, y: view.y }
    } else if (t.length === 1) {
      touch.current = { x0: t[0].clientX, y0: t[0].clientY, x: view.x, y: view.y, moved: false }
    }
  }

  const onTouchMove = (e) => {
    const t = e.touches
    const d = touch.current
    if (!d) return
    if (t.length === 2 && d.pinch) {
      const s = clamp(d.s * gap(t) / d.pinch, 1, MAX)
      setView({ s, x: s === 1 ? 0 : d.x, y: s === 1 ? 0 : d.y })
      return
    }
    if (t.length !== 1 || d.pinch) return
    const dx = t[0].clientX - d.x0
    const dy = t[0].clientY - d.y0
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) d.moved = true
    if (view.s > 1) setView((v) => ({ ...v, x: d.x + dx, y: d.y + dy }))
    else setSlide(dx)
  }

  const onTouchEnd = (e) => {
    const d = touch.current
    if (e.touches.length) return
    touch.current = null
    if (!d) return
    if (d.pinch) return
    if (view.s === 1 && d.moved) {
      setSlide(0)
      if (slide < -60) go(1)
      else if (slide > 60) go(-1)
      return
    }
    if (!d.moved) {
      const now = Date.now()
      if (now - lastTap.current < 300) {
        setView((v) => (v.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 }))
        lastTap.current = 0
      } else lastTap.current = now
    }
  }

  const onWheel = (e) => {
    const s = clamp(view.s * (e.deltaY < 0 ? 1.2 : 1 / 1.2), 1, MAX)
    setView((v) => (s === 1 ? { s: 1, x: 0, y: 0 } : { ...v, s }))
  }

  return (
    <div className="viewer" role="dialog" aria-label="Bill photo">
      <header className="viewer-top">
        <span>
          {photo.queueNo == null ? '' : `#${label(photo.queueNo)}`}
          {photo.pages > 1 ? ` · page ${photo.page} of ${photo.pages}` : ''}
          {photo.bucket ? ` · Doubt: ${photo.bucket}` : ''}
        </span>
        <b>{at + 1} / {photos.length}</b>
        <button type="button" onClick={onClose}>Close</button>
      </header>
      <div
        className="viewer-stage"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onWheel={onWheel}
        onDoubleClick={() => setView((v) => (v.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 }))}
      >
        <img
          key={photo._id}
          src={photo.url}
          alt="Bill photo"
          draggable={false}
          style={{
            transform: `translate(${view.s > 1 ? view.x : slide}px, ${view.s > 1 ? view.y : 0}px) scale(${view.s})`,
            transition: touch.current ? 'none' : 'transform .18s ease-out',
          }}
        />
      </div>
      <footer className="viewer-foot">
        <button type="button" disabled={at === 0} onClick={() => go(-1)}>Last</button>
        <span>Swipe for the next bill · pinch or tap twice to zoom</span>
        <button type="button" disabled={at === photos.length - 1} onClick={() => go(1)}>Next</button>
      </footer>
    </div>
  )
}
