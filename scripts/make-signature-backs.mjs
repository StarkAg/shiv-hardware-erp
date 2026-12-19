/**
 * The Signature card backs, 7, 10 and 20 years, in one look (owner, 19 Dec 2026):
 * black card, gold logo at the very top, years seal at the bottom left. No
 * frame and no GOLD / GOLD CLUB line; only the years on the seal differ.
 *
 *   node scripts/make-signature-backs.mjs [folder]
 *
 * Takes the logo and seals from the first, framed cards, as they were in git at
 * commit 3277405, so it can be run any number of times. Rewrites the three print
 * JPEGs and thumbs in public/card-backs, or writes drafts to the folder given:
 * the shop's print server prints whatever is in public/card-backs.
 * Run it again after scripts/export-card-backs.ps1.
 */
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const { createCanvas, loadImage } = createRequire(join(root, 'print-server', 'package.json'))('@napi-rs/canvas')
const out = process.argv[2] ?? join(root, 'public/card-backs')

const LOGO = [270, 395, 1160, 215] // x, y, width, height on the old card
const SEAL = [236, 1858, 486, 492]
const LOGO_SCALE = 1.18 // nearly the full width, so the name leads
const LOGO_TOP = 150 // the cut is at 85, so about 2 mm of black above the logo
const SEAL_SCALE = 1.28
const SEAL_AT = { left: 172, bottom: 170 } // its left edge lines up with the logo's

const original = (years) =>
  loadImage(execFileSync('git', ['show', `3277405:public/card-backs/signature-${years}yrs.jpg`], { cwd: root, maxBuffer: 1 << 26 }))
const first = await original(20)
const W = first.width
const H = first.height

const pixels = (image) => {
  const c = createCanvas(image.width, image.height)
  const x = c.getContext('2d')
  x.drawImage(image, 0, 0)
  return x.getImageData(0, 0, image.width, image.height).data
}

// The card's black is a soft round glow. Read its brightness at each distance
// from the middle, off the right-hand part of the card where nothing is printed.
const CX = 848
const CY = 1107
const sum = []
const count = []
const p = pixels(first)
const read = (x0, y0, x1, y1) => {
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const r = Math.round(Math.hypot(x - CX, y - CY) / 8)
      const k = (y * W + x) * 4
      sum[r] = (sum[r] ?? 0) + (p[k] + p[k + 1] + p[k + 2]) / 3
      count[r] = (count[r] ?? 0) + 1
    }
  }
}
read(260, 780, 1440, 1800)
read(780, 1800, 1440, 2340)
read(0, 2450, W, H)
read(0, 0, W, 145)
const glow = []
for (let r = 0; r < 260; r += 1) {
  let s = 0
  let n = 0
  for (let k = Math.max(0, r - 4); k <= r + 4; k += 1) if (count[k]) { s += sum[k]; n += count[k] }
  glow[r] = n ? s / n : glow[r - 1]
}
const black = (x, y) => {
  const r = Math.hypot(x - CX, y - CY) / 8
  const i = Math.floor(r)
  return glow[i] * (1 - r + i) + glow[i + 1] * (r - i)
}

// Lay a part of an old card on the new one: what it adds to the black there is
// added to the black here, so no edge shows.
function place(d, source, [sx, sy, sw, sh], dx, dy, scale) {
  const w = Math.round(sw * scale)
  const h = Math.round(sh * scale)
  const c = createCanvas(w, h)
  const x = c.getContext('2d')
  x.imageSmoothingQuality = 'high'
  x.drawImage(source, sx, sy, sw, sh, 0, 0, w, h)
  const part = x.getImageData(0, 0, w, h).data
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      const k = (j * w + i) * 4
      const t = ((dy + j) * W + dx + i) * 4
      const was = black(sx + i / scale, sy + j / scale)
      if (Math.max(Math.abs(part[k] - was), Math.abs(part[k + 1] - was), Math.abs(part[k + 2] - was)) < 5) continue
      const now = black(dx + i, dy + j)
      for (let n = 0; n < 3; n += 1) d[t + n] = part[k + n] - was + now
    }
  }
}

for (const years of [7, 10, 20]) {
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  const img = ctx.createImageData(W, H)
  const d = img.data
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const k = (y * W + x) * 4
      d[k] = d[k + 1] = d[k + 2] = Math.round(black(x, y) + Math.random() - 0.5)
      d[k + 3] = 255
    }
  }
  place(d, first, LOGO, Math.round((W - LOGO[2] * LOGO_SCALE) / 2), LOGO_TOP, LOGO_SCALE)
  place(d, await original(years), SEAL, SEAL_AT.left, H - SEAL_AT.bottom - Math.round(SEAL[3] * SEAL_SCALE), SEAL_SCALE)
  ctx.putImageData(img, 0, 0)
  writeFileSync(join(out, `signature-${years}yrs.jpg`), canvas.toBuffer('image/jpeg', 95))
  const thumb = createCanvas(260, Math.round((H * 260) / W))
  thumb.getContext('2d').drawImage(canvas, 0, 0, thumb.width, thumb.height)
  writeFileSync(join(out, `signature-${years}yrs-thumb.jpg`), thumb.toBuffer('image/jpeg', 85))
  console.log(`signature-${years}yrs.jpg written to ${out}`)
}
