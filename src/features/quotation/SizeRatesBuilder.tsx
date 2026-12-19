import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { useParams } from 'react-router-dom'
import { Columns3, Loader2, Plus, Printer, Save, Share2, Trash2 } from 'lucide-react'
import { workingDate } from '../../lib/businessDate'
import { useStore } from '../../lib/store'
import { CATEGORY_LABELS, type Dimension, type ProductCategory, type Quotation, type SizeRates } from '../../lib/types'
import { autoCost, buildCompare, buildSizeRates, compareRowPricing, findInPriceList, lastRatesFor, MAX_COMPARE, maxSizes, priceList, rowPricing, sizesTotal, thicknessChoices, thicknessOf, type SizePricing, type SizeUnit } from '../../lib/sizeRates'
import { Button, Toggle } from '../../components/ui'
import { toast } from '../../components/Toast'
import { printViaShop } from '../../lib/printViaShop'
import { elementToJpeg, shareJpeg } from '../../lib/shareImage'
import { sendWhatsAppDocument } from '../../lib/printServer'
import { canLocalPrint, useLocalPrint } from '../../lib/useLocalPrint'
import { quotationPrinter } from '../../lib/quotePrinter'
import { QuotationPrint } from '../print/QuotationPrint'
import { ComboBox, CustomerAccounts, type CustomerAccount } from '../guarantee/GuaranteeBuilder'
import { CopiesBox } from './CopiesBox'
import { NextCustomerKeys } from './NextCustomerKeys'
import { QuotePreviewKey } from './QuotePreview'
import { inPosApp } from '../../lib/posApp'
import { DimInput } from './DimInput'

/**
 * The Size Rates quotation: a brand picked or typed at the top, then as many
 * sizes as it needs. A brand from the price list brings its rate and its size
 * boxes, feet for a board and inches and soot for a door, and each cost works
 * itself out; a cost left to work itself out is blank in `rows` and shows as the
 * box's placeholder, so typing over one takes no clearing. The other quotations
 * price one size, so this has its own screen; saving, WhatsApp and print are the
 * same as Bed Inner Ply's.
 */
const uid = () => Math.random().toString(36).slice(2, 10)
const blankDim = (): Dimension => ({ inches: 0, soot: 0 })
/** `category`: the row's own thickness (product) when it differs from the brand's. */
const blankRow = (): { id: string; height: Dimension; width: Dimension; cost: string; category?: ProductCategory } =>
  ({ id: uid(), height: blankDim(), width: blankDim(), cost: '' })
const isBlank = (r: ReturnType<typeof blankRow>) => !r.height.inches && !r.height.soot && !r.width.inches && !r.width.soot && !r.cost.trim()
const box = 'h-10 w-full min-w-0 rounded-lg border border-stone-300 bg-white px-2 text-base outline-none focus:border-shiv-green focus:ring-2 focus:ring-shiv-green/20 dark:border-white/15 dark:bg-stone-950 dark:text-stone-100'
const card = 'rounded-xl border border-stone-200/90 bg-stone-50 p-3 text-stone-800 shadow-sm shadow-stone-900/5 dark:border-white/10 dark:bg-stone-900/90 dark:text-stone-100 md:p-4'
const field = 'w-full rounded-lg border border-stone-300 bg-stone-50 px-3 py-2 text-sm outline-none transition focus:border-shiv-green focus:ring-2 focus:ring-shiv-green/20 dark:border-white/15 dark:bg-stone-950 dark:text-stone-100'

/** Saved rows back on screen: a cost that matches the sum goes on working itself out. */
function rowsFrom(saved: SizeRates) {
  const pricing: SizePricing = { rate: saved.rate ?? 0, unit: saved.unit ?? 'ft', category: saved.category }
  return saved.rows.map((r) => {
    const height = r.height ?? blankDim()
    const width = r.width ?? blankDim()
    const own = rowPricing(r, pricing)
    return { id: uid(), height, width, cost: autoCost(height, width, own) === r.cost ? '' : String(r.cost), category: r.category }
  })
}

export function SizeRatesBuilder({ Preview, onNew }: { Preview: ComponentType<{ quote: Quotation }>; onNew: () => void }) {
  const { id } = useParams()
  const { quotations, sets, nextQuoteNumber, saveQuotation, upsertCustomer } = useStore()
  const existing = quotations.find((q) => q.id === id)
  const [quoteNumber] = useState(() => existing?.number ?? nextQuoteNumber())
  const [quoteId] = useState(() => existing?.id ?? uid())
  const [accounts, setAccounts] = useState<CustomerAccount[]>([])
  const [customer, setCustomer] = useState(existing?.customer ?? { id: uid(), name: '', mobile: '', altMobile: '', uid: '', address: '' })
  const [withCustomer, setWithCustomer] = useState(!!existing?.customer?.name)
  const [brand, setBrand] = useState(existing?.sizeRates?.brand ?? '')
  const [rate, setRate] = useState(existing?.sizeRates?.rate ? String(existing.sizeRates.rate) : '')
  const [unit, setUnit] = useState<SizeUnit>(existing?.sizeRates?.unit ?? 'ft')
  const [rows, setRows] = useState(() => (existing?.sizeRates?.rows.length ? rowsFrom(existing.sizeRates) : [blankRow()]))
  // Brands compared with the first on the same sizes, each with its own rate.
  const [compare, setCompare] = useState(() =>
    (existing?.sizeRates?.compare ?? []).map((c) => ({ id: uid(), brand: c.brand, rate: c.rate ? String(c.rate) : '' })),
  )
  const [justAdded, setJustAdded] = useState('')
  const sizeList = useRef<HTMLDivElement>(null)
  const [printing, setPrinting] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [copies, setCopies] = useState(1)
  const { printNode, mount: localPrintMount } = useLocalPrint()

  const list = useMemo(() => priceList(sets), [sets])
  // The price list first, then any other brand typed here before.
  const brands = useMemo(() => {
    const quoted = quotations.flatMap((q) => (q.sizeRates?.brand ? [q.sizeRates.brand] : []))
    const seen = new Set<string>()
    return [...list.map((item) => item.label), ...quoted].filter((name) => {
      const key = name.trim().toLowerCase()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [list, quotations])

  const listed = findInPriceList(list, brand)
  const pricing: SizePricing = {
    rate: Number(rate) || 0,
    unit,
    category: listed?.category,
    name: listed?.name,
    guaranteeYears: listed?.guaranteeYears,
    coverage: listed?.coverage,
  }
  // A board brand in several thicknesses: each size can take its own, at that rate.
  const choices = listed ? thicknessChoices(list, listed.name, unit, listed.category) : []
  const pricedRows = rows.map((r) => {
    const own = choices.find((c) => c.category === r.category)
    return own && own.category !== listed?.category ? { ...r, rate: own.rate } : { ...r, category: undefined }
  })
  const single = buildSizeRates(brand, pricedRows, pricing)
  const compared = buildCompare(compare, list, single)
  const sizeRates = compared.length ? { ...single, compare: compared } : single
  const ready = sizeRates.rows.length > 0
  const most = maxSizes(1 + compare.length)
  const full = rows.length >= most
  // Each brand compared takes room on the sheet, so a long list leaves none for another.
  const canCompare = compare.length < MAX_COMPARE && rows.length <= maxSizes(2 + compare.length)
  // A brand on the price list measured the other way (a board beside a door) is not offered to compare.
  const compareOptions = brands.filter((name) => {
    const found = findInPriceList(list, name)
    return !found || found.unit === unit
  })
  const setCompareAt = (compareId: string, patch: Partial<{ brand: string; rate: string }>) =>
    setCompare((all) => all.map((c) => (c.id === compareId ? { ...c, ...patch } : c)))

  /** A compared brand picked: the price list's rate, or what it was quoted at last. */
  function chooseCompareBrand(compareId: string, name: string) {
    const found = findInPriceList(list, name)
    const last = found ? null : lastRatesFor(quotations, name, quoteId)
    const rate = found ? String(found.rate) : last?.rate ? String(last.rate) : undefined
    setCompareAt(compareId, rate === undefined ? { brand: name } : { brand: name, rate })
  }
  const setRow = (rowId: string, patch: Partial<ReturnType<typeof blankRow>>) =>
    setRows((all) => all.map((r) => (r.id === rowId ? { ...r, ...patch } : r)))

  // A new row is ready to type in. Its first box belongs to DimInput, so it is found here.
  useEffect(() => {
    if (justAdded) sizeList.current?.querySelector<HTMLInputElement>(`[data-row='${justAdded}'] input`)?.focus()
  }, [justAdded])

  function addRow() {
    if (full) return
    const row = blankRow()
    setJustAdded(row.id)
    setRows((all) => [...all, row])
  }

  /**
   * A brand on the price list brings its rate and size boxes. A brand quoted
   * before opens on its last sizes if nothing is typed yet, at today's rate when
   * the price list has one. Sizes typed in feet mean nothing in inches, so a
   * brand measured the other way starts them again.
   */
  function chooseBrand(name: string) {
    setBrand(name)
    const found = findInPriceList(list, name)
    if (found) {
      setRate(String(found.rate))
      setUnit(found.unit)
    }
    const last = rows.every(isBlank) ? lastRatesFor(quotations, name, quoteId) : null
    if (last && found) {
      setRows(rowsFrom(last).map((r) => ({ ...r, cost: '' })))
    } else if (last) {
      if (last.rate) setRate(String(last.rate))
      if (last.unit) setUnit(last.unit)
      setRows(rowsFrom(last))
    } else if (found && found.unit !== unit) {
      setRows([blankRow()])
    }
  }

  function chooseUnit(next: SizeUnit) {
    if (next !== unit) setRows([blankRow()])
    setUnit(next)
  }

  function buildQuote(): Quotation {
    return {
      id: quoteId,
      number: quoteNumber,
      date: workingDate() ? `${workingDate()}T06:30:00.000Z` : new Date().toISOString(),
      customer: withCustomer ? customer : { id: customer.id, name: '', mobile: '' },
      category: 'size-rates',
      height: { inches: 0, soot: 0 },
      width: { inches: 0, soot: 0 },
      qty: 1,
      sqft: 0,
      notes: '',
      sizeRates,
    }
  }

  function save() {
    if (withCustomer && customer.name) upsertCustomer(customer)
    const quote = buildQuote()
    saveQuotation(quote)
    return quote
  }

  /** The Save button: into Quote History, under the same number on every save. */
  function saveNow() {
    if (!ready) return
    const quote = save()
    toast(`${quote.number} saved to Quote History`)
  }

  async function share() {
    if (!ready) return
    setSharing(true)
    try {
      const quote = save()
      const blob = await elementToJpeg(<QuotationPrint quote={quote} />)
      try {
        await sendWhatsAppDocument('group', blob, `${quote.number}.jpg`)
        toast(`${quote.number} sent to the Shiv Hardware group`)
        return
      } catch (err) {
        if (!(err instanceof TypeError)) throw err
      }
      const how = await shareJpeg(blob, `${quote.number}.jpg`)
      if (how === 'saved') toast(`${quote.number}.jpg saved — send it from your photos`)
    } catch (err) {
      toast(`Share failed: ${err instanceof Error ? err.message : String(err)}`, 'error')
    } finally {
      setSharing(false)
    }
  }

  async function print() {
    if (!ready) return
    setPrinting(true)
    // Printing saves it first, so every printed sheet is in Quote History.
    const quote = save()
    toast(`${quote.number} saved to Quote History`, 'info')
    try {
      if (canLocalPrint()) {
        try {
          await printNode(<QuotationPrint quote={quote} />, copies, await quotationPrinter())
          setCopies(1)
          return
        } catch {
          // On to the shop PC below.
        }
      }
      const sent = await printViaShop({ kind: 'quotation', quote }, {
        copies,
        onDone: (r) => toast(r.ok ? `${quote.number} printed at the shop` : `Not printed: ${r.error}`, r.ok ? 'ok' : 'error'),
      })
      if (sent.via === 'queue') toast(`${quote.number} sent to the shop PC`, 'info')
      setCopies(1)
    } catch (err) {
      toast(`Not printed: ${err instanceof Error ? err.message : String(err)}`, 'error')
    } finally {
      setPrinting(false)
    }
  }

  return (
    <div className="flex flex-col">
      {localPrintMount}
      <div className="no-print border-b border-stone-200/80 bg-stone-50/95 px-2 py-2 shadow-sm backdrop-blur dark:border-white/10 dark:bg-stone-950/90 md:px-4">
        <div className="flex items-center justify-center pb-2">
          <span className="rounded-full border border-stone-200 bg-white/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted shadow-sm dark:border-white/10 dark:bg-white/10 dark:text-stone-300">
            {CATEGORY_LABELS['size-rates']}
          </span>
        </div>
        <div className={`flex gap-2 ${inPosApp ? 'max-md:flex-wrap' : ''}`}>
          <Button variant="outline" onClick={share} disabled={!ready || sharing} className="flex flex-1 items-center justify-center gap-1.5 md:flex-none">
            <Share2 size={16} /> {sharing ? 'Sharing' : 'WhatsApp'}
          </Button>
          <Button variant="outline" onClick={saveNow} disabled={!ready} className="flex flex-1 items-center justify-center gap-1.5 md:flex-none">
            <Save size={16} /> Save
          </Button>
          <CopiesBox copies={copies} onChange={setCopies} />
          <Button onClick={print} disabled={!ready || printing} data-enter-submit className="flex flex-1 items-center justify-center gap-1.5 md:flex-none">
            {printing ? <Loader2 size={16} className="animate-spin" /> : <Printer size={16} />}
            {printing ? 'Printing…' : copies > 1 ? `Print ${copies}` : 'Print'}
          </Button>
          <QuotePreviewKey quote={ready ? buildQuote() : undefined} />
          <span className="ml-auto"><NextCustomerKeys onNew={id ? undefined : onNew} /></span>
        </div>
      </div>

      <div className="flex flex-col gap-2 p-2 md:gap-3 md:p-4">
        <div><Toggle checked={withCustomer} onChange={setWithCustomer} label="Customer details" /></div>
        {withCustomer && (
          <div className={card}>
            <CustomerAccounts onAccounts={setAccounts} />
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-muted">M/s (Name)</span>
                <ComboBox
                  value={customer.name}
                  placeholder="Pick or type a customer"
                  options={accounts.map((a) => a.name)}
                  note={(n) => accounts.find((a) => a.name === n)?.phone ?? ''}
                  onChange={(name) => {
                    const account = accounts.find((a) => a.name.trim().toLowerCase() === name.trim().toLowerCase())
                    setCustomer({ ...customer, name, ...(account?.phone ? { mobile: account.phone } : {}) })
                  }}
                  className={field}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-muted">Mobile</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={customer.mobile}
                  onChange={(e) => setCustomer({ ...customer, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                  className={field}
                />
              </label>
            </div>
          </div>
        )}

        <div className={card}>
          <label className="block">
            <span className="mb-1 block text-sm font-bold uppercase tracking-wide text-muted">Brand</span>
            <ComboBox value={brand} placeholder="Pick or type anything" options={brands} onChange={chooseBrand} className={field} />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted">Rate ₹ per sq ft</span>
              <input aria-label="Rate per sq ft" inputMode="decimal" className={`${box} tabular-nums`} value={rate} onChange={(e) => setRate(e.target.value)} />
            </label>
            {/* A brand on the price list decides this itself. */}
            {!listed && (
              <div>
                <span className="mb-1 block text-xs font-semibold text-muted">Sizes in</span>
                <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Sizes in">
                  {([['ft', 'Feet'], ['in', 'Inches']] as const).map(([value, label]) => (
                    <Button key={value} role="radio" aria-checked={unit === value} variant={unit === value ? 'primary' : 'outline'} onClick={() => chooseUnit(value)} className="h-10 justify-center">
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {compare.map((c, index) => (
            <div key={c.id} className="mt-3 border-t border-stone-200 pt-3 dark:border-white/10">
              <div className="grid grid-cols-[minmax(0,1fr)_7rem_2.25rem] items-end gap-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-muted">Compare with brand {index + 2}</span>
                  <ComboBox value={c.brand} placeholder="Pick or type a brand" options={compareOptions} onChange={(name) => chooseCompareBrand(c.id, name)} className={field} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-muted">Rate ₹ per sq ft</span>
                  <input aria-label={`Rate of brand ${index + 2}`} inputMode="decimal" className={`${box} tabular-nums`} value={c.rate} onChange={(e) => setCompareAt(c.id, { rate: e.target.value })} />
                </label>
                <button
                  type="button"
                  aria-label={`Stop comparing brand ${index + 2}`}
                  onClick={() => setCompare((all) => all.filter((x) => x.id !== c.id))}
                  className="flex h-10 items-center justify-center rounded-lg text-muted hover:text-danger"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              onClick={() => setCompare((all) => [...all, { id: uid(), brand: '', rate: '' }])}
              disabled={!canCompare}
              className="flex items-center gap-1.5"
            >
              <Columns3 size={16} /> Compare another brand
            </Button>
            {compare.length < MAX_COMPARE && !canCompare && (
              <span className="text-sm text-muted">Up to {maxSizes(2 + compare.length)} sizes fit with {2 + compare.length} brands</span>
            )}
          </div>
        </div>

        <div className={card}>
          <div ref={sizeList}>
            {rows.map((row, index) => {
              const priced = pricedRows[index]
              const auto = autoCost(row.height, row.width, rowPricing(priced, pricing))
              const pickThickness = choices.length > 1
              return (
                <div
                  key={row.id}
                  data-row={row.id}
                  className={`mt-2 grid grid-cols-2 items-end gap-1.5 first:mt-0 md:gap-2 ${pickThickness ? 'md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6.5rem_7rem_2.25rem]' : 'md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem_2.25rem]'}`}
                >
                  <DimInput label="Height" hideLabel={index > 0} dim={row.height} feet={unit === 'ft'} onChange={(height) => setRow(row.id, { height })} />
                  <DimInput label="Width" hideLabel={index > 0} dim={row.width} feet={unit === 'ft'} onChange={(width) => setRow(row.id, { width })} />
                  <div className={`col-span-2 grid items-end gap-1.5 md:contents ${pickThickness ? 'grid-cols-[6.5rem_1fr_2.25rem]' : 'grid-cols-[1fr_2.25rem]'}`}>
                    {pickThickness && (
                      <label className="block">
                        {index === 0 && <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-muted">Thickness</span>}
                        <select
                          aria-label="Thickness"
                          className={box}
                          value={priced.category ?? listed?.category ?? ''}
                          onChange={(e) => {
                            const picked = e.target.value as ProductCategory
                            setRow(row.id, { category: picked === listed?.category ? undefined : picked })
                          }}
                        >
                          {choices.map((c) => (
                            <option key={c.category} value={c.category}>
                              {thicknessOf(c.category)} mm · {c.rate}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="block">
                      {index === 0 && <span className="mb-1.5 block text-right text-xs font-bold uppercase tracking-wide text-muted">Cost ₹</span>}
                      <input
                        aria-label="Cost"
                        inputMode="decimal"
                        className={`${box} text-right tabular-nums ${auto ? 'placeholder:font-semibold placeholder:text-stone-900 dark:placeholder:text-stone-100' : ''}`}
                        placeholder={auto ? String(auto) : 'Cost'}
                        value={row.cost}
                        onChange={(e) => setRow(row.id, { cost: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter' || index !== rows.length - 1 || full) return
                          // The new row takes the focus; the Counter's Enter walk stays out of it.
                          e.preventDefault()
                          addRow()
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      aria-label="Remove this size"
                      disabled={rows.length === 1}
                      onClick={() => setRows((all) => all.filter((x) => x.id !== row.id))}
                      className="flex h-10 items-center justify-center rounded-lg text-muted hover:text-danger disabled:opacity-30"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  {compare.length > 0 && (
                    <div className={`col-span-2 flex flex-wrap justify-end gap-x-4 text-sm text-muted md:pr-11 ${pickThickness ? 'md:col-span-5' : 'md:col-span-4'}`}>
                      {compare.map((c, i) => {
                        const cost = autoCost(row.height, row.width, compareRowPricing(c, list, unit, priced.category))
                        return (
                          <span key={c.id} className="tabular-nums">
                            {c.brand.trim() || `Brand ${i + 2}`}: <b className="font-semibold text-stone-900 dark:text-stone-100">{cost ? cost.toLocaleString('en-IN') : '–'}</b>
                          </span>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          {sizeRates.rows.length > 1 && (
            <div className="mt-3 border-t border-stone-300 pt-2 dark:border-white/15">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="text-sm font-bold uppercase tracking-wide text-muted">Total</span>
                <div className="flex flex-wrap justify-end gap-x-4 gap-y-1 tabular-nums">
                  {[{ label: sizeRates.name || 'Brand 1', costs: sizeRates.rows.map((r) => r.cost) }, ...compared.map((c) => ({ label: c.name || c.brand, costs: c.costs }))].map((b, i) => (
                    <span key={i}>
                      {compared.length > 0 && <span className="text-sm text-muted">{b.label}: </span>}
                      <b className="text-lg">₹{sizesTotal(b.costs).toLocaleString('en-IN')}</b>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
          <div className="mt-3 flex items-center justify-between gap-3">
            <Button variant="outline" onClick={addRow} disabled={full} className="flex items-center gap-1.5">
              <Plus size={16} /> Add size
            </Button>
            {full && <span className="text-sm text-muted">One sheet holds {most} sizes</span>}
          </div>
        </div>

        {ready && !inPosApp && <Preview quote={buildQuote()} />}
      </div>
    </div>
  )
}
