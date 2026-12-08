import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, FileText, Send, Undo2, Users } from 'lucide-react'
import { useQuery } from 'convex/react'
import { Link } from 'react-router-dom'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { attachmentName } from '../../lib/attachments'
import { downloadAttachment, sendPagesToGroup } from '../../lib/billShare'
import { saveBillPdf } from '../ledger/lib/pdf'

export const REASONS = ['Already sent', 'O/A', 'W/B', 'No WhatsApp'] as const
export type Reason = (typeof REASONS)[number]

export type ReviewBill = {
  voucherId: Id<'vouchers'>
  partyLedgerId: Id<'ledgers'>
  label: string
  name: string
  phone: string
  amount: number | null
  held: string | null
  sendable: boolean
  needsRecipient: boolean
  slipPhones: string[]
  requested: boolean
}

/**
 * The waiting bills one at a time: the photo large, the choices under it. A
 * bill marked sent leaves the list and the next one takes its place, so a pile
 * is cleared with one click each.
 */
export function BillReview<T extends ReviewBill>({ bills, linked, status, details, onSend, onMark, onUndo, onZoom }: {
  bills: T[]
  linked: boolean
  status: (bill: T) => React.ReactNode
  details: (bill: T) => string
  onSend: (bill: T) => void
  onMark: (voucherId: Id<'vouchers'>, reason: Reason) => Promise<unknown>
  onUndo: (voucherId: Id<'vouchers'>) => Promise<unknown>
  onZoom: (bill: T) => void
}) {
  // The bill on screen is held by its id, so a new sale arriving above it does
  // not swap it under the pointer. Once it leaves, its place is taken.
  const [at, setAt] = useState<{ id: string; index: number }>({ id: '', index: 0 })
  const found = bills.findIndex((b) => b.voucherId === at.id)
  const index = found >= 0 ? found : Math.max(0, Math.min(at.index, bills.length - 1))
  const bill = bills[index]
  const next = bills[index + 1]
  const what = useQuery(api.billWhatsApp.preview, bill ? { voucherId: bill.voucherId } : 'skip')
  // The next bill's photo is fetched ahead, so it is there when this one goes.
  const ahead = useQuery(api.billWhatsApp.preview, next ? { voucherId: next.voucherId } : 'skip')
  const [last, setLast] = useState<{ voucherId: Id<'vouchers'>; label: string; reason: Reason } | null>(null)
  const [busy, setBusy] = useState(false)
  const [settling, setSettling] = useState(false)
  const [error, setError] = useState('')
  // The download or share still running, and what the group share last said.
  const [doing, setDoing] = useState('')
  const [note, setNote] = useState('')

  const shownId = bill?.voucherId ?? ''
  useEffect(() => {
    if (shownId) setAt({ id: shownId, index })
  }, [shownId, index])
  useEffect(() => { setError('') }, [shownId])
  // A double click must not mark the bill that has only just appeared.
  useEffect(() => {
    setSettling(true)
    const timer = setTimeout(() => setSettling(false), 450)
    return () => clearTimeout(timer)
  }, [shownId])

  const go = (to: number) => bills[to] && setAt({ id: bills[to].voucherId, index: to })
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try { await work() } catch (err) { setError(err instanceof Error ? err.message : String(err)) }
    setBusy(false)
  }
  const tool = async (name: string, work: () => Promise<unknown>) => {
    setDoing(name)
    setError('')
    try { await work() } catch (err) { setError(err instanceof Error ? err.message : String(err)) }
    setDoing('')
  }
  const undo = last && (
    <div className="wa-undo" role="status">
      {last.label} marked: {last.reason}
      <button type="button" className="btn ghost small" disabled={busy}
        onClick={() => run(async () => { await onUndo(last.voucherId); setAt({ id: last.voucherId, index }); setLast(null) })}>
        <Undo2 size={14} aria-hidden="true" /> Undo
      </button>
    </div>
  )

  if (!bill) return <div className="wa-review"><p className="wa-empty">Nothing waiting.</p>{undo}</div>

  const unseen = busy || settling || what === undefined
  const photos = what?.photos.flatMap((p) => (p.url ? [{ ...p, url: p.url }] : [])) ?? []
  const noFile = unseen || !!doing || !photos.length
  // Named by the bill, so the note and the saved file say whose it is even
  // after the next bill is on screen.
  const named = photos.map((p, i) => ({ ...p, name: `${bill.label}${photos.length > 1 ? ` page ${i + 1}` : ''}` }))
  return (
    <div className="wa-review">
      <div className="wa-head">
        <button type="button" className="xbtn" aria-label="Previous bill" disabled={index === 0} onClick={() => go(index - 1)}><ChevronLeft size={18} aria-hidden="true" /></button>
        <div className="wa-who">
          <Link className="link plain" to={`/ledger/customers/${bill.partyLedgerId}`}>{bill.name || '—'}</Link>
          <div className="ref">
            <Link className="link plain" to={`/bills/voucher/${bill.voucherId}`}>{bill.label}</Link> · {details(bill)}
          </div>
        </div>
        <div className="ref">{index + 1} of {bills.length}</div>
        <button type="button" className="xbtn" aria-label="Next bill" disabled={index >= bills.length - 1} onClick={() => go(index + 1)}><ChevronRight size={18} aria-hidden="true" /></button>
      </div>

      <div className="wa-paper">
        {what === undefined ? <p className="wa-empty">Loading the bill…</p>
          : what?.photos.length ? what.photos.map((p, i) => (
            <button type="button" key={p.url} className="wa-page" onClick={() => onZoom(bill)} title="Open large">
              <img src={p.url} alt={`${bill.label}, page ${i + 1}`} />
            </button>
          ))
          : <p className="wa-empty">No photo of the bill.</p>}
      </div>
      {ahead?.photos.map((p) => <link key={p.url} rel="preload" as="image" href={p.url} />)}

      <div className="wa-state">{status(bill)}</div>
      <div className="wa-actions">
        <button type="button" className="btn" disabled={unseen || bill.sendable === false || bill.requested || !linked} onClick={() => onSend(bill)}>
          <Send size={15} aria-hidden="true" /> Send
        </button>
        <span className="wa-sep">Mark sent</span>
        {REASONS.map((reason) => (
          <button type="button" key={reason} className="btn ghost" disabled={unseen || bill.requested}
            onClick={() => run(async () => {
              const { voucherId, label } = bill
              await onMark(voucherId, reason)
              setLast({ voucherId, label, reason })
            })}>
            {reason}
          </button>
        ))}
      </div>
      <div className="wa-tools">
        <button type="button" className="btn ghost small" disabled={noFile}
          onClick={() => tool('file', async () => { for (const [i, p] of named.entries()) await downloadAttachment(p, i) })}>
          <Download size={14} aria-hidden="true" /> {doing === 'file' ? 'Downloading…' : 'Download'}
        </button>
        <button type="button" className="btn ghost small" disabled={noFile}
          onClick={() => tool('pdf', () => saveBillPdf({ vchLabel: bill.label, party: bill.name, amount: bill.amount, date: what!.date, attachmentUrls: photos }))}>
          <FileText size={14} aria-hidden="true" /> {doing === 'pdf' ? 'Making PDF…' : 'Photos as PDF'}
        </button>
        <button type="button" className="btn ghost small" disabled={noFile} title="Send this bill, every page, to the Shiv Hardware group"
          onClick={() => tool('group', async () => (await sendPagesToGroup(
            named.map((p, i) => ({ url: p.url, turn: 0, name: attachmentName(p, i) })),
            (text) => setNote(text && `${bill.label}: ${text}`),
          )) && setTimeout(() => setNote(''), 4000))}>
          <Users size={14} aria-hidden="true" /> {doing === 'group' ? 'Sending…' : 'Share to group'}
        </button>
        {note && <span className="ref" role="status">{note}</span>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {undo}
    </div>
  )
}
