/**
 * The red wax seal on the card backs read GAURANTEE. This wipes the word off
 * the wax and letters GUARANTEE afresh, evenly spaced on the same curve, in the
 * style of the AGAINST BORER line below it (owner, 19 Dec 2026).
 *
 * Use on a canvas of an old card (1696 x 2604, seal at the bottom left): every
 * design has the same seal there but Gealan, whose own seal says WARRANTY.
 * Needs Windows' Arial Bold. For the seal in another picture, `at` says where its
 * middle is and how big it is beside the one on the cards (fix-seal-images.mjs).
 */
const FONT = 'C:/Windows/Fonts/arialbd.ttf'
const WORD = 'GUARANTEE'
const ON_CARD = { x: 485, y: 2100, scale: 1 }
const SQUASH = 0.89 // the circle is a little narrower than it is tall
const CARD_INNER = 113 // just outside the dark arc
const CARD_OUTER = 151 // just inside the rim
const FROM = 72 // degrees left of the top, clear of the left star
const TO = -33.5 // clear of the right star
const CENTRE = 19.5 // half way between the two stars
const SPAN = 97 // degrees the word covers
const CARD_SIZE = 34.5
const CARD_BASE = 119 // radius the letters stand on

export function fixSealSpelling(canvas, GlobalFonts, at = ON_CARD) {
  const MIDDLE = at
  const [INNER, OUTER, SIZE, BASE] = [CARD_INNER, CARD_OUTER, CARD_SIZE, CARD_BASE].map((v) => v * at.scale)
  const HALF = Math.round(170 * at.scale)
  const SIDE = HALF * 2
  if (!GlobalFonts.has('Seal Arial') && !GlobalFonts.registerFromPath(FONT, 'Seal Arial')) throw new Error(`could not load ${FONT}`)
  const ctx = canvas.getContext('2d')
  const X = MIDDLE.x - HALF
  const Y = MIDDLE.y - HALF
  const img = ctx.getImageData(X, Y, SIDE, SIDE)
  const d = img.data
  const src = Uint8ClampedArray.from(d)
  const pixel = (deg, r) => {
    const a = (deg * Math.PI) / 180
    const k = (Math.round(HALF - Math.cos(a) * r) * SIDE + Math.round(HALF - Math.sin(a) * r * SQUASH)) * 4
    return [src[k], src[k + 1], src[k + 2]]
  }

  // Bare wax by angle, near the arc and near the rim: the brighter half of what
  // is between the letters, smoothed along the curve.
  const bands = [[INNER + 1, 130 * at.scale], [132 * at.scale, OUTER - 1]].map(([r0, r1]) => {
    const raw = []
    for (let deg = TO - 4; deg <= FROM + 4; deg += 1) {
      const px = []
      for (let a = deg - 5; a <= deg + 5; a += 0.5) for (let r = r0; r < r1; r += 1) px.push(pixel(a, r))
      px.sort((p, q) => q[0] + q[1] + q[2] - p[0] - p[1] - p[2])
      const part = px.slice(Math.round(px.length * 0.08), Math.round(px.length * 0.35))
      raw.push([0, 1, 2].map((c) => part.reduce((s, p) => s + p[c], 0) / part.length))
    }
    return raw.map((_, i) => {
      const near = raw.slice(Math.max(0, i - 4), i + 5)
      return [0, 1, 2].map((c) => near.reduce((s, p) => s + p[c], 0) / near.length)
    })
  })
  const wax = (deg, r, c) => {
    const f = deg - (TO - 4)
    const i = Math.floor(f)
    const along = (b) => b[i][c] * (1 - f + i) + b[i + 1][c] * (f - i)
    const t = Math.max(0, Math.min(1, (r / at.scale - 122) / 19))
    return along(bands[0]) * (1 - t) + along(bands[1]) * t
  }
  for (let y = 0; y < SIDE; y += 1) {
    for (let x = 0; x < SIDE; x += 1) {
      const nx = (HALF - x) / SQUASH
      const ny = HALF - y
      const r = Math.hypot(nx, ny)
      const deg = (Math.atan2(nx, ny) * 180) / Math.PI
      if (r <= INNER || r >= OUTER || deg <= TO || deg >= FROM) continue
      const soft = Math.min(1, (r - INNER) / 2, (OUTER - r) / 2, (deg - TO) / 1.5, (FROM - deg) / 1.5)
      const grain = (Math.random() - 0.5) * 5
      const k = (y * SIDE + x) * 4
      for (let c = 0; c < 3; c += 1) d[k + c] = Math.round(src[k + c] * (1 - soft) + (wax(deg, r, c) + grain) * soft)
    }
  }
  ctx.putImageData(img, X, Y)

  // The word, each letter given its own width of the curve and equal gaps.
  ctx.save()
  ctx.font = `${SIZE}px "Seal Arial"`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  const widths = [...WORD].map((l) => ctx.measureText(l).width)
  const total = widths.reduce((a, b) => a + b, 0)
  const toDeg = 180 / Math.PI / (BASE + SIZE * 0.36)
  const gap = (SPAN - total * toDeg) / (WORD.length - 1)
  const write = (dx, dy, colour) => {
    ctx.fillStyle = colour
    let deg = CENTRE + SPAN / 2
    ;[...WORD].forEach((letter, i) => {
      const w = widths[i] * toDeg
      ctx.save()
      ctx.translate(MIDDLE.x + dx, MIDDLE.y + dy)
      ctx.scale(SQUASH, 1)
      ctx.rotate((-(deg - w / 2) * Math.PI) / 180)
      ctx.fillText(letter, 0, -BASE)
      ctx.restore()
      deg -= w + gap
    })
  }
  write(1.2, 1.4, 'rgba(255,190,180,0.35)') // the lit lower edge of pressed wax
  write(0, 0, 'rgb(104,16,20)')
  ctx.restore()
}
