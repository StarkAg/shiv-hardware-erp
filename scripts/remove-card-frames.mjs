/**
 * Takes the frame off a card back's pixels. Every old design has the same two
 * lines: a thick one about 180 px in from the edge and a thin one about 205 px
 * in, with round corners. Cream and black cards are blended across both; the
 * wood cards get one narrow repair per line, so the grain stays.
 */
export function removeFrame(d, W, H, wood) {
  // Repair the band within `half` px of a rounded rectangle `inset` px in, by
  // blending between the clean card just outside and just inside it. `along`
  // averages that many px each way along the line, to keep JPEG noise out.
  const repair = (inset, radius, half, along) => {
    const from = Uint8ClampedArray.from(d)
    const hx = W / 2 - inset - radius
    const hy = H / 2 - inset - radius
    const sample = (x, y, nx, ny, c) => {
      let sum = 0
      for (let k = -along; k <= along; k += 1) {
        const px = Math.min(W - 1, Math.max(0, Math.round(x - ny * k)))
        const py = Math.min(H - 1, Math.max(0, Math.round(y + nx * k)))
        sum += from[(py * W + px) * 4 + c]
      }
      return sum / (2 * along + 1)
    }
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const cx = x + 0.5 - W / 2
        const cy = y + 0.5 - H / 2
        const qx = Math.abs(cx) - hx
        const qy = Math.abs(cy) - hy
        if (Math.max(qx, qy) < (radius - half - 1) * 0.7) continue // well inside, corners included
        let nx = 0
        let ny = 0
        let dist
        if (qx > 0 && qy > 0) {
          const len = Math.hypot(qx, qy)
          dist = len - radius
          nx = qx / len
          ny = qy / len
        } else if (qx > qy) {
          dist = qx - radius
          nx = 1
        } else {
          dist = qy - radius
          ny = 1
        }
        if (Math.abs(dist) > half) continue
        nx *= Math.sign(cx)
        ny *= Math.sign(cy)
        const outer = half + 1 - dist
        const inner = half + 1 + dist
        const t = inner / (outer + inner)
        const grain = Math.random() - 0.5
        for (let c = 0; c < 3; c += 1) {
          const a = sample(x - nx * inner, y - ny * inner, nx, ny, c)
          const b = sample(x + nx * outer, y + ny * outer, nx, ny, c)
          d[(y * W + x) * 4 + c] = Math.round(a * (1 - t) + b * t + grain)
        }
      }
    }
  }
  if (wood) {
    repair(180, 52, 8, 0)
    repair(204, 52, 6, 0)
  } else repair(191, 52, 34, 12)
}
