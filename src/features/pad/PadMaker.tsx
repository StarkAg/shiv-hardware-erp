import { useEffect, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { ChevronLeft, ChevronRight, ClipboardPaste, ImageDown, Plus, Printer, Share2, Trash2 } from 'lucide-react'
import { Button, Input, Page, PageHeader, Select } from '../../components/ui'
import { toast } from '../../components/Toast'
import { elementToJpeg, shareJpeg } from '../../lib/shareImage'
import PadPaper from './PadPaper'
import { dropFirstSheets, newPadBill, normalisePad, padDate, parsePadData, type PadBill } from './pad'

const STORE_KEY = 'shiv.pad.bills'

/**
 * Every sheet made on this device, oldest first: the history. v 2 is a list
 * that no longer has the five ready-made sheets the page first came with.
 */
type Book = { v?: number; cur: number; bills: PadBill[] }

function readBook(): Book {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null') as Book | null
    if (saved && Array.isArray(saved.bills)) {
      let bills = saved.bills.map((bill) => normalisePad(bill))
      let cur = saved.cur || 0
      if ((saved.v ?? 1) < 2) {
        // Once: the ready-made sheets go, the counter's own stay.
        const kept = dropFirstSheets(bills)
        if (kept.length !== bills.length) cur = kept.length - 1
        bills = kept
      }
      if (bills.length) return { v: 2, cur: Math.min(Math.max(0, cur), bills.length - 1), bills }
    }
  } catch {
    // A list that will not read starts again with one blank sheet.
  }
  return { v: 2, cur: 0, bills: [newPadBill()] }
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
  const [book, setBook] = useState<Book>(readBook)
  const [printing, setPrinting] = useState<PadBill[] | null>(null)
  const [busy, setBusy] = useState(false)
  const bill = book.bills[book.cur]

  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ ...book, v: 2 }))
    } catch {
      // Private window or full storage: the sheet on screen still works.
    }
  }, [book])

  const set = (field: keyof PadBill, value: string) =>
    setBook((current) => ({
      ...current,
      bills: current.bills.map((item, index) => {
        if (index !== current.cur) return item
        return { ...item, [field]: value }
      }),
    }))

  const go = (index: number) =>
    setBook((current) => ({ ...current, cur: Math.min(Math.max(0, index), current.bills.length - 1) }))

  const addSheet = () => setBook((current) => ({ cur: current.bills.length, bills: [...current.bills, newPadBill()] }))

  const removeSheet = () => {
    if (!window.confirm(`Delete the sheet for ${bill.customer.trim() || 'this customer'}? This cannot be undone.`)) return
    setBook((current) => {
      const bills = current.bills.filter((_, index) => index !== current.cur)
      return bills.length ? { cur: Math.min(current.cur, bills.length - 1), bills } : { cur: 0, bills: [newPadBill()] }
    })
  }

  const pasteSheets = () => {
    const text = window.prompt('Paste the bill data Claude gave you:')
    if (!text?.trim()) return
    try {
      const added = parsePadData(text)
      if (!added.length) throw new Error('empty')
      setBook((current) => ({ cur: current.bills.length, bills: [...current.bills, ...added] }))
      toast(`${added.length} sheet${added.length === 1 ? '' : 's'} added`)
    } catch {
      toast('That is not bill data. Copy the whole block.', 'error')
    }
  }

  const print = (sheets: PadBill[]) => {
    flushSync(() => setPrinting(sheets))
    document.body.classList.add('printing-pad')
    const done = () => {
      document.body.classList.remove('printing-pad')
      setPrinting(null)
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
            <Button variant="outline" onClick={pasteSheets}><ClipboardPaste />Paste</Button>
            <Button variant="outline" onClick={() => print(Array(COPIES).fill(bill))}><Printer />Print</Button>
            <Button variant="outline" onClick={() => print(book.bills)}><Printer />Print all ({book.bills.length})</Button>
            <Button onClick={saveImage} disabled={busy}><ImageDown />{busy ? 'Making...' : 'Save image'}</Button>
          </div>
        }
      />
      <Page>
        <div className="flex flex-wrap items-start gap-6">
          <div className="w-full min-w-0 flex-1 space-y-3 md:w-auto md:min-w-[420px] md:max-w-[560px]">
            <div className="flex items-end gap-2">
              <Button variant="outline" aria-label="Previous sheet" onClick={() => go(book.cur - 1)} disabled={book.cur === 0}><ChevronLeft /></Button>
              <div className="min-w-0 flex-1">
                {/* The history: every sheet made here, the newest at the top. */}
                <Select label={`History (${book.bills.length})`} value={book.cur} onChange={(e) => go(Number(e.target.value))}>
                  {book.bills.map((item, index) => <option key={item.id} value={index}>{label(item, index)}</option>).reverse()}
                </Select>
              </div>
              <Button variant="outline" aria-label="Next sheet" onClick={() => go(book.cur + 1)} disabled={book.cur === book.bills.length - 1}><ChevronRight /></Button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input label="Date" type="date" value={bill.date} onChange={(e) => set('date', e.target.value)} />
              <Input label="Ref. No." data-case="raw" value={bill.refNo} onChange={(e) => set('refNo', e.target.value)} />
            </div>
            <Input label="M/s. (customer)" value={bill.customer} onChange={(e) => set('customer', e.target.value)} />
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
        <div className="no-print sticky -bottom-3 z-10 -mx-3 -mb-3 mt-3 grid grid-cols-[1fr_1fr_1fr_1.3fr] gap-2 border-t border-stone-200/90 bg-stone-100/95 px-3 py-2 backdrop-blur md:hidden">
          <Button variant="outline" onClick={addSheet} className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-sm font-semibold"><Plus size={18} />New</Button>
          <Button variant="outline" onClick={saveImage} disabled={busy} className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-sm font-semibold"><Share2 size={18} />{busy ? 'Making' : 'Share'}</Button>
          <Button variant="outline" onClick={() => print(book.bills)} className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-sm font-semibold"><Printer size={18} />All ({book.bills.length})</Button>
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
