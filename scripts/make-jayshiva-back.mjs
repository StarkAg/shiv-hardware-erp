/**
 * The "Jayshiva Door 5Yrs" card back (owner's ask, 18 Dec 2026), made from the
 * Grace 5Yrs back the way make-touch-green-back.mjs makes Touch Green: same
 * cream card, slate border and 5-year seal, with the GRACE logo blended out
 * and JAYSHIVA / DOOR written in its place in slate Arial Black.
 *
 *   node scripts/make-jayshiva-back.mjs
 *
 * Writes public/card-backs/jayshiva-5yrs.jpg (print size, card + 3 mm bleed)
 * and jayshiva-5yrs-thumb.jpg, and adds the design to
 * src/features/guarantee/cardBacks.json. Uses the print server's
 * @napi-rs/canvas and Windows' Arial Black.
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

const FONT = 'C:/Windows/Fonts/ariblk.ttf'
if (!GlobalFonts.registerFromPath(FONT, 'JS Arial Black')) throw new Error(`could not load ${FONT}`)

const SLATE = '#25333f'
const base = await loadImage(readFileSync(join(root, 'public/card-backs/grace-5yrs.jpg')))
const W = base.width
const H = base.height
const canvas = createCanvas(W, H)
const ctx = canvas.getContext('2d')
ctx.drawImage(base, 0, 0)

// 1. Blend out the GRACE logo: each column between the clean rows above and
// below it, so the card's soft cream shading carries on unbroken.
const box = { x0: 240, x1: 1460, y0: 345, y1: 680 }
const img = ctx.getImageData(0, 0, W, H)
const d = img.data
for (let x = box.x0; x <= box.x1; x += 1) {
  const top = (box.y0 * W + x) * 4
  const bottom = (box.y1 * W + x) * 4
  for (let y = box.y0 + 1; y < box.y1; y += 1) {
    const t = (y - box.y0) / (box.y1 - box.y0)
    const k = (y * W + x) * 4
    for (let c = 0; c < 3; c += 1) d[k + c] = Math.round(d[top + c] * (1 - t) + d[bottom + c] * t)
  }
}
ctx.putImageData(img, 0, 0)

// 2. JAYSHIVA across the width GRACE had, DOOR spaced out under it.
ctx.fillStyle = SLATE
ctx.textAlign = 'center'
ctx.textBaseline = 'alphabetic'
ctx.font = '200px "JS Arial Black"'
const size = Math.floor((200 * 1130) / ctx.measureText('JAYSHIVA').width)
ctx.font = `${size}px "JS Arial Black"`
ctx.fillText('JAYSHIVA', W / 2, 530)
ctx.font = '84px "JS Arial Black"'
ctx.letterSpacing = '40px'
ctx.fillText('DOOR', W / 2 + 20, 640) // + half the spacing that trails the last letter

// 3. Save the print JPEG and the preview, and list the design.
const out = join(root, 'public/card-backs')
writeFileSync(join(out, 'jayshiva-5yrs.jpg'), canvas.toBuffer('image/jpeg', 92))
const tw = 260
const th = Math.round((H * tw) / W)
const thumb = createCanvas(tw, th)
thumb.getContext('2d').drawImage(canvas, 0, 0, tw, th)
writeFileSync(join(out, 'jayshiva-5yrs-thumb.jpg'), thumb.toBuffer('image/jpeg', 85))

const listFile = join(root, 'src/features/guarantee/cardBacks.json')
const list = JSON.parse(readFileSync(listFile, 'utf8')).filter((b) => b.file !== 'jayshiva-5yrs.jpg')
list.push({ name: 'Jayshiva Door 5Yrs', file: 'jayshiva-5yrs.jpg', thumb: 'jayshiva-5yrs-thumb.jpg', years: 5 })
list.sort((a, b) => a.name.localeCompare(b.name))
// In the layout export-card-backs.ps1 writes, so only the new entry shows as changed.
writeFileSync(listFile, `${JSON.stringify(list, null, 4).replace(/": /g, '":  ')}\n`)
console.log(`jayshiva-5yrs.jpg ${W}x${H}, JAYSHIVA at ${size}px, ${list.length} card backs listed`)
