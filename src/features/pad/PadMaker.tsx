import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { useMutation, useQuery } from 'convex/react'
import { ChevronLeft, ChevronRight, ImageDown, Plus, Printer, Share2, Trash2 } from 'lucide-react'
import { api } from '../../../convex/_generated/api'
import { Button, Input, Page, PageHeader, Select } from '../../components/ui'
import { toast } from '../../components/Toast'
import { convexEnabled } from '../../lib/convexSync'
import { elementToJpeg, shareJpeg } from '../../lib/shareImage'
import { inPosApp } from '../../lib/posApp'
import PadPaper from './PadPaper'
import { dropFirstSheets, mergeSheets, needsSending, newPadBill, normalisePad, padDate, toShared, type PadBill, type SharedSheet } from './pad'

const STORE_KEY = 'shiv.pad.bills'
/** The sheet last printed or sent from here: at the POS the page then opens on a blank one. */
const DONE_KEY = 'shiv.pad.done'

/**
 * The Advance history as this device has it, oldest first: the shared one
 * (Convex, every device) with what was typed here and not yet sent. Kept on the
 * device too, so the page opens at once and works with no internet.
 *
 * curId is the sheet on screen. deleting holds sheets deleted here that the
 * shared history has not yet been told about. v 2 dropped the five ready-made
 * sheets the page first came with; v 3 is the shared history.
 */
type Book = { v: 3; curId: string; bills: PadBill[]; deleting: string[] }

/** The sheet on screen still there, or the newest one. */
function settle(book: Omit<Book, 'curId'> & { curId?: string }): Book {
  const bills = book.bills.length ? book.bills : [newPadBill()]
  const curId = bills.some((bill) => bill.id === book.curId) ? book.curId! : bills[bills.length - 1].id
  return { ...book, v: 3, bills, curId }
}

function readBook(): Book {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null') as
      | (Partial<Book> & { v?: number; cur?: number; bills?: unknown[] })
      | null
    if (saved && Array.isArray(saved.bills)) {
      let bills = saved.bills.map((bill) => normalisePad(bill as Partial<PadBill>))
      // Once: the ready-made sheets go, the counter's own stay.
      if ((saved.v ?? 1) < 2) bills = dropFirstSheets(bills)
      const curId = saved.curId ?? bills[Math.min(saved.cur ?? bills.length - 1, bills.length - 1)]?.id
      return settle({ v: 3, bills, curId, deleting: Array.isArray(saved.deleting) ? saved.deleting : [] })
    }
  } catch {
    // A list that will not read starts again with one blank sheet.
  }
  return settle({ v: 3, bills: [], deleting: [] })
}

/** How often a sheet that could not be sent (no internet) is tried again. */
const RETRY_MS = 20_000

/**
 * Keeps this device's list and the shared history the same: takes in what the
 * other devices saved, and sends up what was typed or deleted here. Only where
 * there is a Convex address (the page itself works without one).
 */
function PadSync({ book, setBook }: { book: Book; setBook: Dispatch<SetStateAction<Book>> }) {
  const shared = useQuery(api.padBills.list, {}) as SharedSheet[] | undefined
  const save = useMutation(api.padBills.save)
  const remove = useMutation(api.padBills.remove)
  const [tick, setTick] = useState(0)

  // In: the shared history, with this device's unsent work kept.
  useEffect(() => {
    if (!shared) return
    setBook((current) => {
      const bills = mergeSheets(current.bills, shared, new Set(current.deleting))
      if (JSON.stringify(bills) === JSON.stringify(current.bills)) return current
      return settle({ ...current, bills })
    })
  }, [shared, setBook])

  // Out: a moment after typing stops, every changed sheet and every deletion.
  const pending = book.bills.filter(needsSending)
  const deleting = book.deleting
  const waiting = pending.length + deleting.length
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(async () => {
      for (const bill of pending) {
        try {
          await save(toShared(bill))
          setBook((current) => ({
            ...current,
            bills: current.bills.map((item) =>
              item.id === bill.id && item.updatedAt === bill.updatedAt ? { ...item, syncedAt: bill.updatedAt } : item),
          }))
        } catch {
          // No internet: kept here and tried again.
        }
      }
      for (const sheetId of deleting) {
        try {
          await remove({ sheetId })
          setBook((current) => ({ ...current, deleting: current.deleting.filter((id) => id !== sheetId) }))
        } catch {
          // Tried again.
        }
      }
    }, 800)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, tick])

  useEffect(() => {
    if (!waiting) return
    const every = setInterval(() => setTick((n) => n + 1), RETRY_MS)
    return () => clearInterval(every)
  }, [waiting])

  return null
}

const label = (bill: PadBill, index: number) =>
  `${index + 1}. ${padDate(bill.date)}  ${bill.customer.trim() || 'New sheet'}${bill.advance.trim() ? `  Rs ${bill.advance.trim()}` : ''}`

/** A width that prints as A4 (210mm at 96 per inch), a hair under so no page spills. */
const PRINT_WIDTH = 793

/** Print gives two of the sheet: one for the customer, one for the shop (owner, 12 Dec 2026). */
const COPIES = 2

/**
 * The letterhead pad, typed: an order and the advance taken for it, on the
 * shop's own heading, ready to print or send as a picture. For the customer,
 * not the books, like the Slip.
 */
export function PadMaker() {
  const [book, setBook] = useState<Book>(() => {
    const kept = readBook()
    let done: string | null = null
    try { done = localStorage.getItem(DONE_KEY) } catch { /* private window */ }
    if (!inPosApp || !done || done !== kept.curId) return kept
    // The last customer's sheet is in the history; this one is the next customer's.
    const sheet = newPadBill()
    return { ...kept, curId: sheet.id, bills: [...kept.bills, sheet] }
  })
  const finished = () => { try { localStorage.setItem(DONE_KEY, bill.id) } catch { /* private window */ } }
  const [printing, setPrinting] = useState<PadBill[] | null>(null)
  const [busy, setBusy] = useState(false)
  const cur = Math.max(0, book.bills.findIndex((item) => item.id === book.curId))
  const bill = book.bills[cur]

  // A blank sheet at the POS opens on the customer's name, the keys up.
  useEffect(() => {
    if (!inPosApp || bill.customer.trim() || bill.lines.trim()) return
    const timer = setTimeout(() => document.querySelector<HTMLInputElement>('[data-pad-customer]')?.focus(), 80)
    return () => clearTimeout(timer)
    // Only as a sheet is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bill.id])

  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(book))
    } catch {
      // Private window or full storage: the sheet on screen still works.
    }
  }, [book])

  const set = (field: keyof PadBill, value: string) =>
    setBook((current) => ({
      ...current,
      bills: current.bills.map((item) =>
        item.id === current.curId ? { ...item, [field]: value, updatedAt: Date.now() } : item),
    }))

  const go = (index: number) =>
    setBook((current) => {
      const to = current.bills[Math.min(Math.max(0, index), current.bills.length - 1)]
      return to ? { ...current, curId: to.id } : current
    })

  const addSheet = () =>
    setBook((current) => {
      const sheet = newPadBill()
      return { ...current, curId: sheet.id, bills: [...current.bills, sheet] }
    })

  const removeSheet = () => {
    if (!window.confirm(`Delete the sheet for ${bill.customer.trim() || 'this customer'}? It goes from every device. This cannot be undone.`)) return
    setBook((current) => {
      const gone = current.bills.find((item) => item.id === current.curId)
      const bills = current.bills.filter((item) => item.id !== current.curId)
      const before = Math.max(0, current.bills.findIndex((item) => item.id === current.curId) - 1)
      // A sheet the shared history has is deleted there too, on every device.
      const deleting = gone && gone.syncedAt > 0 ? [...current.deleting, gone.id] : current.deleting
      return settle({ ...current, bills, deleting, curId: bills[Math.min(before, bills.length - 1)]?.id })
    })
  }

  const print = (sheets: PadBill[]) => {
    flushSync(() => setPrinting(sheets))
    document.body.classList.add('printing-pad')
    const done = () => {
      document.body.classList.remove('printing-pad')
      setPrinting(null)
      finished()
    }
    window.addEventListener('afterprint', done, { once: true })
    // The letterhead must be loaded before the page is laid out for the printer.
    const pictures = [...document.querySelectorAll<HTMLImageElement>('.pad-print img')]
    void Promise.all(pictures.map((img) => img.decode().catch(() => undefined))).then(() => window.print())
  }

  const saveImage = async () => {
    setBusy(true)
    try {
      const blob = await elementToJpeg(<div><PadPaper bill={bill} /></div>, { scale: 2, quality: 0.93 })
      const name = (bill.customer.trim() || 'sheet').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '')
      const how = await shareJpeg(blob, `pad-${padDate(bill.date).replace(/\//g, '-')}-${name}.jpg`)
      finished()
      if (how === 'saved') toast('Sheet saved as a picture')
    } catch {
      toast('Could not make the picture', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Pad Bill"
        subtitle="The shop's letterhead pad, typed. Not entered in the books."
        actions={
          // On a phone these are the buttons at the foot instead (below).
          <div className="hidden flex-wrap items-center gap-2 md:flex">
            <Button variant="outline" onClick={addSheet}><Plus />New sheet</Button>
            <Button variant="outline" onClick={() => print(Array(COPIES).fill(bill))}><Printer />Print</Button>
            <Button onClick={saveImage} disabled={busy}><ImageDown />{busy ? 'Making...' : 'Save image'}</Button>
          </div>
        }
      />
      {convexEnabled() && <PadSync book={book} setBook={setBook} />}
      <Page>
        <div className="flex flex-wrap items-start gap-6">
          <div className="w-full min-w-0 flex-1 basis-full space-y-3 md:w-auto md:basis-0 md:min-w-[420px] md:max-w-[560px]">
            <div className="flex items-end gap-2">
              <Button variant="outline" aria-label="Previous sheet" onClick={() => go(cur - 1)} disabled={cur === 0}><ChevronLeft /></Button>
              <div className="min-w-0 flex-1">
                {/* Advance history: every sheet made on any device, the newest at the top. */}
                <Select label={`Advance history (${book.bills.length})`} value={cur} onChange={(e) => go(Number(e.target.value))}>
                  {book.bills.map((item, index) => <option key={item.id} value={index}>{label(item, index)}</option>).reverse()}
                </Select>
              </div>
              <Button variant="outline" aria-label="Next sheet" onClick={() => go(cur + 1)} disabled={cur === book.bills.length - 1}><ChevronRight /></Button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input label="Date" type="date" value={bill.date} onChange={(e) => set('date', e.target.value)} />
              <Input label="Ref. No." data-case="raw" value={bill.refNo} onChange={(e) => set('refNo', e.target.value)} />
            </div>
            <Input label="M/s. (customer)" data-pad-customer="" value={bill.customer} onChange={(e) => set('customer', e.target.value)} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Place" value={bill.place} onChange={(e) => set('place', e.target.value)} />
              <Input label="Mob." inputMode="tel" value={bill.phone} onChange={(e) => set('phone', e.target.value)} />
            </div>
            <Input label="Line under the mobile (optional)" data-case="raw" value={bill.extra} onChange={(e) => set('extra', e.target.value)} />

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted">Order, one line each (numbered on the sheet)</span>
              <textarea
                rows={4}
                data-case="raw"
                value={bill.lines}
                onChange={(e) => set('lines', e.target.value)}
                className="w-full rounded-lg border border-stone-300 bg-stone-50 px-3 py-2 text-sm outline-none focus:border-shiv-green focus:ring-2 focus:ring-shiv-green/20"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <Input label="Advance" inputMode="decimal" value={bill.advance} onChange={(e) => set('advance', e.target.value)} />
            </div>
            <p className="text-xs font-medium text-muted">The PAID stamp, its date, cash or online, and any note are put on by hand after printing; the sheet leaves room for them.</p>

            <div className="pt-2">
              <Button variant="danger" onClick={removeSheet}><Trash2 />Delete this sheet</Button>
            </div>
          </div>

          <div className="pad-preview shrink-0 md:sticky md:top-4">
            <PadPaper bill={bill} />
          </div>
        </div>

        {/* A phone's buttons, at the foot where the thumb is, as on the Card screen. */}
        <div className="no-print sticky -bottom-3 z-10 -mx-3 -mb-3 mt-3 grid grid-cols-[1fr_1fr_1.4fr] gap-2 border-t border-stone-200/90 bg-stone-100/95 px-3 py-2 backdrop-blur md:hidden">
          <Button variant="outline" onClick={addSheet} className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-sm font-semibold"><Plus size={18} />New</Button>
          <Button variant="outline" onClick={saveImage} disabled={busy} className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-sm font-semibold"><Share2 size={18} />{busy ? 'Making' : 'Share'}</Button>
          <Button onClick={() => print(Array(COPIES).fill(bill))} className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-sm font-semibold"><Printer size={18} />Print</Button>
        </div>
      </Page>

      {printing && createPortal(
        <div className="pad-print">
          {printing.map((sheet, index) => <PadPaper key={`${sheet.id}-${index}`} bill={sheet} width={PRINT_WIDTH} />)}
        </div>,
        document.body,
      )}
    </>
  )
}
