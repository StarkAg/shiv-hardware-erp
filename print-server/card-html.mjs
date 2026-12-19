// The PVC guarantee card (54 x 86 mm), one HTML page per card. Plain JavaScript
// with no Node imports, so the same file builds the card in two places:
//   - print-server/template.mjs (the print server, scripts/card-job.mjs);
//   - the panel's screens, which hand the finished HTML to the desktop app to
//     print (electron/main.cjs "card:print-direct"). A change here reaches the
//     counter PCs with the screens, within a minute of a push, no installer.

import QRCode from 'qrcode'

// PVC ID-card geometry. The Epson L8050 clips a margin at the extreme card edge
// — a frame printed at 0mm comes out crooked/partial — so the usable print area
// is the card inset by CARD_SAFE_MM on every side. Card content anchors to that
// print area, never to the raw card edge.
export const CARD_W_MM = 54
export const CARD_H_MM = 86
export const CARD_SAFE_MM = 3
export const CARD_PRINT_W_MM = CARD_W_MM - CARD_SAFE_MM * 2  // 48mm
export const CARD_PRINT_H_MM = CARD_H_MM - CARD_SAFE_MM * 2  // 80mm
// The card's QR and the "SCAN TO VERIFY" line under it (4pt type, about 1.45mm tall).
export const CARD_QR_MM = 12
export const CARD_QR_LABEL_MM = 1.45
export const CARD_QR_GAP_MM = 0.5
// The note ("T&C apply", small and grey) gets its own full-width band from under
// SCAN TO VERIFY to the card's bottom edge, its letters centred in it; the QR and
// the total sit above it. The terms themselves, the Hindi termite line
// (CARD_TERMS_HI) included, are on the page the QR opens (owner, 16 Dec 2026).
export const CARD_NOTE = 'T&C apply'
export const CARD_TERMS_HI = 'दीमक की कोई गारंटी नहीं है'
export const CARD_QR_LABEL = 'SCAN TO VERIFY · T&C'
export const CARD_NOTE_MM = 6.5
// Devanagari ink hangs from its top line, so centring the line box leaves the
// letters high; this drops them to the middle of the band.
export const CARD_NOTE_NUDGE_MM = 0.23
// Item lines: the first at 20.5mm, one every CARD_ROW_STEP_MM. Every line is
// printed; when there are too many to reach the QR at that step, the step
// shrinks so the last one still ends above it. The step is rounded down to
// whole CSS pixels (96 a inch) so every gap is the same, not 9px then 10px.
export const CARD_ROWS_TOP_MM = 20.5
export const CARD_ROW_STEP_MM = 2.5
export const CARD_ROW_H_MM = 1.5
const PX_PER_MM = 96 / 25.4
export const cardRowStep = (count, rowsEndMm) => {
  const step = count > 1 ? Math.min(CARD_ROW_STEP_MM, (rowsEndMm - CARD_ROW_H_MM - CARD_ROWS_TOP_MM) / (count - 1)) : CARD_ROW_STEP_MM
  return Math.floor(step * PX_PER_MM) / PX_PER_MM
}
export const CARD_NOTE_FONT = "'Nirmala UI', Mangal, 'Kohinoor Devanagari', 'Devanagari Sangam MN', Arial, sans-serif"

// Inline SVG QR for the guarantee card's online view. Returns '' if there's no
// URL to encode (so the layout simply omits the QR rather than breaking).
export async function qrSvg(value, sizeMm) {
  if (!value) return ''
  try {
    const svg = await QRCode.toString(String(value), {
      type: 'svg', margin: 0, errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    })
    return `<div style="width:${sizeMm}mm;height:${sizeMm}mm;line-height:0">${svg}</div>`
  } catch {
    return ''
  }
}

export const esc = value => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')

// Compact labels used on the PVC card overlay (legacy Excel style: "30MM")
const cardThickness = category => ({
  'readymade-door': '30MM',
  'flush-door': '30MM',
  'plywood-6': '6MM',
  'block-board-12': '12MM',
  'block-board-19': '19MM',
  'film-face-ply': '12MM',
})[category] ?? ''
// Every comma on the card's name line is followed by exactly one space.
const commaSpace = text => String(text).replace(/\s*,\s*/g, ', ').trim()

// Size without inch marks, as on the old card: 79 4/8 X 44
const cardDimension = dim => dim?.soot ? `${dim.inches} ${dim.soot}/8` : dim?.inches ? String(dim.inches) : ''
const cardSize = (height, width) => [cardDimension(height), cardDimension(width)].filter(Boolean).join(' X ')

/**
 * One line, never dots: a box marked data-fit holds its text in an inline-block
 * (fitInner). If the text is wider than the box, the font shrinks to fit (down
 * to 70%), then the rest is squeezed horizontally with scaleX — so any length
 * prints whole on one line. Runs in the page before the screenshot. Mirrors
 * fitLine() in src/lib/fitLine.ts (the on-screen preview); keep them in sync.
 */
const fitInner = (html) => `<span data-fit-inner style="display:inline-block;white-space:nowrap">${html}</span>`
const FIT_SCRIPT = `<script>
document.querySelectorAll('[data-fit]').forEach(function (box) {
  var inner = box.firstElementChild
  if (!inner) return
  // Fractional widths: offsetWidth/clientWidth round to whole px and let a
  // sub-pixel overflow through, which then gets clipped.
  var room = box.getBoundingClientRect().width
  var need = inner.getBoundingClientRect().width
  if (!room || need <= room) return
  var base = parseFloat(getComputedStyle(inner).fontSize)
  inner.style.fontSize = Math.max(base * 0.7, base * room / need) + 'px'
  need = inner.getBoundingClientRect().width
  if (need > room) {
    inner.style.transformOrigin = 'left center'
    inner.style.transform = 'scaleX(' + room / need + ')'
  }
})
</script>`

function cardPage(body) {
  return `<!DOCTYPE html><html><head><meta charset="UTF-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  @page { size: ${CARD_W_MM}mm ${CARD_H_MM}mm; margin: 0; }
  html, body { width: ${CARD_W_MM}mm; height: ${CARD_H_MM}mm; margin: 0; background: #fff; }
  /* Printer-safe print area: the card inset by CARD_SAFE_MM on every side. */
  :root { --card-safe: ${CARD_SAFE_MM}mm; }
  body { font-family: Arial, Helvetica, sans-serif; color: #000; overflow: hidden; }
</style>
</head><body>${body}${FIT_SCRIPT}</body></html>`
}

/** The card's HTML; document.qrUrl is the link its QR opens. */
export async function buildCardHtml(document) {
  // Overlay format for PRE-PRINTED PVC guarantee cards: the card already
  // carries the shop design; we only print the variable details, matching
  // the legacy Excel "Gaurantee Card Name Print" layout positions.
  const guaranteedRows = (document.items ?? []).filter(item => Number(item.guaranteeYears) > 0)
  const rows = guaranteedRows.length ? guaranteedRows : (document.items ?? [])
  // The QR with "SCAN TO VERIFY" under it; the pair ends on top of the note
  // band, which runs to the card's edge, so the QR keeps its full 12mm.
  const qrLabelTop = CARD_H_MM - CARD_NOTE_MM - CARD_QR_LABEL_MM
  const qrTop = qrLabelTop - CARD_QR_GAP_MM - CARD_QR_MM
  const rowStep = cardRowStep(rows.length, qrTop - 1)
  const cardDate = new Date(document.date).toLocaleDateString('en-GB').replaceAll('/', '-')
  const docThickness = cardThickness(document.category)
  const docSizeStr = cardSize(document.height, document.width)
  const totalAmount = rows.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const customer = document.customer ?? {}
  // Item line at 4pt (Excel-style small print), everything else at 7pt.
  // A CSS grid keeps every row's columns aligned with a fixed, EQUAL gap
  // between them; the Type (brand) column takes the remaining space (1fr).
  // Every cell is data-fit: long text shrinks/squeezes to stay on one line,
  // never truncated and never overlapping Size/Pcs/Rate.
  // Each row can carry its own thickness/size/qty (spreadsheet-style entry);
  // falls back to the document-level values when a row omits them.
  const itemRows = rows.map((item, i) => {
    const rowThickness = item.thickness || docThickness
    // The size as the bill wrote it (e.g. "7 X 4" feet) wins over inches.
    const rowSize = String(item.sizeLabel ?? '').trim()
      || ((item.height || item.width) ? cardSize(item.height, item.width) : docSizeStr)
    const rowQty = item.qty ?? document.qty
    return `
      <div style="position:absolute;left:${CARD_SAFE_MM}mm;right:${CARD_SAFE_MM}mm;top:${(CARD_ROWS_TOP_MM + i * rowStep).toFixed(3)}mm;display:grid;grid-template-columns:5.5mm 1fr 11mm 5mm 4.5mm;column-gap:1.3mm;align-items:baseline;font-size:4pt;line-height:1">
        <span data-fit style="white-space:nowrap;overflow:hidden">${fitInner(esc(rowThickness))}</span>
        <span data-fit style="white-space:nowrap;overflow:hidden">${fitInner(esc(item.brandName))}</span>
        <span data-fit style="white-space:nowrap;overflow:hidden">${fitInner(esc(rowSize))}</span>
        <span data-fit style="white-space:nowrap;overflow:hidden">${fitInner(`${esc(rowQty)} Pcs`)}</span>
        <span data-fit style="white-space:nowrap;overflow:hidden;text-align:right">${fitInner(Number(item.amount) ? esc(Math.round(Number(item.amount))) : '')}</span>
      </div>`
  }).join('')

  const cardQr = await qrSvg(document.qrUrl, CARD_QR_MM)
  return cardPage(`
      <div style="position:relative;width:${CARD_W_MM}mm;height:${CARD_H_MM}mm;overflow:hidden;font-family:Arial,sans-serif;color:#000">
        <div style="position:absolute;left:${CARD_SAFE_MM}mm;top:4mm;right:${CARD_SAFE_MM}mm;font-size:7pt;font-weight:600;line-height:1.18">
          <div data-fit style="white-space:nowrap;overflow:hidden">${fitInner(`M/s ${esc(commaSpace(`${customer.name || ''}${customer.address ? `,${customer.address}` : ''}`))}`)}</div>
          <div data-fit style="white-space:nowrap;overflow:hidden">${fitInner(`Mob - ${esc([customer.mobile, ...(customer.otherMobiles ?? [])].filter(Boolean).join(', '))}`)}</div>
          <div data-fit style="white-space:nowrap;overflow:hidden">${fitInner(`UID - ${esc(customer.uid || 'N/A')}`)}</div>
        </div>
        <div style="position:absolute;right:${CARD_SAFE_MM}mm;top:13.9mm;font-size:7pt;font-weight:500">${cardDate}</div>
        ${itemRows}
        ${totalAmount ? `
        <div style="position:absolute;right:${CARD_SAFE_MM}mm;top:${(qrLabelTop - 4.75).toFixed(2)}mm;display:inline-block;border-top:1pt solid #000;border-bottom:1pt solid #000;padding:0.8mm 0;font-size:7pt;font-weight:600;line-height:1">${esc(Math.round(totalAmount))}</div>` : ''}
        ${cardQr ? `<div style="position:absolute;left:${CARD_SAFE_MM}mm;top:${qrTop.toFixed(2)}mm">${cardQr}</div>
        <div data-fit style="position:absolute;left:${CARD_SAFE_MM}mm;top:${qrLabelTop.toFixed(2)}mm;width:${CARD_QR_MM}mm;white-space:nowrap;overflow:hidden;text-align:center;font-size:4pt;font-weight:700;letter-spacing:0.2pt;line-height:1">${fitInner(esc(CARD_QR_LABEL))}</div>` : ''}
        ${document.termiteNote === false ? '' : `<div style="position:absolute;left:${CARD_SAFE_MM}mm;right:${CARD_SAFE_MM}mm;bottom:0;height:${CARD_NOTE_MM}mm;display:flex;align-items:center;justify-content:center">
          <span style="display:inline-block;color:#555;font-size:4.5pt;font-weight:600;letter-spacing:0.2pt;line-height:1;white-space:nowrap">${esc(CARD_NOTE)}</span>
        </div>`}
      </div>
    `)
}
