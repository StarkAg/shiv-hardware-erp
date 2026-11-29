import type { AluAddons } from '../../lib/aluminium'
import { slabRate, windowRates, type AluSheet, type WindowSheet } from '../../lib/aluSheet'
import { formatINR } from '../../lib/pricing'
import type { ProductCategory } from '../../lib/types'

/** A thickness's costs, as lib/aluSheet calcAllThicknessesSheet works them out. */
interface Row {
  name: string
  doorCost?: number
  chaukhatCost?: number
  accessories?: number
  total?: number
  decorFilm?: number
  brownCoated?: number
  reflectiveCost?: number
}
type T3 = [number, number, number]

/**
 * The aluminium cost on the quotation screen when it is priced by the selling
 * sheet: each cost with the sheet rate it comes from under it, and in "Edit
 * set" those rates are boxes to type in, here, for the price set picked below
 * (owner, 28 Nov 2026: "show the sheet rates here, edits too, not inside").
 * In Edit set every row shows, ticked or not, so any rate can be changed.
 */
export function AluSheetCostTable({ cat, addons, rows, sheet, area, hasSize, editMode, onChange }: {
  cat: ProductCategory
  addons: AluAddons
  rows: Row[]
  sheet: AluSheet
  /** The size's sqft as the sheet rounds it (lib/aluSheet sheetSize). */
  area: number
  hasSize: boolean
  editMode: boolean
  onChange: (next: AluSheet) => void
}) {
  const cost = (n: number | undefined) => (hasSize ? formatINR(n ?? 0) : '—')
  // Rows are numbered down the side as Excel does; row 1 is the column names.
  let rowNo = 1
  const num = () => <th className={ROW_NO}>{++rowNo}</th>

  // One row: its name, then for each thickness the cost and the rate under it.
  const line = (label: string, costs: (r: Row) => number | undefined, rates: T3, unit: string, set: (t: number, v: number) => void, opts: { on?: boolean; strong?: boolean } = {}) => {
    if (opts.on === false && !editMode) return null
    const off = opts.on === false
    return (
      <tr key={label}>
        {num()}
        <td className={`${CELL} px-2 py-1 ${off ? OFF : ''}`}>{label}</td>
        {rows.map((r, t) => (
          <td key={r.name} className={`${CELL} p-0 text-right align-top`}>
            <div className={`px-2 py-1 tabular-nums ${off ? OFF : ''}`}>{off ? '—' : cost(costs(r))}</div>
            {editMode ? (
              <label className="flex items-stretch border-t border-[#d4d4d4] dark:border-[#3f3f3f]">
                <input
                  type="number"
                  inputMode="decimal"
                  aria-label={`${label} rate, ${r.name}`}
                  value={rates[t]}
                  onChange={(e) => set(t, Number(e.target.value))}
                  className={INPUT}
                />
                {unit && <span className="flex w-10 shrink-0 items-center justify-center bg-[#ffcc99] text-[11px] text-[#3f3f76] dark:bg-[#4a3a2a] dark:text-[#e6d3bf]">{unit}</span>}
              </label>
            ) : unit ? (
              <div className="px-2 pb-1 text-[11px] text-[#7f7f7f] dark:text-[#a0a0a0]">₹{rates[t]}{unit}</div>
            ) : null}
          </td>
        ))}
      </tr>
    )
  }

  const t3 = (list: T3, t: number, v: number): T3 => list.map((x, i) => (i === t ? v : x)) as T3

  let body
  if (cat === 'aluminium-door') {
    const d = sheet.door
    const door = (key: keyof typeof d) => (t: number, v: number) => onChange({ ...sheet, door: { ...d, [key]: t3(d[key], t, v) } })
    body = (
      <>
        {line('Door', (r) => r.doorCost, d.door, '/sqft', door('door'))}
        {line('Chaukhat', (r) => r.chaukhatCost, d.chaukhat, '/rft', door('chaukhat'), { on: addons.chaukhat })}
        {line('Accessories', (r) => r.accessories, d.accessories, '', door('accessories'), { on: addons.accessories })}
        <tr>
          {num()}
          <td className={`${CELL} ${TOTAL} px-2 py-1.5`}>Total</td>
          {rows.map((r) => (
            <td key={r.name} className={`${CELL} ${TOTAL} px-2 py-1.5 text-right tabular-nums`}>{cost(r.total)}</td>
          ))}
        </tr>
        {line('Decor Film', (r) => r.decorFilm, d.decorFilm, '/sqft', door('decorFilm'), { on: addons.decorFilm })}
        {line('Brown Coated', (r) => r.brownCoated, d.brownCoated, '/sqft', door('brownCoated'), { on: addons.brownCoated })}
      </>
    )
  } else {
    const key = cat === 'window-3-track' ? 'win3' : 'win2'
    const w = sheet[key]
    const put = (next: WindowSheet) => onChange({ ...sheet, [key]: next })
    const rates = windowRates(area, w)
    const base = slabRate(area, w.slabs)
    // The slab this size falls in: the biggest not over its area, else the smallest.
    const sorted = w.slabs.map((s, i) => ({ ...s, i })).sort((a, b) => a.area - b.area)
    const slab = sorted.reduce((got, s) => (area >= s.area ? s : got), sorted[0])
    // 1.2 MM clear is that slab's rate; 1.6 MM and Hindalco are it plus their extra;
    // reflective is clear plus one extra for all three, as on the sheet.
    const setClear = (t: number, v: number) =>
      t === 0 && slab
        ? put({ ...w, slabs: w.slabs.map((s, i) => (i === slab.i ? { ...s, rate: v - w.extra[0] } : s)) })
        : put({ ...w, extra: t3(w.extra, t, v - base) })
    const setReflective = (t: number, v: number) => put({ ...w, reflective: v - rates[t].clear })
    body = (
      <>
        {line('Clear & Texture Glass', (r) => r.doorCost, rates.map((x) => x.clear) as T3, '/sqft', setClear)}
        {line('Reflective Glass', (r) => r.reflectiveCost, rates.map((x) => x.reflective) as T3, '/sqft', setReflective)}
        {cat === 'window-2-track' && line('SS Net', (r) => r.accessories, w.ssNet, '/sqft', (t, v) => put({ ...w, ssNet: t3(w.ssNet, t, v) }), { on: addons.ssNet })}
        {line('Brown Coated', (r) => r.brownCoated, w.brownCoated, '/sqft', (t, v) => put({ ...w, brownCoated: t3(w.brownCoated, t, v) }), { on: addons.brownCoated })}
        {editMode && slab && (
          <tr>
            {num()}
            <td colSpan={4} className={`${CELL} px-2 py-1 text-[11px] italic text-[#7f7f7f] dark:text-[#a0a0a0]`}>
              Glass rates are for {slab.area} sqft and up. 1.6 MM and Hindalco move with 1.2 MM; reflective is the same amount over clear for all three.
            </td>
          </tr>
        )}
      </>
    )
  }

  return (
    <div className="overflow-x-auto bg-white dark:bg-[#1f1f1f]">
      <table className={`w-full min-w-[520px] table-fixed border-collapse text-[13px] leading-tight text-[#000] dark:text-[#e6e6e6] md:text-sm ${SHEET_FONT}`}>
        <colgroup>
          <col className="w-9" />
          <col className="w-[28%]" />
          <col className="w-[24%]" />
          <col className="w-[24%]" />
          <col className="w-[24%]" />
        </colgroup>
        <thead>
          {/* The column letters, as across the top of a sheet. */}
          <tr>
            <th className={CORNER} aria-hidden />
            {['A', 'B', 'C', 'D'].map((c) => (
              <th key={c} className={COL_LETTER} aria-hidden>{c}</th>
            ))}
          </tr>
          <tr>
            <th className={ROW_NO}>1</th>
            <th className={`${CELL} ${HEAD} text-left`}>Item</th>
            {rows.map((r) => (
              <th key={r.name} className={`${CELL} ${HEAD} break-words text-right`}>{r.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>{body}</tbody>
      </table>
    </div>
  )
}

/*
 * Excel's own look (owner, 29 Nov 2026: "similar to excel sheet view, same
 * colours"): grey gridlines, grey column letters and row numbers, the names in
 * bold over a green rule, Excel's orange Input style on the boxes to type in,
 * the green cell border on the one being typed in, and the total in green.
 */
const SHEET_FONT = "font-['Aptos_Narrow',Calibri,'Segoe_UI',Arial,sans-serif]"
const CELL = 'border border-[#d4d4d4] dark:border-[#3f3f3f]'
const HEAD = 'border-b-2 border-b-[#217346] bg-white px-2 py-1.5 font-bold dark:border-b-[#4fa36f] dark:bg-[#1f1f1f]'
const COL_LETTER = 'h-6 border border-[#c6c6c6] bg-[#f3f3f3] text-center text-[11px] font-normal text-[#616161] dark:border-[#3f3f3f] dark:bg-[#2b2b2b] dark:text-[#a0a0a0]'
const CORNER = `${COL_LETTER} w-9`
const ROW_NO = 'border border-[#c6c6c6] bg-[#f3f3f3] px-1 text-center align-middle text-[11px] font-normal text-[#616161] dark:border-[#3f3f3f] dark:bg-[#2b2b2b] dark:text-[#a0a0a0]'
const TOTAL = 'border-t-2 border-t-[#217346] bg-[#e2efda] font-bold text-[#375623] dark:border-t-[#4fa36f] dark:bg-[#24382b] dark:text-[#a9d18e]'
const OFF = 'text-[#a6a6a6] dark:text-[#6b6b6b]'
const INPUT = 'h-8 w-full min-w-0 flex-1 bg-[#ffcc99] px-2 text-right tabular-nums text-[#3f3f76] outline-none focus:relative focus:z-10 focus:shadow-[inset_0_0_0_2px_#217346] dark:bg-[#4a3a2a] dark:text-[#e6d3bf] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'
