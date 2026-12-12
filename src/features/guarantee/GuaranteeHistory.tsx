import { useCallback, useEffect, useState } from 'react'
import { useAction, useConvex, useQuery } from 'convex/react'
import { CloudDownload, Copy, ExternalLink, Eye, MessageCircle, Pencil, Printer, ScanLine, Trash2, X } from 'lucide-react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useStore } from '../../lib/store'
import { Button, Card, Input, Page, PageHeader } from '../../components/ui'
import { PrintPreview } from '../print/PrintPreview'
import { GuaranteeCard, GuaranteeCardFace } from '../print/GuaranteeCard'
import { api } from '../../../convex/_generated/api'
import type { GuaranteeDocument } from '../../lib/types'
import { formatSize } from '../../lib/pricing'
import { guaranteeOnlineUrl } from '../../lib/printServer'
import { toast } from '../../components/Toast'
import Confirm from '../ledger/components/Confirm'
import { useLive } from '../ledger/lib/cache'
import { copyState } from '../../lib/guaranteeCopy'

const shortDate = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/**
 * How often a card's QR has been scanned, and when last (convex/guaranteeScans.ts).
 * Every row reads the same live query; Convex holds one subscription for them all.
 */
function ScanCount({ id }: { id: string }) {
  const all = useLive(api.guaranteeScans.summary, {}, 'guarantee:scans')
  const s = all?.[id]
  if (!s) return <span className="text-muted">—</span>
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap" title={`Scanned ${s.count} time${s.count === 1 ? '' : 's'}, last ${new Date(s.last).toLocaleString('en-GB')}`}>
      <ScanLine size={14} className="text-muted" />
      <span className="font-semibold">{s.count}</span>
      <span className="text-xs text-muted">· {shortDate(s.last)}</span>
    </span>
  )
}

/** Each scan of one card: when, where, on what. */
function ScanList({ id }: { id: string }) {
  const scans = useQuery(api.guaranteeScans.forCard, { localId: id })
  return (
    <>
      <h3 className="mb-1 mt-4 text-xs font-bold uppercase tracking-wide text-muted">Scans{scans?.length ? ` (${scans.length})` : ''}</h3>
      {scans === undefined ? (
        <div className="text-xs text-muted">Loading</div>
      ) : !scans.length ? (
        <div className="text-xs text-muted">Not scanned yet.</div>
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {scans.map((x) => (
              <tr key={x._id} className="border-t border-line first:border-t-0 dark:border-white/10">
                <td className="py-1 pr-2 whitespace-nowrap">{new Date(x.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                <td className="py-1 pr-2">{[x.city, x.region].filter(Boolean).join(', ') || '—'}</td>
                <td className="py-1 text-right capitalize text-muted">{x.device === 'iphone' ? 'iPhone' : x.device}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

/**
 * Show = look at a saved card, nothing to change. The card face as it prints
 * on the PVC card, every detail on it, and the online page its QR opens.
 */
function ShowGuaranteeModal({ doc, onClose }: { doc: GuaranteeDocument; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const c = doc.customer ?? { name: '', mobile: '', uid: '', address: '' }
  const items = doc.items ?? []
  const total = items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0)
  const onlineUrl = guaranteeOnlineUrl(doc.number, doc.token)
  const detail = (label: string, value?: string | null) => (
    <div className="flex gap-3 border-t border-line py-1.5 first:border-t-0 dark:border-white/10">
      <span className="w-20 shrink-0 text-xs font-semibold uppercase tracking-wide text-muted">{label}</span>
      <span className="min-w-0 break-words font-medium">{value || '—'}</span>
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="max-h-full w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-stone-900" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-stone-800 dark:text-stone-100">
            Guarantee Card <span className="ml-1 rounded bg-stone-100 px-2 py-0.5 font-mono text-sm dark:bg-white/10">{doc.number}</span>
          </h2>
          <button onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-muted transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-white/10 dark:hover:text-stone-100">
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-col gap-5 md:flex-row">
          {/* The card as it prints (the shop design is pre-printed on the PVC). */}
          <div className="shrink-0 self-center md:self-start">
            <div className="print-doc relative h-[86mm] w-[54mm] overflow-hidden rounded-md border border-stone-300 bg-white font-print text-black shadow-sm">
              <GuaranteeCardFace document={doc} />
            </div>
          </div>

          <div className="min-w-0 flex-1 text-sm">
            {detail('Name', c.name)}
            {detail('Mobile', c.mobile)}
            {detail('Aadhaar', c.uid)}
            {detail('Address', c.address)}
            {detail('Date', new Date(doc.date).toLocaleDateString('en-GB'))}

            <h3 className="mb-1 mt-4 text-xs font-bold uppercase tracking-wide text-muted">Items</h3>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr><th className="py-1">Brand</th><th className="py-1">Size</th><th className="py-1 text-right">Qty</th><th className="py-1 text-right">Gty</th><th className="py-1 text-right">Amount</th></tr>
              </thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={i} className="border-t border-line dark:border-white/10">
                    <td className="py-1.5 pr-2 font-medium">
                      {it.brandName || '—'}
                      {it.thickness ? <div className="text-xs text-muted">{it.thickness}</div> : null}
                    </td>
                    <td className="py-1.5 pr-2">{it.sizeLabel?.trim() || formatSize(it.height ?? doc.height, it.width ?? doc.width) || '—'}</td>
                    <td className="py-1.5 text-right">{it.qty ?? doc.qty ?? ''}</td>
                    <td className="py-1.5 text-right">{it.guaranteeYears ? `${it.guaranteeYears} yr` : '—'}</td>
                    <td className="py-1.5 text-right">{Number(it.amount) ? `₹${Math.round(Number(it.amount))}` : ''}</td>
                  </tr>
                ))}
                {!items.length && <tr><td colSpan={5} className="py-3 text-center text-muted">No items on this card.</td></tr>}
              </tbody>
              {total > 0 && (
                <tfoot><tr className="border-t-2 border-stone-800 font-bold dark:border-stone-300"><td colSpan={4} className="py-1.5">Total</td><td className="py-1.5 text-right">₹{Math.round(total)}</td></tr></tfoot>
              )}
            </table>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button variant="outline" className="flex items-center gap-1.5" onClick={() => window.open(onlineUrl, '_blank', 'noopener')}>
                <ExternalLink size={15} /> Open online
              </Button>
              {!doc.token && <span className="text-xs text-danger">No QR secret saved — this card won't open online.</span>}
            </div>
            {Boolean(import.meta.env.VITE_CONVEX_URL) && <ScanList id={doc.id} />}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Brands on a card, condensed for the table. */
function itemSummary(doc: GuaranteeDocument): string {
  const named = (doc.items ?? []).filter((i) => i.brandName)
  if (!named.length) return '—'
  if (named.length <= 2) return named.map((i) => i.brandName).join(', ')
  return `${named.length} items`
}

/**
 * Split out so the Convex hook only mounts when a deployment is configured —
 * the Electron/offline build renders the router without <ConvexProvider>.
 */
function SendWhatsAppButton({ doc }: { doc: GuaranteeDocument }) {
  const send = useAction(api.whatsapp.sendGuaranteeCard)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)

  const mobile = doc.customer?.mobile?.trim()

  async function onSend() {
    setAsking(false)
    setBusy(true)
    try {
      const res = await send({ number: doc.number })
      if (res.ok) toast(`Sent to ${mobile}`)
      else toast(`Failed: ${res.error}`, 'error')
    } catch (err) {
      toast(`Failed: ${err instanceof Error ? err.message : String(err)}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button
        variant="ghost"
        className="px-2 py-1 text-good"
        title="Send guarantee card message on WhatsApp"
        disabled={busy}
        onClick={() => (mobile ? setAsking(true) : toast('This customer has no mobile number saved.', 'error'))}
      >
        <MessageCircle size={16} />
      </Button>
      {asking && (
        <Confirm
          title={`Send ${doc.number} to ${mobile}?`}
          confirmLabel="Send"
          onConfirm={onSend}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  )
}

type CloudGuaranteeRow = { localId: string; number: string; token?: string; updatedAt?: number; document: GuaranteeDocument }

/**
 * One common history on every device (owner, 29 Nov 2026): each time History
 * opens it fetches every card from the cloud, the ones made at other counters
 * and on phones included, and merges them into this device's list. Cards are
 * uploaded as they are made; this is the way back down. No shop code is asked:
 * the device is already trusted (it was given the shop PIN once), and that is
 * what lets the query answer. Split out so the Convex hook only mounts when a
 * deployment is set.
 */
function CloudGuaranteeSync() {
  const convex = useConvex()
  const merge = useStore((s) => s.mergeGuaranteesFromCloud)
  const [status, setStatus] = useState('')

  const pull = useCallback(async () => {
    try {
      const rows = (await convex.query(api.documents.recentGuarantees, {})) as CloudGuaranteeRow[]
      const docs = rows
        .filter((r) => r?.document && r.number)
        .map((r) => ({ ...r.document, id: r.localId, number: r.number, token: r.token ?? r.document.token, updatedAt: r.updatedAt ?? r.document.updatedAt }))
      merge(docs)
      setStatus('')
    } catch {
      setStatus('Could not reach the cloud. Showing the cards on this device.')
    }
  }, [convex, merge])

  useEffect(() => {
    void pull()
  }, [pull])

  return status ? (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted">{status}</span>
      <Button variant="outline" className="flex items-center gap-1.5" onClick={() => void pull()}>
        <CloudDownload size={15} /> Try again
      </Button>
    </div>
  ) : null
}

export function GuaranteeHistory() {
  const { guarantees, deleteGuarantee } = useStore()
  const [deleting, setDeleting] = useState<{ id: string; number: string } | null>(null)
  const [showing, setShowing] = useState<GuaranteeDocument | null>(null)
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const setQ = (value: string) => {
    setParams(value ? { q: value } : {}, { replace: true })
  }
  const preview = guarantees.find((x) => x.id === id) ?? null

  const convexReady = Boolean(import.meta.env.VITE_CONVEX_URL)

  const needle = q.toLowerCase()
  // Newest day first, and within a day the highest number. By number alone,
  // Sanjay Kumar's GC-2026-95246 (a real card of 4 Oct that got a runaway
  // number) sat above every card made since.
  const day = (x: GuaranteeDocument) => String(x.date ?? '').slice(0, 10)
  const filtered = guarantees
    .filter(
      (x) =>
        x.number.toLowerCase().includes(needle) ||
        (x.customer?.name ?? '').toLowerCase().includes(needle) ||
        (x.customer?.mobile ?? '').includes(q),
    )
    .sort((a, b) => day(b).localeCompare(day(a)) || b.number.localeCompare(a.number))

  /** A card's buttons; `big` gives each a thumb-sized target on a phone. */
  const actionsFor = (x: GuaranteeDocument, big: boolean) => (
    <>
      <Button
        variant="ghost"
        className={big ? 'h-11 min-w-11 flex-1 justify-center' : 'px-2 py-1'}
        title="Show card"
        onClick={() => setShowing(x)}
      >
        <Eye size={16} />
      </Button>
      <Button
        variant="ghost"
        className={big ? 'h-11 min-w-11 flex-1 justify-center' : 'px-2 py-1'}
        title="Edit card (keeps its number and QR)"
        onClick={() => navigate('/guarantee/card', { state: { editGuarantee: x } })}
      >
        <Pencil size={16} />
      </Button>
      <Button
        variant="ghost"
        className={big ? 'h-11 min-w-11 flex-1 justify-center' : 'px-2 py-1'}
        title="Copy as a new card (gets a new number when saved)"
        aria-label={`Copy ${x.number} as a new card`}
        onClick={() => navigate('/guarantee/card', { state: copyState(x) })}
      >
        <Copy size={16} />
      </Button>
      {convexReady && <SendWhatsAppButton doc={x} />}
      <Button
        variant="ghost"
        className={big ? 'h-11 min-w-11 flex-1 justify-center' : 'px-2 py-1'}
        title="Print guarantee card"
        onClick={() => navigate(`/guarantee/history/${x.id}`)}
      >
        <Printer size={16} />
      </Button>
      <Button
        variant="ghost"
        className={`${big ? 'h-11 min-w-11 flex-1 justify-center' : 'px-2 py-1'} text-danger`}
        title="Delete"
        onClick={() => setDeleting({ id: x.id, number: x.number })}
      >
        <Trash2 size={16} />
      </Button>
    </>
  )

  return (
    <div>
      {deleting && (
        <Confirm
          title={`Delete ${deleting.number}?`}
          body="Remove this card from this device's Guarantee History? The cloud copy and printed card will remain available."
          confirmLabel="Delete"
          danger
          onConfirm={() => deleteGuarantee(deleting.id)}
          onClose={() => setDeleting(null)}
        />
      )}
      <PageHeader title="Guarantee History" subtitle={`${guarantees.length} cards`} />
      <Page>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="w-full max-w-sm">
            <Input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {convexReady && <CloudGuaranteeSync />}
        </div>
        {/* A phone gets each card as a block, with buttons big enough for a
            thumb; the table, with its five columns, is for wider screens. */}
        <div className="space-y-2 md:hidden">
          {filtered.map((x) => (
            <Card key={x.id} className="p-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">{x.number}</span>
                <span className="text-xs text-muted">{new Date(x.date).toLocaleDateString('en-GB')}</span>
              </div>
              <div className="mt-1 text-sm">
                {x.customer?.name || '—'}
                {x.customer?.mobile && <span className="text-muted"> · {x.customer.mobile}</span>}
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-muted">
                <span>{itemSummary(x)}</span>
                {convexReady && <ScanCount id={x.id} />}
              </div>
              <div className="mt-2 flex flex-wrap gap-1 border-t border-line pt-2 dark:border-white/10">{actionsFor(x, true)}</div>
            </Card>
          ))}
          {!filtered.length && <Card className="p-6 text-center text-sm text-muted">No guarantee cards yet.</Card>}
        </div>

        <Card className="hidden overflow-x-auto md:block">
          <table className="min-w-[760px] w-full text-sm">
            <thead className="bg-card2 text-left text-xs uppercase text-muted dark:bg-white/5 dark:text-muted">
              <tr>
                <th className="px-4 py-2">Number</th>
                <th className="px-4 py-2">Date</th>
                <th className="px-4 py-2">Customer</th>
                <th className="px-4 py-2">Products</th>
                {convexReady && <th className="px-4 py-2">Scans</th>}
                <th className="px-4 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((x) => (
                <tr key={x.id} className="border-t border-line dark:border-white/10">
                  <td className="px-4 py-2 font-medium">{x.number}</td>
                  <td className="px-4 py-2">{new Date(x.date).toLocaleDateString('en-GB')}</td>
                  <td className="px-4 py-2">
                    {x.customer?.name || '—'}
                    <div className="text-xs text-muted">{x.customer?.mobile}</div>
                  </td>
                  <td className="px-4 py-2">{itemSummary(x)}</td>
                  {convexReady && <td className="px-4 py-2"><ScanCount id={x.id} /></td>}
                  <td className="px-4 py-2">
                    <div className="flex justify-end gap-1">{actionsFor(x, false)}</div>
                  </td>
                </tr>
              ))}
              {!filtered.length && (
                <tr>
                  <td colSpan={convexReady ? 6 : 5} className="px-4 py-8 text-center text-muted">
                    No guarantee cards yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      </Page>

      {showing && <ShowGuaranteeModal doc={showing} onClose={() => setShowing(null)} />}

      {preview && (
        <PrintPreview
          title="Guarantee Card"
          onClose={() => navigate(q ? `/guarantee/history?q=${encodeURIComponent(q)}` : '/guarantee/history')}
          serverPrint={{ kind: 'guarantee', document: preview, layout: 'a4' }}
        >
          <GuaranteeCard document={preview} layout="a4" />
        </PrintPreview>
      )}
    </div>
  )
}
