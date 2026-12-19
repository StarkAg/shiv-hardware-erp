/**
 * The Signature card backs in one look: the gold frame and gold logo of the
 * Gold Club 20-year card on all three. Only the variant line (none, GOLD,
 * GOLD CLUB) and the years on the seal differ.
 *
 *   node scripts/make-signature-backs.mjs [folder]
 *
 * Rewrites signature-7yrs and signature-10yrs (print JPEG and thumb) from the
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

// x, y, width, height of the parts each card keeps as its own.
const VARIANT = [235, 630, 1226, 105]
const SEAL = [230, 1850, 500, 520]

const base = await loadImage(join(cards, 'signature-20yrs.jpg'))
for (const years of [7, 10]) {
  const own = await loadImage(join(cards, `signature-${years}yrs.jpg`))
  const canvas = createCanvas(base.width, base.height)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(base, 0, 0)
  for (const part of [VARIANT, SEAL]) ctx.drawImage(own, ...part, ...part)
  writeFileSync(join(out, `signature-${years}yrs.jpg`), canvas.toBuffer('image/jpeg', 95))
  const thumb = createCanvas(260, Math.round((base.height * 260) / base.width))
  thumb.getContext('2d').drawImage(canvas, 0, 0, thumb.width, thumb.height)
  writeFileSync(join(out, `signature-${years}yrs-thumb.jpg`), thumb.toBuffer('image/jpeg', 85))
  console.log(`signature-${years}yrs.jpg written to ${out}`)
}
