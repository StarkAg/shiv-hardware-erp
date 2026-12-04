/**
 * A bill photo cut the way the owner cuts it by hand (4 Dec 2026): the page
 * made level, each side cut just past this page's own paper edge with an even
 * strip of counter round it, so every edge of the paper shows. Taught from his
 * own crops on 10 of the shop's photos (docs/bill-crop.md) and checked on 25.
 *
 * No AI: pixel rules only, over a canvas. The same file runs in Billshoot (in
 * its worker) and in the WhatsApp bills service (in its Chromium page), so the
 * two always cut alike.
 *
 * How:
 *   - the writing is found (blue or red pen; black print or pen on paper);
 *   - the page's own paper colour is read round the writing, and the counter's
 *     from the photo's edge ring (or a plain slate when the page fills it);
 *   - from the writing outwards, how far the paper goes on each side; a flap of
 *     another sheet that sticks out far past the rest of an edge is left out;
 *   - the lean is read from the two cut sides (the top is torn) and the photo
 *     turned level, then the four sides found again;
 *   - 2.5% of the page width of counter is added on every side, and each cut
 *     line is checked to run off the paper (moved out if not). Writing is
 *     never cut. A page that runs off the photo gets a slate border instead.
 */

const SLATE = [86, 101, 109]
const PAD = 0.08 // the slate border a photo is set on, as a share of its longer side
const MARGIN = 0.025 // counter kept round the paper, as a share of the page width

const rgb = (c) => `rgb(${c.join(',')})`
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])

function canvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return c
}

/** Anything drawable, or RGBA pixels ({ width, height, data }), as something drawImage takes. */
function drawable(src) {
  if (!src.data) return src
  const c = canvas(src.width, src.height)
  c.getContext('2d').putImageData(src instanceof ImageData ? src : new ImageData(new Uint8ClampedArray(src.data), src.width, src.height), 0, 0)
  return c
}

/** The picture at most `side` on its longer side, as RGBA. */
function pixels(src, side) {
  const k = Math.min(1, side / Math.max(src.width, src.height))
  const c = canvas(Math.round(src.width * k), Math.round(src.height * k)), x = c.getContext('2d', { willReadFrequently: true })
  x.drawImage(src, 0, 0, c.width, c.height)
  return x.getImageData(0, 0, c.width, c.height)
}

/** The counter's colour: the middle of what the photo's outer edge shows. */
function counterColour({ data, width: w, height: h }) {
  const rs = [], gs = [], bs = [], e = Math.max(2, Math.round(Math.min(w, h) * 0.03))
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    if (x >= e && x < w - e && y >= e && y < h - e) continue
    const i = (y * w + x) * 4
    rs.push(data[i]); gs.push(data[i + 1]); bs.push(data[i + 2])
  }
  const med = (a) => a.sort((p, q) => p - q)[a.length >> 1]
  return [med(rs), med(gs), med(bs)]
}

/** A mark on the bill: blue or red pen, or black print or pen with paper on both sides of it. Never the counter's own colour. */
function markAt(d, i, bg, w) {
  const r = d[i], g = d[i + 1], b = d[i + 2]
  const L = (j) => (j >= 0 && j < d.length ? d[j] + d[j + 1] + d[j + 2] : 0), k = 5 * 4, row = w * 4 * 5
  // A thin stroke has light paper on both sides of it; the counter's edge has paper on one side only.
  const onPaper = (L(i - k) > 450 && L(i + k) > 450) || (L(i - row) > 450 && L(i + row) > 450)
  if ((b - r > 45 && b - g > 15) || (r - b > 60 && r - g > 40)) return onPaper || dist([r, g, b], bg) >= 110
  if (r + g + b < 300 && Math.abs(r - g) < 30 && Math.abs(g - b) < 30) return onPaper
  return false
}

/** Every mark, as [x, y] in pixels. */
function marks(img, bg) {
  const { data, width: w, height: h } = img, xs = [], ys = []
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (markAt(data, (y * w + x) * 4, bg, w)) { xs.push(x); ys.push(y) }
  return { xs, ys }
}

const med = (a) => [...a].sort((p, q) => p - q)[a.length >> 1]
const span = (a, b, n) => Array.from({ length: n }, (_, i) => Math.round(a + (b - a) * i / (n - 1)))

/**
 * One look at the photo turned by `ang` (radians): where the page's four sides
 * are cut, in the levelled picture's pixels, and the lean its sides still show.
 */
function look(photo, ang, ctx) {
  const W0 = photo.width, H0 = photo.height
  const pad = Math.max(W0, H0) * PAD, cs = Math.abs(Math.cos(ang)), sn = Math.abs(Math.sin(ang))
  const RW = W0 * cs + H0 * sn + 2 * pad, RH = W0 * sn + H0 * cs + 2 * pad, k = 1000 / Math.max(RW, RH)
  const level = () => {
    const A = canvas(Math.round(RW * k), Math.round(RH * k)), ax = A.getContext('2d', { willReadFrequently: true })
    ax.fillStyle = rgb(ctx.fill); ax.fillRect(0, 0, A.width, A.height)
    ax.translate(A.width / 2, A.height / 2); ax.rotate(-ang); ax.scale(k, k); ax.drawImage(photo, -W0 / 2, -H0 / 2)
    return ax.getImageData(0, 0, A.width, A.height)
  }
  const img = level(), { width: w, height: h } = img
  let data = img.data

  // The writing: its core, and its outermost marks (never cut).
  const { xs: mx, ys: my } = marks(img, ctx.bg)
  if (mx.length < 150) return null
  const xs = [...mx].sort((a, b) => a - b), ys = [...my].sort((a, b) => a - b)
  const qt = (a, p) => a[Math.floor(p * (a.length - 1))]
  const wx0 = qt(xs, 0.002), wx1 = qt(xs, 0.998), wy0 = qt(ys, 0.002), wy1 = qt(ys, 0.998)

  // The page's own paper colour: the lighter part of what is round the writing.
  const cols = []
  for (let i = 0; i <= 40; i += 1) for (let j = 0; j <= 40; j += 1) {
    const o = (Math.round(wy0 + (wy1 - wy0) * j / 40) * w + Math.round(wx0 + (wx1 - wx0) * i / 40)) * 4
    cols.push([data[o], data[o + 1], data[o + 2]])
  }
  cols.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]))
  const paper = cols[Math.floor(cols.length * 0.75)]
  // A page that fills the photo: its edge ring is paper, not counter. Slate is used then.
  if (dist(ctx.fill, paper) < 100) { ctx.fill = SLATE; data = level().data }
  const D = dist(ctx.fill, paper), tint = paper[2] - paper[0]
  // Paper: well away from the counter's colour (shade on the paper is allowed), and no bluer than the paper.
  const isPaper = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false
    const o = (y * w + x) * 4
    return dist([data[o], data[o + 1], data[o + 2]], ctx.fill) > 0.55 * D && data[o + 2] - data[o] - tint < 10
  }

  // From the writing outwards, how far the paper goes; a crease or a stray mark is stepped over.
  const gap = Math.round(0.015 * Math.max(w, h))
  const reach = (x, y, dx, dy) => {
    let last = dx ? x : y, cx = x, cy = y
    while (cx >= 0 && cy >= 0 && cx < w && cy < h) {
      if (isPaper(cx, cy)) last = dx ? cx : cy
      else if (Math.abs((dx ? cx : cy) - last) > gap) break
      cx += dx; cy += dy
    }
    return last
  }
  const N = 150
  const xsS = span(wx0, wx1, N), ysS = span(wy0, wy1, N)
  const tv = xsS.map((x) => reach(x, Math.round(wy0), 0, -1)), bv = xsS.map((x) => reach(x, Math.round(wy1), 0, 1))
  const lv = ysS.map((y) => reach(Math.round(wx0), y, -1, 0)), rv = ysS.map((y) => reach(Math.round(wx1), y, 1, 0))
  // A side's points that belong to this page: not a flap sticking out far past the rest.
  const own = (vals, outward, tol) => { const m = med(vals); return vals.map((v) => (outward < 0 ? v >= m - tol : v <= m + tol)) }
  const keep = { T: own(tv, -1, 0.04 * h), B: own(bv, 1, 0.04 * h), L: own(lv, -1, 0.025 * w), R: own(rv, 1, 0.025 * w) }
  const furthest = (vals, ok, outward) => { const v = vals.filter((_, i) => ok[i]); return outward < 0 ? Math.min(...v) : Math.max(...v) }
  const top = furthest(tv, keep.T, -1), bot = furthest(bv, keep.B, 1)
  const lft = furthest(lv, keep.L, -1), rgt = furthest(rv, keep.R, 1)

  // The outermost writing, of the marks on or just beside this paper only: a
  // blue light or a pen lying on the counter is not writing (4 Dec 2026: a
  // keyboard's blue light pulled the cut up to the top of the photo).
  const tol = 0.02 * Math.max(w, h), onIt = []
  for (let i = 0; i < mx.length; i += 1) {
    if (mx[i] >= lft - tol && mx[i] <= rgt + tol && my[i] >= top - tol && my[i] <= bot + tol) onIt.push(i)
  }
  const ox = onIt.map((i) => mx[i]).sort((a, b) => a - b), oy = onIt.map((i) => my[i]).sort((a, b) => a - b)
  const ex0 = ox.length ? qt(ox, 0.0003) : wx0, ex1 = ox.length ? qt(ox, 0.9997) : wx1
  const ey0 = oy.length ? qt(oy, 0.0003) : wy0, ey1 = oy.length ? qt(oy, 0.9997) : wy1

  const M = MARGIN * (rgt - lft)
  let x0 = Math.max(0, Math.min(lft - M, ex0 - 0.01 * w)), x1 = Math.min(w - 1, Math.max(rgt + M, ex1 + 0.01 * w))
  let y0 = Math.max(0, Math.min(top - M, ey0 - 0.01 * h)), y1 = Math.min(h - 1, Math.max(bot + M, ey1 + 0.01 * h))

  // The check: along each cut line, beside the page, no paper of this page may be left.
  const onLine = (which, pos) => {
    const vert = which === 'L' || which === 'R', at = vert ? ysS : xsS
    let n = 0, all = 0
    at.forEach((a, i) => { if (!keep[which][i]) return; all += 1; if (isPaper(vert ? Math.round(pos) : a, vert ? a : Math.round(pos))) n += 1 })
    return all ? n / all : 0
  }
  const moved = [0, 0, 0, 0], nudge = Math.max(2, Math.round(0.004 * w))
  while (y0 > 0 && onLine('T', y0) > 0.2) { y0 -= 1; moved[0] += 1 }
  while (y1 < h - 1 && onLine('B', y1) > 0.2) { y1 += 1; moved[1] += 1 }
  while (x0 > 0 && onLine('L', x0) > 0.2) { x0 -= 1; moved[2] += 1 }
  while (x1 < w - 1 && onLine('R', x1) > 0.2) { x1 += 1; moved[3] += 1 }
  if (moved[0]) y0 = Math.max(0, y0 - nudge)
  if (moved[1]) y1 = Math.min(h - 1, y1 + nudge)
  if (moved[2]) x0 = Math.max(0, x0 - nudge)
  if (moved[3]) x1 = Math.min(w - 1, x1 + nudge)

  // The lean the sides still show: a straight line through each side's own points.
  const slope = (vals) => {
    const m = med(vals), pp = ysS.map((y, i) => [y, vals[i]]).filter(([, v]) => Math.abs(v - m) < 0.015 * w)
    if (pp.length < 40) return null
    const my = pp.reduce((a, [y]) => a + y, 0) / pp.length, mx = pp.reduce((a, [, x]) => a + x, 0) / pp.length
    let sxy = 0, syy = 0
    for (const [y, x] of pp) { sxy += (y - my) * (x - mx); syy += (y - my) ** 2 }
    return syy ? sxy / syy : null
  }
  return { w, h, k, x0, x1, y0, y1, moved, sides: [slope(lv), slope(rv)] }
}

/**
 * The bill page cut out of a photo (an ImageBitmap, canvas, image or RGBA
 * pixels), at most `side` px on its longer side.
 * Returns { page: canvas, corners, lean } or null when no writing is found
 * (the caller then uses the photo as it is). `corners` are where the cut lies
 * on the photo, as fractions of it (they can lie past its edge, on the border).
 */
export function cropBill(source, { side = 2400 } = {}) {
  const photo = drawable(source)
  const W0 = photo.width, H0 = photo.height
  const bg = counterColour(pixels(photo, 1600))
  const ctx = { bg, fill: bg[0] + bg[1] + bg[2] < 450 ? bg : SLATE }

  let ang = 0, r = look(photo, 0, ctx)
  if (!r) return null
  // Level it by the lean of its two cut sides, when they agree and the lean is small.
  const s = r.sides.filter((v) => v != null)
  const lean = s.length === 2 ? (Math.abs(s[0] - s[1]) < 0.03 ? (s[0] + s[1]) / 2 : null) : s[0] ?? null
  if (lean != null && Math.abs(Math.atan(lean)) > 0.003 && Math.abs(Math.atan(lean)) < 0.1) {
    const again = look(photo, -Math.atan(lean), ctx)
    if (again) { ang = -Math.atan(lean); r = again }
  }
  const { w, h, k, x0, x1, y0, y1 } = r

  // The cut, at full size: the levelled photo on its border, cropped.
  const scale = Math.min(1, side / (Math.max(x1 - x0, y1 - y0) / k))
  const page = canvas(Math.max(1, Math.round((x1 - x0) / k * scale)), Math.max(1, Math.round((y1 - y0) / k * scale)))
  const o = page.getContext('2d')
  o.fillStyle = rgb(ctx.fill); o.fillRect(0, 0, page.width, page.height)
  o.imageSmoothingQuality = 'high'
  o.scale(scale / k, scale / k); o.translate(-x0, -y0); o.translate(w / 2, h / 2); o.rotate(-ang); o.scale(k, k)
  o.drawImage(photo, -W0 / 2, -H0 / 2)

  // Where the cut lies on the photo.
  const back = (px, py) => {
    const rx = (px - w / 2) / k, ry = (py - h / 2) / k, c = Math.cos(ang), n = Math.sin(ang)
    return { x: (rx * c - ry * n + W0 / 2) / W0, y: (rx * n + ry * c + H0 / 2) / H0 }
  }
  return { page, corners: [back(x0, y0), back(x1, y0), back(x1, y1), back(x0, y1)], lean: ang, moved: r.moved }
}

/** Pages (drawables) one under another at one width, touching: as if laid on the counter in a row. */
export function stackPages(pages, column = 1080) {
  const hs = pages.map((p) => Math.round(p.height / p.width * column))
  const out = canvas(column, hs.reduce((a, b) => a + b, 0) || 1), x = out.getContext('2d')
  x.imageSmoothingQuality = 'high'
  let y = 0
  pages.forEach((p, i) => { x.drawImage(p, 0, y, column, hs[i]); y += hs[i] })
  return out
}
