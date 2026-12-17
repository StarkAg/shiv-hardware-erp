import { Fragment } from 'react'
import type { Quotation } from '../../lib/types'
import { assetPath } from '../../lib/assets'
import { COLS, SHEET, sizeSheet, sizesTotal } from '../../lib/sizeRates'
import { A4Page } from './A4Page'
import { legacyDimension, legacyThickness, yearsColor } from './QuotationPrint'

/**
 * Size Rates, on the shop's own quotation sheet: the same header, green title,
 * yellow band and rule, at the same places. What is the same for every row is on
 * the band (thickness, brand, rate, guarantee); what changes is in the rows
 * (height, width, cost). Brands compared have no band: each takes a cost column of
 * its own, headed by its name, rate and guarantee, the columns parted by upright
 * rules, with each brand's total at the foot. print-server/template.mjs buildSizeRatesHtml draws the same
 * page; positions are mm and must stay the same there.
 */

/** A long brand name prints smaller on the band, so it stays clear of the rate; template.mjs does the same. */
const bandNameSize = (name?: string) => ((name ?? '').length > 21 ? { fontSize: '12pt', lineHeight: 1.4 } : {})

export function SizeRatesPrint({ quote }: { quote: Quotation }) {
  const rates = quote.sizeRates
  if (!rates) return null
  const brands = [
    { name: rates.name, rate: rates.rate, category: rates.category, guaranteeYears: rates.guaranteeYears, costs: rates.rows.map((r) => r.cost), rates: rates.rows.map((r) => r.rate ?? rates.rate) },
    ...(rates.compare ?? []).map((c) => ({ name: c.name ?? c.brand, rate: c.rate, category: c.category, guaranteeYears: c.guaranteeYears, costs: c.costs, rates: c.rates ?? [c.rate] })),
  ]
  // The rates a brand's rows were priced at: one, or each thickness's (12 mm 88 / 19 mm 118).
  const rateText = (b: (typeof brands)[number]) => [...new Set(b.rates.filter((r): r is number => !!r))].join(' / ') || (b.rate ? String(b.rate) : '')
  const at = sizeSheet(brands.length, rates.rows.length)
  // Brand columns, each headed by name, rate and guarantee; only a long one-brand
  // sheet keeps the old yellow band (sizeSheet).
  const compare = at.columns
  const colW = (SHEET.right - SHEET.costLeft) / brands.length
  const colLeft = (i: number) => SHEET.costLeft + i * colW
  const bandThickness = (category?: Quotation['category']) => (category ? legacyThickness(category) : '')
  // Each row's thickness, in its own column before Height (owner, 16 Dec 2026).
  const rowThickness = rates.rows.map((r) => bandThickness(r.category ?? rates.category))
  // Left side of a row: thickness, height, X, width. The old band sheet keeps its places.
  const left = compare ? COLS : { thick: 0, heightRight: 51, x: 53, width: 60 }
  const coverageWord = rates.coverage === 'warranty' ? 'Warranty' : 'Guarantee'
  return (
    <A4Page>
      <div className="relative h-[297mm] w-[210mm] font-[Arial] text-[15pt] leading-[1.1] text-black">
        <img
          src={assetPath('assets/aluminium/header-door.jpeg')}
          alt=""
          className="absolute left-[27.94mm] top-[22.47mm] block h-[53.53mm] w-[88.06mm]"
        />
        {/* The title is "Quotation" (owner, 16 Dec 2026); the product shows in each column's thickness. */}
        <div className="absolute left-[29mm] top-[81.3mm] text-[#00b050]">Quotation</div>

        {compare ? (
          // No band: thickness, rate and guarantee sit in each brand's own column.
          <>
            {/* Yellow behind the brand columns' heads only, not the Rate / Guarantee labels. */}
            <div className="absolute" style={{ left: `${SHEET.costLeft}mm`, width: `${SHEET.right - SHEET.costLeft}mm`, top: `${at.rule}mm`, height: `${at.headFill}mm`, backgroundColor: '#FFFF00' }} />
            {/* And behind the sizes (Height X Width), left of the cost columns. */}
            <div className="absolute left-[29mm]" style={{ width: `${SHEET.costLeft - 29}mm`, top: `${at.first - 0.6}mm`, height: `${at.end - at.first + 0.6}mm`, backgroundColor: '#FFFF00' }} />
          </>
        ) : (
          <>
            <div className="absolute left-[29mm] top-[94.6mm]">Thickness</div>
            <div className="absolute left-[60mm] top-[94.6mm]">Brand</div>
            <div className="absolute left-[127mm] top-[94.6mm]">Rate</div>
            <div className="absolute left-[148mm] top-[94.6mm] w-[30mm] text-center">{coverageWord}</div>

            <div className="absolute left-[29mm]" style={{ width: `${SHEET.right - 29}mm`, top: `${SHEET.band}mm`, height: `${at.rule - SHEET.band}mm`, backgroundColor: '#FFFF00' }} />
            {brands.map((b, i) => {
              const top = `${SHEET.band + 1.3 + i * SHEET.bandRowH}mm`
              const years = b.guaranteeYears ?? 0
              return (
                <div key={i}>
                  <div className="absolute left-[29mm]" style={{ top }}>{bandThickness(b.category)}</div>
                  <div className="absolute left-[60mm] whitespace-nowrap" style={{ top, ...bandNameSize(b.name) }}>{b.name}</div>
                  <div className="absolute left-[127mm]" style={{ top }}>{b.rate || ''}</div>
                  <div className="absolute left-[148mm] w-[30mm] text-center" style={{ top, color: yearsColor(years) }}>{years ? `${years} Years` : ''}</div>
                </div>
              )
            })}
          </>
        )}
        <div className="absolute left-[29mm] border-t-[1.5px] border-black" style={{ width: `${SHEET.right - 29}mm`, top: `${at.rule}mm` }} />

        {compare && <div className="absolute" style={{ left: `${left.thick}mm`, top: `${at.head}mm` }}>Thickness</div>}
        <div className="absolute w-[22mm] text-right" style={{ left: `${left.heightRight - 22}mm`, top: `${at.head}mm` }}>Height</div>
        <div className="absolute" style={{ left: `${left.width}mm`, top: `${at.head}mm` }}>Width</div>
        {compare ? (
          <>
            {/* The heads (name, rate, guarantee) as one block, centred top to bottom in
                the yellow (owner, 16 Dec 2026); the grid keeps the labels in line. */}
            <div
              className="absolute left-[29mm] grid content-center"
              style={{
                top: `${at.rule}mm`,
                height: `${at.headFill}mm`,
                width: `${SHEET.right - 29}mm`,
                gridTemplateColumns: `${SHEET.costLeft - 29}mm repeat(${brands.length}, ${colW}mm)`,
                gridTemplateRows: `auto ${SHEET.rowH}mm ${SHEET.rowH}mm`,
              }}
            >
              <div style={{ gridColumn: 1, gridRow: 2 }}>Rate</div>
              <div style={{ gridColumn: 1, gridRow: 3 }}>{coverageWord}</div>
              {brands.map((b, i) => {
                const years = b.guaranteeYears ?? 0
                return (
                  <Fragment key={i}>
                    <div className="self-end px-[1.5mm] pb-[0.8mm] text-center font-bold leading-[1.05]" style={{ gridColumn: i + 2, gridRow: 1 }}>{b.name}</div>
                    <div className="text-center" style={{ gridColumn: i + 2, gridRow: 2 }}>{rateText(b)}</div>
                    <div className="text-center" style={{ gridColumn: i + 2, gridRow: 3, color: years ? yearsColor(years) : '#000000' }}>
                      {years ? `${years} Years` : '-'}
                    </div>
                  </Fragment>
                )
              })}
            </div>
          </>
        ) : (
          <div className="absolute left-[127mm]" style={{ top: `${at.head}mm` }}>Cost</div>
        )}

        <div className="absolute inset-0 leading-[1.05]">
          {rates.rows.map((row, i) => (
            <div key={i} className="absolute left-0 right-0 h-[6.45mm] whitespace-nowrap" style={{ top: `${at.first + i * SHEET.rowH}mm` }}>
              {compare && <span className="absolute" style={{ left: `${left.thick}mm` }}>{rowThickness[i]}</span>}
              <span className="absolute w-[22mm] text-right" style={{ left: `${left.heightRight - 22}mm` }}>{row.height ? legacyDimension(row.height) : row.size}</span>
              {row.width && <span className="absolute w-[5mm] text-center" style={{ left: `${left.x}mm` }}>X</span>}
              {row.width && <span className="absolute" style={{ left: `${left.width}mm` }}>{legacyDimension(row.width)}</span>}
              {compare ? (
                brands.map((b, j) => (
                  <span key={j} className="absolute text-center" style={{ left: `${colLeft(j)}mm`, width: `${colW}mm` }}>
                    {Math.round(b.costs[i] ?? 0) || ''}
                  </span>
                ))
              ) : (
                <span className="absolute left-[127mm]">{Math.round(row.cost)}</span>
              )}
            </div>
          ))}
        </div>

        {compare &&
          brands.map((_, i) => (
            <div
              key={i}
              className="absolute border-black"
              style={{
                left: `${colLeft(i)}mm`,
                top: `${at.rule}mm`,
                height: `${(at.total ? at.totalTop + SHEET.rowH : at.end) - at.rule}mm`,
                borderLeftWidth: i === 0 ? '1.5px' : '1px',
              }}
            />
          ))}

        {at.total && (
          <>
            <div className="absolute left-[29mm] border-t-[1.5px] border-black" style={{ width: `${SHEET.right - 29}mm`, top: `${at.end}mm` }} />
            <div className="absolute left-[29mm] font-bold" style={{ top: `${at.totalTop}mm` }}>Total</div>
            {compare ? (
              brands.map((b, i) => (
                <div key={i} className="absolute text-center font-bold" style={{ left: `${colLeft(i)}mm`, width: `${colW}mm`, top: `${at.totalTop}mm` }}>
                  {sizesTotal(b.costs) || ''}
                </div>
              ))
            ) : (
              <div className="absolute left-[127mm] font-bold" style={{ top: `${at.totalTop}mm` }}>{sizesTotal(brands[0].costs)}</div>
            )}
          </>
        )}
      </div>
    </A4Page>
  )
}
