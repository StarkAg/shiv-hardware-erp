/**
 * The Signature card backs, 7, 10 and 20 years, in one look (owner, 19 Dec 2026):
 * black card, gold logo and the years seal. No frame and no GOLD / GOLD CLUB
 * line; only the years on the seal differ.
 *
 *   node scripts/make-signature-backs.mjs [folder]
 *
 * Rewrites signature-7yrs, -10yrs and -20yrs (print JPEG and thumb) from the
 * cards in public/card-backs. Give a folder to write drafts there instead: the
 * shop's print server prints whatever is in public/card-backs.
 * Run it again after scripts/export-card-backs.ps1.
 */
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const { createCanvas, loadImage } = createRequire(join(root, 'print-server', 'package.json'))('@napi-rs/canvas')
const cards = join(root, 'public/card-backs')
const out = process.argv[2] ?? cards

const own = {}
for (const years of [7, 10, 20]) own[years] = await loadImage(join(cards, `signature-${years}yrs.jpg`))
const W = own[20].width
const H = own[20].height

// x, y, width, height. The 7-year card has plain black where the variant line goes.
const VARIANT = [235, 630, 1226, 105]
const SEAL = [230, 1850, 500, 498]

// The gold-logo card without its variant line and frame.
const base = createCanvas(W, H)
const bx = base.getContext('2d')
bx.drawImage(own[20], 0, 0)
bx.drawImage(own[7], ...VARIANT, ...VARIANT)

// Blend the frame out between the clean black on either side of it: the two
// sides first, then the top and bottom bands, which take in the round corners.
const img = bx.getImageData(0, 0, W, H)
const d = img.data
function blend(x0, y0, x1, y1) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
  const at = (t) => (Math.round(y0 + (y1 - y0) * t) * W + Math.round(x0 + (x1 - x0) * t)) * 4
  // The card is a neutral black: grey ends keep the JPEG's gold fringe out.
  const grey = (k) => (d[k] + d[k + 1] + d[k + 2]) / 3
  const a = grey(at(0))
  const b = grey(at(1))
  for (let i = 1; i < n; i += 1) {
    const t = i / n
    // A little grain, so the soft shading does not show as bands.
    const grain = Math.random() - 0.5
    const k = at(t)
    d[k] = d[k + 1] = d[k + 2] = Math.round(a * (1 - t) + b * t + grain)
  }
}
for (let y = 262; y <= H - 250; y += 1) {
  blend(150, y, 232, y)
  blend(W - 151, y, W - 233, y)
}
for (let x = 150; x < W - 150; x += 1) {
  blend(x, 150, x, 276)
  blend(x, H - 151, x, H - 250)
}
bx.putImageData(img, 0, 0)

for (const years of [7, 10, 20]) {
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(base, 0, 0)
  ctx.drawImage(own[years], ...SEAL, ...SEAL)
  writeFileSync(join(out, `signature-${years}yrs.jpg`), canvas.toBuffer('image/jpeg', 95))
  const thumb = createCanvas(260, Math.round((H * 260) / W))
  thumb.getContext('2d').drawImage(canvas, 0, 0, thumb.width, thumb.height)
  writeFileSync(join(out, `signature-${years}yrs-thumb.jpg`), thumb.toBuffer('image/jpeg', 85))
  console.log(`signature-${years}yrs.jpg written to ${out}`)
}
