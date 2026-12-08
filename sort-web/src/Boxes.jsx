/**
 * The three boxes, one instruction at a time (owner, 8 Dec 2026: "so no brain
 * power is used").
 *
 *   Box C  every bill, unsorted
 *   Box B  the first bill of each customer (their name goes green)
 *   Box A  later bills of a customer already in B, to be joined afterwards
 *
 * Nothing is written until Done, so "Wrong name" costs nothing.
 */
import { useCallback, useState } from 'react'
import { anyApi } from 'convex/server'
import { send, useAnswers } from './local.js'
import { held, isNumber, search, squash, useCustomers } from './customers.js'
import BoxTile from './BoxTile.jsx'

const FROM = 'shiv-sort:boxes:from'

export default function Boxes() {
  const [from, setFrom] = useState(() => {
    try { return localStorage.getItem(FROM) === 'A' ? 'A' : 'C' } catch { return 'C' }
  })
  const [step, setStep] = useState('pick') // pick → find → keep → pick
  const [find, setFind] = useState('')
  const [chosen, setChosen] = useState(null)
  const [error, setError] = useState('')
  const { parties, listed, ticks, ready } = useCustomers()

  useAnswers(useCallback((item, result, failed) => {
    if (item.fn === 'filing:addCustomer' && failed) setError(`Not added: ${item.meta?.name ?? ''} — ${failed}`)
  }, []))

  const typed = find.trim()
  const found = typed ? search(listed, parties, typed) : []
  const canAdd = Boolean(typed) && !isNumber(typed) && !found.some((r) => squash(r.name) === squash(typed))
  const inB = (r) => ticks.has(String(r.partyLedgerId))

  const choose = (row, name = row.name) => {
    setChosen({ row, name, there: row ? inB(row) : false })
    setStep('keep')
  }

  const done = () => {
    const { row, name, there } = chosen
    if (!there) {
      if (row && held(row)) send(anyApi.filing.mark, { partyLedgerId: row.partyLedgerId })
      else send(anyApi.filing.addCustomer, row ? { partyLedgerId: row.partyLedgerId } : { name }, undefined, { name })
    }
    setStep('pick')
  }

  const start = () => {
    setError('')
    setFind('')
    setStep('find')
  }
  const swap = () => {
    const next = from === 'C' ? 'A' : 'C'
    setFrom(next)
    try { localStorage.setItem(FROM, next) } catch { /* only forgets the box on reload */ }
  }

  if (step === 'find') {
    return (
      <div className="body">
        <div className="lg-head">
          <input
            className="field search bx-search"
            autoFocus
            type="search"
            enterKeyHint="go"
            placeholder="Name or phone number…"
            aria-label="Name on the bill"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck="false"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && ready && found.length === 1) { e.preventDefault(); choose(found[0]) }
            }}
          />
        </div>

        {!ready ? (
          <p className="pad hint">Loading…</p>
        ) : (
          <div className="lg-list">
            {found.slice(0, 30).map((r) => (
              <button key={r.partyLedgerId} className={`lg-row bx-row${inB(r) ? ' ticked' : ''}`} onClick={() => choose(r)}>
                <span className="lg-row-name">
                  <b>{r.name}</b>
                  {r.place && <span className="hint">{r.place}</span>}
                </span>
                {inB(r) && <span className="lg-slot lg-inb">Box B</span>}
              </button>
            ))}
            {canAdd && (
              <button className="lg-addrow" onClick={() => choose(null, typed.replace(/\s+/g, ' '))}>
                <b>+</b>
                <span>New name <b>“{typed}”</b></span>
              </button>
            )}
          </div>
        )}

        <div className="bx-foot">
          <button className="linkbtn" onClick={() => setStep('pick')}>‹ Back</button>
        </div>
      </div>
    )
  }

  if (step === 'keep') {
    const to = from === 'C' && chosen.there ? 'A' : 'B'
    return (
      <div className="body bx">
        <div className="bx-main" role="status">
          <p className="bx-say">{from === 'A' && chosen.there ? 'Join it in' : 'Keep this in'}</p>
          <BoxTile letter={to} />
          <p className="bx-name">{chosen.name}</p>
        </div>
        <div className="bx-foot">
          <button className="btn bx-ok" onClick={done}>Done</button>
          <button className="linkbtn" onClick={() => setStep('find')}>Wrong name</button>
        </div>
      </div>
    )
  }

  return (
    <div className="body bx">
      <div className="bx-main">
        <p className="bx-say">Pick a bill from</p>
        <BoxTile letter={from} />
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <div className="bx-foot">
        <button className="btn bx-ok" onClick={start}>OK</button>
        <button className="linkbtn" onClick={swap}>Box {from} is empty</button>
      </div>
    </div>
  )
}
