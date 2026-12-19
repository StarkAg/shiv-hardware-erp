/**
 * GUARANTEE spelt right on the seal pictures in public/assets/seals, which the
 * print server and the A4 sheet print (owner, 19 Dec 2026). Starts from them as
 * they were in git at commit 3277405.
 *
 *   node scripts/fix-seal-images.mjs
 */
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fixSealSpelling } from './fix-seal-spelling.mjs'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const { createCanvas, loadImage, GlobalFonts } = createRequire(join(root, 'print-server', 'package.json'))('@napi-rs/canvas')
for (const years of [1, 3, 7, 10, 20, 25]) {
  const file = `public/assets/seals/seal-${years}yr.png`
  const image = await loadImage(execFileSync('git', ['show', `3277405:${file}`], { cwd: root, maxBuffer: 1 << 26 }))
  const canvas = createCanvas(image.width, image.height)
  canvas.getContext('2d').drawImage(image, 0, 0)
  fixSealSpelling(canvas, GlobalFonts, years === 20 ? { x: 267, y: 252, scale: 1.059 } : { x: 260, y: 278, scale: 1.032 })
  writeFileSync(join(root, file), canvas.toBuffer('image/png'))
  console.log(`${file} ${image.width}x${image.height}`)
}
