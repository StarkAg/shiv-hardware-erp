/**
 * The "Jayshiva 5Yrs" card back (owner's ask, 18 Dec 2026): the name in plain
 * simple lettering on a creative dark background, not the white/cream of the
 * other cards. The background is the growth rings of a cut log, drawn as gold
 * lines on deep teal. The 5-year seal is cut out of the Grace 5Yrs back.
 *
 *   node scripts/make-jayshiva-back.mjs
 *
 * Writes public/card-backs/jayshiva-5yrs.jpg (print size, card + 3 mm bleed)
 * and jayshiva-5yrs-thumb.jpg, and adds the design to
 * src/features/guarantee/cardBacks.json. Uses the print server's
 * @napi-rs/canvas and Windows' Segoe UI Semibold.
 *
 * scripts/export-card-backs.ps1 rebuilds public/card-backs from the Mac's
 * card-backs/out PNGs and would drop this one: run this again after it.
 */
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const require = createRequire(join(root, 'print-server', 'package.json'))
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas')

const FONT = 'C:/Windows/Fonts/seguisb.ttf'
if (!GlobalFonts.registerFromPath(FONT, 'JS Simple')) throw new Error(`could not load ${FONT}`)

const base = await loadImage(readFileSync(join(root, 'public/card-backs/grace-5yrs.jpg')))
const W = base.width
const H = base.height
const canvas = createCanvas(W, H)
const ctx = canvas.getContext('2d')

// 1. The rings. Smooth value noise bends them, so they read as real wood; the
// same numbers every run, so the card always comes out the same.
const hash = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}
const noise = (x, y) => {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const u = (x - xi) ** 2 * (3 - 2 * (x - xi))
  const v = (y - yi) ** 2 * (3 - 2 * (y - yi))
  const a = hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u
  const b = hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u
  return a * (1 - v) + b * v
}
const DARK = [5, 34, 42]
const LIGHT = [16, 88, 92]
const GOLD = [232, 184, 92]
const CX = W * 0.8
const CY = H * 0.6
const bg = ctx.createImageData(W, H)
for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    const dx = x - CX
    const dy = (y - CY) * 0.82
    const bend = (noise(x / 420, y / 420) - 0.5) * 190 + (noise(x / 130 + 9, y / 130 + 4) - 0.5) * 34
    const r = Math.hypot(dx, dy) + bend
    const ring = r / 58 + noise(r / 90, 3) * 0.9
    const near = Math.abs(ring - Math.round(ring)) // 0 on a ring line
    const half = 0.035 + 0.05 * hash(Math.round(ring), 7) // some lines thin, some bold
    const line = Math.min(1, Math.max(0, (half + 0.025 - near) / 0.025))
    // Lines glow near the heart of the log and go quiet behind the name.
    const glow = Math.max(0.1, 0.95 - Math.hypot(dx, dy) / 1500) * Math.min(1, 0.3 + Math.max(0, y - 560) / 600)
    const shade = Math.max(0, 1 - Math.hypot(dx, dy) / 1900) * (0.8 + 0.2 * (ring - Math.floor(ring)))
    const k = (y * W + x) * 4
    for (let c = 0; c < 3; c += 1) {
      const ground = DARK[c] + (LIGHT[c] - DARK[c]) * shade
      bg.data[k + c] = Math.round(ground + (GOLD[c] - ground) * line * glow)
    }
    bg.data[k + 3] = 255
  }
}
ctx.putImageData(bg, 0, 0)

// 2. The 5-year seal off the Grace card: everything the cream reaches from the
// edge of the crop is cleared, so the seal's own pale shine stays.
const S = { x: 225, y: 1850, w: 510, h: 515 }
const seal = createCanvas(S.w, S.h)
const sctx = seal.getContext('2d')
sctx.drawImage(base, -S.x, -S.y)
const si = sctx.getImageData(0, 0, S.w, S.h)
const cream = (i) => {
  const [r, g, b] = [si.data[i * 4], si.data[i * 4 + 1], si.data[i * 4 + 2]]
  return Math.min(g, b) > 205 && r - b < 34
}
const clear = new Uint8Array(S.w * S.h)
const todo = []
const visit = (i) => {
  if (!clear[i] && cream(i)) {
    clear[i] = 1
    todo.push(i)
  }
}
for (let x = 0; x < S.w; x += 1) [x, (S.h - 1) * S.w + x].forEach(visit)
for (let y = 0; y < S.h; y += 1) [y * S.w, y * S.w + S.w - 1].forEach(visit)
while (todo.length) {
  const i = todo.pop()
  const x = i % S.w
  if (x > 0) visit(i - 1)
  if (x < S.w - 1) visit(i + 1)
  if (i >= S.w) visit(i - S.w)
  if (i < S.w * (S.h - 1)) visit(i + S.w)
}
// Trim the pale fringe: full strength only 4 px inside the cut, fading over 2.
for (let y = 0; y < S.h; y += 1) {
  for (let x = 0; x < S.w; x += 1) {
    let dist = 5
    for (let j = -4; j <= 4; j += 1) {
      for (let i = -4; i <= 4; i += 1) {
        const px = x + i
        const py = y + j
        if (px < 0 || py < 0 || px >= S.w || py >= S.h || clear[py * S.w + px]) dist = Math.min(dist, Math.hypot(i, j))
      }
    }
    si.data[(y * S.w + x) * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, (dist - 2) / 2)))
  }
}
sctx.putImageData(si, 0, 0)
ctx.save()
ctx.shadowColor = 'rgba(0,0,0,0.55)'
ctx.shadowBlur = 28
ctx.shadowOffsetY = 10
ctx.drawImage(seal, S.x, S.y)
ctx.restore()

// 3. The name, plain.
ctx.textAlign = 'center'
ctx.textBaseline = 'alphabetic'
ctx.fillStyle = '#ffffff'
ctx.font = '200px "JS Simple"'
const size = Math.floor((200 * 960) / ctx.measureText('Jayshiva').width)
ctx.font = `${size}px "JS Simple"`
ctx.fillText('Jayshiva', W / 2, 560)

// 4. Save the print JPEG and the preview, and list the design.
const out = join(root, 'public/card-backs')
writeFileSync(join(out, 'jayshiva-5yrs.jpg'), canvas.toBuffer('image/jpeg', 92))
const tw = 260
const th = Math.round((H * tw) / W)
const thumb = createCanvas(tw, th)
const tctx = thumb.getContext('2d')
tctx.imageSmoothingQuality = 'high'
tctx.drawImage(canvas, 0, 0, tw, th)
writeFileSync(join(out, 'jayshiva-5yrs-thumb.jpg'), thumb.toBuffer('image/jpeg', 85))

const listFile = join(root, 'src/features/guarantee/cardBacks.json')
const list = JSON.parse(readFileSync(listFile, 'utf8')).filter((b) => b.file !== 'jayshiva-5yrs.jpg')
list.push({ name: 'Jayshiva 5Yrs', file: 'jayshiva-5yrs.jpg', thumb: 'jayshiva-5yrs-thumb.jpg', years: 5 })
list.sort((a, b) => a.name.localeCompare(b.name))
// In the layout export-card-backs.ps1 writes, so only the new entry shows as changed.
writeFileSync(listFile, `${JSON.stringify(list, null, 4).replace(/": /g, '":  ')}\n`)
console.log(`jayshiva-5yrs.jpg ${W}x${H}, Jayshiva at ${size}px, ${list.length} card backs listed`)
