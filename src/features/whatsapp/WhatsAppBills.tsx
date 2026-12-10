import { Fragment, useEffect, useMemo, useState } from 'react'
import { Check, Eye, RotateCcw, Send, X } from 'lucide-react'
import { useMutation, useQuery } from 'convex/react'
import { Link } from 'react-router-dom'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { useLive } from '../ledger/lib/cache'
import { useStore } from '../../lib/store'
import { useLedgerTheme } from '../ledger/useLedgerTheme'
import Confirm from '../ledger/components/Confirm'
import { TableSkeleton } from '../ledger/components/Skeleton'
import BillViewerUntyped from '../ledger/components/BillViewer'
import VoucherBillPreviewUntyped from '../ledger/components/VoucherBillPreview'
import type { Bill } from '../../lib/types'
import '../ledger/ledger.css'
import { BillReview, REASONS, type Reason } from './BillReview'

/** The Railway service holding the owner's WhatsApp link (whatsapp-bills/). */
const SERVICE = 'https://whatsapp-bills-production.up.railway.app'

const when = (ms: number) => new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
/** Whether it is the sender's hours, India time: outside them a bill waits for the morning. */
const inHours = (hours: number[] = [9, 21]) => {
  const hour = new Date(Date.now() + 19_800_000).getUTCHours()
  return hour >= hours[0] && hour < hours[1]
}
const IST = 19_800_000
const DAY = 86_400_000
/** The India day a moment falls on, counted from 1970. */
const indiaDay = (ms: number) => Math.floor((ms + IST) / DAY)
/** The bills saved today and the two days before keep a list of their own, a day each. */
const FRESH_DAYS = 3

/** The waiting bills in the lists they are shown in: each fresh day, then all the older ones. */
function byDay<T extends { savedAt: number }>(waiting: T[], now = Date.now()) {
  const today = indiaDay(now)
  const lists: { title: string; bills: T[] }[] = []
  for (let back = 0; back < FRESH_DAYS; back++) {
    const bills = waiting.filter((w) => (back ? indiaDay(w.savedAt) === today - back : indiaDay(w.savedAt) >= today))
    const date = new Date((today - back) * DAY).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' })
    if (bills.length) lists.push({ title: `To send: saved ${back === 0 ? 'today, ' : back === 1 ? 'yesterday, ' : ''}${date}`, bills })
  }
  const older = waiting.filter((w) => indiaDay(w.savedAt) <= today - FRESH_DAYS)
  if (older.length) lists.push({ title: lists.length ? 'To send: older' : 'To send', bills: older })
  return lists.length ? lists : [{ title: 'To send', bills: waiting }]
}
/** When a bill asked for ahead of time goes, India time. */
const sendTime = (ms: number) => new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
const rupees = (n: number | null) => (n == null ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`)
/** Marked by hand as O/A or no WhatsApp: closed, but nothing reached the customer's WhatsApp. */
/** Under a bill with no account number: the one in its note, if any. */
const numberNote = (found?: string[]) => (found?.length ? `Number on the bill: ${found.join(', ')}` : 'Number asked when sending')
const unreached = (reason?: string) => reason === 'O/A' || reason === 'W/B' || reason === 'No WhatsApp'
const marked = (reason?: string) => (unreached(reason) ? `Marked sent: ${reason}` : 'Marked sent')
const VIEW_KEY = 'shiv-whatsapp-view'
const STATUS: Record<string, string> = { sent: 'Sent', skipped: 'Not sent', failed: 'Failed' }

// The ledger's viewers are plain JSX.
const BillViewer = BillViewerUntyped as unknown as (props: {
  voucher: unknown
  onClose: () => void
  toolsBefore?: React.ReactNode
}) => JSX.Element
const VoucherBillPreview = VoucherBillPreviewUntyped as unknown as (props: {
  bill: Bill
  onClose: () => void
  actions?: React.ReactNode
}) => JSX.Element

type Waiting = { voucherId: Id<'vouchers'>; label: string; name: string; amount: number | null; needsRecipient: boolean; slipPhones: string[]; canSend: boolean }

/**
 * The bill as it will go: the photos taken of it. Send from here asks the same question as Send in the row.
 */
function SeeBill({ row, onSend, onClose }: { row: Waiting; onSend?: () => void; onClose: () => void }) {
  const what = useQuery(api.billWhatsApp.preview, { voucherId: row.voucherId })
  const send = onSend && (
    <button type="button" className="btn" onClick={onSend} disabled={!row.canSend}>
      <Send size={15} aria-hidden="true" /> Send
    </button>
  )
  if (what === undefined) return null
  if (what?.photos.length) {
    return (
      <BillViewer
        voucher={{ vchLabel: row.label, party: row.name, amount: row.amount, date: what.date, attachmentUrls: what.photos }}
        onClose={onClose}
        toolsBefore={send}
      />
    )
  }
  return (
    <Confirm title={`${row.label} has nothing to show`} body="No photo of the bill. Only a photo is sent, never a computer-made bill." confirmLabel="Close" onClose={onClose} onConfirm={onClose} />
  )
}

/**
 * Send now: the bill's photo beside the number it goes to, so the number can be
 * checked against the bill and put right before it goes (owner, 10 Dec 2026).
 * A number put right goes for this bill only; the account keeps its own.
 */
function SendNow({ row, open, onSend, onClose }: {
  row: { voucherId: Id<'vouchers'>; label: string; name: string; needsRecipient: boolean; slipPhones: string[]; sentAt?: number | null }
  open: boolean
  onSend: (phone: string, newNumber: boolean) => Promise<unknown>
  onClose: () => void
}) {
  const what = useQuery(api.billWhatsApp.preview, { voucherId: row.voucherId })
  // The box is filled once, when the bill has loaded.
  if (what === undefined) return null
  const onAccount = row.needsRecipient ? '' : what?.phone ?? ''
  const fromSlip = row.slipPhones?.length === 1 ? row.slipPhones[0] : ''
  const start = (onAccount || fromSlip).replace(/\D/g, '').slice(-10)
  const later = open ? 'now' : 'at 9 am'
  const note = row.needsRecipient
    ? row.slipPhones?.length === 1 ? 'The number is from the note on this bill.'
      : row.slipPhones?.length ? `Numbers in the note: ${row.slipPhones.join(', ')}. Type the right one.`
      : 'Type the number written on the bill.'
    : 'The number is the one on the account.'
  return (
    <Confirm
      wide
      title={`Send ${row.label} ${later}?`}
      body={(
        <>
          {what?.photos.length ? (
            <div className="send-bill">
              {what.photos.map((p, i) => (
                <a key={p.url} href={p.url} target="_blank" rel="noreferrer" title="Open the photo full size">
                  <img src={p.url} alt={`${row.label}, page ${i + 1}`} />
                </a>
              ))}
            </div>
          ) : null}
          <p>
            {row.sentAt ? `It was already sent on ${when(row.sentAt)}. ` : ''}
            To {row.name || 'the customer'}, {later}. {note} Check it against the bill; a number changed here is for this bill only.
          </p>
        </>
      )}
      confirmLabel={open ? 'Send now' : 'Send at 9 am'}
      ask={{ label: 'WhatsApp number', value: start }}
      toggle={{ label: 'New number: send the smile, folded hands and card first' }}
      onClose={onClose}
      onConfirm={async (phone, newNumber) => {
        const typed = phone.replace(/\D/g, '')
        // Unchanged from the account: no number of its own on this bill.
        await onSend(typed && typed.slice(-10) !== onAccount.replace(/\D/g, '').slice(-10) ? typed : '', newNumber)
      }}
    />
  )
}

/**
 * A customer's sales from before the automatic sending, found by name and
 * sent one at a time with Send now. Nothing here is ever sent on its own.
 */
function OlderBills({ linked, onSee, onSend }: {
  linked: boolean
  onSee: (row: Waiting) => void
  onSend: (row: { voucherId: Id<'vouchers'>; label: string; name: string; needsRecipient: boolean; slipPhones: string[]; sentAt: number | null }) => void
}) {
  const masters = useLive(api.masters.all, {}, 'masters') as { ledgers?: { _id: Id<'ledgers'>; name: string; phone?: string; groupName: string }[] } | undefined
  const [find, setFind] = useState('')
  const [party, setParty] = useState<{ id: Id<'ledgers'>; name: string } | null>(null)
  const bills = useQuery(api.billWhatsApp.older, party ? { partyLedgerId: party.id } : 'skip')
  const matches = useMemo(() => {
    const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return []
    return (masters?.ledgers ?? [])
      .filter((l) => l.groupName === 'Sundry Debtors' && words.every((w) => l.name.toLowerCase().includes(w) || (l.phone ?? '').includes(w)))
      .slice(0, 8)
  }, [masters, find])
  const STATE: Record<string, string> = { sent: 'Sent', requested: inHours() ? 'Sending now' : 'Goes at 9 am', failed: 'Failed', skipped: 'Not sent' }

  return (
    <>
      <h2 className="sectiontitle">Older bills and receipts</h2>
      <div className="toolbar">
        <input
          className="partysearch"
          type="text"
          value={find}
          onChange={(e) => { setFind(e.target.value); setParty(null) }}
          placeholder="Customer name or phone"
          aria-label="Find a customer"
        />
      </div>
      {!party && matches.length > 0 && (
        <div className="table-wrap"><div className="scroller">
          <table className="ledger"><tbody>
            {matches.map((l) => (
              <tr key={l._id} className="clickable" onClick={() => { setParty({ id: l._id, name: l.name }); setFind(l.name.replace(/^m\/s\.?\s+/i, '')) }}>
                <td className="particulars">{l.name.replace(/^m\/s\.?\s+/i, '')}<div className="ref">{l.phone || 'No phone'}</div></td>
              </tr>
            ))}
          </tbody></table>
        </div></div>
      )}
      {party && (bills === undefined ? <TableSkeleton cols={5} rows={3} wide={1} /> : (
        <div className="table-wrap"><div className="scroller">
          <table className="ledger">
            <thead><tr><th className="w-no">Vch</th><th>Date</th><th className="num">Amount</th><th>WhatsApp</th><th className="w-acts" /></tr></thead>
            <tbody>
              {bills.map((b) => {
                const held = !b.hasPicture ? 'No photo to send' : null
                const row: Waiting = { voucherId: b.voucherId, label: b.label, name: b.name, amount: b.amount, needsRecipient: b.needsRecipient, slipPhones: b.slipPhones, canSend: !held && b.status !== 'requested' && linked }
                return (
                  <tr key={b.voucherId}>
                    <td className="mono entryno" data-label="Vch"><Link className="link plain" to={`/bills/voucher/${b.voucherId}`}>{b.label}</Link></td>
                    <td className="ref" data-label="Date">{new Date(b.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</td>
                    <td className="num" data-label="Amount">{rupees(b.amount)}</td>
                    <td data-label="WhatsApp">
                      {held ? <span className="warn">{held}</span>
                        : b.status && b.status !== 'queued' ? <span className={b.status === 'sent' ? 'credit' : 'warn'}>{b.markedSent ? marked(b.reason) : STATE[b.status]}{b.at ? ` · ${when(b.at)}` : ''}</span>
                        : b.status === 'queued' ? 'In the queue' : 'Not sent'}
                    </td>
                    <td className="rowacts">
                      <button className="xbtn" title="See the bill" aria-label={`See ${b.label}`} onClick={() => onSee(row)}>
                        <Eye size={14} aria-hidden="true" />
                      </button>
                      <button className="xbtn" title={b.status === 'sent' ? 'Send again' : 'Send this bill now'} aria-label={`Send ${b.label} now`}
                        disabled={!row.canSend}
                        onClick={() => onSend({ voucherId: b.voucherId, label: b.label, name: b.name, needsRecipient: b.needsRecipient, slipPhones: b.slipPhones, sentAt: b.status === 'sent' && !unreached(b.reason) ? b.at : null })}>
                        <Send size={14} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                )
              })}
              {bills.length === 0 && <tr><td colSpan={5} className="particulars">No bills or receipts for {party.name}.</td></tr>}
            </tbody>
          </table>
        </div></div>
      ))}
    </>
  )
}

type Quote = { billId: string; label: string; name: string; phone: string; date: string; amount: number | null; status: string | null; at: number | null; reason: string; markedSent: boolean }

/** A quotation as it will go: its photos, or drawn as it prints. */
function SeeQuote({ quote, canSend, onSend, onClose }: { quote: Quote; canSend: boolean; onSend: () => void; onClose: () => void }) {
  const what = useQuery(api.billWhatsApp.quotePreview, { billId: quote.billId })
  const send = (
    <button type="button" className="btn" onClick={onSend} disabled={!canSend}>
      <Send size={15} aria-hidden="true" /> Send
    </button>
  )
  if (what === undefined) return null
  if (what?.photos.length) {
    return <BillViewer voucher={{ vchLabel: quote.label, party: quote.name, amount: quote.amount, attachmentUrls: what.photos }} onClose={onClose} toolsBefore={send} />
  }
  if (what?.bill) return <VoucherBillPreview bill={what.bill as unknown as Bill} onClose={onClose} actions={send} />
  return <Confirm title={`${quote.label} is no longer open`} body="It was deleted or sold, so it is not sent." confirmLabel="Close" onClose={onClose} onConfirm={onClose} />
}

/**
 * The open quotations, sent one at a time by hand, never on their own: they
 * wait in To send with the bills, and what went shows in the one history with
 * them (the owner, 10 Dec 2026: "don't keep things separate"). This holds the
 * quotations and the dialogs their buttons open.
 */
function useQuotes({ linked, open, onError }: { linked: boolean; open: boolean; onError: (message: string) => void }) {
  const quotes = useLive(api.billWhatsApp.quotes, {}, 'whatsapp-quotes') as Quote[] | undefined
  const requestQuote = useMutation(api.billWhatsApp.requestQuote)
  const markQuoteSent = useMutation(api.billWhatsApp.markQuoteSent)
  const [seeing, setSeeing] = useState<Quote | null>(null)
  const [sending, setSending] = useState<Quote | null>(null)
  const [marking, setMarking] = useState<Quote | null>(null)
  const deleteBill = useStore((s) => s.deleteBill)
  const [deleting, setDeleting] = useState<Quote | null>(null)
  const STATE: Record<string, string> = { sent: 'Sent', requested: open ? 'Sending now' : 'Goes at 9 am', failed: 'Failed', skipped: 'Not sent' }
  const hasPhone = (q: Quote) => /\d{10}/.test(q.phone.replace(/\D/g, ''))
  const toSend = useMemo(() => (quotes ?? []).filter((q) => q.status !== 'sent').map((q) => ({ ...q, savedAt: Date.parse(q.date) })), [quotes])
  const done = useMemo(() => (quotes ?? []).filter((q) => q.status === 'sent' && q.at), [quotes])

  const status = (q: Quote) => q.status
    ? <span className={q.status === 'sent' ? 'credit' : 'warn'}>{q.markedSent ? marked(q.reason) : STATE[q.status]}{q.at && q.status !== 'sent' ? ` · ${when(q.at)}` : ''}{q.status !== 'sent' && q.reason ? `: ${q.reason}` : ''}</span>
    : 'Not sent'

  /** One quotation as a row of the To send table: the same columns as a bill. */
  const row = (q: Quote & { savedAt: number }) => (
    <tr key={q.billId}>
      <td className="mono entryno" data-label="Vch"><Link className="link plain" to={`/bills/${q.billId}`}>{q.label}</Link></td>
      <td className="particulars" data-label="Party">{q.name || '—'}<div className="ref">{q.phone || 'No phone: asked when sending'}</div></td>
      <td className="num" data-label="Amount">{rupees(q.amount)}</td>
      <td className="ref" data-label="Saved">{new Date(q.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</td>
      <td data-label="Waiting">{status(q)}</td>
      <td className="rowacts">
        <button className="xbtn" title="See the quotation" aria-label={`See ${q.label}`} onClick={() => setSeeing(q)}>
          <Eye size={14} aria-hidden="true" />
        </button>
        <button className="xbtn" title="Send this quotation" aria-label={`Send ${q.label}`}
          disabled={!linked || q.status === 'requested'} onClick={() => setSending(q)}>
          <Send size={14} aria-hidden="true" />
        </button>
        <button className="xbtn" title="Mark as sent" aria-label={`Mark ${q.label} as already sent`}
          disabled={q.status === 'requested'} onClick={() => setMarking(q)}>
          <Check size={14} aria-hidden="true" />
        </button>
        <button className="xbtn del" title="Delete this quotation" aria-label={`Delete ${q.label}`}
          disabled={q.status === 'requested'} onClick={() => setDeleting(q)}>
          <X size={14} aria-hidden="true" />
        </button>
      </td>
    </tr>
  )

  const dialogs = (
    <>
      {seeing && (
        <SeeQuote quote={seeing} canSend={linked && seeing.status !== 'requested'} onClose={() => setSeeing(null)}
          onSend={() => { const q = seeing; setSeeing(null); setSending(q) }} />
      )}
      {sending && (
        <Confirm
          title={`Send ${sending.label} ${open ? 'now' : 'at 9 am'}?`}
          body={`It goes to ${sending.name || 'the customer'}'s WhatsApp${hasPhone(sending) ? ` (${sending.phone})` : ''} ${open ? 'now' : 'at 9 am'}, as the quotation page alone.${sending.status === 'sent' && sending.at && !unreached(sending.reason) ? ` It was already sent on ${when(sending.at)}.` : ''}`}
          confirmLabel={open ? 'Send now' : 'Send at 9 am'}
          ask={hasPhone(sending) ? undefined : { label: 'Customer WhatsApp number' }}
          toggle={{ label: 'New number: send the smile, folded hands and card first' }}
          onClose={() => setSending(null)}
          onConfirm={async (phone, newNumber) => {
            const { billId } = sending
            setSending(null)
            try { await requestQuote({ billId, ...(phone.trim() ? { phone } : {}), ...(newNumber ? { newNumber } : {}) }) } catch (err) { onError(err instanceof Error ? err.message : String(err)) }
          }}
        />
      )}
      {deleting && (
        <Confirm
          title={`Delete ${deleting.label}?`}
          body={`The quotation for ${deleting.name || 'this customer'} goes to the bill trash, where it can be restored.`}
          confirmLabel="Delete"
          danger
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            const { billId } = deleting
            setDeleting(null)
            if (!(await deleteBill(billId))) onError('Not deleted: the books could not be reached. Try again.')
          }}
        />
      )}
      {marking && (
        <Confirm
          title={`Mark ${marking.label} as sent?`}
          body={`Nothing is sent to ${marking.name || 'the customer'}. Pick the reason.`}
          choices={{ label: 'Reason', options: REASONS }}
          confirmLabel="Mark sent"
          onClose={() => setMarking(null)}
          onConfirm={async (_phone, _ticked, reason) => {
            const { billId } = marking
            setMarking(null)
            try { await markQuoteSent({ billId, reason: reason as Reason }) } catch (err) { onError(err instanceof Error ? err.message : String(err)) }
          }}
        />
      )}
    </>
  )
  return { loaded: quotes !== undefined, toSend, done, row, dialogs, see: setSeeing, send: setSending }
}

type Link = { status: string; me: string | null; hours?: number[]; dailyMax?: number; restMin?: number } | null

/** Whether the owner's WhatsApp is linked on the service: asked every half minute. */
function useLink(): Link | undefined {
  const [link, setLink] = useState<Link | undefined>(undefined)
  useEffect(() => {
    let live = true
    const ask = () => fetch(`${SERVICE}/health`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => { if (live) setLink(j) })
      .catch(() => { if (live) setLink(null) })
    void ask()
    const timer = setInterval(ask, 30_000)
    return () => { live = false; clearInterval(timer) }
  }, [])
  return link
}

/**
 * Sale bills to the customer's WhatsApp (convex/billWhatsApp.ts): whether the
 * owner's WhatsApp is linked and sending is on, the bills still to go and
 * what holds one back, and what went lately. A bill can be sent again.
 */
export function WhatsAppBills() {
  const dark = useLedgerTheme()
  const queue = useLive(api.billWhatsApp.queue, {}, 'whatsapp-queue')
  const link = useLink()
  const setOn = useMutation(api.billWhatsApp.setOn)
  const requeue = useMutation(api.billWhatsApp.requeue)
  const unmark = useMutation(api.billWhatsApp.unmark)
  const requestNow = useMutation(api.billWhatsApp.requestNow)
  const markSent = useMutation(api.billWhatsApp.markSent)
  const [again, setAgain] = useState<{ voucherId: Id<'vouchers'>; label: string; name: string } | null>(null)
  const [sendingNow, setSendingNow] = useState<{ voucherId: Id<'vouchers'>; label: string; name: string; needsRecipient: boolean; slipPhones: string[]; sentAt?: number | null } | null>(null)
  const [seeing, setSeeing] = useState<Waiting | null>(null)
  const [seeingSent, setSeeingSent] = useState<Waiting | null>(null)
  const [markingSent, setMarkingSent] = useState<{ voucherId: Id<'vouchers'>; label: string; name: string } | null>(null)
  const [switching, setSwitching] = useState(false)
  // Bills already set to send (Send pressed, waiting for 9 am) are done as far
  // as the counter is concerned: kept behind the Queued button, out of To send
  // (owner, 11 Dec 2026).
  const [showQueued, setShowQueued] = useState(false)
  const [error, setError] = useState('')
  // One bill at a time unless the list was chosen on this computer.
  const [view, setView] = useState<'bill' | 'list'>(() => (localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'bill'))
  const choose = (next: 'bill' | 'list') => { localStorage.setItem(VIEW_KEY, next); setView(next) }

  const linked = link?.status === 'ready'
  const open = inHours(link?.hours)
  const linkLine = link === undefined ? 'Checking the WhatsApp link…'
    : link === null ? 'The WhatsApp service is not answering'
    : linked ? `Linked to +${link.me}`
    : link.status === 'qr' ? 'Not linked: scan the QR on the login page'
    : 'Reconnecting'
  const quotes = useQuotes({ linked, open, onError: setError })
  const rules = link?.hours ? `${link.hours.join('–')} h, at most ${link.dailyMax} a day, ${link.restMin} min after the last save` : ''

  type Row = NonNullable<typeof queue>['waiting'][number]
  const toDo = (queue?.waiting ?? []).filter((w) => !w.requested)
  const queued = (queue?.waiting ?? []).filter((w) => w.requested)
  /** A bill or a quotation waiting to go: one list of both. */
  type ToSend = { savedAt: number; bill?: Row; quote?: Quote & { savedAt: number } }
  const waitingStatus = (w: Row) => (
    w.requested && (w.notBefore ?? 0) > Date.now() ? <span className="warn">Goes at {sendTime(w.notBefore!)}</span>
      : w.requested ? (open ? <span className="credit">Sending now</span> : <span className="warn">Goes at 9 am</span>)
      // A number typed by hand is not tried again on its own.
      : w.tries && w.needsRecipient ? <span className="warn">Not sent: {w.lastError}</span>
      : w.held ? <span className="warn">{w.held}</span>
      : w.tries ? <span className="warn">Trying again ({w.tries} of 3): {w.lastError}</span>
      : !queue?.on ? 'Sending is off'
      : !linked ? 'WhatsApp not linked'
      : !open ? 'Goes at 9 am'
      : 'Next to go'
  )

  return (
    <div className={`ledger-root min-h-screen ${dark ? 'dark' : ''}`}>
      <div className="app">
        <h1 className="pagetitle">WhatsApp bills</h1>
        <div className="toolbar">
          <div className="count">
            <span className={linked ? 'credit' : 'warn'}>{linkLine}</span>
            {queue && <> · Sending {queue.on ? `on since ${when(queue.from!)}` : 'off'}</>}
            {rules && <div className="ref">{rules}</div>}
          </div>
          <div className="actions">
            {queue && (
              <button className={`btn ${queue.on ? 'ghost' : ''}`} onClick={() => setSwitching(true)}>
                {queue.on ? 'Switch off' : 'Switch on'}
              </button>
            )}
          </div>
        </div>
        {error && <p className="error" role="alert">{error}</p>}

        <div className="chips" role="group" aria-label="How to show the bills to send">
          <button type="button" className={`chip${view === 'bill' ? ' on' : ''}`} aria-pressed={view === 'bill'} onClick={() => choose('bill')}>Bill view</button>
          <button type="button" className={`chip${view === 'list' ? ' on' : ''}`} aria-pressed={view === 'list'} onClick={() => choose('list')}>List view</button>
          {queued.length > 0 && (
            <button type="button" className={`chip${showQueued ? ' on' : ''}`} aria-pressed={showQueued} onClick={() => setShowQueued((on) => !on)}>
              Queued ({queued.length})
            </button>
          )}
        </div>

        {showQueued && queued.length > 0 && (
          <>
            <h2 className="sectiontitle">Queued ({queued.length})</h2>
            <div className="table-wrap"><div className="scroller">
              <table className="ledger">
                <thead><tr><th className="w-no">Vch</th><th>Party</th><th className="num">Amount</th><th>Saved</th><th>Goes</th><th className="w-acts" /></tr></thead>
                <tbody>
                  {queued.map((w) => (
                    <tr key={w.voucherId}>
                      <td className="mono entryno" data-label="Vch"><Link className="link plain" to={`/bills/voucher/${w.voucherId}`} title={`Open ${w.label}`}>{w.label}</Link></td>
                      <td className="particulars" data-label="Party">{w.name}<div className="ref">{w.phone || numberNote(w.slipPhones)}</div></td>
                      <td className="num" data-label="Amount">{rupees(w.amount)}</td>
                      <td className="ref" data-label="Saved">{when(w.savedAt)}</td>
                      <td data-label="Goes">{waitingStatus(w)}</td>
                      <td className="rowacts">
                        <button className="xbtn" title="See the bill" aria-label={`See ${w.label}`}
                          onClick={() => setSeeing({ voucherId: w.voucherId, label: w.label, name: w.name, amount: w.amount, needsRecipient: w.needsRecipient, slipPhones: w.slipPhones, canSend: false })}>
                          <Eye size={14} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div></div>
          </>
        )}

        {queue && view === 'bill' && (
          <>
            <h2 className="sectiontitle">To send ({toDo.length + quotes.toSend.length})</h2>
            <BillReview
              bills={byDay(toDo).flatMap((list) => list.bills)}
              linked={linked}
              status={waitingStatus}
              details={(w) => `${rupees(w.amount)} · saved ${when(w.savedAt)} · ${w.needsRecipient ? numberNote(w.slipPhones) : w.phone || 'No phone'}`}
              onSend={(w) => setSendingNow({ voucherId: w.voucherId, label: w.label, name: w.name, needsRecipient: w.needsRecipient, slipPhones: w.slipPhones })}
              onMark={(voucherId, reason) => markSent({ voucherId, reason })}
              onUndo={(voucherId) => unmark({ voucherId })}
              onZoom={(w) => setSeeing({ voucherId: w.voucherId, label: w.label, name: w.name, amount: w.amount, needsRecipient: w.needsRecipient, slipPhones: w.slipPhones, canSend: w.sendable !== false && !w.requested && linked })}
            />
            {quotes.toSend.length > 0 && (
              <div className="table-wrap"><div className="scroller">
                <table className="ledger">
                  <thead><tr><th className="w-no">Vch</th><th>Party</th><th className="num">Amount</th><th>Dated</th><th>Waiting</th><th className="w-acts" /></tr></thead>
                  <tbody>{quotes.toSend.map(quotes.row)}</tbody>
                </table>
              </div></div>
            )}
          </>
        )}

        {queue === undefined ? <><h2 className="sectiontitle">To send</h2><TableSkeleton cols={6} rows={3} wide={1} /></> : view === 'list' && byDay<ToSend>([
          ...toDo.map((bill) => ({ savedAt: bill.savedAt, bill })),
          ...quotes.toSend.map((quote) => ({ savedAt: quote.savedAt, quote })),
        ].sort((a, b) => b.savedAt - a.savedAt)).map((list) => (
          <Fragment key={list.title}>
          <h2 className="sectiontitle">{list.title} ({list.bills.length})</h2>
          <div className="table-wrap"><div className="scroller">
            <table className="ledger">
              <thead><tr><th className="w-no">Vch</th><th>Party</th><th className="num">Amount</th><th>Saved</th><th>Waiting</th><th className="w-acts" /></tr></thead>
              <tbody>
                {list.bills.map(({ bill: w, quote }) => quote ? quotes.row(quote) : w && (
                  <tr key={w.voucherId} className={w.held ? 'unpriced' : undefined}>
                    <td className="mono entryno" data-label="Vch"><Link className="link plain" to={`/bills/voucher/${w.voucherId}`} title={`Open ${w.label}`}>{w.label}</Link></td>
                    <td className="particulars" data-label="Party"><Link className="link plain" to={`/ledger/customers/${w.partyLedgerId}`} title={`Open ${w.name}'s ledger`}>{w.name}</Link><div className="ref">{w.needsRecipient ? numberNote(w.slipPhones) : w.phone || 'No phone'}</div></td>
                    <td className="num" data-label="Amount">{rupees(w.amount)}</td>
                    <td className="ref" data-label="Saved">{when(w.savedAt)}</td>
                    <td data-label="Waiting">
                      {waitingStatus(w)}
                    </td>
                    <td className="rowacts">
                      <button className="xbtn" title="See the bill" aria-label={`See ${w.label}`}
                        onClick={() => setSeeing({ voucherId: w.voucherId, label: w.label, name: w.name, amount: w.amount, needsRecipient: w.needsRecipient, slipPhones: w.slipPhones, canSend: w.sendable !== false && !w.requested && linked })}>
                        <Eye size={14} aria-hidden="true" />
                      </button>
                      <button className="xbtn" title={w.requested ? 'This bill is being sent' : 'Send this bill now'} aria-label={`Send ${w.label} now`}
                        disabled={w.sendable === false || !!w.requested || !linked}
                        onClick={() => setSendingNow({ voucherId: w.voucherId, label: w.label, name: w.name, needsRecipient: w.needsRecipient, slipPhones: w.slipPhones })}>
                        <Send size={14} aria-hidden="true" />
                      </button>
                      <button className="xbtn" title="Mark as sent" aria-label={`Mark ${w.label} as already sent`}
                        disabled={!!w.requested}
                        onClick={() => setMarkingSent({ voucherId: w.voucherId, label: w.label, name: w.name })}>
                        <Check size={14} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
                {list.bills.length === 0 && <tr><td colSpan={6} className="particulars">Nothing waiting.</td></tr>}
              </tbody>
            </table>
          </div></div>
          </Fragment>
        ))}

        <OlderBills linked={linked} onSee={setSeeing} onSend={setSendingNow} />

        <h2 className="sectiontitle">History</h2>
        {queue && (
          <div className="table-wrap"><div className="scroller">
            <table className="ledger">
              <thead><tr><th className="w-no">Vch</th><th>Party</th><th className="num">Amount</th><th>When</th><th>What happened</th><th className="w-acts" /></tr></thead>
              <tbody>
                {[
                  ...queue.recent.map((bill) => ({ at: bill.at, bill, quote: undefined })),
                  ...quotes.done.map((quote) => ({ at: quote.at!, bill: undefined, quote })),
                ].sort((a, b) => b.at - a.at).slice(0, 60).map(({ bill: r, quote: q }) => q ? (
                  <tr key={q.billId}>
                    <td className="mono entryno" data-label="Vch"><Link className="link plain" to={`/bills/${q.billId}`}>{q.label}</Link></td>
                    <td className="particulars" data-label="Party">{q.name || '—'}</td>
                    <td className="num" data-label="Amount">{rupees(q.amount)}</td>
                    <td className="ref" data-label="When">{when(q.at!)}</td>
                    <td data-label="What happened"><span className="credit">{q.markedSent ? marked(q.reason) : 'Sent'}</span></td>
                    <td className="rowacts">
                      <button className="xbtn" title="See the quotation" aria-label={`See ${q.label}`} onClick={() => quotes.see(q)}>
                        <Eye size={14} aria-hidden="true" />
                      </button>{' '}
                      <button className="btn ghost small" aria-label={`Send ${q.label} again`} disabled={!linked} onClick={() => quotes.send(q)}>
                        <Send size={14} aria-hidden="true" /> Send again
                      </button>
                    </td>
                  </tr>
                ) : r && (
                  <tr key={r.voucherId} className={r.status === 'sent' ? undefined : 'unposted'}>
                    <td className="mono entryno" data-label="Vch">{r.label}</td>
                    <td className="particulars" data-label="Party">{r.name || '—'}</td>
                    <td className="num" data-label="Amount">{rupees(r.amount)}</td>
                    <td className="ref" data-label="When">{when(r.at)}</td>
                    <td data-label="What happened">
                      {r.status === 'sent' ? <span className="credit">{r.markedSent ? marked(r.reason) : 'Sent'}</span> : <span className="warn">{STATUS[r.status]}{r.reason ? `: ${r.reason}` : ''}</span>}
                    </td>
                    <td className="rowacts">
                      <button className="xbtn" title="See the bill" aria-label={`See ${r.label}`} disabled={r.label === 'Deleted bill'}
                        onClick={() => setSeeingSent({ voucherId: r.voucherId, label: r.label, name: r.name, amount: r.amount, needsRecipient: false, slipPhones: [], canSend: false })}>
                        <Eye size={14} aria-hidden="true" />
                      </button>{' '}
                      <button className="btn ghost small" aria-label={`Put ${r.label} back in the queue`} disabled={r.label === 'Deleted bill'}
                        onClick={() => setAgain({ voucherId: r.voucherId, label: r.label, name: r.name })}>
                        <RotateCcw size={14} aria-hidden="true" /> Back to queue
                      </button>
                    </td>
                  </tr>
                ))}
                {queue.recent.length + quotes.done.length === 0 && <tr><td colSpan={6} className="particulars">Nothing sent yet.</td></tr>}
              </tbody>
            </table>
          </div></div>
        )}

        {quotes.dialogs}
        {again && (
          <Confirm
            title={`Put ${again.label} back in the queue?`}
            body={`It returns to To send. ${queue?.on ? `It then goes to ${again.name || 'the customer'}'s WhatsApp on its own.` : 'Sending is off, so it waits there.'}`}
            confirmLabel="Back to queue"
            onClose={() => setAgain(null)}
            onConfirm={async () => {
              const { voucherId } = again
              setAgain(null)
              try { await requeue({ voucherId }) } catch (err) { setError(err instanceof Error ? err.message : String(err)) }
            }}
          />
        )}
        {seeing && (
          <SeeBill
            row={seeing}
            onClose={() => setSeeing(null)}
            onSend={() => {
              const { voucherId, label, name, needsRecipient, slipPhones } = seeing
              setSeeing(null)
              setSendingNow({ voucherId, label, name, needsRecipient, slipPhones })
            }}
          />
        )}
        {seeingSent && <SeeBill row={seeingSent} onClose={() => setSeeingSent(null)} />}
        {sendingNow && (
          <SendNow
            row={sendingNow}
            open={open}
            onClose={() => setSendingNow(null)}
            // A refused number is said in the dialog, which stays open.
            onSend={(phone, newNumber) => requestNow({ voucherId: sendingNow.voucherId, ...(phone ? { phone } : {}), ...(newNumber ? { newNumber } : {}) })}
          />
        )}
        {markingSent && (
          <Confirm
            title={`Mark ${markingSent.label} as sent?`}
            body={`This removes it from the queue. Nothing is sent to ${markingSent.name || 'the customer'}. Pick the reason.`}
            choices={{ label: 'Reason', options: REASONS }}
            confirmLabel="Mark sent"
            onClose={() => setMarkingSent(null)}
            onConfirm={async (_phone, _ticked, reason) => {
              const { voucherId } = markingSent
              setMarkingSent(null)
              try { await markSent({ voucherId, reason: reason as Reason }) } catch (err) { setError(err instanceof Error ? err.message : String(err)) }
            }}
          />
        )}
        {switching && queue && (
          <Confirm
            title={queue.on ? 'Switch off WhatsApp bills?' : 'Switch on WhatsApp bills?'}
            body={queue.on
              ? 'No more bills go until it is switched on again.'
              : 'Each sale saved from now on goes to the customer’s WhatsApp.'}
            confirmLabel={queue.on ? 'Switch off' : 'Switch on'}
            onClose={() => setSwitching(false)}
            onConfirm={async () => {
              setSwitching(false)
              try { await setOn({ on: !queue.on }) } catch (err) { setError(err instanceof Error ? err.message : String(err)) }
            }}
          />
        )}
      </div>
    </div>
  )
}
