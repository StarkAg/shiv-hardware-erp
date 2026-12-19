import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import { BookOpen, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { useStore } from '../../lib/store'
import { withCharges } from '../../lib/billCharges'
import { changedBills, clearFormDraft, listNewDrafts, type KeptDraft } from '../../lib/formDrafts'
import { formatINR } from '../../lib/pricing'
import type { Bill } from '../../lib/types'
import Confirm from '../ledger/components/Confirm'
import { CommissionBox } from './CommissionBox'

/**
 * What the Bills key on the POS home opens (owner, 19 Dec 2026): a New bill
 * key, the bills left half made, then the sale bills already made, newest first.
 *
 * New bill stands where the Bills key stood, so two taps in one place start a
 * bill. A bill left by Back, Home or anything else is kept as typed on this
 * device (lib/formDrafts) and waits here under Not finished; a new bill always
 * opens blank, so one customer's goods never meet the next.
 */

const FIRST = 40

const day = (date: string) => {
  const [y, m, d] = date.slice(0, 10).split('-')
  return `${d}/${m}/${y.slice(2)}`
}
const when = (at: number) => {
  const d = new Date(at)
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${time}`
}
const goods = (bill: Bill) => {
  const names = (bill.items ?? []).filter((i) => !i.auto && !i.isRoundup && !i.isDiscount && i.description?.trim()).map((i) => i.description.trim())
  return names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ')
}
const draftTotal = (bill: Bill) => withCharges(bill).items.reduce((sum, i) => sum + (Number(i.amount) || 0), 0)

const ROW = 'flex min-h-[4.5rem] w-full items-center gap-3 border-b border-stone-300 px-3 py-2 text-left text-stone-900 active:bg-stone-100'
const NAME = 'block truncate font-[family-name:var(--sign)] text-2xl font-bold leading-tight'
const SMALL = 'block truncate text-base font-medium text-muted'
const HEAD = 'border-b-2 border-stone-900 pb-1 text-base font-bold uppercase tracking-[0.14em] text-muted'

export function PosBills() {
  const navigate = useNavigate()
  const bills = useStore((s) => s.bills)
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(FIRST)
  const [drafts, setDrafts] = useState<KeptDraft[]>([])
  const [changed, setChanged] = useState<Set<string>>(new Set())
  const [bar, setBar] = useState<HTMLElement | null>(null)
  useEffect(() => setBar(document.getElementById('pos-bar-right')), [])
  const [deleting, setDeleting] = useState<KeptDraft | null>(null)
  const [commission, setCommission] = useState<Bill | null>(null)

  // Read once the bill form has closed: it keeps its last typing as it goes.
  const read = () => { setDrafts(listNewDrafts()); setChanged(changedBills()) }
  useEffect(read, [])

  const made = useMemo(() => bills
    .filter((b) => (b.kind ?? 'sale') === 'sale')
    .sort((a, b) => (Number(b.number) || 0) - (Number(a.number) || 0) || b.date.localeCompare(a.date)), [bills])

  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = words.length
    ? made.filter((b) => {
      const said = `${b.customerName} ${b.customerPhone ?? ''} ${b.customerPhone2 ?? ''} ${b.number} ${b.total}`.toLowerCase()
      return words.every((w) => said.includes(w))
    })
    : made

  return (
    <div className="mobile-panel-screen flex flex-col overflow-y-auto bg-white">
      {/* At the right end of the bar that has Back and the screen's name (PosBar). */}
      {bar && createPortal(
        <Link
          to="/day"
          style={{ touchAction: 'manipulation' }}
          className="flex items-center gap-2 border-l-2 border-stone-900 px-4 font-[family-name:var(--sign)] text-lg font-bold uppercase text-stone-900 active:bg-stone-100"
        >
          <BookOpen size={20} strokeWidth={2.4} /> Day Book
        </Link>,
        bar,
      )}

      <div className="mx-auto w-full max-w-6xl">
        <div className="p-3">
          <button
            type="button"
            data-haptic="confirm"
            onClick={() => navigate('/bills?new=sale')}
            // Past the shared button height, so it covers the place the Bills key had.
            style={{ minHeight: '8.5rem' }}
            className="flex w-full items-center justify-center gap-3 bg-shiv-green font-[family-name:var(--sign)] text-4xl font-extrabold uppercase leading-none tracking-wide text-white active:translate-y-0.5"
          >
            <Plus size={44} strokeWidth={3} /> New bill
          </button>
        </div>

        {drafts.length > 0 && !words.length && (
          <section className="px-3 pb-4" aria-label="Not finished">
            <h2 className={HEAD}>Not finished</h2>
            {drafts.map((draft) => (
              <div key={draft.key} className="flex items-stretch">
                <button
                  type="button"
                  onClick={() => navigate(`/bills?new=${draft.bill.kind ?? 'sale'}&draft=${encodeURIComponent(draft.bill.id)}`)}
                  className={ROW}
                >
                  <span className="shrink-0 bg-[#ffcc00] px-2 py-1 font-[family-name:var(--sign)] text-lg font-bold uppercase text-stone-900">Draft</span>
                  <span className="min-w-0 flex-1">
                    <span className={NAME}>{draft.bill.customerName.trim() || 'No name yet'}</span>
                    <span className={SMALL}>{[when(draft.savedAt), goods(draft.bill)].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="shrink-0 text-xl font-semibold tabular-nums">{formatINR(draftTotal(draft.bill))}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete the draft of ${draft.bill.customerName.trim() || 'no name'}`}
                  onClick={() => setDeleting(draft)}
                  className="flex w-16 shrink-0 items-center justify-center border-b border-stone-300 text-[#b3202a] active:bg-stone-100"
                >
                  <Trash2 size={24} />
                </button>
              </div>
            ))}
          </section>
        )}

        <section className="px-3 pb-6" aria-label="Bills made">
          <h2 className={HEAD}>Bills made</h2>
          <input
            type="text"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setShown(FIRST) }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
            placeholder="Search name, phone, bill no. or amount"
            aria-label="Search bills"
            className="mt-3 w-full border-2 border-stone-900 bg-white px-3"
          />
          {found.slice(0, shown).map((b) => (
            <div key={b.id} className="flex items-stretch">
            <button type="button" onClick={() => navigate(`/bills/${b.id}`)} className={`${ROW} min-w-0`}>
              <span className="w-20 shrink-0 font-[family-name:var(--sign)] text-2xl font-bold tabular-nums">{b.number}</span>
              <span className="min-w-0 flex-1">
                <span className={NAME}>{b.customerName || 'No name'}</span>
                <span className={SMALL}>{[day(b.date), goods(b)].filter(Boolean).join(' · ')}</span>
                {b.postError && <span className="block text-base font-semibold text-[#b3202a]">Not in the books. Open it and save again</span>}
                {changed.has(b.id) && <span className="mt-1 inline-block bg-[#ffcc00] px-2 text-base font-semibold text-stone-900">Changes not saved</span>}
              </span>
              <span className="shrink-0 text-xl font-semibold tabular-nums">{formatINR(b.total)}</span>
              <ChevronRight size={24} className="shrink-0 text-muted" />
            </button>
            {/* Apart from the row, so a tap for the commission never opens the bill. */}
            <button
              type="button"
              aria-label={`Commission on bill ${b.number}`}
              onClick={() => setCommission(b)}
              className="flex w-16 shrink-0 items-center justify-center border-b border-stone-300 active:bg-stone-100"
            >
              <span className="flex h-12 w-12 items-center justify-center border-2 border-stone-900 font-[family-name:var(--sign)] text-2xl font-extrabold text-stone-900">C</span>
            </button>
            </div>
          ))}
          {!found.length && <p className="py-6 text-lg text-muted">{words.length ? 'No bill found.' : 'No bills yet.'}</p>}
          {found.length > shown && (
            <button
              type="button"
              onClick={() => setShown((n) => n + FIRST)}
              className="mt-3 flex min-h-14 w-full items-center justify-center border-2 border-stone-900 font-[family-name:var(--sign)] text-xl font-bold uppercase text-stone-900 active:translate-y-0.5"
            >
              Show older bills
            </button>
          )}
        </section>
      </div>

      {commission && <CommissionBox bill={commission} onClose={() => setCommission(null)} />}
      {deleting && (
        <Confirm
          title="Delete this draft?"
          body={`${deleting.bill.customerName.trim() || 'No name'}, ${formatINR(draftTotal(deleting.bill))}. It cannot be brought back.`}
          confirmLabel="Delete"
          danger
          onConfirm={async () => { clearFormDraft(deleting.key); read() }}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  )
}
