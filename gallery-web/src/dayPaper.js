/**
 * The day's paper, drawn as a picture, for the Bikri kagaz folder.
 *
 * The owner asked for the panel's Day Paper (`src/features/paper/DayPaper.tsx`)
 * as an image, inside that day's Bikri kagaz (4 Dec 2026), so the day's
 * purchase and payment papers sit beside the sheet that lists them. It reads
 * the same Day Book query and sorts the entries onto the same four quarters by
 * the same rules (placeOf, PAID_ON, markUnmatched are copied from there; keep
 * the two in step), then paints the ruled sheet on a canvas.
 */

const QUARTERS = [
  { type: 'Purchase', title: 'Purchase', key: 'F9' },
  { type: 'Payment', title: 'Payment', key: 'F5' },
  { type: 'Receipt', title: 'Receipt', key: 'F6' },
  { type: 'Sale', title: 'Sale', key: 'F8' },
]
const OTHER = 'Other'
const PAID_ON = { Sale: 'Receipt', Purchase: 'Payment' }

function placeOf(v) {
  const supplier = v.partyGroup === 'Sundry Creditors'
  switch (v.vchType) {
    case 'Purchase': case 'Payment': case 'Receipt': case 'Sale':
      return { type: v.vchType }
    case 'Goods Received':
      return { type: 'Purchase', tag: 'GRN' }
    case 'Goods Return': case 'Purchase Return':
      return { type: supplier ? 'Purchase' : 'Sale', tag: 'RET', minus: true }
    case 'Refund':
      return { type: 'Payment', tag: 'REF' }
    case 'Advance':
      return { type: supplier ? 'Payment' : 'Receipt', tag: 'ADV' }
    default:
      return { type: OTHER, tag: (v.vchLabel ?? '').split('-')[0] }
  }
}

function markUnmatched(sales, receipts) {
  const leftReceipts = [...(receipts ?? [])].filter((r) => r.amount && r.amount > 0)
  const leftSales = []
  for (const sale of sales ?? []) {
    if (!(sale.amount && sale.amount > 0)) continue
    const at = leftReceipts.findIndex((r) => r.partyId === sale.partyId && Math.abs((r.amount ?? 0) - sale.amount) < 0.5)
    if (at === -1) leftSales.push(sale)
    else leftReceipts.splice(at, 1)
  }
  const sum = (lines, party) => lines.filter((l) => l.partyId === party).reduce((t, l) => t + (l.amount ?? 0), 0)
  for (const sale of leftSales) {
    if (sum(leftReceipts, sale.partyId) + 0.5 < sum(leftSales, sale.partyId)) sale.unpaid = true
  }
  for (const receipt of leftReceipts) {
    if (sum(leftSales, receipt.partyId) + 0.5 < sum(leftReceipts, receipt.partyId)) receipt.unpaid = true
  }
}

/** The Day Book's vouchers sorted onto the quarters, as DayPaper.tsx PaperFor does. */
export function sortDay(vouchers) {
  const byType = new Map()
  const sorted = [...(vouchers ?? [])].sort((a, b) => (a.createdAt ?? a.date) - (b.createdAt ?? b.date))
  for (const v of sorted) {
    const place = placeOf(v)
    // The money that moved: a payment or receipt less what was let off on it.
    const paidOut = v.status === 'final' && v.amount != null ? v.amount - (v.discount ?? 0) : null
    const amount = paidOut === null ? null : place.minus ? -paidOut : paidOut
    const list = byType.get(place.type) ?? []
    list.push({ party: v.party, partyId: v.partyLedgerId, amount, tag: place.tag, count: v.firstItem?.count || '' })
    byType.set(place.type, list)
    const paidOn = PAID_ON[v.vchType]
    if (paidOn && v.status === 'final' && v.settled > 0) {
      const paid = byType.get(paidOn) ?? []
      paid.push({ party: v.party, partyId: v.partyLedgerId, amount: v.settled })
      byType.set(paidOn, paid)
    }
  }
  markUnmatched(byType.get('Sale'), byType.get('Receipt'))
  return byType
}

const money = (n) => Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const FONT = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'

/** Paints the sheet and gives back a JPEG's object URL. */
export async function drawDayPaper(vouchers, dayLabel) {
  const byType = sortDay(vouchers)
  const W = 1240
  const PAD = 24
  const HALF = (W - PAD * 2) / 2
  const LINE = 44
  const HEAD = 110
  const QHEAD = 62
  const QFOOT = 60
  const MIN_LINES = 6

  const rows = (i) => byType.get(QUARTERS[i].type) ?? []
  const linesTop = Math.max(MIN_LINES, rows(0).length, rows(1).length)
  const linesBottom = Math.max(MIN_LINES, rows(2).length, rows(3).length)
  const others = byType.get(OTHER) ?? []
  const qTop = QHEAD + linesTop * LINE + QFOOT
  const qBottom = QHEAD + linesBottom * LINE + QFOOT
  const otherH = others.length ? 30 + others.length * LINE + 20 : 0
  const H = HEAD + qTop + qBottom + otherH + PAD * 2

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')

  // The wall behind, then the sheet.
  g.fillStyle = '#0e1318'
  g.fillRect(0, 0, W, H)
  g.fillStyle = '#ffffff'
  g.font = `700 44px ${FONT}`
  g.textBaseline = 'middle'
  g.fillText('Day Paper', PAD, 42)
  g.fillStyle = '#c9cfd5'
  g.font = `500 28px ${FONT}`
  g.fillText(dayLabel, PAD, 84)

  const sheetY = HEAD
  g.fillStyle = '#fffdf8'
  g.fillRect(PAD, sheetY, W - PAD * 2, qTop + qBottom)

  const fit = (text, max) => {
    if (g.measureText(text).width <= max) return text
    let t = text
    while (t.length > 1 && g.measureText(`${t}...`).width > max) t = t.slice(0, -1)
    return `${t}...`
  }

  const quarter = (i, x, y, lines) => {
    const q = QUARTERS[i]
    const list = rows(i)
    const inner = HALF - 36
    const lx = x + 18
    // Title and key.
    g.fillStyle = '#1c1917'
    g.font = `700 32px ${FONT}`
    g.fillText(q.title, lx, y + 34)
    g.font = `600 20px ${FONT}`
    const kw = g.measureText(q.key).width + 16
    g.strokeStyle = '#d6d3d1'
    g.lineWidth = 2
    g.strokeRect(x + HALF - 18 - kw, y + 20, kw, 28)
    g.fillStyle = '#78716c'
    g.fillText(q.key, x + HALF - 18 - kw + 8, y + 35)

    const top = y + QHEAD
    // Unpaid rows first (their pink ground), then the rules and margin over them.
    list.forEach((r, n) => {
      if (r.unpaid) { g.fillStyle = '#fdecec'; g.fillRect(lx, top + n * LINE, inner, LINE) }
    })
    g.strokeStyle = '#d5e1ee'
    g.lineWidth = 2
    for (let n = 1; n <= lines; n++) {
      g.beginPath(); g.moveTo(lx, top + n * LINE); g.lineTo(lx + inner, top + n * LINE); g.stroke()
    }
    g.strokeStyle = '#f1b4b4'
    g.beginPath(); g.moveTo(lx + 40, top); g.lineTo(lx + 40, top + lines * LINE); g.stroke()

    list.forEach((r, n) => {
      const cy = top + n * LINE + LINE / 2
      let tx = lx + 54
      if (r.tag) {
        g.font = `700 18px ${FONT}`
        const tw = g.measureText(r.tag).width + 14
        g.fillStyle = '#fef3c7'
        g.fillRect(tx, cy - 13, tw, 26)
        g.strokeStyle = '#d97706'
        g.lineWidth = 1.5
        g.strokeRect(tx, cy - 13, tw, 26)
        g.fillStyle = '#92400e'
        g.fillText(r.tag, tx + 7, cy + 1)
        tx += tw + 10
      }
      const amountText = r.amount === null ? (r.count || '-') : money(r.amount)
      g.font = `500 26px ${FONT}`
      const aw = g.measureText(amountText).width
      g.fillStyle = r.unpaid || (r.amount === null && !r.count) ? '#b91c1c' : '#1c1917'
      g.fillText(fit(r.party ?? '', lx + inner - aw - 24 - tx), tx, cy + 1)
      g.fillText(amountText, lx + inner - aw, cy + 1)
    })

    // The total under its rule.
    const total = list.reduce((t, r) => t + (r.amount ?? 0), 0)
    const fy = top + lines * LINE
    g.strokeStyle = '#a8a29e'
    g.lineWidth = 2
    g.beginPath(); g.moveTo(lx, fy + 8); g.lineTo(lx + inner, fy + 8); g.stroke()
    g.fillStyle = '#1c1917'
    g.font = `700 30px ${FONT}`
    const t = money(total)
    g.fillText(t, lx + inner - g.measureText(t).width, fy + 36)
  }

  quarter(0, PAD, sheetY, linesTop)
  quarter(1, PAD + HALF, sheetY, linesTop)
  quarter(2, PAD, sheetY + qTop, linesBottom)
  quarter(3, PAD + HALF, sheetY + qTop, linesBottom)

  // The folds: down the middle and across.
  g.setLineDash([8, 6])
  g.strokeStyle = '#d6d3d1'
  g.lineWidth = 2
  g.beginPath(); g.moveTo(PAD + HALF, sheetY); g.lineTo(PAD + HALF, sheetY + qTop + qBottom); g.stroke()
  g.beginPath(); g.moveTo(PAD, sheetY + qTop); g.lineTo(W - PAD, sheetY + qTop); g.stroke()
  g.setLineDash([])

  if (others.length) {
    const oy = sheetY + qTop + qBottom + 16
    g.fillStyle = '#fffdf8'
    g.fillRect(PAD, oy, W - PAD * 2, otherH - 16)
    g.fillStyle = '#1c1917'
    g.font = `700 28px ${FONT}`
    g.fillText('Other', PAD + 18, oy + 28)
    others.forEach((r, n) => {
      const cy = oy + 30 + n * LINE + LINE / 2
      g.font = `500 26px ${FONT}`
      const a = r.amount === null ? (r.count || '-') : money(r.amount)
      g.fillStyle = r.amount === null && !r.count ? '#b91c1c' : '#1c1917'
      g.fillText(fit(`${r.tag ? `${r.tag}  ` : ''}${r.party ?? ''}`, W - PAD * 2 - 260), PAD + 18, cy)
      g.fillText(a, W - PAD - 18 - g.measureText(a).width, cy)
    })
  }

  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.9))
  return URL.createObjectURL(blob)
}
