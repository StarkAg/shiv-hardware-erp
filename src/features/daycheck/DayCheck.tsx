import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useAction, useMutation } from 'convex/react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Camera, CheckCircle2, Loader2, Send, Trash2 } from 'lucide-react'
import { api } from '../../../convex/_generated/api'
import { PageHeader } from '../../components/ui'
import { toast } from '../../components/Toast'
import { useStore } from '../../lib/store'
import { indiaDate } from '../../lib/businessDate'
import { MONEY_KINDS } from '../../lib/billHtml'
import { READ_KIND_LABEL, usePhonePhotoActions, usePhoneQueue, type PhonePhoto } from '../../lib/phonePhotos'
import { compareDay, holdBack, type DayBookRow, type RegisterLine } from '../../lib/dayCheck'
import { useLive } from '../ledger/lib/cache'
import { rupees } from '../ledger/lib/format'
import { emptyBill, fillFromRead } from '../bills/BillBuilder'
import type { Bill, BillKind } from '../../lib/types'
// The register page's own reading and sums, the Cashier's (Check a page).
import { checkPage, fromReading } from '../../../cash-web/src/pageCheck.js'

/**
 * Day Check: the end of a day's entering, in three steps (owner, 29 Nov 2026).
 *
 *   1. Post all. Every bill photo in the voucher queue that the reader has
 *      read clearly, on an account already in the books, is posted as its
 *      voucher in one go, with its photos, exactly as Save in the bill form
 *      posts it. Anything less than clear stays in the queue, with the reason,
 *      for the bill form.
 *   2. The register. The day's pages of the paper cash register are added as
 *      photos; each is read (ai.readCashPage) and dated from the date written
 *      at its top, which can be put right here.
 *   3. The check. For each date, the Day Book's money is set against that
 *      date's register lines (lib/dayCheck.ts), and every disagreement is
 *      listed: on the register and not in the books, in the books and not on
 *      the register, an amount that differs, cash on one and online on the
 *      other, and the page's own sums that do not add up.
 *
 * Nothing in steps 2 and 3 writes anything: the photos are read and let go.
 */

type Group = { groupId: string; photos: PhonePhoto[]; read: PhonePhoto['read'] }

/** A register page photo, from the moment it is added to its reading. */
type Page = {
  id: string
  url: string
  status: 'reading' | 'ready' | 'failed'
  error?: string
  date: string
  lines: RegisterLine[]
  problems: string[]
}

const startOf = (day: string) => Date.parse(`${day}T00:00:00`)
const fmtDay = (day: string) => {
  const d = new Date(startOf(day))
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : day || 'No date'
}

/** A photo as big as the handwriting needs, as a JPEG, as base64 (as the Cashier sends it). */
async function shrink(file: File) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close?.()
  const url = canvas.toDataURL('image/jpeg', 0.88)
  return { url, data: url.replace(/^data:[^,]*,/, '') }
}

type PageLine = { id: string; amount: number | null; note: string; online: boolean; struck: boolean }
type ReadPage = { in: PageLine[]; out: PageLine[] }

/** A page's money lines, as the check needs them: no crossed-out lines, no online repeats. */
function linesOf(reading: ReturnType<typeof fromReading>, pageId: string): { lines: RegisterLine[]; problems: string[] } {
  const check = checkPage(reading)
  const page = reading as unknown as ReadPage
  const usable = (l: PageLine) => !l.struck && l.amount != null && l.amount > 0
  const line = (side: 'in' | 'out') => (l: PageLine): RegisterLine => ({ id: `${pageId}:${l.id}`, side, amount: l.amount ?? 0, note: l.note, online: l.online })
  const lines: RegisterLine[] = [
    ...page.in.filter(usable).map(line('in')),
    ...page.out.filter((l) => usable(l) && !check.repeats.has(l.id)).map(line('out')),
  ]
  return { lines, problems: check.problems }
}

const CARD = 'rounded-xl border border-stone-200/90 bg-white shadow-sm shadow-stone-900/5 dark:border-white/10 dark:bg-stone-900/90'
const STEP = 'flex items-center gap-2 border-b border-stone-100 px-4 py-3 text-sm font-bold uppercase tracking-wide text-stone-700 dark:border-white/10 dark:text-stone-200'
const NUM = 'inline-flex h-6 w-6 items-center justify-center rounded-full bg-stone-900 text-xs text-white dark:bg-white dark:text-stone-900'

export function DayCheck() {
  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title="Day Check" subtitle="Post the phone bills, then check the Day Book against the register pages" />
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-3 md:p-6">
        <PostAll />
        <RegisterCheck />
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 1. Post all                                                          */
/* ------------------------------------------------------------------ */

function PostAll() {
  const queue = usePhoneQueue()
  const photoActions = usePhonePhotoActions()
  const postToLedger = useMutation(api.billLedger.postBill)
  const { saveBill, nextBillNumber } = useStore()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Record<string, string>>({}) // groupId -> voucher label, or 'failed: …'

  // The voucher queue's photos, a bill to a group, oldest first.
  const groups = useMemo(() => {
    const map = new Map<string, Group>()
    for (const p of queue ?? []) {
      if (p.source !== 'voucher' || !p.groupId) continue
      const g = map.get(p.groupId) ?? { groupId: p.groupId, photos: [], read: p.read }
      g.photos.push(p)
      g.read = g.read ?? p.read
      map.set(p.groupId, g)
    }
    return [...map.values()].sort((a, b) => Math.min(...a.photos.map((p) => p.at)) - Math.min(...b.photos.map((p) => p.at)))
  }, [queue])

  const today = indiaDate()
  const ready = groups.filter((g) => !holdBack(g.read, today) && !done[g.groupId])
  const waiting = groups.filter((g) => holdBack(g.read, today))

  async function postOne(g: Group) {
    const read = g.read!
    const kind = read.kind as BillKind
    const bill = fillFromRead(emptyBill(nextBillNumber(), kind), read)
    const money = MONEY_KINDS.includes(kind)
    const attachments = g.photos.map((p) => ({ storageId: p.storageId, kind: money ? ('receipt' as const) : ('bill' as const) }))
    const total = money ? Number(bill.moneyAmount) || 0 : Number(bill.total) || 0
    const outgoing = { ...bill, total, attachments } as Bill & { total: number }
    const res = await postToLedger({ bill: JSON.parse(JSON.stringify(outgoing)) as never, attachments: attachments as never, keepAsBill: true, expectedRev: null })
    const stored = { ...outgoing, ...((res?.bill as Bill) ?? {}) } as Bill & { total: number }
    delete stored.postError
    saveBill(stored)
    await photoActions.file(g.photos)
    return stored
  }

  async function postAll() {
    if (!ready.length || busy) return
    setBusy(true)
    let posted = 0
    for (const g of ready) {
      try {
        const stored = await postOne(g)
        posted += 1
        setDone((d) => ({ ...d, [g.groupId]: `Posted ${stored.number ? `No. ${stored.number}` : ''}`.trim() }))
      } catch (err) {
        const data = (err as { data?: unknown })?.data
        const message = typeof data === 'string' ? data : err instanceof Error ? err.message : String(err)
        setDone((d) => ({ ...d, [g.groupId]: `failed: ${message}` }))
      }
    }
    setBusy(false)
    toast(posted === ready.length ? `${posted} ${posted === 1 ? 'bill' : 'bills'} posted` : `${posted} of ${ready.length} posted. See the ones that failed.`, posted === ready.length ? 'ok' : 'error')
  }

  const failed = groups.filter((g) => done[g.groupId]?.startsWith('failed'))

  return (
    <section className={CARD}>
      <div className={STEP}><span className={NUM}>1</span> Post all from the voucher queue</div>
      {queue === undefined ? (
        <p className="flex items-center gap-2 px-4 py-4 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Loading the queue</p>
      ) : groups.length === 0 ? (
        <p className="flex items-center gap-2 px-4 py-4 text-sm text-muted"><CheckCircle2 className="h-4 w-4 text-shiv-green" /> The voucher queue is empty: every bill is in the books.</p>
      ) : (
        <div className="flex flex-col gap-3 p-4">
          {ready.length > 0 && (
            <>
              <p className="text-sm text-muted">Read clearly and on an account in the books. Look them over, then post them all.</p>
              <QueueTable groups={ready} done={done} />
              <button
                type="button"
                onClick={postAll}
                disabled={busy}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#1673d6] px-5 text-base font-bold uppercase tracking-wide text-white disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
                {busy ? 'Posting' : `Post all ${ready.length}`}
              </button>
            </>
          )}
          {failed.length > 0 && (
            <>
              <p className="flex items-center gap-2 text-sm font-semibold text-shiv-red"><AlertTriangle className="h-4 w-4" /> Not posted</p>
              <QueueTable groups={failed} done={done} />
            </>
          )}
          {waiting.length > 0 && (
            <>
              <p className="text-sm text-muted">
                Need a look first. Open them in the <Link to="/day" className="font-semibold text-[#1673d6] underline">bill form</Link>, under From the phone.
              </p>
              <QueueTable groups={waiting} reason />
            </>
          )}
        </div>
      )}
    </section>
  )
}

function QueueTable({ groups, done = {}, reason = false }: { groups: Group[]; done?: Record<string, string>; reason?: boolean }) {
  const today = indiaDate()
  return (
    <div className="overflow-x-auto rounded-lg border border-stone-200 dark:border-white/10">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="bg-stone-50 text-left text-xs uppercase text-muted dark:bg-white/5">
          <tr>
            <th className="w-16 px-3 py-2">Photo</th>
            <th className="px-3 py-2">Kind</th>
            <th className="px-3 py-2">Party</th>
            <th className="px-3 py-2">Date</th>
            <th className="px-3 py-2">Bill no.</th>
            <th className="px-3 py-2 text-right">Amount</th>
            <th className="px-3 py-2">{reason ? 'Why' : ''}</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const r = g.read
            const money = Number(r?.total) || Number(r?.paid) || 0
            const state = done[g.groupId]
            return (
              <tr key={g.groupId} className="border-t border-stone-100 dark:border-white/10">
                <td className="px-3 py-1.5">
                  {g.photos[0]?.url ? (
                    <a href={g.photos[0].url} target="_blank" rel="noreferrer"><img src={g.photos[0].url} alt="" className="h-10 w-10 rounded object-cover" /></a>
                  ) : null}
                  {g.photos.length > 1 && <span className="text-[11px] text-muted">{g.photos.length} pages</span>}
                </td>
                <td className="px-3 py-1.5">{r?.kind ? READ_KIND_LABEL[r.kind] ?? r.kind : '—'}</td>
                <td className="px-3 py-1.5 font-semibold">{r?.party || '—'}</td>
                <td className="px-3 py-1.5 whitespace-nowrap">{r?.date ? fmtDay(r.date) : '—'}</td>
                <td className="px-3 py-1.5">{r?.refNo || '—'}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{money ? rupees(money) : '—'}</td>
                <td className="px-3 py-1.5 text-xs">
                  {reason ? <span className="text-[#9a6b00]">{holdBack(r, today)}</span>
                    : state?.startsWith('failed') ? <span className="text-shiv-red">{state.slice(8)}</span>
                    : state ? <span className="inline-flex items-center gap-1 text-shiv-green"><CheckCircle2 className="h-3.5 w-3.5" />{state}</span>
                    : null}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 2 and 3. The register pages, and the check                          */
/* ------------------------------------------------------------------ */

function RegisterCheck() {
  const readPage = useAction(api.ai.readCashPage)
  const [pages, setPages] = useState<Page[]>([])
  const picker = useRef<HTMLInputElement>(null)
  const patch = (id: string, over: Partial<Page>) => setPages((all) => all.map((p) => (p.id === id ? { ...p, ...over } : p)))

  async function add(files: FileList | null) {
    for (const file of Array.from(files ?? [])) {
      const id = `pg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
      let shot: { url: string; data: string }
      try { shot = await shrink(file) } catch { toast(`${file.name} is not a photo that can be read.`, 'error'); continue }
      setPages((all) => [...all, { id, url: shot.url, status: 'reading', date: '', lines: [], problems: [] }])
      void readPage({ data: shot.data })
        .then((res) => {
          const out = res as { ok: boolean; page?: unknown; error?: string }
          if (!out.ok || !out.page) { patch(id, { status: 'failed', error: out.error || 'Could not be read' }); return }
          const page = fromReading(out.page)
          const { lines, problems } = linesOf(page, id)
          patch(id, { status: 'ready', date: page.date, lines, problems })
        })
        .catch((err: unknown) => patch(id, { status: 'failed', error: err instanceof Error ? err.message : String(err) }))
    }
  }

  // The pages a date at a time, in date order; pages with no date read wait for one.
  const dates = useMemo(() => [...new Set(pages.filter((p) => p.status === 'ready' && p.date).map((p) => p.date))].sort(), [pages])

  return (
    <>
      <section className={CARD}>
        <div className={STEP}><span className={NUM}>2</span> The register pages</div>
        <div className="flex flex-col gap-3 p-4">
          <p className="text-sm text-muted">Add the day's register pages. Each page is read and dated from the date written at its top. Several days can go in at once.</p>
          <input ref={picker} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = '' }} />
          <button
            type="button"
            onClick={() => picker.current?.click()}
            className="inline-flex min-h-12 items-center justify-center gap-2 self-start rounded-lg bg-[#1673d6] px-5 text-base font-bold uppercase tracking-wide text-white"
          >
            <Camera className="h-5 w-5" /> Add register photos
          </button>
          {pages.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {pages.map((p) => (
                <div key={p.id} className="flex flex-col overflow-hidden rounded-lg border border-stone-200 dark:border-white/10">
                  <a href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt="Register page" className="h-32 w-full object-cover" /></a>
                  <div className="flex flex-col gap-1.5 p-2 text-xs">
                    {p.status === 'reading' && <span className="flex items-center gap-1 text-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading</span>}
                    {p.status === 'failed' && <span className="text-shiv-red">{p.error}</span>}
                    {p.status === 'ready' && (
                      <label className="flex items-center gap-1.5">
                        <span className="text-muted">Date</span>
                        <input
                          type="date"
                          value={p.date}
                          onChange={(e) => patch(p.id, { date: e.target.value })}
                          className={`min-w-0 flex-1 rounded border px-1.5 py-1 ${p.date ? 'border-stone-200' : 'border-shiv-red'}`}
                        />
                      </label>
                    )}
                    {p.status === 'ready' && <span className="text-muted">{p.lines.length} money lines</span>}
                    <button type="button" onClick={() => setPages((all) => all.filter((x) => x.id !== p.id))} className="inline-flex items-center gap-1 self-start text-muted hover:text-shiv-red">
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {pages.some((p) => p.status === 'ready' && !p.date) && (
            <p className="flex items-center gap-2 text-sm text-shiv-red"><AlertTriangle className="h-4 w-4" /> No date was read on a page: put it in under the photo.</p>
          )}
        </div>
      </section>

      <section className={CARD}>
        <div className={STEP}><span className={NUM}>3</span> Day Book against the register</div>
        {dates.length === 0 ? (
          <p className="px-4 py-4 text-sm text-muted">Add a register page to check its day.</p>
        ) : (
          <div className="flex flex-col divide-y divide-stone-100 dark:divide-white/10">
            {dates.map((date) => (
              <DateCheck key={date} date={date} pages={pages.filter((p) => p.status === 'ready' && p.date === date)} />
            ))}
          </div>
        )}
      </section>
    </>
  )
}

function DateCheck({ date, pages }: { date: string; pages: Page[] }) {
  const from = startOf(date)
  const rows = useLive(api.reports.dayBook, { from, to: from + 86_399_999 }, `daycheck:${from}`) as DayBookRow[] | undefined
  const lines = useMemo(() => pages.flatMap((p) => p.lines), [pages])
  const result = useMemo(() => (rows ? compareDay(rows, lines) : null), [rows, lines])
  const pageProblems = pages.flatMap((p) => p.problems)

  const issues = result ? result.onlyRegister.length + result.onlyBook.length + result.differ.length + result.matched.filter((m) => m.modeDiffers).length + pageProblems.length : 0

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold">{fmtDay(date)}</h3>
        <Link to={`/paper?date=${date}`} className="text-sm font-semibold text-[#1673d6] underline">Open the Day Paper</Link>
      </div>
      {!result ? (
        <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Reading the Day Book</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
            <Figure label="In, Day Book" value={result.totals.bookIn} />
            <Figure label="In, register" value={result.totals.registerIn} other={result.totals.bookIn} />
            <Figure label="Out, Day Book" value={result.totals.bookOut} />
            <Figure label="Out, register" value={result.totals.registerOut} other={result.totals.bookOut} />
          </div>

          {issues === 0 ? (
            <p className="flex items-center gap-2 rounded-lg bg-[#e7f5ec] px-3 py-2 text-sm font-semibold text-[#0b6b3a]">
              <CheckCircle2 className="h-4 w-4" /> Every line agrees: {result.matched.length} paired.
            </p>
          ) : (
            <p className="flex items-center gap-2 rounded-lg bg-[#fff4cc] px-3 py-2 text-sm font-semibold text-[#6b4e00]">
              <AlertTriangle className="h-4 w-4" /> {issues} {issues === 1 ? 'thing does' : 'things do'} not agree. {result.matched.length} paired.
            </p>
          )}

          {result.differ.length > 0 && (
            <Issues title="Amount differs">
              {result.differ.map((d) => (
                <li key={d.book.id}>
                  <b>{d.book.party}</b> ({d.book.label}): Day Book {rupees(d.book.amount)}, register {rupees(d.line.amount)} "{d.line.note}"
                  <span className="text-muted"> · off by {rupees(Math.abs(d.book.amount - d.line.amount))}</span>
                </li>
              ))}
            </Issues>
          )}
          {result.onlyRegister.length > 0 && (
            <Issues title="On the register, not in the Day Book">
              {result.onlyRegister.map((l) => (
                <li key={l.id}>
                  {l.side === 'in' ? 'In' : 'Out'} {rupees(l.amount)} {l.note ? `"${l.note}"` : ''}{l.online ? ' · online' : ''}
                </li>
              ))}
            </Issues>
          )}
          {result.onlyBook.length > 0 && (
            <Issues title="In the Day Book, not on the register">
              {result.onlyBook.map((m) => (
                <li key={m.id}>
                  {m.side === 'in' ? 'In' : 'Out'} {rupees(m.amount)} · <b>{m.party}</b> ({m.label}){m.mode === 'online' ? ' · online' : ''}
                </li>
              ))}
            </Issues>
          )}
          {result.matched.some((m) => m.modeDiffers) && (
            <Issues title="Cash on one, online on the other">
              {result.matched.filter((m) => m.modeDiffers).map((m) => (
                <li key={m.book.id}>
                  <b>{m.book.party}</b> {rupees(m.book.amount)} ({m.book.label}): Day Book {m.book.mode}, register {m.line.online ? 'online' : 'cash'}
                </li>
              ))}
            </Issues>
          )}
          {pageProblems.length > 0 && (
            <Issues title="The page's own sums">
              {pageProblems.map((text, i) => <li key={i}>{text}</li>)}
            </Issues>
          )}
        </>
      )}
    </div>
  )
}

function Figure({ label, value, other }: { label: string; value: number; other?: number }) {
  const off = other !== undefined && Math.round((value - other) * 100) !== 0
  return (
    <div className={`rounded-lg border px-3 py-2 ${off ? 'border-[#d9303a] bg-[#fdecec]' : 'border-stone-200 dark:border-white/10'}`}>
      <div className="text-xs uppercase text-muted">{label}</div>
      <div className="text-lg font-bold tabular-nums">{rupees(value)}</div>
      {off && <div className="text-xs font-semibold text-[#b3262e]">{value > other! ? '+' : '−'}{rupees(Math.abs(value - other!))}</div>}
    </div>
  )
}

function Issues({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-sm font-bold uppercase tracking-wide text-stone-700 dark:text-stone-200">{title}</p>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">{children}</ul>
    </div>
  )
}

export default DayCheck
