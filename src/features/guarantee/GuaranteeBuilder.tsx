import type React from 'react'
import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useMutation } from 'convex/react'
import { Camera, Copy, Eye, FilePlus, FileText, MessageCircle, Plus, Printer, Save, Send, Trash2, X } from 'lucide-react'
import { Button, Card } from '../../components/ui'
import { cardMobiles, MOST_MOBILES, withCardMobiles } from '../../lib/cardMobiles'
import { mintCardToken } from '../../lib/cardToken'
import { useStore } from '../../lib/store'
import {
  CATEGORY_LABELS,
  type Bill,
  type Brand,
  type Dimension,
  type GuaranteeCardItem,
  type GuaranteeDocument,
  type GuaranteeYears,
  type ProductCategory,
} from '../../lib/types'
import { GuaranteeCardFace } from '../print/GuaranteeCard'
import { enqueueGuaranteeSync } from '../../lib/offlineSync'
import { fetchLatestGuaranteeSeq } from '../../lib/convexSync'
import { useLive } from '../ledger/lib/cache'
import { api } from '../../../convex/_generated/api'
import { sendGuaranteeWhatsApp, isWhatsAppNotConnectedError, guaranteeOnlineUrl, type ServerPrintPayload } from '../../lib/printServer'
import { buildCardHtml } from '../../../print-server/card-html.mjs'
import { printViaShop } from '../../lib/printViaShop'
import { WhatsAppLoginModal } from '../../components/WhatsAppLoginModal'
import { toast } from '../../components/Toast'
import { indiaYear } from '../../lib/businessDate'
import {
  brandKey,
  copyRate,
  duplicateLastRow,
  editSizeRows,
  followBrand,
  isRowFilled,
  priceListRate,
  rateFromAmount,
  repriceForBrand,
  rowQty,
  rowRate,
  rowSqft,
  savedCardRates,
  thicknessMm,
  type RateLookup,
  type Rates,
  type SizeRow,
} from '../../lib/guaranteeRate'
import { SendCardCopy } from './SendCardCopy'
import { cardFill, type CopyGuaranteeState } from '../../lib/guaranteeCopy'
import { BillDock, readDockSize, type DockSize } from '../../components/BillDock'
import BillViewerUntyped from '../ledger/components/BillViewer'

const BillViewer = BillViewerUntyped as unknown as (props: { voucher: unknown; onClose: () => void; docked?: boolean; onExpand?: () => void }) => React.JSX.Element

type GuaranteeLayout = 'card' | 'a4'

const blankDim = (): Dimension => ({ inches: 0, soot: 0 })
const uid = () => Math.random().toString(36).slice(2, 10)
/** A date as YYYY-MM-DD in local time (the value a date input holds). */
const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
// Normalizes however the name was typed (all caps, all lowercase, etc.) to
// Proper Case for the printed/previewed card — e.g. "AJAY KUMAR JEE" -> "Ajay Kumar Jee".
/** Any line of the card (or its brand) says WPC, in capitals or small letters. */
const mentionsWpc = (rows: SizeRow[], brand: string) =>
  /wpc/i.test(brand) || rows.some((r) => Object.values(r).some((v) => typeof v === 'string' && /wpc/i.test(v)))
const toProperCase = (s: string) => s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase())

// The Items table's Type column is typed freely and matched against known
// brands. A card has one guarantee period for all of its items.
const DEFAULT_CATEGORY: ProductCategory = 'readymade-door'
const DEFAULT_YEARS: GuaranteeYears = 10
const DEFAULT_BRAND_LABEL = CATEGORY_LABELS[DEFAULT_CATEGORY]

// The periods offered for a card: every period the shop's PVC
// cards carry (Milton Super 5, Signature 7, Signature Gold 10, Gold Club 20…).
// Wax-seal images (assets/seals, used on the A4 sheet) exist for 1/3/7/10/25.
const SEAL_YEARS: GuaranteeYears[] = [1, 3, 5, 7, 10, 20, 25]

const blankRow = (): SizeRow => ({
  id: uid(),
  thickness: '',
  type: '',
  length: '',
  lengthSoot: '',
  height: '',
  heightSoot: '',
  qty: '',
  sqftRate: '',
  amount: '',
})
const rowDim = (inches: number | '', soot: number | ''): Dimension | null =>
  inches !== '' || soot !== '' ? { inches: inches === '' ? 0 : Number(inches), soot: soot === '' ? 0 : Number(soot) } : null

const fmtSqft = (n: number) => String(Math.round(n * 100) / 100)

/** The default price set's (C1, the quotation) rates, and the whole-rupee rates saved cards used. */
function useRates(guarantees: GuaranteeDocument[], brands: Brand[]): Rates {
  return useMemo(() => ({
    list: (type, thickness) => priceListRate(brands, type, thickness),
    saved: savedCardRates(guarantees),
  }), [guarantees, brands])
}

/** What the Type and Thickness boxes offer, each value once, most used first. */
type ComboOptions = { types: { name: string; years: number }[]; thicknesses: string[] }

/**
 * Types: the price list's brands plus any new name typed on a saved card
 * ("Signature Gold Solid"). Thicknesses: the price list's, the usual ones and
 * any typed on a saved card. So a new one is offered from its first saved card on.
 */
function useComboOptions(guarantees: GuaranteeDocument[], brands: Brand[]): ComboOptions {
  return useMemo(() => {
    const types = new Map<string, { name: string; years: number; n: number }>()
    for (const b of brands) {
      const k = brandKey(b.name)
      if (!k) continue
      const was = types.get(k)
      if (!was) types.set(k, { name: b.name.trim(), years: b.guaranteeYears, n: 0 })
      else if (!was.years && b.guaranteeYears) was.years = b.guaranteeYears
    }
    const thick = new Map<string, { label: string; n: number }>()
    // Only real thicknesses, each once as "19MM": a bare "19" is 19MM, 18 is
    // written as 19MM, and old cards' slips ("1MM", a size typed here) are left out.
    const addThick = (label: string, n: number) => {
      const m = label.trim().toUpperCase().replace(/\s+/g, '').match(/^(\d+(?:\.\d+)?)(MM)?$/)
      const mm = m ? thicknessMm(m[1]) : 0
      if (mm < 3 || mm > 60) return
      const t = `${mm}MM`
      const was = thick.get(t)
      if (was) was.n += n
      else thick.set(t, { label: t, n })
    }
    for (const t of ['19MM', '12MM', '6MM', '30MM', '32MM']) addThick(t, 0)
    for (const b of brands) if (b.thicknessMm) addThick(`${thicknessMm(b.thicknessMm)}MM`, 0)
    for (const g of guarantees) {
      for (const it of g.items ?? []) {
        const name = String(it.brandName ?? '').trim()
        const k = brandKey(name)
        if (k) {
          const was = types.get(k)
          if (was) was.n += 1
          else types.set(k, { name, years: Number(it.guaranteeYears) || 0, n: 1 })
        }
        addThick(String(it.thickness ?? ''), 1)
      }
    }
    return {
      types: [...types.values()]
        .sort((a, b) => b.n - a.n || b.years - a.years || a.name.localeCompare(b.name))
        .map(({ name, years }) => ({ name, years })),
      thicknesses: [...thick.values()]
        .sort((a, b) => b.n - a.n || thicknessMm(b.label) - thicknessMm(a.label))
        .map((t) => t.label),
    }
  }, [guarantees, brands])
}
// Editing the last row auto-appends a fresh blank one, so the table always
// has a trailing entry point (like continuing to type in Excel). It stays
// truly blank: anything typed into it would make it a line on the card.
function updateSizeRow(setRows: (updater: (prev: SizeRow[]) => SizeRow[]) => void, id: string, rates: Rates, brand: string, patch: Partial<SizeRow>) {
  setRows((prev) => {
    const next = editSizeRows(prev, id, patch, rates, brand)
    const last = next[next.length - 1]
    if (last.id === id && isRowFilled(last)) next.push(blankRow())
    return next
  })
}

function removeSizeRow(setRows: (updater: (prev: SizeRow[]) => SizeRow[]) => void, id: string) {
  setRows((prev) => {
    const next = prev.filter((r) => r.id !== id)
    return next.length ? next : [blankRow()]
  })
}

/** The years a Type is known to carry, or undefined when nothing says. */
type YearsLookup = (type: string) => GuaranteeYears | undefined

/** The card's first Type, as a key: the row that sets the card's period. */
const firstTypeKey = (rows: SizeRow[]) => brandKey(rows.find((r) => r.type.trim())?.type ?? '')

/** The card's period: the one staff selected, else the card brand's, else what its first Type carries. */
function cardYears(rows: SizeRow[], yearsOf: YearsLookup, selected: GuaranteeYears | '', brand: string): GuaranteeYears {
  if (selected !== '') return selected
  const first = rows.find((r) => r.type.trim())
  return (brand.trim() ? yearsOf(brand) : undefined) ?? (first ? yearsOf(first.type) : undefined) ?? DEFAULT_YEARS
}

function rowsToItems(rows: SizeRow[], fallbackBrand: string, years: GuaranteeYears): GuaranteeCardItem[] {
  const filled = rows.filter(isRowFilled)
  // No fake placeholder row when the table is empty — an empty table prints
  // (and previews) with no item line at all.
  if (!filled.length) return []
  return filled.map((row) => {
    return {
      brandName: row.type.trim() || fallbackBrand,
      guaranteeYears: years,
      thickness: row.thickness.trim() || null,
      height: rowDim(row.length, row.lengthSoot),
      width: rowDim(row.height, row.heightSoot),
      qty: row.qty !== '' ? Number(row.qty) : null,
      amount: row.amount !== '' ? Number(row.amount) : null,
      sqftRate: row.sqftRate !== '' ? Number(row.sqftRate) : null,
    }
  })
}

/** One card's identity: its GC number and the QR secret that opens it online. */
type CardRef = { number: string; id: string; token: string }
/**
 * The half-filled card, kept when the user goes to another section and comes
 * back (the page is unmounted on the way). Held in memory, and in this
 * browser's storage so a reload keeps it too; the New button throws it away.
 */
type Draft = {
  ref: CardRef; ref2: CardRef
  customer: CustomerInfo; customer2: CustomerInfo
  rows: SizeRow[]; rows2: SizeRow[]
  brand1: string; brand2: string
  period1: GuaranteeYears | ''; period2: GuaranteeYears | ''
  termite1: boolean; termite2: boolean
  secondCardOn: boolean; tab: 1 | 2
  cardDate: string; fromBillId: string | null
}
const drafts = new Map<string, Draft | null>()
const draftKey = (layout: GuaranteeLayout) => `shiv-panel:guarantee-draft:${layout}`
function readDraft(layout: GuaranteeLayout): Draft | null {
  if (drafts.has(layout)) return drafts.get(layout) ?? null
  let found: Draft | null = null
  try { found = JSON.parse(localStorage.getItem(draftKey(layout)) ?? 'null') } catch { /* no storage: memory only */ }
  drafts.set(layout, found)
  return found
}
function writeDraft(layout: GuaranteeLayout, draft: Draft | null) {
  drafts.set(layout, draft)
  try {
    if (draft) localStorage.setItem(draftKey(layout), JSON.stringify(draft))
    else localStorage.removeItem(draftKey(layout))
  } catch { /* no storage: memory only */ }
}

/** A Print/Generate click: slot 1's ref, plus slot 2's own ref when it's on. */
type MintedRefs = CardRef & { second: CardRef | null }


/**
 * What makes two saved cards the same card: customer (name + mobile), day and
 * every item line. The number, secret and save time are left out.
 */
function cardKey(d: GuaranteeDocument): string {
  const t = (v: unknown) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
  const dim = (x?: { inches?: number; soot?: number } | null) => (x ? `${x.inches ?? 0}.${x.soot ?? 0}` : '')
  return JSON.stringify([
    t(d.customer?.name), cardMobiles(d.customer).map((m) => m.replace(/\D/g, '')).join(), String(d.date ?? '').slice(0, 10),
    (d.items ?? []).map((it) => [t(it.brandName), t(it.thickness), t(it.sizeLabel), dim(it.height), dim(it.width), it.qty ?? '', it.amount ?? '', it.guaranteeYears ?? '']),
    d.termiteNote !== false,
  ])
}

export function GuaranteeBuilder({ layout }: { layout: GuaranteeLayout }) {
  const { sets, bills, guarantees, saveGuarantee, nextGuaranteeNumber, raiseGuaranteeSeq, saveBill, upsertCustomer } = useStore()
  const ensureParty = useMutation(api.billLedger.ensureParty)
  // The bill this card was started from, so saving the card ticks that sale
  // off the Guarantee list.
  const [saved] = useState(() => readDraft(layout))
  const [fromBillId, setFromBillId] = useState<string | null>(saved?.fromBillId ?? null)
  const navigate = useNavigate()
  const location = useLocation()
  // Each Save or Print mints a fresh GC-YYYY-NNNN ref number from the store sequence,
  // so every card becomes a permanent entry in the History tab and gets a stable QR.
  const [ref, setRef] = useState<CardRef>(() => {
    if (saved) return saved.ref
    const number = `GC-${indiaYear()}-${Date.now().toString().slice(-5)}`
    return { number, id: number, token: mintCardToken() }
  })
  // The slot-2 card is its own card: its own number and its own QR secret.
  // (It used to share slot 1's, so both cards' QRs were identical and the
  // online view could only ever open one of them.)
  const [ref2, setRef2] = useState<CardRef>(() => {
    if (saved) return saved.ref2
    const number = `GC-${indiaYear()}-${(Date.now() + 1).toString().slice(-5)}`
    return { number, id: number, token: mintCardToken() }
  })
  const [customer, setCustomer] = useState<CustomerInfo>(() => saved?.customer ?? { id: uid(), name: '', mobile: '', uid: '', address: '' })
  // The customer accounts the name box offers (see CustomerAccounts).
  const [accounts, setAccounts] = useState<CustomerAccount[]>([])
  const [rows, setRows] = useState<SizeRow[]>(() => saved?.rows ?? [blankRow()])
  // The card's brand (DDoor Sunmica): it prices the rows; each row's Type is its model number.
  const [brand1, setBrand1] = useState(saved?.brand1 ?? '')
  // On a phone the card preview is folded away until asked for.
  const [previewOpen, setPreviewOpen] = useState(false)
  const [period1, setPeriod1] = useState<GuaranteeYears | ''>(saved?.period1 ?? '')
  // The card's T&C line (QR page: "दीमक की कोई गारंटी नहीं है"): on unless switched off.
  const [termite1, setTermite1] = useState(saved?.termite1 ?? true)
  const [generating, setGenerating] = useState(false)
  // The card(s) last saved here: their copy goes to the customer from a key
  // beside the card tabs, as Print has already emptied the form for the next.
  const [justSaved, setJustSaved] = useState<{ doc: GuaranteeDocument; brand: string }[]>([])
  const [sendingCard, setSendingCard] = useState<{ doc: GuaranteeDocument; brand: string } | null>(null)
  const [showWhatsAppLogin, setShowWhatsAppLogin] = useState(false)

  // Slot 2: an independent second card printed in the same tray pass.
  // Ticking it on reveals its own small set of fields plus its own table.
  const [secondCardOn, setSecondCardOn] = useState(saved?.secondCardOn ?? false)
  // Which card the form is showing (card layout): one form, two tabs.
  const [tab, setTab] = useState<1 | 2>(saved?.tab ?? 1)
  const onCard2 = layout === 'card' && secondCardOn && tab === 2
  const [customer2, setCustomer2] = useState<CustomerInfo>(() => saved?.customer2 ?? { id: uid(), name: '', mobile: '', uid: '', address: '' })
  const [rows2, setRows2] = useState<SizeRow[]>(() => saved?.rows2 ?? [blankRow()])
  const [brand2, setBrand2] = useState(saved?.brand2 ?? '')
  const [period2, setPeriod2] = useState<GuaranteeYears | ''>(saved?.period2 ?? '')
  const [termite2, setTermite2] = useState(saved?.termite2 ?? true)
  // A WPC card never carries the termite line, whatever the tick says: WPC
  // takes no termite (owner, 11 Dec 2026: "in any case untick Termite line if
  // WPC mentioned in any line", in capitals or small letters).
  const wpc1 = mentionsWpc(rows, brand1)
  const wpc2 = mentionsWpc(rows2, brand2)
  const termiteOn1 = termite1 && !wpc1
  const termiteOn2 = termite2 && !wpc2

  // Editing a saved card (History → Edit): it keeps its number, QR secret and
  // date — the card in the customer's hand must keep opening — so Save never
  // mints a new number, and a reprint carries the very same QR.
  const [editing, setEditing] = useState<GuaranteeDocument | null>(null)

  // The date printed on the card(s): today unless changed (a card made for an
  // earlier sale is dated the sale's day). Editing starts from the card's own.
  const [cardDate, setCardDate] = useState(() => saved?.cardDate ?? localDay(new Date()))
  const cardDateIso = () => new Date(`${cardDate}T12:00:00`).toISOString()

  // Unfiltered brand list — the Items table's Type column can match any known
  // brand regardless of category, since there's no Product picker anymore.
  const brandOptions = sets[0]?.brands ?? []
  const picks = usePicks(guarantees, brandOptions)
  const rates = useRates(guarantees, brandOptions)
  const comboOptions = useComboOptions(guarantees, brandOptions)
  // The card's brand is picked from the Rates (quotation) list only, each name once.
  const listedBrands = useMemo(
    () => [...new Map(brandOptions.filter((b) => b.name.trim()).map((b) => [brandKey(b.name), b.name.trim()])).values()],
    [brandOptions],
  )
  const hasRows = rows.some(isRowFilled)

  // What the Type box's list shows beside a name ("10y"): the price list's
  // years for a brand, else the years it last went out with on a saved card.
  const yearsOfType = useMemo<YearsLookup>(() => {
    const known = new Map(comboOptions.types.map((t) => [brandKey(t.name), t.years]))
    const listed = new Set(brandOptions.map((b) => brandKey(b.name)))
    return (type) => {
      const key = brandKey(type)
      const years = known.get(key)
      // 0 from the price list is a brand sold without a guarantee; 0 from a card alone says nothing.
      return years !== undefined && (years > 0 || listed.has(key)) ? (years as GuaranteeYears) : undefined
    }
  }, [comboOptions, brandOptions])
  const years1 = cardYears(rows, yearsOfType, period1, brand1)
  const years2 = cardYears(rows2, yearsOfType, period2, brand2)

  // A new Type on the card sets the period to that Type's own years: a period
  // chosen for the last card, or for the Type typed before, does not stay on.
  // A saved card being opened keeps the period it was saved with (see importGuarantee).
  const typeSeen1 = useRef(saved ? brandKey(saved.brand1) || firstTypeKey(saved.rows) : '')
  const typeSeen2 = useRef(saved ? brandKey(saved.brand2) || firstTypeKey(saved.rows2) : '')
  const type1 = brandKey(brand1) || firstTypeKey(rows)
  const type2 = brandKey(brand2) || firstTypeKey(rows2)
  useEffect(() => {
    if (typeSeen1.current === type1) return
    typeSeen1.current = type1
    if (type1 && yearsOfType(type1) !== undefined) setPeriod1('')
  }, [type1, yearsOfType])
  useEffect(() => {
    if (typeSeen2.current === type2) return
    typeSeen2.current = type2
    if (type2 && yearsOfType(type2) !== undefined) setPeriod2('')
  }, [type2, yearsOfType])

  // Mint a new card number from the store sequence. Refreshing on every
  // save/print means each click becomes a permanent record (matching what
  // the shop would do physically with a fresh-stamped card).
  /**
   * Numbers are counted on each device, so before minting one, catch up with
   * the highest the shop has already saved — a fresh install or a second
   * counter would otherwise reissue GC-YYYY-0001 (it did, 2026-10-02). Capped
   * at 2.5s so being offline never holds up a print; the local counter stands.
   */
  async function catchUpGuaranteeSeq() {
    const latest = await Promise.race([
      fetchLatestGuaranteeSeq(indiaYear()),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ])
    if (latest != null) raiseGuaranteeSeq(latest)
  }
  useEffect(() => { void catchUpGuaranteeSeq() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * A card already saved for the same customer, day and items. The same card
   * typed and printed again reprints under its own number instead of saving
   * it again — GC-2026-95244/45/46 were one card.
   */
  function savedTwin(d: GuaranteeDocument): CardRef | null {
    const key = cardKey(d)
    const twin = guarantees.find((g) => g.token && cardKey(g) === key)
    return twin ? { number: twin.number, id: twin.id, token: twin.token as string } : null
  }

  function mintFreshRef(): MintedRefs {
    const blank: CardRef = { number: '', id: '', token: '' }
    const twin1 = savedTwin(buildGuaranteeDoc(blank))
    // A fresh card is a fresh secret. The QR is printed from this, so it has to
    // exist before the card is drawn, not after it is saved.
    const fresh = (offset: number): CardRef => {
      const number = nextGuaranteeNumber(offset)
      return { number, id: number, token: mintCardToken() }
    }
    const next = twin1 ?? fresh(0)
    setRef(next)
    // Slot 2 takes the next free number, with a secret of its own.
    let second: CardRef | null = null
    if (secondCardOn) {
      second = savedTwin(buildSecondDoc(blank)) ?? fresh(twin1 ? 0 : 1)
      setRef2(second)
    }
    return { ...next, second }
  }

  /** True when this card is already in the store (being reprinted, not new). */
  const isSaved = (r: CardRef) => guarantees.some((g) => g.id === r.id && g.token === r.token)

  /** "GC-2026-0012" or "GC-2026-0012 + 0013" for toasts. */
  const mintedLabel = (m: MintedRefs) =>
    m.second ? `${m.number} + ${m.second.number.split('-').pop()}` : m.number

  // Keep the half-filled card for when this page is left and opened again.
  // A card being edited from History is not kept: it has its own copy.
  const touched = rows.some(isRowFilled) || rows2.some(isRowFilled) || !!(customer.name || customer.mobile || customer.uid || customer.address || brand1 || brand2 || (secondCardOn && (customer2.name || customer2.mobile)))
  useEffect(() => {
    if (editing) return
    writeDraft(layout, touched ? { ref, ref2, customer, customer2, rows, rows2, brand1, brand2, period1, period2, termite1, termite2, secondCardOn, tab, cardDate, fromBillId } : null)
  }, [layout, editing, touched, ref, ref2, customer, customer2, rows, rows2, brand1, brand2, period1, period2, termite1, termite2, secondCardOn, tab, cardDate, fromBillId])

  /** New: an empty card with fresh numbers, the kept draft thrown away. No "are you sure" (owner's ask, 1 Nov 2026): a saved or printed card is in History anyway. */
  function newCard() {
    const number = `GC-${indiaYear()}-${Date.now().toString().slice(-5)}`
    const number2 = `GC-${indiaYear()}-${(Date.now() + 1).toString().slice(-5)}`
    setRef({ number, id: number, token: mintCardToken() })
    setRef2({ number: number2, id: number2, token: mintCardToken() })
    setCustomer({ id: uid(), name: '', mobile: '', uid: '', address: '' })
    setCustomer2({ id: uid(), name: '', mobile: '', uid: '', address: '' })
    setRows([blankRow()]); setRows2([blankRow()])
    setBrand1(''); setBrand2('')
    setPeriod1(''); setPeriod2('')
    setTermite1(true); setTermite2(true)
    setSecondCardOn(false); setTab(1)
    setCardDate(localDay(new Date()))
    setFromBillId(null)
    typeSeen1.current = ''; typeSeen2.current = ''
    writeDraft(layout, null)
  }

  // On entry: reopen a saved guarantee (from History) or import a selected bill.
  const copiedFor = useRef<string | null>(null)
  useEffect(() => {
    const state = location.state as ({ selectedBillId?: string; reopenGuarantee?: GuaranteeDocument; editGuarantee?: GuaranteeDocument } & Partial<CopyGuaranteeState>) | null
    if (state?.copyGuarantee) {
      // Once per tap: a second run of this effect (React's StrictMode check)
      // would mint and toast again.
      if (copiedFor.current !== location.key) {
        copiedFor.current = location.key
        copyGuarantee(state.copyGuarantee)
      }
      window.history.replaceState({}, '')
      return
    }
    if (state?.editGuarantee) {
      importGuarantee(state.editGuarantee)
      setEditing(state.editGuarantee)
      setCardDate(localDay(new Date(state.editGuarantee.date)))
      setSecondCardOn(false)
      setTab(1)
      window.history.replaceState({}, '')
      return
    }
    if (state?.reopenGuarantee) {
      importGuarantee(state.reopenGuarantee)
      window.history.replaceState({}, '')
      return
    }
    if (state?.selectedBillId) {
      const bill = bills.find((b) => b.id === state.selectedBillId)
      if (bill) importBill(bill)
      window.history.replaceState({}, '')
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A saved card's customer, item lines, period and termite line into slot 1.
  function fillFromCard(g: GuaranteeDocument) {
    const fill = cardFill(g, uid)
    setCustomer(fill.customer)
    setRows(fill.rows.length ? [...fill.rows, blankRow()] : [blankRow()])
    // Its Type is not new to it: the period below is the card's own.
    typeSeen1.current = firstTypeKey(fill.rows)
    setPeriod1(fill.period)
    setTermite1(fill.termite)
  }

  // Load a saved card back into the form so it can be viewed, edited or reprinted.
  function importGuarantee(g: GuaranteeDocument) {
    // Its own secret, not a new one: the card in the customer's hand is
    // printed with this and a reprint has to match it.
    setRef({ number: g.number, id: g.id, token: g.token ?? mintCardToken() })
    fillFromCard(g)
  }

  /**
   * History -> Copy: a new card with a saved card's details filled in. It
   * starts as New does (fresh number and secret, today's date, no bill, one
   * card) and nothing is saved until Save, Generate or Print, which mint it
   * its own GC number. The card it was copied from is not touched.
   */
  function copyGuarantee(g: GuaranteeDocument) {
    newCard()
    fillFromCard(g)
    toast(`Copied ${g.number}. Save to give it a new number.`, 'info')
  }

  function importBill(bill: Bill) {
    setFromBillId(bill.id)
    setCustomer((c) => ({
      ...c,
      name: bill.customerName || c.name,
      mobile: bill.customerPhone || c.mobile,
      otherMobiles: bill.customerPhone2 ? [bill.customerPhone2] : bill.customerPhone ? [] : c.otherMobiles,
      uid: bill.customerUid || c.uid,
    }))

    // Bill sizes are decimal inches (e.g. 4.5) — split into whole inches + soot.
    const splitDecimalInches = (val: number) => {
      const inches = Math.floor(val)
      const soot = Math.round((val - inches) * 8)
      return { inches, soot }
    }

    const imported: SizeRow[] = bill.items
      .filter((it) => it.category && (it.heightIn ?? 0) > 0 && (it.widthIn ?? 0) > 0)
      .map((it) => {
        const length = splitDecimalInches(it.heightIn!)
        const height = splitDecimalInches(it.widthIn!)
        const row: SizeRow = {
          id: uid(),
          thickness: '',
          type: it.brandName || '',
          length: length.inches,
          lengthSoot: length.soot,
          height: height.inches,
          heightSoot: height.soot,
          qty: it.qty,
          sqftRate: it.rateSqft || '',
          amount: it.amount || '',
        }
        // Older bills keep their total but did not always store ₹/sq ft.
        // Show the rate derived from that total on the guarantee card.
        if (row.sqftRate === '') {
          row.sqftRate = rateFromAmount(row.amount, rowSqft(row) * rowQty(row))
          row.amountManual = row.sqftRate !== ''
        }
        return row
      })

    if (imported.length) {
      setRows((prev) => [...prev.filter(isRowFilled), ...imported, blankRow()])
      setPeriod1('')
    }
  }

  function buildGuaranteeDoc(uuid: CardRef = ref): GuaranteeDocument {
    const filled = rows.filter(isRowFilled)
    const primary = filled[0]
    return {
      id: uuid.id,
      number: uuid.number,
      token: uuid.token,
      date: cardDateIso(),
      updatedAt: Date.now(),
      customer: withCardMobiles({ ...customer, name: toProperCase(customer.name) }),
      category: DEFAULT_CATEGORY,
      height: (primary && rowDim(primary.length, primary.lengthSoot)) ?? blankDim(),
      width: (primary && rowDim(primary.height, primary.heightSoot)) ?? blankDim(),
      qty: primary && primary.qty !== '' ? Number(primary.qty) : 1,
      items: rowsToItems(rows, brand1.trim() || DEFAULT_BRAND_LABEL, years1),
      ...(termiteOn1 ? {} : { termiteNote: false }),
    }
  }

  function buildSecondDoc(uuid: CardRef = ref2): GuaranteeDocument {
    const filled = rows2.filter(isRowFilled)
    const primary = filled[0]
    return {
      id: uuid.id,
      number: uuid.number,
      token: uuid.token,
      date: cardDateIso(),
      updatedAt: Date.now(),
      customer: withCardMobiles({ ...customer2, name: toProperCase(customer2.name) }),
      category: DEFAULT_CATEGORY,
      height: (primary && rowDim(primary.length, primary.lengthSoot)) ?? blankDim(),
      width: (primary && rowDim(primary.height, primary.heightSoot)) ?? blankDim(),
      qty: primary && primary.qty !== '' ? Number(primary.qty) : 1,
      items: rowsToItems(rows2, brand2.trim() || DEFAULT_BRAND_LABEL, years2),
      ...(termiteOn2 ? {} : { termiteNote: false }),
    }
  }

  const doc = buildGuaranteeDoc()
  const doc2 = buildSecondDoc()

  // A card's customer goes into the books too, the way a bill's does: their
  // Customers account is opened if there is none, and a mobile or UID it
  // lacks is filled in (one already there is never overwritten).
  function saveCardCustomers() {
    for (const c of [customer, ...(secondCardOn ? [customer2] : [])].map(withCardMobiles)) {
      const name = c.name.trim()
      if (!name) continue
      upsertCustomer(c)
      ensureParty({ name, phone: c.mobile.trim() || undefined, aadhaar: c.uid.trim() || undefined })
        .catch((err) => toast(`${name} not added to the books: ${err instanceof Error ? err.message : String(err)}`, 'error'))
    }
  }

  // Save (and enqueue for sync) each card under its freshly minted ref. The QR
  // opens <site>/<number>?k=<token>, which only resolves once the card has
  // been pushed to Convex.
  function persistCards(minted: MintedRefs) {
    const fromBill = fromBillId ? bills.find((b) => b.id === fromBillId) : undefined
    if (fromBill?.guaranteeCard && !fromBill.guaranteeDoneAt) saveBill({ ...fromBill, guaranteeDoneAt: Date.now() })
    const freshDoc = buildGuaranteeDoc(minted)
    const made = [{ doc: freshDoc, brand: brand1 }]
    saveGuarantee(freshDoc)
    enqueueGuaranteeSync(freshDoc)
    if (minted.second) {
      const freshDoc2 = buildSecondDoc(minted.second)
      made.push({ doc: freshDoc2, brand: brand2 })
      saveGuarantee(freshDoc2)
      enqueueGuaranteeSync(freshDoc2)
    }
    setJustSaved(made)
    saveCardCustomers()
  }

  // WhatsApp the customer(s) that their card is being processed. Best-effort:
  // the outcome is shown in the toast and a failure never blocks anything. The
  // per-mobile cooldown on the server means Print-after-Generate won't double-send.
  async function notifyCustomers(minted: MintedRefs) {
    const label = mintedLabel(minted)
    const recipients = [
      { mobile: cardMobiles(customer)[0] ?? '', name: customer.name.trim() },
      ...(secondCardOn ? [{ mobile: cardMobiles(customer2)[0] ?? '', name: customer2.name.trim() }] : []),
    ].filter((r) => r.mobile)
    const seen = new Set<string>()
    const uniqueRecipients = recipients.filter((r) => (seen.has(r.mobile) ? false : seen.add(r.mobile)))

    if (uniqueRecipients.length === 0) {
      toast(`Saved ${label} · no mobile, WhatsApp skipped`)
      return
    }

    setGenerating(true)
    toast(`Saved ${label} · sending WhatsApp…`, 'info')
    let sent = 0
    let firstError = ''
    let notConnected = false
    for (const r of uniqueRecipients) {
      try {
        const result = await sendGuaranteeWhatsApp(r.mobile, r.name)
        if (!result.skipped) sent += 1
      } catch (err) {
        if (!firstError) firstError = err instanceof Error ? err.message : String(err)
        if (isWhatsAppNotConnectedError(err)) notConnected = true
      }
    }
    setGenerating(false)
    if (notConnected) {
      toast(`Saved ${label} · WhatsApp needs login`, 'error')
      setShowWhatsAppLogin(true)
    } else if (firstError) {
      toast(`Saved ${label} · WhatsApp failed: ${firstError}`, 'error')
    } else if (sent > 0) {
      toast(`Saved ${label} · WhatsApp sent`)
    } else {
      toast(`Saved ${label} · customer already notified`)
    }
  }

  // Print = save the card(s) + print + WhatsApp the customer.
  //
  // Desktop app, PVC card: straight to the Epson on this PC (no print server),
  // then WhatsApp via the server best-effort — the card still prints if it's
  // down. Anywhere else: the shop print server, which also sends the WhatsApp.
  const printDirect = layout === 'card' ? window.shivDesktop?.printGuaranteeCardsDirect : undefined

  /** Print one or two cards (slot 1, slot 2); true when the job was sent. */
  async function sendToPrinter(printDocs: GuaranteeDocument[], label: string): Promise<boolean> {
    toast(`Printing ${label}…`, 'info')
    try {
      if (printDirect) {
        // The card is built here, from the screens' own copy of card-html.mjs, so a
        // change to the card reaches the counters with the screens; the app only
        // renders and prints it. An app older than 0.1.23 ignores html and builds
        // the card from its own copy.
        const html = await Promise.all(printDocs.map((d) => buildCardHtml({ ...d, qrUrl: guaranteeOnlineUrl(d.number, d.token) })))
        const result = await printDirect({ documents: printDocs, slot: 1, html })
        toast(`Sent ${label} to ${result.printer}`)
        return true
      }
      const [printDoc, printDoc2] = printDocs
      const payload: ServerPrintPayload = layout === 'card'
        ? { kind: 'guarantee', document: printDoc, layout, slot: 1, ...(printDoc2 ? { documents: printDocs } : {}) }
        : { kind: 'guarantee', document: printDoc, layout }
      if (payload.kind !== 'guarantee') return false
      // The shop PC: on its Wi-Fi directly, from anywhere else through the online
      // queue — where the PC also WhatsApps the customer when it prints.
      const sent = await printViaShop(payload, {
        onDone: (r) => toast(r.ok ? `${label} printed at the shop` : `${label} not printed: ${r.error}. Print it again from History.`, r.ok ? 'ok' : 'error'),
      })
      toast(sent.via === 'shop' ? `Sent ${label} to ${sent.printer}` : `${label} sent to the shop PC`, sent.via === 'shop' ? 'ok' : 'info')
      return true
    } catch (err) {
      toast(`${label} not printed: ${err instanceof Error ? err.message : String(err)}. Print it again from History.`, 'error')
      return false
    }
  }

  async function printCard() {
    if (generating) return
    setGenerating(true)
    await catchUpGuaranteeSeq()
    const minted = mintFreshRef()
    const label = mintedLabel(minted)
    const again = isSaved(minted) && (!minted.second || isSaved(minted.second))
    if (again) toast(`Already saved as ${label} — reprinting the same card`, 'info')
    else persistCards(minted)

    const printDocs = [buildGuaranteeDoc(minted), ...(minted.second ? [buildSecondDoc(minted.second)] : [])]
    // The next card starts here, no New to press (owner's ask, 5 Nov 2026). This
    // one is already saved, and printing and the WhatsApp below work from what
    // they were given when Print was pressed.
    newCard()
    const sent = await sendToPrinter(printDocs, label)
    setGenerating(false)
    // The print server WhatsApps the customer itself; direct printing doesn't.
    if (sent && printDirect) await notifyCustomers(minted)
  }

  // ── Edit mode ──────────────────────────────────────────────────────────────
  /** The edited card: same number, secret and date; synced to Convex in place. */
  function saveEdit(): GuaranteeDocument {
    const edited = buildGuaranteeDoc(ref)
    saveGuarantee(edited)
    enqueueGuaranteeSync(edited)
    saveCardCustomers()
    return edited
  }

  function saveChanges() {
    if (!editing || generating) return
    const edited = saveEdit()
    toast(`Saved changes to ${edited.number}`)
    navigate('/guarantee/history')
  }

  async function saveAndPrint() {
    if (!editing || generating) return
    setGenerating(true)
    const edited = saveEdit()
    const sent = await sendToPrinter([edited], edited.number)
    setGenerating(false)
    if (sent) navigate('/guarantee/history')
  }

  // Save = save the card(s) only: a number, History and the cloud. No print, no WhatsApp.
  async function saveCard() {
    if (generating) return
    setGenerating(true)
    await catchUpGuaranteeSeq()
    setGenerating(false)
    const minted = mintFreshRef()
    const label = mintedLabel(minted)
    if (isSaved(minted) && (!minted.second || isSaved(minted.second))) {
      toast(`Already saved as ${label}`, 'info')
      return
    }
    persistCards(minted)
    toast(`Saved ${label}`)
  }

  // Generate = save the card(s) + WhatsApp the customer (no print).
  async function generateCard() {
    if (generating) return
    setGenerating(true)
    await catchUpGuaranteeSeq()
    setGenerating(false)
    const minted = mintFreshRef()
    if (isSaved(minted) && (!minted.second || isSaved(minted.second))) {
      toast(`Already saved as ${mintedLabel(minted)}`, 'info')
      return
    }
    persistCards(minted)
    await notifyCustomers(minted)
  }

  /**
   * The bill this card is made from, its photo docked beside the form so the
   * sizes, brand and thickness are read off the paper while the card is
   * filled in. Opens by itself for a bill with a photo; the Bill photo button
   * shuts it and opens it again. A card made without a bill shows nothing.
   */
  const sourceBill = fromBillId ? bills.find((b) => b.id === fromBillId) : undefined
  const billPapers = sourceBill?.attachments ?? []
  const [paperOpen, setPaperOpen] = useState(true)
  const [paperFull, setPaperFull] = useState(false)
  const [dockSize, setDockSize] = useState<DockSize>(readDockSize)
  const docked = billPapers.length > 0 && paperOpen && !paperFull
  const billShown = sourceBill && {
    party: sourceBill.customerName,
    vchLabel: `Bill ${sourceBill.number}`,
    date: Date.parse(sourceBill.date) || undefined,
    attachmentUrls: billPapers,
  }

  return (
    <div className="gc-screen mobile-panel-screen flex flex-col overflow-hidden">
      {docked && billShown && (
        <BillDock size={dockSize} onResize={setDockSize} besideList={false}>
          <BillViewer voucher={billShown} docked onExpand={() => setPaperFull(true)} onClose={() => setPaperOpen(false)} />
        </BillDock>
      )}
      {paperFull && billShown && <BillViewer voucher={billShown} onClose={() => setPaperFull(false)} />}
      <div
        className={`min-h-0 flex-1 overflow-y-auto p-3 md:p-4 ${docked ? 'pb-[calc(var(--dock-h)+1rem)] md:pb-4 md:pr-[calc(var(--dock-w)+1rem)]' : ''}`}
        style={{ '--dock-w': dockSize.w + 'px', '--dock-h': dockSize.h + 'px' } as React.CSSProperties}
      >
        {/* Card layout from 1024px: the form scrolls on the left, the print preview
            (slot 1 above slot 2) stays put on the right. Narrower, it sits below. */}
        <div className={layout === 'card' ? 'flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start lg:gap-4' : 'flex flex-col gap-3'}>
          <div className="flex min-w-0 flex-col gap-3">
            <div className="gc-head flex flex-col gap-3">
            {editing ? (
              <div className="gc-keys no-print flex flex-wrap items-center justify-center gap-3">
                <Button onClick={saveChanges} disabled={!hasRows || generating} data-enter-submit className="flex min-w-32 items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-semibold">
                  <Save size={20} /> Save changes
                </Button>
                <Button variant="outline" onClick={saveAndPrint} disabled={!hasRows || generating} className="flex min-w-32 items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-semibold">
                  <Printer size={20} /> {generating ? 'Printing…' : 'Save & Print'}
                </Button>
                <Button variant="ghost" onClick={() => navigate('/guarantee/history')} disabled={generating} className="flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-semibold">
                  <X size={20} /> Cancel
                </Button>
              </div>
            ) : (
              <div className="gc-keys no-print flex flex-wrap items-center justify-center gap-3">
                {/* On a phone these live in the bar at the bottom, next to where the card is filled in. */}
                <Button variant="outline" onClick={newCard} disabled={generating} className="hidden min-w-32 items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-semibold md:flex">
                  <FilePlus size={20} /> New
                </Button>
                <Button variant="outline" onClick={saveCard} disabled={!hasRows || generating} className="hidden min-w-32 items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-semibold md:flex">
                  <Save size={20} /> Save
                </Button>
                <Button onClick={generateCard} disabled={!hasRows || generating} className="hidden min-w-32 items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-semibold md:flex">
                  <Send size={20} /> {generating ? 'Generating…' : 'Generate'}
                </Button>
                <Button onClick={printCard} disabled={!hasRows || generating} data-enter-submit className="hidden min-w-32 items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-semibold md:flex">
                  <Printer size={20} /> Print
                </Button>
                {billPapers.length > 0 && (
                  <Button variant="outline" onClick={() => { setPaperOpen((open) => !open); setPaperFull(false) }} className="flex min-w-32 items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-semibold">
                    <Camera size={20} /> {paperOpen ? 'Hide bill photo' : 'Bill photo'}
                  </Button>
                )}
                {/* Any bill: pick it and the card is filled from it, its photo
                    beside the form. A sale marked Guarantee card is also on the
                    Guarantee list, whose Make card does the same. */}
                <Button variant="outline" onClick={() => navigate('/guarantee/select-bill', { state: { returnTo: location.pathname } })} disabled={generating} className="flex min-w-32 items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-semibold">
                  <FileText size={20} /> From a bill
                </Button>
                {/* Card backs is not offered here: the menu and the tab bar
                    already have it, one tap away on every screen. */}
              </div>
            )}
            <div className="gc-ref no-print text-center text-xs font-semibold uppercase tracking-wide text-muted">
              {editing ? 'Editing' : 'Next Ref No:'} <span className="ml-1 rounded bg-stone-100 px-2 py-0.5 font-mono text-sm text-stone-700 dark:bg-white/10 dark:text-stone-200">{ref.number}</span>
              {editing && <span className="ml-2 normal-case">· same number & QR</span>}
              <label className="ml-3 inline-flex items-center gap-1.5">
                Date
                <input
                  type="date"
                  aria-label="Card date"
                  value={cardDate}
                  onChange={(e) => e.target.value && setCardDate(e.target.value)}
                  className="min-h-11 rounded border border-stone-300 bg-white px-2 py-1 font-mono text-sm normal-case text-stone-700 dark:border-white/15 dark:bg-white/10 dark:text-stone-200 md:min-h-0 md:px-1.5 md:py-0.5"
                />
              </label>
              {secondCardOn && (
                <span className="ml-2">Slot 2: <span className="ml-1 rounded bg-stone-100 px-2 py-0.5 font-mono text-sm text-stone-700 dark:bg-white/10 dark:text-stone-200">{ref2.number}</span></span>
              )}
            </div>
            </div>

            {layout === 'card' && (
              <div className="gc-tabs no-print flex flex-wrap items-center gap-2" role="tablist" aria-label="Cards in this tray pass">
                <CardTab title="Card 1" name={customer.name} years={years1} active={!onCard2} onSelect={() => setTab(1)} />
                {editing ? null : secondCardOn ? (
                  <CardTab
                    title="Card 2"
                    name={customer2.name}
                    years={years2}
                    active={onCard2}
                    onSelect={() => setTab(2)}
                    onRemove={() => { setSecondCardOn(false); setTab(1) }}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => { setSecondCardOn(true); setTab(2) }}
                    className="flex items-center gap-1.5 rounded-xl border-2 border-dashed border-stone-300 px-4 py-2 text-sm font-semibold text-muted transition hover:border-shiv-green hover:text-shiv-green dark:border-white/15"
                  >
                    <Plus size={15} /> Card 2
                  </button>
                )}
                {!editing && justSaved.length > 0 && (
                  <div className="gc-send">
                    {justSaved.map((c) => (
                      <button key={c.doc.id} type="button" className="scc-key" onClick={() => setSendingCard(c)} title={`Front, back and verify link of ${c.doc.number} on WhatsApp`}>
                        <MessageCircle size={18} /> Send {c.doc.number}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <Card className="gc-part shrink-0 p-4 text-stone-800 dark:text-stone-100">
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted">Customer</h2>
              {onCard2
                ? <CustomerFields key="c2" value={customer2} onChange={setCustomer2} accounts={accounts} />
                : <CustomerFields key="c1" value={customer} onChange={setCustomer} accounts={accounts} />}
              <CustomerAccounts onAccounts={setAccounts} />
            </Card>

            {/* Not overflow-hidden: a Type/Thickness list opens below its row and may pass the card's edge. */}
            <Card className="gc-part gc-items min-h-0 shrink-0 text-stone-800 dark:text-stone-100">
              <div className="gc-items-head flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-4 py-3 dark:border-white/10">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wide text-muted">Items</h2>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  {layout === 'card' && (
                    <label
                      className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-muted"
                      title="The small T&C apply line at the foot of the card; the QR page then says दीमक की कोई गारंटी नहीं है (no guarantee against termites)"
                    >
                      <input
                        type="checkbox"
                        checked={onCard2 ? termiteOn2 : termiteOn1}
                        disabled={onCard2 ? wpc2 : wpc1}
                        onChange={(e) => (onCard2 ? setTermite2 : setTermite1)(e.target.checked)}
                        className="h-4 w-4 cursor-pointer accent-shiv-green disabled:cursor-not-allowed"
                      />
                      Termite line
                    </label>
                  )}
                  <label className="flex items-center gap-2 text-xs font-semibold text-muted">
                    Guarantee period
                    <GuaranteeSelect
                      value={onCard2 ? years2 : years1}
                      onChange={onCard2 ? setPeriod2 : setPeriod1}
                      className="min-w-32 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-shiv-green dark:border-white/15 dark:bg-stone-950"
                    />
                  </label>
                </div>
              </div>
              {onCard2
                ? <SizeTable key="t2" rows={rows2} setRows={setRows2} brand={brand2} setBrand={setBrand2} brands={listedBrands} options={comboOptions} rates={rates} picks={picks} />
                : <SizeTable key="t1" rows={rows} setRows={setRows} brand={brand1} setBrand={setBrand1} brands={listedBrands} options={comboOptions} rates={rates} picks={picks} />}
            </Card>
          </div>

          {layout === 'card' && (
            <button
              type="button"
              onClick={() => setPreviewOpen((open) => !open)}
              className="no-print flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-stone-300 bg-stone-50 text-sm font-semibold text-stone-700 dark:border-white/15 dark:bg-white/5 dark:text-stone-100 md:hidden"
            >
              <Eye size={16} /> {previewOpen ? 'Hide preview' : 'Preview card'}
            </button>
          )}
          {layout === 'card' && (
            <aside className={`gc-preview pad-takes-place ${previewOpen ? '' : 'hidden'} md:block lg:sticky lg:top-0 lg:max-h-[calc(100dvh-5rem)] lg:overflow-y-auto`}>
                <Card className="shrink-0 p-4 text-stone-800 dark:text-stone-100">
                  {/* Slot 1 above slot 2. Stacked, the two 86 mm cards can be taller than
                      the window, so the panel (the <aside>) scrolls on its own rather
                      than cutting slot 2 off. */}
                  <div className="flex flex-col items-center gap-4">
                    <div className="flex flex-col items-center gap-2">
                      <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-muted dark:bg-white/10 dark:text-stone-300">
                        Slot 1
                      </span>
                      <button
                        type="button"
                        onClick={() => setTab(1)}
                        aria-label="Edit card 1"
                        className={`print-doc relative h-[86mm] w-[54mm] overflow-hidden rounded-md border bg-white text-left shadow-sm transition ${
                          !onCard2 ? 'border-shiv-green ring-2 ring-shiv-green/40' : 'border-stone-300 dark:border-white/20'
                        }`}
                      >
                        <GuaranteeCardFace document={doc} />
                      </button>
                    </div>

                    {!editing && <div className="flex flex-col items-center gap-2">
                      <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-muted dark:bg-white/10 dark:text-stone-300">
                        Slot 2
                      </span>
                      {secondCardOn ? (
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setTab(2)}
                            aria-label="Edit card 2"
                            className={`print-doc relative h-[86mm] w-[54mm] overflow-hidden rounded-md border bg-white text-left shadow-sm transition ${
                              onCard2 ? 'border-shiv-green ring-2 ring-shiv-green/40' : 'border-stone-300 dark:border-white/20'
                            }`}
                          >
                            <GuaranteeCardFace document={doc2} />
                          </button>
                          <button
                            type="button"
                            onClick={() => { setSecondCardOn(false); setTab(1) }}
                            aria-label="Remove slot 2 card"
                            className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-stone-300 bg-white text-muted shadow-sm transition hover:border-red-400 hover:text-danger dark:border-white/20 dark:bg-stone-800 dark:text-stone-300"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => { setSecondCardOn(true); setTab(2) }}
                          className="hidden h-[86mm] w-[54mm] flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed md:flex border-stone-300 bg-stone-50 text-muted transition hover:border-shiv-green hover:text-shiv-green dark:border-white/15 dark:bg-white/5"
                        >
                          <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-current">
                            <Plus size={16} />
                          </span>
                          <span className="text-xs font-semibold">Add 2nd card</span>
                        </button>
                      )}
                    </div>}
                  </div>

                </Card>
            </aside>
          )}
        </div>

        {!editing && (
          <div className="no-print sticky -bottom-3 z-10 -mx-3 -mb-3 mt-3 grid grid-cols-[1fr_1fr_1fr_1.4fr] gap-2 border-t border-stone-200/90 bg-stone-100/95 px-3 py-2 backdrop-blur dark:border-white/10 dark:bg-stone-950/95 md:hidden">
            {/* Four across in a phone's width, each button only as wide as its
                share: as a row of growing buttons, in the touch look's bigger
                lettering, Print ran off the right edge (29 Nov 2026). */}
            <Button variant="outline" onClick={newCard} disabled={generating} aria-label="New card" className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-sm font-semibold">
              <FilePlus size={18} /> New
            </Button>
            <Button variant="outline" onClick={saveCard} disabled={!hasRows || generating} className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-sm font-semibold">
              <Save size={18} /> Save
            </Button>
            <Button variant="outline" onClick={generateCard} disabled={!hasRows || generating} className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-sm font-semibold">
              <Send size={18} className="shrink-0" /> <span className="truncate">{generating ? 'Saving…' : 'Generate'}</span>
            </Button>
            <Button onClick={printCard} disabled={!hasRows || generating} className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-sm font-semibold">
              <Printer size={18} /> Print
            </Button>
          </div>
        )}
      </div>

      {sendingCard && <SendCardCopy doc={sendingCard.doc} brand={sendingCard.brand} onClose={() => setSendingCard(null)} />}
      <WhatsAppLoginModal open={showWhatsAppLogin} onClose={() => setShowWhatsAppLogin(false)} />
    </div>
  )
}

type CustomerInfo = { id: string; name: string; mobile: string; otherMobiles?: string[]; uid: string; address: string }

/** Name, mobile and UID for one card; the same fields for card 1 and card 2. */
/** A customer account as the name box offers it: the name without "M/s", with what the account holds. */
export type CustomerAccount = { name: string; phone: string; aadhaar: string }

/**
 * Reads the customer accounts for the name box — mounted only where the cloud
 * is set up, since without it there is no account list (and no Convex client).
 */
export function CustomerAccounts({ onAccounts }: { onAccounts: (list: CustomerAccount[]) => void }) {
  const masters = useLive(api.masters.all, {}, 'masters') as { ledgers?: { name: string; groupName?: string; phone?: string; aadhaar?: string }[] } | undefined
  const bills = useStore((st) => st.bills)
  const guarantees = useStore((st) => st.guarantees)
  useEffect(() => {
    onAccounts(customerNames(masters?.ledgers, bills, guarantees))
  }, [masters, bills, guarantees, onAccounts])
  return null
}

/**
 * Every customer the name box can offer: the accounts in the books, and the
 * customers on the bills this PC holds. The bills are there even when the
 * accounts list has not come down (offline, or slow to arrive), so the box
 * always has names to offer. An account's own phone and Aadhaar win.
 */
export function customerNames(
  ledgers: { name: string; groupName?: string; phone?: string; aadhaar?: string }[] | undefined,
  bills: { customerName?: string; customerPhone?: string; customerUid?: string; kind?: string }[] = [],
  cards: { customer?: { name?: string; mobile?: string; uid?: string }; customer2?: { name?: string; mobile?: string; uid?: string } | null }[] = [],
): CustomerAccount[] {
  const bare = (name: string) => name.replace(/^m\/s\.?\s+/i, '').trim()
  const byKey = new Map<string, CustomerAccount>()
  for (const l of ledgers ?? []) {
    if (l.groupName !== 'Sundry Debtors') continue
    const name = bare(l.name)
    if (name) byKey.set(brandKey(name), { name, phone: l.phone ?? '', aadhaar: l.aadhaar ?? '' })
  }
  for (const b of bills) {
    const name = bare(b.customerName ?? '')
    if (!name || /^w\/?b$/i.test(name) || ['purchase', 'payment', 'grn'].includes(b.kind ?? '')) continue
    const key = brandKey(name)
    const had = byKey.get(key)
    if (!had) byKey.set(key, { name, phone: b.customerPhone ?? '', aadhaar: b.customerUid ?? '' })
    else if (!had.phone && b.customerPhone) had.phone = b.customerPhone
  }
  // A UID or mobile written on an earlier guarantee card for the same name
  // fills what the account and the bills do not have.
  for (const card of cards) {
    for (const c of [card.customer, card.customer2]) {
      const name = bare(c?.name ?? '')
      const had = name ? byKey.get(brandKey(name)) : undefined
      if (!had) continue
      if (!had.aadhaar && c?.uid) had.aadhaar = c.uid
      if (!had.phone && c?.mobile) had.phone = c.mobile
    }
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name))
}

const digits = (typed: string) => typed.replace(/\D/g, '').slice(0, 10)
const mobileBox = (mobile: string) => `w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 transition ${
  mobile.length === 10
    ? 'border-green-500 bg-green-50 focus:border-green-600 focus:ring-green-600/20 dark:border-green-600 dark:bg-green-950/30'
    : 'border-stone-300 bg-stone-50 focus:border-shiv-green focus:ring-shiv-green/20 dark:border-white/15 dark:bg-stone-950'
} dark:text-stone-100`

function CustomerFields({ value, onChange, accounts = [] }: { value: CustomerInfo; onChange: (next: CustomerInfo) => void; accounts?: CustomerAccount[] }) {
  const byName = useMemo(() => new Map(accounts.map((a) => [brandKey(a.name), a])), [accounts])
  const names = useMemo(() => accounts.map((a) => a.name), [accounts])
  const others = value.otherMobiles ?? []
  const setOthers = (next: string[]) => onChange({ ...value, otherMobiles: next })
  const added = useRef(false)
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {(
        // Pick the customer's account and the card takes its mobile and
        // Aadhaar; a name not in the books can still be typed.
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-muted">M/s (Name)</span>
          <ComboBox
            value={value.name}
            placeholder="Pick or type a customer"
            options={names}
            note={(n) => byName.get(brandKey(n))?.phone ?? ''}
            onChange={(name) => {
              const account = byName.get(brandKey(name))
              onChange({
                ...value,
                name,
                // Another customer's first number takes the last one's others with it.
                ...(account?.phone && account.phone !== value.mobile ? { otherMobiles: [] } : {}),
                ...(account ? { mobile: account.phone || value.mobile, uid: account.aadhaar || value.uid } : {}),
              })
            }}
            className="w-full rounded-lg border border-stone-300 bg-stone-50 px-3 py-2 text-sm outline-none transition focus:border-shiv-green focus:ring-2 focus:ring-shiv-green/20 dark:border-white/15 dark:bg-stone-950 dark:text-stone-100"
          />
        </label>
      )}
      {/* The first number and a key for another; the rest come up under it, each with its own remove key. */}
      <div className="gc-mob grid grid-cols-[minmax(0,1fr)_auto] content-start items-end gap-2">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-muted">Mobile</span>
          <input type="tel" inputMode="numeric" maxLength={10} value={value.mobile} onChange={(e) => onChange({ ...value, mobile: digits(e.target.value) })} className={mobileBox(value.mobile)} />
        </label>
        <button
          type="button"
          aria-label="Add another mobile number"
          title="Add another number"
          disabled={others.length >= MOST_MOBILES - 1}
          onClick={() => { added.current = true; setOthers([...others, '']) }}
          className="gc-more rounded-lg border border-stone-300 px-3 py-2"
        >
          <Plus size={20} />
        </button>
        {others.map((m, i) => (
          <Fragment key={i}>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={10}
              aria-label={`Mobile ${i + 2}`}
              placeholder={`Mobile ${i + 2}`}
              value={m}
              // Only a box just asked for takes the typing, not one that came with a saved card.
              ref={(el) => { if (el && added.current && i === others.length - 1) { added.current = false; el.focus() } }}
              onChange={(e) => setOthers(others.map((was, n) => (n === i ? digits(e.target.value) : was)))}
              className={mobileBox(m)}
            />
            <button type="button" aria-label={`Remove mobile ${i + 2}`} title="Remove this number" onClick={() => setOthers(others.filter((_, n) => n !== i))} className="gc-more gc-less rounded-lg border border-stone-300 px-3 py-2">
              <X size={20} />
            </button>
          </Fragment>
        ))}
      </div>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-muted">UID</span>
        <input
          type="text"
          inputMode="text"
          maxLength={12}
          value={value.uid}
          onChange={(e) => {
            const typed = e.target.value.toUpperCase().slice(0, 12)
            onChange({ ...value, uid: typed })
          }}
          className={`w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 transition ${
            value.uid.length === 12
              ? 'border-green-500 bg-green-50 focus:border-green-600 focus:ring-green-600/20 dark:border-green-600 dark:bg-green-950/30'
              : 'border-stone-300 bg-stone-50 focus:border-shiv-green focus:ring-shiv-green/20 dark:border-white/15 dark:bg-stone-950'
          } dark:text-stone-100`}
        />
      </label>
    </div>
  )
}

/** One tab of the Card 1 / Card 2 switch, labelled with its customer once typed. */
function CardTab({ title, name, years, active, onSelect, onRemove }: {
  title: string
  name: string
  years: GuaranteeYears
  active: boolean
  onSelect: () => void
  onRemove?: () => void
}) {
  return (
    <div
      data-on={active ? '' : undefined}
      className={`gc-tab flex items-center rounded-xl border transition ${
        active
          ? 'border-shiv-green bg-white shadow-sm dark:bg-stone-900'
          : 'border-stone-300 bg-stone-50 dark:border-white/15 dark:bg-white/5'
      }`}
    >
      <button type="button" role="tab" aria-selected={active} onClick={onSelect} className="flex items-baseline gap-2 py-2 pl-4 pr-3 text-left">
        <span className={`text-sm font-bold ${active ? 'text-stone-900 dark:text-stone-50' : 'text-muted'}`}>{title}</span>
        <span className="max-w-40 truncate text-xs text-muted">{name.trim() || '—'}</span>
        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-bold text-stone-700 dark:bg-white/10 dark:text-stone-200">
          {years ? `${years} yr` : 'no gty'}
        </span>
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${title}`}
          className="mr-1.5 flex h-6 w-6 items-center justify-center rounded-full text-muted transition hover:bg-red-50 hover:text-danger dark:hover:bg-red-950/30"
        >
          <X size={13} />
        </button>
      )}
    </div>
  )
}

function GuaranteeSelect({
  value,
  onChange,
  className,
}: {
  value: GuaranteeYears
  onChange: (years: GuaranteeYears) => void
  className: string
}) {
  // A brand set in Rates to a year with no seal (5, 15…) still shows as its own option.
  const options = SEAL_YEARS.includes(value) || value === 0 ? SEAL_YEARS : [...SEAL_YEARS, value].sort((a, b) => a - b)
  return (
    <select
      value={value}
      onChange={(e) => onChange(Number(e.target.value) as GuaranteeYears)}
      className={`gc-years ${className} cursor-pointer ${value ? 'font-semibold text-shiv-red' : 'text-muted'}`}
      aria-label="Guarantee period"
    >
      <option value={0}>None</option>
      {options.map((y) => (
        <option key={y} value={y}>{y} {y === 1 ? 'year' : 'years'}</option>
      ))}
    </select>
  )
}

/** Tap-to-fill suggestions for a card row on a phone. */
type Picks = {
  brands: { name: string; years: number }[]
  thicknesses: string[]
  sizes: { label: string; length: number; lengthSoot: number; height: number; heightSoot: number }[]
}

const dimLabel = (inches: number, soot: number) => (soot ? `${inches} ${soot}/8` : String(inches))

/**
 * What the counter usually writes on a card, most used first: brands that
 * carry a guarantee (from the price list, ordered by how often past cards
 * used them), and the thicknesses and sizes of past cards.
 */
function usePicks(guarantees: GuaranteeDocument[], brandOptions: Brand[]): Picks {
  return useMemo(() => {
    const items = guarantees.slice(-300).flatMap((g) => g.items ?? [])

    const used = new Map<string, number>()
    for (const it of items) {
      const k = String(it.brandName ?? '').trim().toLowerCase()
      if (k) used.set(k, (used.get(k) ?? 0) + 1)
    }
    const seen = new Set<string>()
    const brands = brandOptions
      .filter((b) => b.guaranteeYears > 0)
      .filter((b) => {
        const k = b.name.trim().toLowerCase()
        if (seen.has(k)) return false
        seen.add(k)
        return true
      })
      .map((b) => ({ name: b.name, years: b.guaranteeYears, n: used.get(b.name.trim().toLowerCase()) ?? 0 }))
      .sort((a, b) => b.n - a.n || b.years - a.years || a.name.localeCompare(b.name))
      .slice(0, 12)
      .map(({ name, years }) => ({ name, years }))

    const thick = new Map<string, number>()
    for (const it of items) {
      const t = String(it.thickness ?? '').trim()
      if (t) thick.set(t, (thick.get(t) ?? 0) + 1)
    }
    const thicknesses = [...thick].sort((a, b) => b[1] - a[1]).map(([t]) => t)
    for (const t of ['30mm', '32mm', '19mm', '12mm']) if (!thicknesses.includes(t)) thicknesses.push(t)

    const size = new Map<string, Picks['sizes'][number] & { n: number }>()
    for (const it of items) {
      const h = it.height
      const w = it.width
      if (!h?.inches || !w?.inches) continue
      const key = `${h.inches}.${h.soot ?? 0}x${w.inches}.${w.soot ?? 0}`
      const was = size.get(key)
      if (was) was.n += 1
      else size.set(key, {
        label: `${dimLabel(h.inches, h.soot ?? 0)} × ${dimLabel(w.inches, w.soot ?? 0)}`,
        length: h.inches, lengthSoot: h.soot ?? 0, height: w.inches, heightSoot: w.soot ?? 0, n: 1,
      })
    }
    const sizes = [...size.values()]
      .sort((a, b) => b.n - a.n)
      .slice(0, 10)
      .map(({ label, length, lengthSoot, height, heightSoot }) => ({ label, length, lengthSoot, height, heightSoot }))

    return { brands, thicknesses: thicknesses.slice(0, 8), sizes }
  }, [guarantees, brandOptions])
}

/** One row of tap buttons, scrolling sideways when it is longer than the screen. */
function PickRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 px-0.5 text-[10px] font-bold uppercase tracking-wide text-muted">{label}</div>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{children}</div>
    </div>
  )
}

const chip = (on: boolean) =>
  `h-9 shrink-0 whitespace-nowrap rounded-full border px-3 text-sm font-semibold transition ${
    on
      ? 'border-shiv-green bg-shiv-green text-stone-950'
      : 'border-stone-300 bg-white text-stone-700 dark:border-white/15 dark:bg-stone-900 dark:text-stone-200'
  }`

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Brand, thickness and size for the row being filled, a tap each — typing
 * still works below. The brand is the card's (one card is one brand), the
 * same as the box above the rows, not a second brand for the row.
 */
function QuickPicks({ row, picks, brand, onBrand, onPick }: {
  row: SizeRow
  picks: Picks
  brand: string
  onBrand: (brand: string) => void
  onPick: (patch: Partial<SizeRow>) => void
}) {
  return (
    <div className="col-span-6 grid gap-2 border-b border-stone-200 pb-2 dark:border-white/10 md:hidden">
      {picks.brands.length > 0 && (
        <PickRow label="Brand">
          {picks.brands.map((b) => (
            <button key={b.name} type="button" className={chip(sameText(brand, b.name))} onClick={() => onBrand(b.name)}>
              {b.name} <span className="font-normal opacity-70">{b.years}y</span>
            </button>
          ))}
        </PickRow>
      )}
      <PickRow label="Thickness">
        {picks.thicknesses.map((t) => (
          <button key={t} type="button" className={chip(sameText(row.thickness, t))} onClick={() => onPick({ thickness: t })}>
            {t}
          </button>
        ))}
      </PickRow>
      {picks.sizes.length > 0 && (
        <PickRow label="Size">
          {picks.sizes.map((z) => {
            const on = row.length === z.length && Number(row.lengthSoot || 0) === z.lengthSoot
              && row.height === z.height && Number(row.heightSoot || 0) === z.heightSoot
            return (
              <button
                key={z.label}
                type="button"
                className={chip(on)}
                onClick={() => onPick({
                  length: z.length, lengthSoot: z.lengthSoot || '', height: z.height, heightSoot: z.heightSoot || '', qty: row.qty || 1,
                })}
              >
                {z.label}
              </button>
            )
          })}
        </PickRow>
      )}
    </div>
  )
}

/** "Auto" highlight: the first suggestion when it starts with what is typed, else none. */
const AUTO = -2

/**
 * A box that takes anything typed (a new value is kept as typed, and offered
 * from its first saved card on) and offers a list under it, filtered as you
 * type, each value once, with a note on the right (a rate, the years). Opens as
 * you type or click; Up/Down move in it, Enter or a click picks, Esc closes.
 */
export function ComboBox({ value: typed, auto = '', options, note, placeholder, onChange, className }: {
  value: string
  /** What the box says while nothing of its own is typed (a line's design: the card's brand). Typing replaces it. */
  auto?: string
  options: string[]
  note?: (option: string) => string
  placeholder: string
  onChange: (value: string) => void
  className: string
}) {
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(AUTO)
  const listRef = useRef<HTMLUListElement>(null)
  // Emptied by hand: it stays empty until the box is left, so the next letter does not land behind the brand.
  const [emptied, setEmptied] = useState(false)
  const value = typed || (emptied ? '' : auto)
  const q = brandKey(typed)
  const shown = useMemo(() => {
    if (!q) return options.slice(0, 50)
    const starts: string[] = []
    const has: string[] = []
    for (const o of options) {
      const n = brandKey(o)
      if (n.startsWith(q)) starts.push(o)
      else if (n.includes(q)) has.push(o)
    }
    return [...starts, ...has].slice(0, 50)
  }, [options, q])
  const active = hi === AUTO ? (q && shown[0] && brandKey(shown[0]).startsWith(q) ? 0 : -1) : Math.min(hi, shown.length - 1)
  const expanded = open && shown.length > 0

  useEffect(() => {
    if (expanded && active >= 0) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [expanded, active])

  function pick(option: string) {
    onChange(option)
    setOpen(false)
    setHi(AUTO)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!expanded) {
      if (e.key === 'ArrowDown' && e.altKey) { e.preventDefault(); setOpen(true) }
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setHi((Math.max(active, step > 0 ? -1 : 0) + step + shown.length) % shown.length)
    } else if (e.key === 'Enter') {
      if (active < 0) { setOpen(false); return }
      e.preventDefault()
      e.stopPropagation()
      pick(shown[active])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
    } else if (e.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <input
        value={value}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={expanded}
        aria-autocomplete="list"
        autoComplete="off"
        onChange={(e) => { onChange(e.target.value); setEmptied(e.target.value === ''); setOpen(true); setHi(AUTO) }}
        onFocus={(e) => { if (!typed && auto) e.currentTarget.select() }}
        onMouseDown={(e) => {
          setOpen(true)
          // The first tap keeps the whole of the brand selected, for a design number to be typed over it.
          if (!typed && auto && document.activeElement !== e.currentTarget) { e.preventDefault(); e.currentTarget.focus() }
        }}
        onBlur={() => { setOpen(false); setEmptied(false) }}
        onKeyDown={onKeyDown}
        className={className}
      />
      {expanded && (
        <ul
          ref={listRef}
          role="listbox"
          className="absolute left-0 top-full z-30 mt-1 max-h-64 w-full min-w-44 overflow-y-auto rounded-lg border border-stone-200 bg-white py-1 shadow-lg dark:border-white/10 dark:bg-stone-900"
        >
          {shown.map((o, i) => {
            const side = note?.(o) ?? ''
            return (
              <li
                key={o}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => { e.preventDefault(); pick(o) }}
                onMouseEnter={() => setHi(i)}
                className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-sm ${
                  i === active ? 'bg-shiv-green/15 text-stone-900 dark:text-stone-50' : 'text-stone-700 dark:text-stone-200'
                }`}
              >
                <span className="truncate">{o}</span>
                {side && <span className="shrink-0 text-xs tabular-nums text-muted">{side}</span>}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function SizeTable({
  rows,
  setRows,
  options,
  rates,
  picks,
  brand,
  setBrand,
  brands,
}: {
  rows: SizeRow[]
  setRows: (updater: (prev: SizeRow[]) => SizeRow[]) => void
  options: ComboOptions
  rates: Rates
  picks: Picks
  brand: string
  setBrand: (brand: string) => void
  brands: string[]
}) {
  // A row's rate: the quotation's for its Type, else for the card brand; a saved card's only when the quotation has none.
  const rateFor: RateLookup = rowRate(rates, brand)
  // The row the tap buttons fill: the one last touched, else the first still empty.
  const [activeId, setActiveId] = useState<string | null>(null)
  const active = rows.find((r) => r.id === activeId)?.id
    ?? (rows.find((r) => !isRowFilled(r)) ?? rows[rows.length - 1]).id
  /*
   * On a phone only the row being filled is open, as taps and the boxes a
   * door needs (type or design, length, height, pieces); rate, amount and an
   * unusual thickness are behind Change (`changing`), and every other row is
   * one line. The wide
   * screen keeps every box as columns.
   */
  const [changing, setChanging] = useState<string | null>(null)
  const phone = (shown: boolean) => (shown ? '' : 'max-md:hidden')
  const rupee = (n: number | '') => (n === '' ? '' : `₹${Number(n).toLocaleString('en-IN')}`)
  const rowLine = (r: SizeRow) => [
    r.thickness,
    r.type && !sameText(r.type, brand) ? r.type : '',
    r.length !== '' || r.height !== ''
      ? `${dimLabel(Number(r.length) || 0, Number(r.lengthSoot) || 0)} × ${dimLabel(Number(r.height) || 0, Number(r.heightSoot) || 0)}`
      : '',
    `${rowQty(r)} pc${rowQty(r) === 1 ? '' : 's'}`,
  ].filter(Boolean).join(' · ')
  const typeNames = useMemo(() => options.types.map((t) => t.name), [options.types])
  const typeYears = useMemo(() => new Map(options.types.map((t) => [t.name, t.years])), [options.types])
  const firstThickness = rows.find(isRowFilled)?.thickness ?? ''
  // One card is one brand: it is picked once here and its quotation rate fills
  // every row (a model number the quotation prices on its own keeps that one);
  // rows are never added or removed by it.
  function pickBrand(next: string) {
    setBrand(next)
    setRows((prev) => repriceForBrand(followBrand(prev, brand), rates, brand, next))
  }
  const cellClass =
    'w-full min-w-0 rounded border border-stone-200 bg-transparent px-2 py-1.5 text-sm text-stone-800 outline-none transition focus:border-shiv-green focus:bg-white md:border-transparent dark:border-white/10 dark:text-stone-100 dark:focus:bg-stone-950 md:dark:border-transparent'
  const sootClass =
    'gc-soot w-9 shrink-0 rounded border border-stone-200 bg-transparent px-1 py-1.5 text-sm text-muted outline-none transition focus:border-shiv-green focus:bg-white md:border-transparent dark:border-white/10 dark:focus:bg-stone-950 md:dark:border-transparent'

  // Copy the last filled row into a new row (same size/brand for the next door)
  // at the card's own rate, else the quotation's, keeping a trailing blank so the table still
  // grows as you type (lib/guaranteeRate duplicateLastRow).
  function duplicateRow() {
    setRows((prev) => duplicateLastRow(prev, copyRate(prev, rates, brand), uid, blankRow))
  }

  const rowActionClass =
    'mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-stone-300 bg-stone-50/60 px-3 py-2 text-xs font-semibold text-stone-600 transition hover:border-shiv-green hover:bg-stone-100 hover:text-stone-800 dark:border-white/15 dark:bg-white/5 dark:text-stone-300 dark:hover:bg-white/10 dark:hover:text-stone-100'

  // A grid rather than a table so nothing forces a minimum width: on a wide screen
  // it lines up as columns under one header; on a phone each row stacks into a
  // small labelled block instead of scrolling sideways.
  const gridCols =
    'md:grid-cols-[5.25rem_minmax(0,1fr)_6.25rem_6.25rem_3.25rem_3.75rem_4.25rem_5.25rem_2rem]'
  const labelClass = 'mb-0.5 block px-0.5 text-[10px] font-bold uppercase tracking-wide text-muted md:hidden'

  // Arrow keys move between cells like Excel. The cell under the caret is found from
  // the DOM (row = child of the grid, column = its nth input or select), so this keeps
  // working when columns change. Up/Down in a number box move rows instead of nudging
  // the number; Left/Right in a text box only leave it from its start or end (or when
  // all of it is selected, as it is on arrival); and while a Type or Thickness
  // list is open, Up/Down are left to it.
  const grid = useRef<HTMLDivElement>(null)
  function moveWithArrows(e: KeyboardEvent<HTMLDivElement>) {
    const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown'
    if (!vertical && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const el = e.target
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement)) return
    const rowEls = Array.from(grid.current?.children ?? []) as HTMLElement[]
    const cellsOf = (row?: HTMLElement) => (row ? Array.from(row.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')) : [])
    const r = rowEls.findIndex((row) => row.contains(el))
    if (r < 0) return
    const c = cellsOf(rowEls[r]).indexOf(el)

    let target: HTMLInputElement | HTMLSelectElement | undefined
    if (vertical) {
      if (el.getAttribute('aria-expanded') === 'true') return
      target = cellsOf(rowEls[r + (e.key === 'ArrowDown' ? 1 : -1)])[c]
    } else {
      const left = e.key === 'ArrowLeft'
      if (el instanceof HTMLInputElement && el.type !== 'number') {
        const { selectionStart: from, selectionEnd: to, value } = el
        const all = from === 0 && to === value.length
        const edge = left ? from === 0 && to === 0 : from === value.length && to === value.length
        if (from !== null && !all && !edge) return
      }
      target = cellsOf(rowEls[r])[c + (left ? -1 : 1)]
    }
    if (!target) return
    e.preventDefault()
    target.focus()
    if (target instanceof HTMLInputElement) target.select()
  }

  return (
    // A brand goes on the card as it is typed: the panel's proper-case rule
    // (lib/properInputs) took "DDLED" for caps lock and made it "Ddled".
    <div data-case="raw" className="gc-table">
      <div className="gc-brand border-b border-stone-100 px-4 py-3 dark:border-white/10">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-muted">Brand for this card</span>
          <ComboBox
            value={brand}
            placeholder="Pick a brand — its rate fills every row"
            options={brands}
            note={(name) => {
              const rate = rates.list(name, firstThickness)
              const years = typeYears.get(name) ?? 0
              return [rate !== '' ? `₹${rate}` : '', years ? `${years}y` : ''].filter(Boolean).join(' · ')
            }}
            onChange={pickBrand}
            className="w-full rounded-lg border border-stone-300 bg-stone-50 px-3 py-2 text-sm outline-none transition focus:border-shiv-green focus:ring-2 focus:ring-shiv-green/20 dark:border-white/15 dark:bg-stone-950 dark:text-stone-100"
          />
        </label>
      </div>
      <div
        className={`gc-cols hidden gap-1 border-b border-stone-200 bg-stone-100 px-1 py-2 text-xs font-bold uppercase tracking-wide text-muted md:grid dark:border-white/10 dark:bg-white/5 ${gridCols}`}
      >
        <span className="truncate px-2">Thickness</span>
        <span className="px-2">Type</span>
        <span className="px-2 text-right">Length</span>
        <span className="px-2 text-right">Height</span>
        <span className="px-2 text-right">Pcs</span>
        <span className="px-1 text-right">Sq ft</span>
        <span className="px-2 text-right" title="Rupees per sq ft">Rate</span>
        <span className="px-2 text-right">Amount</span>
        <span />
      </div>
      <div ref={grid} onKeyDown={moveWithArrows} className="flex flex-col gap-2 md:gap-0">
        {rows.map((row) => (
          <div
            key={row.id}
            onFocusCapture={() => setActiveId(row.id)}
            onPointerDown={() => setActiveId(row.id)}
            className={`gc-row relative grid grid-cols-6 gap-x-2 gap-y-1.5 rounded-lg border p-2 pr-9 md:items-center md:gap-1 md:rounded-none md:border-0 md:border-b md:border-stone-100 md:bg-transparent md:p-0.5 md:pr-0.5 md:last:border-b-0 dark:border-white/10 md:dark:border-white/5 ${row.id === active ? 'border-shiv-green/60 bg-shiv-green/5' : 'border-stone-200'} ${gridCols}`}
          >
            {row.id !== active && (
              <button
                type="button"
                onClick={() => setActiveId(row.id)}
                className="col-span-6 flex min-h-10 items-center justify-between gap-3 text-left md:hidden"
              >
                <span className="min-w-0 truncate text-base font-semibold">{isRowFilled(row) ? rowLine(row) : '+ Add another item'}</span>
                <span className="shrink-0 text-base font-bold tabular-nums">{rupee(row.amount)}</span>
              </button>
            )}
            {row.id === active && (
              <QuickPicks
                row={row}
                picks={picks}
                brand={brand}
                onBrand={pickBrand}
                // Filling the last row adds a blank one under it; the buttons stay on this row.
                onPick={(patch) => { setActiveId(row.id); updateSizeRow(setRows, row.id, rates, brand, patch) }}
              />
            )}
            <label className={`col-span-2 min-w-0 md:col-span-1 ${phone(row.id === active && changing === row.id)}`}>
              <span className={labelClass}>Other thickness</span>
              <ComboBox
                value={row.thickness}
                placeholder="—"
                options={options.thicknesses}
                note={(t) => { const rate = rateFor(row.type, t); return rate !== '' ? `₹${rate}` : '' }}
                onChange={(thickness) => updateSizeRow(setRows, row.id, rates, brand, { thickness })}
                className={cellClass}
              />
            </label>
            {/* Each row's own type or design name, always in view on a phone: a
                card's rows are often different designs of the one brand. */}
            <label className={`col-span-6 min-w-0 md:col-span-1 ${phone(row.id === active)}`}>
              <span className={labelClass}>Type / design</span>
              <ComboBox
                value={row.type}
                // The card's brand, as it is typed above (owner, 19 Dec 2026). A line left so is printed with it.
                auto={brand}
                placeholder="Design name"
                options={typeNames}
                note={(name) => {
                  const rate = rateFor(name, row.thickness)
                  const years = typeYears.get(name) ?? 0
                  return [rate !== '' ? `₹${rate}` : '', years ? `${years}y` : ''].filter(Boolean).join(' · ')
                }}
                onChange={(type) => updateSizeRow(setRows, row.id, rates, brand, { type })}
                // The empty line at the foot is not on the card yet: its brand is grey.
                className={`${cellClass} ${isRowFilled(row) || row === rows[0] ? '' : 'gc-not-yet'}`}
              />
            </label>
            <div className={`col-span-3 min-w-0 md:col-span-1 ${phone(row.id === active)}`}>
              <span className={labelClass}>Length</span>
              {/* On the POS pad: two figures in inches, then the soot, then height (owner, 4 Dec 2026; PosNumberPad fullAfter). */}
              <div className="flex items-center gap-0.5">
                <input
                  type="number"
                  value={row.length}
                  placeholder="0"
                  aria-label="Length"
                  data-pos-next="in"
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => updateSizeRow(setRows, row.id, rates, brand, { length: e.target.value === '' ? '' : Number(e.target.value) })}
                  className={`${cellClass} text-right`}
                />
                <input
                  type="number"
                  min={0}
                  max={7}
                  value={row.lengthSoot}
                  placeholder="0"
                  title="Soot (1/8 inch)"
                  aria-label="Length soot"
                  data-pos-next="1"
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) =>
                    updateSizeRow(setRows, row.id, rates, brand, {
                      lengthSoot: e.target.value === '' ? '' : Math.min(7, Math.max(0, Number(e.target.value))),
                    })
                  }
                  className={`${sootClass} text-right`}
                />
                <span className="shrink-0 text-xs text-muted">/8</span>
              </div>
            </div>
            <div className={`col-span-3 min-w-0 md:col-span-1 ${phone(row.id === active)}`}>
              <span className={labelClass}>Height</span>
              <div className="flex items-center gap-0.5">
                <input
                  type="number"
                  value={row.height}
                  placeholder="0"
                  aria-label="Height"
                  data-pos-next="in"
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => updateSizeRow(setRows, row.id, rates, brand, { height: e.target.value === '' ? '' : Number(e.target.value) })}
                  className={`${cellClass} text-right`}
                />
                <input
                  type="number"
                  min={0}
                  max={7}
                  value={row.heightSoot}
                  placeholder="0"
                  title="Soot (1/8 inch)"
                  aria-label="Height soot"
                  data-pos-next="1"
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) =>
                    updateSizeRow(setRows, row.id, rates, brand, {
                      heightSoot: e.target.value === '' ? '' : Math.min(7, Math.max(0, Number(e.target.value))),
                    })
                  }
                  className={`${sootClass} text-right`}
                />
                <span className="shrink-0 text-xs text-muted">/8</span>
              </div>
            </div>
            <label className={`col-span-3 min-w-0 md:col-span-1 ${phone(row.id === active)}`}>
              <span className={labelClass}>Pcs</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="One piece less"
                  onClick={() => updateSizeRow(setRows, row.id, rates, brand, { qty: Math.max(1, (Number(row.qty) || 1) - 1) })}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-stone-200 text-lg font-bold text-stone-700 dark:border-white/10 dark:text-stone-200 md:hidden"
                >
                  −
                </button>
                <input
                  type="number"
                  min={1}
                  value={row.qty}
                  placeholder="1"
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => updateSizeRow(setRows, row.id, rates, brand, { qty: e.target.value === '' ? '' : Number(e.target.value) })}
                  className={`${cellClass} text-center md:text-right`}
                />
                <button
                  type="button"
                  aria-label="One piece more"
                  onClick={() => updateSizeRow(setRows, row.id, rates, brand, { qty: (Number(row.qty) || 1) + 1 })}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-stone-200 text-lg font-bold text-stone-700 dark:border-white/10 dark:text-stone-200 md:hidden"
                >
                  +
                </button>
              </div>
            </label>
            <div className={`col-span-3 min-w-0 md:col-span-1 ${phone(row.id === active)}`}>
              <span className={labelClass}>Sq ft</span>
              <div className="px-1 py-1.5 text-right text-sm tabular-nums text-muted" title={rowSqft(row) ? `${fmtSqft(rowSqft(row))} sq ft a piece` : undefined}>
                {rowSqft(row) ? fmtSqft(rowSqft(row) * rowQty(row)) : '—'}
              </div>
            </div>
            {/* The money, on a phone: one line, worked out from the brand; Change opens the boxes. */}
            {row.id === active && (
              <div className="col-span-6 flex min-h-10 items-center justify-between gap-2 border-t border-stone-200 pt-1.5 md:hidden">
                <span className="min-w-0 truncate text-sm text-muted">
                  {row.sqftRate !== '' ? `${rupee(row.sqftRate)} / sq ft` : 'No rate yet'}
                  {row.amount !== '' && <b className="ml-2 text-base text-stone-900">{rupee(row.amount)}</b>}
                </span>
                <button
                  type="button"
                  onClick={() => setChanging(changing === row.id ? null : row.id)}
                  className="h-10 shrink-0 border-2 border-stone-900 px-3 text-sm font-bold uppercase"
                >
                  {changing === row.id ? 'Done' : 'Change'}
                </button>
              </div>
            )}
            <label className={`col-span-3 min-w-0 md:col-span-1 ${phone(row.id === active && changing === row.id)}`}>
              <span className={labelClass}>Rate / sq ft</span>
              <input
                type="number"
                value={row.sqftRate}
                placeholder="₹"
                title="Rupees per sq ft — the amount works itself out"
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => updateSizeRow(setRows, row.id, rates, brand, { sqftRate: e.target.value === '' ? '' : Number(e.target.value) })}
                className={`${cellClass} text-right`}
              />
            </label>
            <label className={`col-span-3 min-w-0 md:col-span-1 ${phone(row.id === active && changing === row.id)}`}>
              <span className={labelClass}>Amount</span>
              <input
                type="number"
                value={row.amount}
                placeholder="0"
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => updateSizeRow(setRows, row.id, rates, brand, { amount: e.target.value === '' ? '' : Number(e.target.value) })}
                className={`${cellClass} text-right`}
              />
            </label>
            <div className="absolute right-1 top-1 md:static md:text-center">
              {rows.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeSizeRow(setRows, row.id)}
                  aria-label="Remove row"
                  className="rounded p-1.5 text-muted transition hover:bg-red-50 hover:text-danger md:p-1 dark:hover:bg-red-950/30"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      <button type="button" onClick={duplicateRow} className={`gc-copy ${rowActionClass}`}>
        <Copy size={15} /> Duplicate last row
      </button>
    </div>
  )
}
