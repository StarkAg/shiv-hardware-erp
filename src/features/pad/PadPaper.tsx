import { assetPath } from '../../lib/assets'
import { advanceFigure, customerLine, numberedLines, padDate, type PadBill } from './pad'
import './pad.css'

/**
 * One sheet of the letterhead pad: the shop's letterhead artwork across the top
 * (the same banner the quotations print, chosen by the owner on 12 Dec 2026),
 * the Ref. No. and Date line under it, and the bill typed in a neat block.
 *
 * Only what is typed is printed. The PAID stamp, the date it was paid, cash or
 * online, and any note are put on by hand afterwards, in the open space left
 * of the advance and below it, where the pad has them.
 *
 * Built as an <img> with the writing laid over it, not one SVG, so the picture
 * maker (lib/shareImage) can take the letterhead in when it makes the JPG.
 * The page is A4, 1000 units wide.
 */

const W = 1000
const H = 1414
const LEFT = 50
const RIGHT = 946
const PRINT = '#141414'
const INK = '#1a3aa6'
/** Barlow Semi Condensed, shipped with the app (pad.css), so the bill looks the same offline. */
const TYPE = '"Pad Type", "Barlow Semi Condensed", "Segoe UI", Arial, sans-serif'
const SERIF = '"Bookman Old Style", "Times New Roman", Times, "Liberation Serif", serif'

/** The banner is 1024 x 369; it is set 930 units wide from the pad's left margin. */
const HEAD = { x: 36, y: 56, w: 930 }
const HEAD_H = (HEAD.w * 369) / 1024
/** The Ref. No. / Date line, just under the banner. */
const RULE_Y = Math.round(HEAD.y + HEAD_H + 62)

/** Typed writing, made smaller rather than cut off when a line runs long. */
function Typed({ x, y, text, room, size = 31, anchor = 'start', weight = 500, fill = INK }: {
  x: number
  y: number
  text: string
  room: number
  size?: number
  anchor?: 'start' | 'end' | 'middle'
  weight?: number
  fill?: string
}) {
  if (!text) return null
  // Barlow Semi Condensed runs about 0.44 of its size to a letter.
  const fitted = Math.max(16, Math.min(size, room / (0.44 * Math.max(text.length, 1))))
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      fontFamily={TYPE}
      fontSize={fitted}
      fontWeight={weight}
      fill={fill}
      style={{ whiteSpace: 'pre' }}
    >
      {text}
    </text>
  )
}

/** The sheet itself. The same layout is the preview, the picture and the print. */
export default function PadPaper({ bill, width = 794 }: { bill: PadBill; width?: number }) {
  const height = (width * H) / W
  const unit = width / W
  const lines = numberedLines(bill.lines)
  const advance = advanceFigure(bill.advance)
  const name = customerLine(bill)
  const phone = bill.phone.trim()
  const extra = bill.extra.trim()

  // The customer block: labels in one column, what was typed in the next.
  const LABEL_W = 92
  const custTop = RULE_Y + 78
  const custRows = [
    name && { label: 'M/s.', text: name },
    phone && { label: 'Mob.', text: phone },
    extra && { label: '', text: extra },
  ].filter(Boolean) as { label: string; text: string }[]

  // The order, a gap below the customer; one line every 56 units.
  const orderTop = custTop + Math.max(custRows.length, 2) * 48 + 104
  const LINE = 56
  // The advance on the right, a clear gap below the order, with room to its
  // left for the stamp and the date written by hand.
  const advanceY = orderTop + Math.max(lines.length, 1) * LINE + 120

  return (
    <div className="pad-sheet" style={{ position: 'relative', width, height, background: '#ffffff', overflow: 'hidden' }}>
      <img
        src={assetPath('assets/letterhead/shiv-letterhead.png')}
        alt="Shiv Hardware Store"
        style={{ position: 'absolute', left: HEAD.x * unit, top: HEAD.y * unit, width: HEAD.w * unit, height: HEAD_H * unit }}
      />
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={width}
        height={height}
        xmlns="http://www.w3.org/2000/svg"
        style={{ position: 'absolute', inset: 0 }}
      >
        <text x={LEFT} y={RULE_Y} fontFamily={SERIF} fontSize={20} fontWeight={700} fontStyle="italic" fill={PRINT}>Ref. No.</text>
        <line x1={128} y1={RULE_Y + 3} x2={330} y2={RULE_Y + 3} stroke={PRINT} strokeWidth={1.3} />
        <text x={700} y={RULE_Y} fontFamily={SERIF} fontSize={20} fontWeight={700} fontStyle="italic" fill={PRINT}>Date</text>
        <line x1={748} y1={RULE_Y + 3} x2={RIGHT} y2={RULE_Y + 3} stroke={PRINT} strokeWidth={1.3} />

        {/* Ref. No. and Date typed alike: one size and weight, each centred on its own
            line and sitting just above it, as a pen would write them. */}
        <Typed x={229} y={RULE_Y - 2} text={bill.refNo.trim()} room={190} size={30} anchor="middle" weight={600} />
        <Typed x={847} y={RULE_Y - 2} text={padDate(bill.date)} room={190} size={30} anchor="middle" weight={600} />

        {custRows.map((row, index) => (
          <g key={index}>
            {row.label && <Typed x={LEFT} y={custTop + index * 48} text={row.label} room={LABEL_W} size={27} weight={600} fill={PRINT} />}
            <Typed x={LEFT + LABEL_W} y={custTop + index * 48} text={row.text} room={RIGHT - LEFT - LABEL_W} weight={index === 0 ? 600 : 500} />
          </g>
        ))}

        {lines.map((line, index) => (
          <Typed key={index} x={LEFT} y={orderTop + index * LINE} text={line} room={RIGHT - LEFT} />
        ))}

        {advance && (
          <>
            {/* Its own column, so a 5-figure advance never runs into the word. */}
            <Typed x={RIGHT - 168} y={advanceY} text="Advance" room={150} size={30} anchor="end" weight={600} fill={PRINT} />
            <Typed x={RIGHT} y={advanceY} text={advance} room={170} size={34} anchor="end" weight={700} />
          </>
        )}
      </svg>
    </div>
  )
}
