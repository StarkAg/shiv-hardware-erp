/**
 * Where the bill goes, asked when Send is pressed (owner's ask, 4 Dec 2026):
 * a typed number, from Tony's WhatsApp, or the shop group as before. Typing a
 * number says ahead whether the greeting and visiting card would go first, as
 * a tick that can be taken off, the way Bill Photos does.
 */
import { useEffect, useState } from 'react'
import { greetAhead } from './send.js'

const LAST = 'billshoot:mobile'
const digitsOf = (s) => {
  const d = String(s).replace(/\D/g, '')
  return d.length > 10 ? d.slice(-10) : d
}

export default function SendTo({ onSend, onClose }) {
  const [mobile, setMobile] = useState(() => { try { return localStorage.getItem(LAST) ?? '' } catch { return '' } })
  const [ahead, setAhead] = useState(null) // { for, greet, linked }
  const [tick, setTick] = useState(true)
  const number = digitsOf(mobile)
  const ok = number.length === 10

  useEffect(() => {
    setAhead(null)
    if (!ok) return undefined
    let gone = false
    const t = setTimeout(() => {
      greetAhead(number)
        .then((a) => { if (!gone && a.valid) { setAhead({ for: number, greet: a.greet, linked: a.linked }); setTick(a.greet) } })
        .catch(() => { /* asked again on the next keypress */ })
    }, 400)
    return () => { gone = true; clearTimeout(t) }
  }, [number, ok])

  const toNumber = (e) => {
    e.preventDefault()
    if (!ok) return
    try { localStorage.setItem(LAST, number) } catch { /* not kept */ }
    onSend({ to: number, greet: ahead?.for === number ? tick : undefined })
  }

  return (
    <div className="sendto" role="dialog" aria-label="Send to">
      <button type="button" className="sendto-back" aria-label="Close" onClick={onClose} />
      <form className="sendto-box" onSubmit={toNumber}>
        <h2>Send to</h2>
        <div className="sendto-line">
          <input type="tel" inputMode="numeric" autoComplete="tel" placeholder="WhatsApp number" aria-label="WhatsApp number"
            value={mobile} onChange={(e) => setMobile(e.target.value)} autoFocus />
          <button type="submit" className="primary send-now" disabled={!ok}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" /></svg>
            Send
          </button>
        </div>
        {ahead?.for === number && (
          <>
            {!ahead.linked && <p className="sendto-off">Tony's WhatsApp is not linked now: it will wait on this phone till it is.</p>}
            <label className="sendto-tick">
              <input type="checkbox" checked={tick} onChange={(e) => setTick(e.target.checked)} />
              <span>Greeting and visiting card first{ahead.greet ? ' (new number)' : ' (talked to before)'}</span>
            </label>
          </>
        )}
        <p className="sendto-from">From Tony's WhatsApp, 80928 50954</p>
        <div className="sendto-keys">
          <button type="button" className="glass" onClick={() => onSend({})}>Shop group</button>
          <button type="button" className="glass" onClick={onClose}>Back</button>
        </div>
      </form>
    </div>
  )
}
