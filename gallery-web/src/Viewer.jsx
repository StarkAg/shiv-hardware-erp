/**
 * One day's bills, full screen, swiped through like a phone's gallery.
 *
 * One bill to a slide, its pages stacked one under the other: scroll down for
 * page 2 and 3, swipe sideways for the next bill (owner's ask, 4 Dec 2026). The
 * top line says which bill and which page is showing.
 *
 * Two fingers zoom, as in the phone's own gallery, and a double tap zooms in
 * on the spot tapped (or back out). While zoomed in a finger moves around the
 * picture instead of turning to the next bill. The browser's own pinch, which
 * zooms the whole page, is turned off on the slides so the two never fight.
 *
 * The slides are a native horizontal scroller that snaps to each bill, so the
 * swipe is the phone's own. The side arrows and the arrow keys turn too.
 *
 * Only the bill showing and its neighbours load their pictures, so opening a
 * day of fifty bills does not pull fifty full-size photos over the shop wifi.
 */
import { useEffect, useRef, useState } from 'react'
import { deviceToken } from './deviceTrust/deviceTrust.js'
import { rupees } from './format.js'
import { stackNow, stackOf } from './stack.js'

const MAX_ZOOM = 5

/** Tony's WhatsApp sender, the one the panel's bills go from. */
const BILLS_SENDER = 'https://whatsapp-bills-production.up.railway.app'

/**
 * What the bill is, as the sender's note names it: a sale gets "Your bill only
 * for records.", a receipt no line, anything else its own Namaste line. The
 * Day Paper and an unfiled photo go with no line ('none').
 */
const KINDS = { SAL: 'Sale', RCT: 'Receipt', PUR: 'Purchase', PAY: 'Payment', GRN: 'Goods Received', PRN: 'Purchase Return', GR: 'Goods Return', REF: 'Refund', ADV: 'Advance' }
const kindOf = (bill) => (bill.isPaper || !bill.vchLabel ? 'none' : KINDS[bill.vchLabel.split('-')[0]] ?? 'none')

export default function Viewer({ bills, start, title, onClose }) {
  const dialog = useRef(null)
  const track = useRef(null)
  const [at, setAt] = useState(start)
  const [page, setPage] = useState(0)
  const [zoomed, setZoomed] = useState(false)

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
    if (i !== at && i >= 0 && i < bills.length) { setAt(i); setPage(0) }
  }

  const go = (step) => {
    const i = at + step
    if (i < 0 || i >= bills.length) return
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

  const bill = bills[at]
  const [sharing, setSharing] = useState(false)

  // The number last sent to, kept on this phone so the next bill for the same
  // customer is one tap.
  const [mobile, setMobile] = useState(() => { try { return localStorage.getItem('shiv-gallery:mobile') ?? '' } catch { return '' } })
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(null) // { ok, text }
  useEffect(() => { setSent(null) }, [at])

  // Said before Send is pressed: whether this number gets the shop's greeting
  // and visiting card first (a chat the sender has never written to), and
  // whether Tony's WhatsApp is linked at all (owner's ask, 4 Dec 2026).
  const [ahead, setAhead] = useState(null) // { greet, linked } for `for`
  // The tick for the greeting: set by the check (new number ticked, a chat
  // already talked to unticked), and the owner's to change (4 Dec 2026).
  const [greetTick, setGreetTick] = useState(false)
  useEffect(() => {
    const digits = mobile.replace(/\D/g, '')
    setAhead(null)
    if (digits.length < 10) return undefined
    let gone = false
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`${BILLS_SENDER}/send-picture?check=1`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deviceToken()}` },
          body: JSON.stringify({ mobile: digits }),
          signal: AbortSignal.timeout(15_000),
        })
        const body = await res.json()
        if (!gone && body.ok && body.valid) { setAhead({ greet: body.greet, linked: body.linked, for: digits }); setGreetTick(!!body.greet) }
      } catch { /* no hint; Send still says what happened */ }
    }, 400)
    return () => { gone = true; clearTimeout(t) }
  }, [mobile])

  const pictureOf = async (b) => (b.isPaper ? await (await fetch(b.pages[0].url)).blob() : (await stackOf(b)).blob)
  const fileNameOf = (b) => `${(b.party || 'bill').replace(/^\s*m\/s\.?\s*/i, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}.jpg`

  // The bill's joined picture to a typed number, from Tony's WhatsApp
  // (80928 50954), the sender the panel's bills go from (whatsapp-bills on
  // Railway, POST /send-picture): a new chat greeted first, then the picture,
  // then the panel's own line after it (owner's ask, 4 Dec 2026).
  const sendTo = async (e) => {
    e.preventDefault()
    const digits = mobile.replace(/\D/g, '')
    if (digits.length < 10) { setSent({ ok: false, text: 'Type a 10-digit mobile number.' }); return }
    if (!bill || sending) return
    setSending(true)
    setSent(null)
    try {
      const blob = await pictureOf(bill)
      const data = await new Promise((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''))
        r.onerror = () => reject(r.error)
        r.readAsDataURL(blob)
      })
      let res
      try {
        res = await fetch(`${BILLS_SENDER}/send-picture`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deviceToken()}` },
          body: JSON.stringify({
            mobile: digits, data,
            kind: kindOf(bill), name: bill.filed === 'inbox' ? '' : (bill.party ?? '').replace(/^\s*m\/s\.?\s*/i, ''),
            date: bill.pages[0]?.at, amount: bill.amount,
            greet: ahead ? greetTick : undefined,
          }),
          signal: AbortSignal.timeout(90_000),
        })
      } catch {
        throw new Error('No connection to the sender. Check the signal and try again.')
      }
      const body = await res.json().catch(() => ({}))
      if (!body.ok) throw new Error(body.error || `The sender did not answer (${res.status}).`)
      try { localStorage.setItem('shiv-gallery:mobile', digits) } catch { /* only a convenience */ }
      setSent({ ok: true, text: `Sent to ${digits.slice(-10)}` })
    } catch (err) {
      setSent({ ok: false, text: err?.data?.message || err?.data || err?.message || 'Could not send. Try again.' })
    } finally {
      setSending(false)
    }
  }

  // The bill as one picture, through the phone's share menu (WhatsApp and the
  // rest). Where the browser cannot share a file, the picture is saved instead.
  const share = async () => {
    if (!bill || sharing) return
    setSharing(true)
    try {
      const blob = await pictureOf(bill)
      const name = fileNameOf(bill)
      const file = new File([blob], name, { type: 'image/jpeg' })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: bill.party || 'Bill' })
      } else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = name
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 5000)
      }
    } catch (e) {
      if (e?.name !== 'AbortError') alert(`Could not share this bill: ${e?.message || e}`)
    } finally {
      setSharing(false)
    }
  }

  return (
    <dialog ref={dialog} className="viewer" aria-label="Bill photos"
      onCancel={(e) => { e.preventDefault(); close() }}>
      <div className="viewer-top">
        <button className="key ghost" onClick={close} autoFocus aria-label="Close">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
            strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          Close
        </button>
        {bill && (
          <span className="viewer-count">
            {title} · {at + 1} of {bills.length}
            {bill.pages.length > 1 && <span className="viewer-page">{bill.pages.length} pages</span>}
          </span>
        )}
      </div>

      <div className={`track${zoomed ? ' locked' : ''}`} ref={track} onScroll={onScroll}>
        {bills.map((b, i) => (
          <Slide key={b.key} bill={b} index={i} near={Math.abs(i - at) <= 1} current={i === at}
            onPage={(p) => { if (i === at) setPage(p) }}
            onZoomed={(z) => { if (i === at) setZoomed(z) }} />
        ))}
      </div>

      {bills.length > 1 && !zoomed && (
        <>
          <button className="turn back" aria-label="Previous bill" disabled={at === 0} onClick={() => go(-1)}>
            <Chevron d="M15 5 8 12l7 7" />
          </button>
          <button className="turn on" aria-label="Next bill" disabled={at === bills.length - 1} onClick={() => go(1)}>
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
          <form className="send" onSubmit={sendTo}>
            <input type="tel" inputMode="numeric" autoComplete="tel" placeholder="WhatsApp number"
              aria-label="WhatsApp number to send this bill to" value={mobile}
              onChange={(e) => { setMobile(e.target.value); setSent(null) }} />
            <button type="submit" className="key safe" disabled={sending}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" /></svg>
              {sending ? 'Sending...' : 'Send'}
            </button>
          </form>
          {sent ? <p className={`sent${sent.ok ? ' ok' : ''}`} role="status">{sent.text}</p>
            : ahead && ahead.for === mobile.replace(/\D/g, '') && (
              <>
                {!ahead.linked && <p className="ahead off" role="status">Tony's WhatsApp is not linked now: Send will not go until it is.</p>}
                <label className="greet-tick">
                  <input type="checkbox" checked={greetTick} onChange={(e) => setGreetTick(e.target.checked)} />
                  <span>Greeting and visiting card first{ahead.greet ? ' (new number)' : ' (talked to before)'}</span>
                </label>
              </>
            )}
          <button className="key ghost share" onClick={share} disabled={sharing}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" />
              <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
            </svg>
            {sharing ? 'Getting it ready...' : 'Share'}
          </button>
        </div>
      )}
    </dialog>
  )
}

/** One bill: its pages stacked, zoomed by two fingers or a double tap. */
function Slide({ bill, index, near, current, onPage, onZoomed }) {
  const box = useRef(null)
  const [zoom, setZoom] = useState(1)
  // The pages cut and joined into one picture, once ready; till then the photos as they are.
  const [joined, setJoined] = useState(() => (bill.isPaper ? null : stackNow(bill)))
  useEffect(() => {
    if (!near || bill.isPaper || joined) return undefined
    let gone = false
    stackOf(bill).then((s) => { if (!gone) setJoined(s.url) }).catch(() => { /* the photos stay */ })
    return () => { gone = true }
  }, [near, bill])
  const fingers = useRef(new Map())
  const pinch = useRef(null)
  const lastTap = useRef({ t: 0, x: 0, y: 0 })

  // Leaving a bill zoomed would leave the next swipe locked; it opens fitted again.
  useEffect(() => {
    if (!current && zoom !== 1) setZoom(1)
  }, [current])
  useEffect(() => { if (current) onZoomed(zoom > 1.01) }, [zoom, current])

  // Zooms to z, keeping the point (x, y) of the box where it is on screen.
  const zoomTo = (z, x, y) => {
    const el = box.current
    const next = Math.min(MAX_ZOOM, Math.max(1, z))
    setZoom((old) => {
      const k = next / old
      const left = (el.scrollLeft + x) * k - x
      const top = (el.scrollTop + y) * k - y
      requestAnimationFrame(() => { el.scrollLeft = left; el.scrollTop = top })
      return next
    })
  }

  const local = (e) => {
    const r = box.current.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const down = (e) => {
    fingers.current.set(e.pointerId, local(e))
    if (fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()]
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom }
    }
  }

  const move = (e) => {
    if (!fingers.current.has(e.pointerId)) return
    fingers.current.set(e.pointerId, local(e))
    if (fingers.current.size === 2 && pinch.current) {
      const [a, b] = [...fingers.current.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (pinch.current.dist > 0) zoomTo(pinch.current.zoom * (d / pinch.current.dist), (a.x + b.x) / 2, (a.y + b.y) / 2)
    }
  }

  const up = (e) => {
    const wasPinch = fingers.current.size === 2
    fingers.current.delete(e.pointerId)
    if (fingers.current.size < 2) pinch.current = null
    if (wasPinch || e.type !== 'pointerup') return
    // A double tap: in on the spot, or back out.
    const p = local(e)
    const now = Date.now()
    const last = lastTap.current
    if (now - last.t < 320 && Math.hypot(p.x - last.x, p.y - last.y) < 30) {
      zoomTo(zoom > 1.01 ? 1 : 2.5, p.x, p.y)
      lastTap.current = { t: 0, x: 0, y: 0 }
    } else {
      lastTap.current = { t: now, ...p }
    }
  }

  // Ctrl and the wheel zoom on the laptop, as a pinch does on a trackpad.
  const wheel = (e) => {
    if (!e.ctrlKey) return
    e.preventDefault()
    const p = local(e)
    zoomTo(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y)
  }
  useEffect(() => {
    const el = box.current
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  })

  // Which page is in the middle of the screen.
  const scrolled = () => {
    const el = box.current
    const mid = el.scrollTop + el.clientHeight / 2
    const pages = [...el.querySelectorAll('.page')]
    let p = 0
    pages.forEach((pg, n) => { if (pg.offsetTop <= mid) p = n })
    onPage(p)
  }

  return (
    <div className="slide" ref={box} onScroll={scrolled}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}>
      <div className="pages" style={{ width: `${zoom * 100}%` }}>
        {joined ? (
          <figure className="page"><img src={joined} alt={`Bill ${index + 1}`} draggable="false" /></figure>
        ) : bill.pages.map((shot, p) => (
          <figure className="page" key={`${shot.storageId}-${p}`}>
            {near
              ? <img src={shot.url} alt={`Bill ${index + 1}, page ${p + 1}`} draggable="false" />
              : <span className="slide-wait" />}
            {bill.pages.length > 1 && <figcaption>Page {p + 1} of {bill.pages.length}</figcaption>}
          </figure>
        ))}
      </div>
    </div>
  )
}

function Chevron({ d }) {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  )
}
