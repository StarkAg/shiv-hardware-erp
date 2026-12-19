// Every Counter screen, with a keyboard and at the POS: a picture of each, and nothing running off the side.
// Nothing leaves this PC: every request but the dev server's own is stopped.
//   VITE_CONVEX_URL="http://127.0.0.1:5198" npx vite --port 5199 --strictPort --host localhost
//   node tests/browser/all-screens.mjs <folder for pictures> [part of a screen's address]
import puppeteer from 'puppeteer-core'

const out = process.argv[2]
const only = process.argv[3]
const base = 'http://localhost:5199'
const SCREENS = [
  'pos', 'quote-options', 'quote', 'product/wpc-door-frame', 'product/aluminium-door', 'history', 'history/q1', 'slip', 'pad',
  'guarantee/card', 'guarantee/backs', 'guarantee/list', 'guarantee/history', 'guarantee/history/g1', 'guarantee/claims', 'guarantee/select-bill', 'guarantee/bill/1',
  'inventory', 'inventory/rates', 'rates', 'aluminium-rates', 'transport', 'transport/order', 'printers', 'customers',
  'bill-list', 'day', 'bills?new=sale', 'bills/1',
]
const POS_ONLY = /^(pos|bill-list|day|bills)/
const SIZES = [['kb', 1440, 860, 0], ['pos', 1920, 1080, 1], ['phone', 390, 800, 1]]

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
let bad = 0
for (const [mode, width, height, pos] of SIZES) {
  const page = await (await browser.createBrowserContext()).newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  await page.setViewport({ width, height, hasTouch: Boolean(pos) })
  await page.setRequestInterception(true)
  page.on('request', (r) => (r.url().startsWith(base) || /^(data|blob):/.test(r.url()) ? r.continue() : r.abort()))
  await page.evaluateOnNewDocument((on) => {
    localStorage.setItem('shiv-device-token', 'test-local-only')
    localStorage.setItem('shiv-counter:pos', on ? '1' : '0')
    if (localStorage.getItem('shiv-panel:v7')) return
    const line = (id, description, qty, rate, more = {}) => ({ id, description, qty, unit: 'Pc', rate, amount: qty * rate, ...more })
    const bill = (id, customerName, customerPhone, items, more = {}) => ({
      id, number: id, date: new Date().toISOString().slice(0, 10), kind: 'sale', customerName, customerPhone, items,
      total: items.reduce((n, i) => n + i.amount, 0), createdAt: Date.now(), ...more,
    })
    const brand = (id, category, name, rate, guaranteeYears, thicknessMm) => ({ id, category, name, rate, guaranteeYears, thicknessMm })
    const customer = { name: 'Rajesh Kumar', mobile: '9000000001', uid: '', address: '' }
    const dim = (inches, soot = 0) => ({ inches, soot })
    localStorage.setItem('shiv-panel:v7', JSON.stringify({
      bills: [
        bill('1', 'Rajesh Kumar', '9000000001', [line('a', 'Arya Membrane Door', 2, 3400, { brandName: 'Arya Membrane' }), line('b', 'Lock', 2, 240)], { guaranteeCard: true }),
        bill('2', 'Asha Devi', '9000000002', [line('a', 'Grace Plywood 19mm', 8, 2832)]),
        bill('3', 'Ramesh Sharma', '', [line('a', 'Hinges', 12, 45)]),
      ],
      units: ['Pc', 'Set', 'Kg', 'Sheet', 'Pkt'],
      sets: [
        { id: 'C1', name: 'C1', brands: [
          brand('b1', 'readymade-door', 'Arya Membrane', 170, 10, 30), brand('b2', 'readymade-door', 'DDoor Sunmica', 288, 10, 30),
          brand('b3', 'readymade-door', 'Grace', 125, 7, 30), brand('b4', 'plain-ply', 'Grace', 118, 7, 19),
        ] },
        { id: 'C2', name: 'C2', brands: [brand('c1', 'readymade-door', 'Arya Membrane', 160, 10, 30)] },
      ],
      quotations: [{
        id: 'q1', number: 'SH-2026-0007', date: new Date().toISOString(), customer, category: 'readymade-door', height: dim(82, 4), width: dim(35, 4), qty: 2, sqft: 20.34,
        rows: [{ brandId: 'b1', brandName: 'Arya Membrane', rate: 170, cost: 6916, guaranteeYears: 10 }, { brandId: 'b2', brandName: 'DDoor Sunmica', rate: 288, cost: 11716, guaranteeYears: 10 }],
      }],
      guarantees: [{
        id: 'g1', number: 'GC-2026-0092', date: new Date().toISOString(), customer, category: 'readymade-door', height: dim(82, 4), width: dim(35, 4), qty: 2,
        items: [{ brandName: 'Arya Membrane', guaranteeYears: 10, thickness: '30MM', height: dim(82, 4), width: dim(35, 4), qty: 2, sqftRate: 170, amount: 6916 }],
      }],
    }))
  }, pos)
  await page.goto(`${base}/counter.html#/quote-options`, { waitUntil: 'load' })
  await wait(3500)
  for (const screen of SCREENS) {
    if (only && !screen.includes(only)) continue
    if (!pos && POS_ONLY.test(screen)) continue
    await page.evaluate((to) => { location.hash = `/${to}` }, screen)
    await wait(900)
    const off = await page.evaluate(() => {
      const wide = [...document.querySelectorAll('main *')].filter((e) => {
        const r = e.getBoundingClientRect()
        if (!r.width || r.right <= innerWidth + 1 || e.closest('.a4-page, .print-root, .print-doc, svg')) return false
        for (let up = e.parentElement; up; up = up.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(up).overflowX) && up.tagName !== 'MAIN') return false
        return true
      })
      return wide.slice(0, 2).map((e) => `${e.tagName}.${String(e.className).slice(0, 60)}`)
    })
    if (out) await page.screenshot({ path: `${out}/${mode}-${screen.replace(/\W+/g, '_')}.png` })
    // What prints, and the guarantee card screen, must look the same with counter-look.css off as on.
    const touched = await page.evaluate(() => {
      const style = [...document.querySelectorAll('style')].find((x) => (x.dataset.viteDevId ?? '').includes('counter-look'))
      if (!style) return ['counter-look.css is not loaded']
      const kept = innerWidth >= 768 ? '.gc-screen, .gc-screen *, ' : ''
      const all = [...document.querySelectorAll(`${kept}.a4-page *, .print-root *, .print-doc, .print-doc *, .pad-sheet *, .sheet *`)].filter((e) => e.getClientRects().length)
      const LOOK = ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'textTransform', 'color', 'backgroundColor', 'borderTopWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderTopColor', 'paddingLeft', 'paddingTop', 'opacity']
      const look = () => all.map((e) => { const c = getComputedStyle(e); return LOOK.map((k) => c[k]) })
      const on = look()
      style.disabled = true
      const without = look()
      style.disabled = false
      return [...new Set(all.flatMap((e, i) => LOOK.filter((_, k) => on[i][k] !== without[i][k]).map((k) => `${k} of ${e.tagName}.${String(e.className?.baseVal ?? e.className).slice(0, 50)}`)))]
    })
    if (touched.length) { bad++; console.log(mode, screen, 'CHANGED', touched.length, touched.slice(0, process.env.ALL ? 99 : 6)) }
    if (off.length || errors.length) { bad++; console.log(mode, screen, off, errors.splice(0).slice(0, 2)) }
  }
}
await browser.close()
console.log(bad ? `all-screens: ${bad} to look at` : 'all-screens: all good')
