/**
 * Any date past the three days, behind the 6-digit code from Google
 * Authenticator (owner's ask, 4 Dec 2026). The code is checked by Tony's
 * sender (whatsapp-bills /send-picture?unlock=1), which holds the secret; a
 * phone that gets it right once keeps the dates open from then on.
 */
import { useState } from 'react'
import { deviceToken } from './deviceTrust/deviceTrust.js'

const BILLS_SENDER = 'https://whatsapp-bills-production.up.railway.app'
const OPEN_KEY = 'shiv-gallery:other-dates:v1'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const isOpen = () => { try { return localStorage.getItem(OPEN_KEY) === '1' } catch { return false } }
const iso = (ms) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const label = (ms) => {
  const d = new Date(ms)
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

const Calendar = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="16" /><path d="M3 10h18M8 3v4M16 3v4" />
  </svg>
)

export default function OtherDate({ picked, on, count, onPick, onShow }) {
  const [asking, setAsking] = useState(false)
  const [unlocked, setUnlocked] = useState(isOpen)
  const [code, setCode] = useState('')
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const [date, setDate] = useState(() => (picked ? iso(picked) : ''))

  const check = async (e) => {
    e.preventDefault()
    setError('')
    if (code.replace(/\D/g, '').length !== 6) { setError('Type the 6 digits from Google Authenticator.'); return }
    setChecking(true)
    try {
      const res = await fetch(`${BILLS_SENDER}/send-picture?unlock=1`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deviceToken()}` },
        body: JSON.stringify({ code }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.ok) throw new Error(body.error || 'Could not check the code. Check the signal.')
      if (!body.right) { setError('Wrong code. Type the one showing now.'); setCode(''); return }
      try { localStorage.setItem(OPEN_KEY, '1') } catch { /* this visit only */ }
      setUnlocked(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setChecking(false)
    }
  }

  const show = (e) => {
    e.preventDefault()
    if (!date) return
    const [y, m, d] = date.split('-').map(Number)
    onPick(new Date(y, m - 1, d).getTime())
    setAsking(false)
  }

  return (
    <div className="other-date">
      {picked && !asking ? (
        <div className="other-row">
          <button className={`day other${on ? ' on' : ''}`} onClick={onShow} aria-current={on ? 'true' : undefined}>
            <span className="day-top">{label(picked)}</span>
            <span className="day-count">{count ?? '-'}</span>
          </button>
          <button className="key ghost other-change" onClick={() => setAsking(true)} aria-label="Pick another date"><Calendar /></button>
        </div>
      ) : !asking ? (
        <button className="key ghost other-open" onClick={() => setAsking(true)}><Calendar />Other date</button>
      ) : !unlocked ? (
        <form className="other-form" onSubmit={check}>
          <label htmlFor="other-code">Code from Google Authenticator</label>
          <div className="other-line">
            <input id="other-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6 digits"
              value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setError('') }} autoFocus />
            <button type="submit" className="key safe" disabled={checking}>{checking ? 'Checking...' : 'Check'}</button>
            <button type="button" className="key ghost" onClick={() => { setAsking(false); setError('') }}>Back</button>
          </div>
          {error && <p className="other-error" role="alert">{error}</p>}
        </form>
      ) : (
        <form className="other-form" onSubmit={show}>
          <label htmlFor="other-day">Date</label>
          <div className="other-line">
            <input id="other-day" type="date" max={iso(Date.now())} value={date} onChange={(e) => setDate(e.target.value)} autoFocus />
            <button type="submit" className="key must" disabled={!date}>Show</button>
            <button type="button" className="key ghost" onClick={() => setAsking(false)}>Back</button>
          </div>
        </form>
      )}
    </div>
  )
}
