/**
 * All the card backs in one layout (owner, 19 Dec 2026): no frame, the logo big
 * at the top, the years seal bigger at the bottom left, and GUARANTEE spelt right.
 * The three Signature cards are the same but for the years.
 *
 *   node scripts/make-card-backs.mjs [folder] [name...]
 *
 * Starts from the first, framed cards as they were in git at commit 3277405, so
 * it can be run any number of times. Writes the print JPEGs and thumbs to
 * public/card-backs, or drafts to the folder given: the shop's print server
 * prints whatever is in public/card-backs. Names (amron grace) limit it to those.
 * Run it again after scripts/export-card-backs.ps1. Needs Windows' Arial Bold.
 */
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fixSealSpelling } from './fix-seal-spelling.mjs'
import { removeFrame } from './remove-card-frames.mjs'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const { createCanvas, loadImage, GlobalFonts } = createRequire(join(root, 'print-server', 'package.json'))('@napi-rs/canvas')
const out = process.argv[2] ?? join(root, 'public/card-backs')
const only = process.argv.slice(3)
const list = JSON.parse(readFileSync(join(root, 'src/features/guarantee/cardBacks.json'), 'utf8'))

const W = 1696
const H = 2604
const LOGO_TOP = 168 // the cut is at 85, so about 2.5 mm of card above the logo
const LOGO_WIDTH = 1332 // as wide as this, unless that makes it
const LOGO_HEIGHT = 480 // taller than this, or
const LOGO_GROW = 1.35 // blows it up more than this
const SEAL_GROW = 1.28
const SEAL_LEFT = 182
const SEAL_BOTTOM = H - 178
const WOOD = /^(amron|hillstar|mayura|milton-super-\d)/
const LOGO_AREA = [232, 255, 1464, 790] // where the old cards have them: x0, y0, x1, y1
const SEAL_AREA = [205, 1800, 770, 2400]

// The 10-year seal was cut out roughly. Its wax round the outside is the same as
// the 7-year one's, so that comes from the 7-year card on the same background.
const CLEAN_EDGE = { 'ddoor-10yrs.jpg': 'ddoor-7yrs.jpg', 'signature-10yrs.jpg': 'signature-7yrs.jpg', 'provo-10yrs.jpg': 'grace-7yrs.jpg' }

async function original(file) {
  const image = await loadImage(execFileSync('git', ['show', `3277405:public/card-backs/${file}`], { cwd: root, maxBuffer: 1 << 26 }))
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0)
  const img = ctx.getImageData(0, 0, W, H)
  removeFrame(img.data, W, H, WOOD.test(file))
  ctx.putImageData(img, 0, 0)
  if (!file.startsWith('gealan')) fixSealSpelling(canvas, GlobalFonts)
  if (CLEAN_EDGE[file]) {
    const [x0, y0, x1, y1] = SEAL_AREA
    const [w, h] = [x1 - x0, y1 - y0]
    const own = ctx.getImageData(x0, y0, w, h)
    const edge = (await original(CLEAN_EDGE[file])).canvas.getContext('2d').getImageData(x0, y0, w, h).data
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const r = Math.hypot((x + x0 - 485) / 0.89, y + y0 - 2100)
        const t = Math.max(0, Math.min(1, (r - 156) / 10)) // 0 on the face, 1 on the rim and beyond
        const k = (y * w + x) * 4
        for (let c = 0; c < 3; c += 1) own.data[k + c] = own.data[k + c] * (1 - t) + edge[k + c] * t
      }
    }
    ctx.putImageData(own, x0, y0)
  }
  return { canvas, d: ctx.getImageData(0, 0, W, H).data }
}

// ── plain cards ─────────────────────────────────────────────────────────────
// Cream or black with a soft round glow: its colour at each distance from the
// middle, read off the parts with nothing printed on them.
function glow(d) {
  const sum = []
  const read = (x0, y0, x1, y1) => {
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0; x < x1; x += 2) {
        const r = Math.round(Math.hypot(x - 848, y - 1107) / 8)
        const k = (y * W + x) * 4
        const s = (sum[r] ??= [0, 0, 0, 0])
        for (let c = 0; c < 3; c += 1) s[c] += d[k + c]
        s[3] += 1
      }
    }
  }
  read(0, 0, W, 145)
  read(0, 145, 140, H)
  read(260, 800, 1440, 1790)
  read(800, 1790, 1440, 2340)
  read(0, 2450, W, H)
  const table = []
  for (let r = 0; r < 262; r += 1) {
    const t = [0, 0, 0, 0]
    for (let k = Math.max(0, r - 4); k <= r + 4; k += 1) if (sum[k]) sum[k].forEach((v, i) => { t[i] += v })
    table[r] = t[3] ? t.slice(0, 3).map((v) => v / t[3]) : table[r - 1]
  }
  return (x, y, c) => {
    const r = Math.hypot(x - 848, y - 1107) / 8
    const i = Math.floor(r)
    return table[i][c] * (1 - r + i) + table[i + 1][c] * (r - i)
  }
}

function inkBox(d, plain, [x0, y0, x1, y1]) {
  const box = [x1, y1, x0, y0]
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const k = (y * W + x) * 4
      if (Math.max(...[0, 1, 2].map((c) => Math.abs(d[k + c] - plain(x, y, c)))) < 34) continue
      box[0] = Math.min(box[0], x)
      box[1] = Math.min(box[1], y)
      box[2] = Math.max(box[2], x + 1)
      box[3] = Math.max(box[3], y + 1)
    }
  }
  return box
}

// What a part of the old card adds to the plain card there is added here.
function place(d, from, plain, box, dx, dy, scale, crisp = false) {
  const pad = 6
  const [sx, sy, sw, sh] = [box[0] - pad, box[1] - pad, box[2] - box[0] + 2 * pad, box[3] - box[1] + 2 * pad]
  const w = Math.round(sw * scale)
  const h = Math.round(sh * scale)
  const c = createCanvas(w, h)
  const x = c.getContext('2d')
  x.imageSmoothingQuality = 'high'
  x.drawImage(from.canvas, sx, sy, sw, sh, 0, 0, w, h)
  const part = x.getImageData(0, 0, w, h).data
  const ox = Math.round(dx - pad * scale)
  const oy = Math.round(dy - pad * scale)
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      const k = (j * w + i) * 4
      const t = ((oy + j) * W + ox + i) * 4
      let add = [0, 1, 2].map((n) => part[k + n] - plain(sx + i / scale, sy + j / scale, n))
      if (crisp) {
        // One plain white: sharpen the edge that growing it has softened.
        const t = Math.max(0, Math.min(1, (add[1] / (255 - plain(sx, sy, 1)) - 0.5) * 2.6 + 0.5))
        add = [0, 1, 2].map((n) => t * (255 - plain(ox + i, oy + j, n)))
      }
      if (Math.max(...add.map(Math.abs)) < 6) continue
      for (let n = 0; n < 3; n += 1) d[t + n] = add[n] + plain(ox + i, oy + j, n)
    }
  }
}

const logoPlace = (box, most = LOGO_GROW) => {
  const w = box[2] - box[0]
  const h = box[3] - box[1]
  const scale = Math.min(LOGO_WIDTH / w, LOGO_HEIGHT / h, most)
  return { scale, x: (W - w * scale) / 2, y: LOGO_TOP }
}
const sealPlace = (box) => ({ scale: SEAL_GROW, x: SEAL_LEFT, y: SEAL_BOTTOM - (box[3] - box[1]) * SEAL_GROW })

async function plainCard(file) {
  const card = await original(file)
  const signature = file.startsWith('signature')
  const logoCard = signature ? await original('signature-20yrs.jpg') : card
  const plain = glow(card.d)
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  const img = ctx.createImageData(W, H)
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const k = (y * W + x) * 4
      const grain = Math.random() - 0.5
      for (let c = 0; c < 3; c += 1) img.data[k + c] = Math.round(plain(x, y, c) + grain)
      img.data[k + 3] = 255
    }
  }
  const logo = inkBox(logoCard.d, plain, signature ? [232, 395, 1464, 610] : LOGO_AREA) // not GOLD CLUB
  const seal = inkBox(card.d, plain, SEAL_AREA)
  const crisp = file.startsWith('ddoor') // flat white, so it can grow to the full width and stay sharp
  const l = logoPlace(logo, crisp ? 2 : LOGO_GROW)
  const s = sealPlace(seal)
  place(img.data, logoCard, plain, logo, l.x, l.y, l.scale, crisp)
  place(img.data, card, plain, seal, s.x, s.y, s.scale)
  ctx.putImageData(img, 0, 0)
  return canvas
}

// ── wood cards ──────────────────────────────────────────────────────────────
// The seal cut out clean: the same one on a cream card and on a black one gives
// how solid each pixel is.
const seals = {}
async function cutSeal(years) {
  if (seals[years]) return seals[years]
  const light = await original(`grace-${years}yrs.jpg`)
  const dark = await original(years === 5 ? 'milton-super-black-5yrs.jpg' : 'signature-7yrs.jpg')
  const onLight = glow(light.d)
  const onDark = glow(dark.d)
  const [x0, y0, x1, y1] = SEAL_AREA
  const canvas = createCanvas(x1 - x0, y1 - y0)
  const ctx = canvas.getContext('2d')
  const img = ctx.createImageData(x1 - x0, y1 - y0)
  const box = [x1, y1, x0, y0]
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const k = (y * W + x) * 4
      let through = 0
      for (let c = 0; c < 3; c += 1) through += (light.d[k + c] - dark.d[k + c]) / (onLight(x, y, c) - onDark(x, y, c)) / 3
      let a = Math.max(0, Math.min(1, 1 - through))
      if (a < 0.06) a = 0
      if (a > 0.9) a = 1
      const t = ((y - y0) * (x1 - x0) + x - x0) * 4
      if (a) for (let c = 0; c < 3; c += 1) img.data[t + c] = Math.max(0, Math.min(255, (dark.d[k + c] - (1 - a) * onDark(x, y, c)) / a))
      img.data[t + 3] = Math.round(a * 255)
      if (a > 0.5) {
        box[0] = Math.min(box[0], x)
        box[1] = Math.min(box[1], y)
        box[2] = Math.max(box[2], x + 1)
        box[3] = Math.max(box[3], y + 1)
      }
    }
  }
  ctx.putImageData(img, 0, 0)
  seals[years] = { canvas, box }
  return seals[years]
}

function grow(mask, by) {
  const a = new Uint8Array(W * H)
  const b = new Uint8Array(W * H)
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (mask[y * W + x]) a.fill(1, y * W + Math.max(0, x - by), y * W + Math.min(W, x + by + 1))
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (a[y * W + x]) for (let j = Math.max(0, y - by); j <= Math.min(H - 1, y + by); j += 1) b[j * W + x] = 1
  return b
}

async function woodCard(file, years) {
  const card = await original(file)
  const d = card.d
  const gold = file.startsWith('mayura')
  // The lettering: white or blue, or Mayura's gold; wood is neither.
  const ink = new Uint8Array(W * H)
  const [x0, y0, x1, y1] = LOGO_AREA
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const k = (y * W + x) * 4
      const [r, g, b] = [d[k], d[k + 1], d[k + 2]]
      if ((b > 105 && b > r * 0.64) || (gold && r > 125 && g > r * 0.68)) ink[y * W + x] = 1
    }
  }
  // Leave out stray specks: a letter has plenty of ink round it.
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      if (!ink[y * W + x]) continue
      let n = 0
      for (let j = -5; j <= 5; j += 1) for (let i = -5; i <= 5; i += 1) n += ink[(y + j) * W + x + i]
      if (n < 25) ink[y * W + x] = 0
    }
  }
  const seal = await cutSeal(years)
  const sealAlpha = seal.canvas.getContext('2d').getImageData(0, 0, seal.canvas.width, seal.canvas.height).data
  const gone = grow(ink, 17)
  const sealMask = new Uint8Array(W * H)
  for (let y = SEAL_AREA[1]; y < SEAL_AREA[3]; y += 1) {
    for (let x = SEAL_AREA[0]; x < SEAL_AREA[2]; x += 1) {
      if (sealAlpha[((y - SEAL_AREA[1]) * seal.canvas.width + x - SEAL_AREA[0]) * 4 + 3] > 12) sealMask[y * W + x] = 1
    }
  }
  grow(sealMask, 12).forEach((v, i) => { if (v) gone[i] = 1 })

  // Wood behind them: the grain runs up and down, so each column is carried on
  // between the wood above and below, with the fine grain from just beyond.
  const wood = Uint8ClampedArray.from(d)
  const mean = (x, y, c) => {
    let s = 0
    for (let j = -3; j <= 3; j += 1) for (let i = -1; i <= 1; i += 1) s += d[((y + j) * W + x + i) * 4 + c]
    return s / 21
  }
  for (let x = 2; x < W - 2; x += 1) {
    for (let y = 4; y < H - 4; y += 1) {
      if (!gone[y * W + x]) continue
      let end = y
      while (gone[end * W + x]) end += 1
      const top = y - 5
      const bottom = end + 4
      for (let j = y; j < end; j += 1) {
        const t = (j - y + 1) / (end - y + 1)
        for (let c = 0; c < 3; c += 1) wood[(j * W + x) * 4 + c] = mean(x, top, c) * (1 - t) + mean(x, bottom, c) * t
      }
      y = end
    }
  }

  // The lettering on its own, then both parts in their new places.
  const letters = createCanvas(W, H)
  const lx = letters.getContext('2d')
  const li = lx.createImageData(W, H)
  const near = grow(ink, 5)
  const solid = grow(ink, 3)
  const box = [W, H, 0, 0]
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = y * W + x
      if (!near[i]) continue
      const k = i * 4
      const full = file.startsWith('amron') ? 165 : 240
      let a = Math.max(0, Math.min(1, (d[k + 2] - wood[k + 2]) / (full - wood[k + 2])))
      if (gold && y < 577) a = solid[i] ? 1 : 0.45
      if (a < 0.05) continue
      for (let c = 0; c < 3; c += 1) li.data[k + c] = Math.max(0, Math.min(255, (d[k + c] - (1 - a) * wood[k + c]) / a))
      li.data[k + 3] = Math.round(a * 255)
      if (a > 0.4) {
        box[0] = Math.min(box[0], x)
        box[1] = Math.min(box[1], y)
        box[2] = Math.max(box[2], x + 1)
        box[3] = Math.max(box[3], y + 1)
      }
    }
  }
  lx.putImageData(li, 0, 0)
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  const base = ctx.createImageData(W, H)
  base.data.set(wood)
  ctx.putImageData(base, 0, 0)
  ctx.imageSmoothingQuality = 'high'
  ctx.shadowColor = 'rgba(0,0,0,0.5)'
  ctx.shadowBlur = 12
  ctx.shadowOffsetY = 4
  const put = (source, b, at, offX = 0, offY = 0) => {
    const p = 8
    const [w, h] = [b[2] - b[0] + 2 * p, b[3] - b[1] + 2 * p]
    ctx.drawImage(source, b[0] - p - offX, b[1] - p - offY, w, h, at.x - p * at.scale, at.y - p * at.scale, w * at.scale, h * at.scale)
  }
  put(letters, box, logoPlace(box))
  put(seal.canvas, seal.box, sealPlace(seal.box), SEAL_AREA[0], SEAL_AREA[1])
  return canvas
}

for (const { file, thumb, years } of list) {
  if (only.length && !only.some((name) => file.startsWith(name))) continue
  const canvas = WOOD.test(file) ? await woodCard(file, years) : await plainCard(file)
  writeFileSync(join(out, file), canvas.toBuffer('image/jpeg', 95))
  const small = createCanvas(260, Math.round((H * 260) / W))
  small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height)
  writeFileSync(join(out, thumb), small.toBuffer('image/jpeg', 85))
  console.log(`${file} done`)
}
