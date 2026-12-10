import { useEffect, useState } from 'react'
import { useMutation } from 'convex/react'
import { anyApi } from 'convex/server'
import './review.css'

/**
 * Review: the bills in the voucher queue that Claude could not post without
 * the owner's word (owner, 8 Dec 2026). Each bill's photos on the left, big;
 * on the right Claude's question, answers to tap or one to write, Send (saved
 * with the bill, for the queue watch to act on) and Copy (to paste in chat).
 * An answered bill stays, green, until Claude posts it and it leaves the queue.
 * Questions are put here with `npm run queue -- ask` (docs/queue-review.md).
 */

const Svg = ({ d, size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)
const COPY = 'M9 9h11v11H9zM5 15H4V4h11v1'
const SEND = 'M22 2 11 13M22 2l-7 20-4-9-9-4z'
const DONE = 'M5 12l5 5 9-10'
const BACK = 'M15 5l-7 7 7 7'

const nosOf = (a) => a.photos.map((p) => p.queueNo).filter((n) => n != null).join('+')

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true } catch { /* below */ }
  // An older phone browser without the clipboard call: the old way.
  const area = document.createElement('textarea')
  area.value = text
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  const ok = document.execCommand?.('copy') ?? false
  area.remove()
  return ok
}

function Slip({ ask, index, onToast, onPhoto }) {
  const send = useMutation(anyApi.voucherInbox.answer)
  const [picked, setPicked] = useState('')
  const [own, setOwn] = useState('')
  const [sending, setSending] = useState(false)
  const nos = nosOf(ask)
  const text = (own.trim() || picked).trim()
  const sent = Boolean(ask.answer)

  const doSend = async () => {
    if (!text) return onToast('Pick or write an answer first', true)
    setSending(true)
    try {
      await send({ groupId: ask.groupId, answer: text })
      setPicked(''); setOwn('')
      onToast('Sent to Claude')
    } catch (err) {
      onToast(err?.data || err?.message || 'Not sent. Try again.', true)
    } finally {
      setSending(false)
    }
  }
  const doCopy = async () => {
    const say = text || ask.answer
    if (!say) return onToast('Pick or write an answer first', true)
    const ok = await copyText(`${nos}: ${say}`)
    onToast(ok ? 'Copied. Paste it to Claude' : 'Copy did not work', !ok)
  }

  return (
    <li className={`rv-slip${sent ? ' sent' : ''}`}>
      <div className="rv-head">
        {sent ? <span className="sign done"><Svg d={DONE} size={26} /></span> : <span className="sign mine">{index + 1}</span>}
        <div className="rv-who">
          <div className="rv-party">{ask.party || `Photo ${nos}`}</div>
          <div className="rv-meta">Photo {nos.replace(/\+/g, ' + ')}{ask.note ? ` · ${ask.note}` : ''}</div>
        </div>
        {ask.amount && <div className="rv-amt">{ask.amount}</div>}
      </div>
      <div className="rv-split">
        <div className="rv-photos">
          {ask.photos.map((p) => (
            <button key={p.url} type="button" className="rv-photo" onClick={() => onPhoto(p.url)}>
              <img src={p.url} alt={`Photo ${p.queueNo}`} loading="lazy" />
              {p.queueNo != null && <span className="rv-no">{p.queueNo}</span>}
            </button>
          ))}
        </div>
        <div className="rv-ask">
          <div className="rv-q">{ask.question}</div>
          {ask.why && <div className="rv-why">{ask.why}</div>}
          {sent && <div className="rv-sent"><Svg d={DONE} size={18} /> Sent: {ask.answer}</div>}
          {ask.choices.length > 0 && (
            <div className="rv-choices">
              {ask.choices.map((c) => (
                <button key={c} type="button" className={`rv-choice${picked === c && !own.trim() ? ' on' : ''}`}
                  onClick={() => { setPicked(c); setOwn('') }}>{c}</button>
              ))}
            </div>
          )}
          <textarea className="rv-own" rows={2} value={own} placeholder={sent ? 'Change the answer' : 'Or write your answer'}
            onChange={(e) => { setOwn(e.target.value); if (e.target.value.trim()) setPicked('') }} />
          <button type="button" className="key must rv-key" disabled={sending} onClick={doSend}><Svg d={SEND} /> {sending ? 'Sending' : sent ? 'Send again' : 'Send'}</button>
          <button type="button" className="key ghost rv-key" onClick={doCopy}><Svg d={COPY} /> Copy</button>
        </div>
      </div>
    </li>
  )
}

export default function Review({ asks, onClose }) {
  const [toast, setToast] = useState(null)
  const [photo, setPhoto] = useState(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 1800)
    return () => clearTimeout(t)
  }, [toast])
  const say = (text, bad) => setToast({ text, bad, at: Date.now() })
  const all = asks ?? []
  // Doubt: bills set aside on purpose, each in a named bucket (owner, 10 Dec 2026).
  const doubts = all.filter((a) => a.bucket)
  const [tab, setTab] = useState('ask')
  const onDoubt = tab === 'doubt' && doubts.length > 0
  const list = onDoubt ? doubts : all.filter((a) => !a.bucket)
  const left = all.filter((a) => !a.answer && !a.bucket).length
  const buckets = [...new Set(doubts.map((a) => a.bucket))]

  const copyAll = async () => {
    const lines = list.filter((a) => a.answer).map((a) => `${nosOf(a)}: ${a.answer}`)
    if (!lines.length) return say('No answers sent yet', true)
    const ok = await copyText(lines.join('\n'))
    say(ok ? 'Copied. Paste it to Claude' : 'Copy did not work', !ok)
  }

  return (
    <div className="rv" role="dialog" aria-label="Review">
      <header className="rv-bar">
        <button type="button" className="key ghost rv-back" onClick={onClose} aria-label="Back to the camera"><Svg d={BACK} size={26} /></button>
        <div className="rv-title"><h1>Review</h1><small>Bills Claude could not post</small></div>
        <div className="rv-count">{left}<small>{left ? 'to answer' : list.length ? 'all answered' : 'nothing'}</small></div>
      </header>
      {doubts.length > 0 && (
        <nav className="rv-tabs">
          <button type="button" className={`rv-tab${onDoubt ? '' : ' on'}`} onClick={() => setTab('ask')}>To answer <b>{left}</b></button>
          <button type="button" className={`rv-tab${onDoubt ? ' on' : ''}`} onClick={() => setTab('doubt')}>Doubt <b>{doubts.length}</b></button>
        </nav>
      )}
      {asks === undefined
        ? <p className="rv-empty">Loading</p>
        : list.length === 0
          ? <p className="rv-empty">Nothing to answer. Every bill Claude asked about is settled.</p>
          : onDoubt
            ? buckets.map((b) => (
              <section key={b} className="rv-bucket">
                <h2 className="rv-bucket-name">{b} <small>{doubts.filter((a) => a.bucket === b).length} bills</small></h2>
                <ol className="rv-list">{doubts.filter((a) => a.bucket === b).map((a, i) => <Slip key={a.groupId} ask={a} index={i} onToast={say} onPhoto={setPhoto} />)}</ol>
              </section>
            ))
            : <ol className="rv-list">{list.map((a, i) => <Slip key={a.groupId} ask={a} index={i} onToast={say} onPhoto={setPhoto} />)}</ol>}
      {list.length > 0 && (
        <div className="dock"><button type="button" className="key must" onClick={copyAll}><Svg d={COPY} size={26} /> Copy all answers</button></div>
      )}
      {photo && (
        <div className="rv-viewer" onClick={() => setPhoto(null)}>
          <img src={photo} alt="" />
          <button type="button" className="key ghost rv-close" onClick={() => setPhoto(null)}>Close</button>
        </div>
      )}
      {toast && <div key={toast.at} className={`rv-toast${toast.bad ? ' bad' : ''}`} role="status">{toast.text}</div>}
    </div>
  )
}
