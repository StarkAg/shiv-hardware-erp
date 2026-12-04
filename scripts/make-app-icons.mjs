#!/usr/bin/env node
// Writes every app's icon from design/icons/icons.mjs: its icon.svg and the
// PNGs it already has (icon-192, icon-512, icon-maskable-512,
// apple-touch-icon), drawn by Chrome through puppeteer-core. The maskable one
// keeps the blue to the edge and shrinks the sign to 80%, inside the circle a
// phone may cut it to. The panel gets a favicon.ico instead.
//
//   node scripts/make-app-icons.mjs                 every app
//   node scripts/make-app-icons.mjs cash khata      only these
//   node scripts/make-app-icons.mjs --catalog F     a page of old beside new, to F
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'
import { ICONS, APPS } from '../design/icons/icons.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CHROME = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => p && existsSync(p))

const SIZES = { 'icon-192.png': 192, 'icon-512.png': 512, 'icon-maskable-512.png': 512, 'apple-touch-icon.png': 180 }
const BLUE = '#0054b4'

const args = process.argv.slice(2)
const catalogAt = args.includes('--catalog') ? args[args.indexOf('--catalog') + 1] : null
const only = args.filter((a) => !a.startsWith('--') && a !== catalogAt)
const apps = APPS.filter((a) => !only.length || only.includes(a.key))
for (const k of only) if (!APPS.some((a) => a.key === k)) throw new Error(`no app called ${k}`)

/** One PNG of an SVG: the sign at `scale` of the square, blue to the edge. */
async function png(page, svg, size, scale = 1) {
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
  const inner = Math.round(size * scale)
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 })
  await page.setContent(`<html><body style="margin:0;width:${size}px;height:${size}px;background:${BLUE};display:grid;place-items:center">
    <img src="${src}" width="${inner}" height="${inner}" style="display:block"></body></html>`)
  await page.waitForFunction(() => document.images[0].complete)
  return page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: size, height: size } })
}

/** An .ico holding PNGs (Windows Vista and later read PNG entries). */
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length)
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4)
  let offset = head.length
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i
    head.writeUInt8(size >= 256 ? 0 : size, e); head.writeUInt8(size >= 256 ? 0 : size, e + 1)
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6)
    head.writeUInt32LE(data.length, e + 8); head.writeUInt32LE(offset, e + 12)
    offset += data.length
  })
  return Buffer.concat([head, ...pngs.map((p) => p.data)])
}

/** The app's icon as it is in git now, as a data URL, for the catalog. */
function oldIcon(app) {
  for (const [f, type] of [['icon-192.png', 'image/png'], ['icon.svg', 'image/svg+xml'], [app.ico, 'image/x-icon']]) {
    if (!f) continue
    try {
      const buf = execFileSync('git', ['show', `HEAD:${app.dir}/${f}`], { cwd: ROOT, maxBuffer: 1 << 24 })
      return `data:${type};base64,${buf.toString('base64')}`
    } catch { /* not this one */ }
  }
  return null
}

function catalog() {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const uri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
  const rows = APPS.map((a) => {
    const old = oldIcon(a)
    return `<li>
      <div class="pair">
        <figure>${old ? `<img src="${old}" alt="">` : '<span class="none">none</span>'}<figcaption>Now</figcaption></figure>
        <figure><img src="${uri(ICONS[a.key])}" alt=""><figcaption>New</figcaption></figure>
      </div>
      <div class="name"><b>${esc(a.name)}</b><a href="${a.url}">${esc(a.url.replace('https://', ''))}</a></div>
    </li>`
  }).join('\n')
  const home = APPS.map((a) => `<figure><img src="${uri(ICONS[a.key])}" alt=""><figcaption>${esc(a.name.replace(/ \(.*\)/, ''))}</figcaption></figure>`).join('')
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Shiv Hardware app icons</title>
<style>
  :root { color-scheme: light; --ink:#0e1318; --grey:#4c5660; --hair:#c9cfd5; --blue:#0054b4; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #fff; color: var(--ink); font: 500 16px/1.4 "Barlow Semi Condensed", "Arial Narrow", Arial, sans-serif; }
  main { max-width: 640px; margin: 0 auto; padding: 0 12px 40px; }
  header { border-bottom: 4px solid var(--ink); padding: 18px 0 12px; }
  h1, h2 { font-family: "Barlow Condensed", "Arial Narrow", Arial, sans-serif; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; margin: 0; }
  h1 { font-size: 28px; } h2 { font-size: 22px; margin: 28px 0 10px; }
  header p, .note { color: var(--grey); margin: 6px 0 0; font-size: 15px; }
  .home { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px 8px; padding: 16px 12px; background: #e9ecef; }
  .home figure { margin: 0; text-align: center; }
  .home img { width: 56px; height: 56px; border-radius: 14px; display: block; margin: 0 auto 6px; }
  .home figcaption { font-size: 12px; line-height: 1.2; }
  ul { list-style: none; padding: 0; margin: 0; border-top: 2px solid var(--ink); }
  li { display: flex; align-items: center; gap: 14px; padding: 12px 0; border-bottom: 1px solid var(--hair); }
  .pair { display: flex; gap: 10px; flex: none; }
  .pair figure { margin: 0; text-align: center; }
  .pair img, .none { width: 64px; height: 64px; display: block; }
  .none { display: grid; place-items: center; border: 1px dashed var(--hair); color: var(--grey); font-size: 13px; }
  figcaption { font-size: 13px; color: var(--grey); margin-top: 4px; }
  .name { min-width: 0; }
  .name b { display: block; font: 700 22px/1.1 "Barlow Condensed", "Arial Narrow", Arial, sans-serif; text-transform: uppercase; letter-spacing: .03em; }
  .name a { color: var(--blue); font-size: 15px; word-break: break-all; }
</style></head>
<body><main>
<header><h1>Shiv Hardware app icons</h1>
<p>Every app in one look: a blue square, one white sign for what the app does. Square corners, no shading.</p></header>
<h2>On a phone</h2>
<p class="note">How they sit together on the home screen (the phone rounds the corners itself).</p>
<div class="home">${home}</div>
<h2>Now and new</h2>
<ul>${rows}</ul>
<p class="note">Already in this look and kept as they are: Voucher Photos, Name Bills and Bill Photos. The shop PCs' installed desktop apps (Panel and Quotation) keep their window icon until their next installer.</p>
</main></body></html>
`
}

if (catalogAt) {
  writeFileSync(catalogAt, catalog())
  console.log(`catalog: ${catalogAt}`)
} else {
  if (!CHROME) throw new Error('no Chrome or Edge found; set CHROME_PATH')
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true })
  const page = await browser.newPage()
  try {
    for (const app of apps) {
      const dir = join(ROOT, app.dir)
      const svg = ICONS[app.key]
      const written = []
      if (app.ico) {
        const pngs = []
        for (const size of [16, 32, 48, 256]) pngs.push({ size, data: await png(page, svg, size) })
        writeFileSync(join(dir, app.ico), ico(pngs)); written.push(app.ico)
      } else {
        writeFileSync(join(dir, 'icon.svg'), svg); written.push('icon.svg')
      }
      for (const [file, size] of Object.entries(SIZES)) {
        if (!existsSync(join(dir, file))) continue
        writeFileSync(join(dir, file), await png(page, svg, size, file.includes('maskable') ? 0.8 : 1))
        written.push(file)
      }
      console.log(`${app.key.padEnd(17)} ${app.dir}: ${written.join(', ')}`)
    }
  } finally {
    await browser.close()
  }
}
