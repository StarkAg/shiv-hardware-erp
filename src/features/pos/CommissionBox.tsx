import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { formatINR } from '../../lib/pricing'
import { commissionOn, readPercent } from '../../lib/commission'
import type { Bill } from '../../lib/types'

const KEY = 'shiv-counter:commission-percent'
const QUICK = ['5', '10', '13', '15']

/**
 * The commission on a bill, from the C on its row (owner, 19 Dec 2026): the
 * bill's total, a percent that can be changed, and what it comes to. A sum
 * only: nothing is written on the bill or in the books. The percent used last
 * is there the next time.
 */
export function CommissionBox({ bill, onClose }: { bill: Bill; onClose: () => void }) {
  const [percent, setPercent] = useState(() => {
    try { return localStorage.getItem(KEY) ?? '' } catch { return '' }
  })
  const box = useRef<HTMLInputElement>(null)
  const closing = useRef(onClose)
  closing.current = onClose
  useEffect(() => {
    // Selected, so the first key typed replaces the percent of the last bill.
    box.current?.focus()
    box.current?.select()
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') closing.current() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const choose = (next: string) => {
    setPercent(next)
    try { if (readPercent(next)) localStorage.setItem(KEY, next) } catch { /* typed again next time */ }
  }

  return createPortal(
    <div className="scc" role="dialog" aria-modal="true" aria-label={`Commission on bill ${bill.number}`} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="scc-panel com">
        <header className="scc-head">
          <h2>Commission <span>Bill {bill.number}</span></h2>
          <button type="button" className="scc-x" onClick={onClose} aria-label="Close"><X size={26} /></button>
        </header>
        <div className="com-body">
          <div className="com-line"><span>{bill.customerName || 'No name'}<small>Bill total</small></span><b>{formatINR(bill.total)}</b></div>
          <label className="com-line">
            <span>Percent</span>
            <span className="com-percent">
              <input
                ref={box}
                type="text"
                inputMode="decimal"
                placeholder="0"
                aria-label="Percent"
                value={percent}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => choose(e.target.value.replace(/[^\d.]/g, '').slice(0, 5))}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
              /> %
            </span>
          </label>
          <div className="scc-row com-quick" role="group" aria-label="Usual percents">
            {QUICK.map((q) => (
              <button key={q} type="button" className="scc-key" aria-pressed={readPercent(percent) === Number(q)} onClick={() => choose(q)}>{q}%</button>
            ))}
          </div>
        </div>
        <div className="com-line com-sum" aria-live="polite"><span>Commission</span><b>{formatINR(commissionOn(bill.total, percent))}</b></div>
      </div>
    </div>,
    document.body,
  )
}
