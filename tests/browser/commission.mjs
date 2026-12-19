// The C on a bill's row: the commission on its total. Nothing leaves this PC:
//   VITE_CONVEX_URL="http://127.0.0.1:5198" npx vite --port 5199 --strictPort --host localhost
//   node tests/browser/commission.mjs <folder for pictures>
import assert from 'node:assert/strict'
import puppeteer from 'puppeteer-core'

const out = process.argv[2]
const base = 'http://localhost:5199'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
for (const [name, width, height] of [['pos', 1920, 1080], ['small', 1366, 768], ['phone', 390, 800]]) {
  const page = await (await browser.createBrowserContext()).newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setViewport({ width, height, hasTouch: true })
  await page.setRequestInterception(true)
  page.on('request', (r) => (r.url().startsWith(base) || /^(data|blob):/.test(r.url()) ? r.continue() : r.abort()))
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('shiv-device-token', 'test-local-only')
    localStorage.setItem('shiv-counter:pos', '1')
    if (localStorage.getItem('shiv-panel:v7')) return
    const bill = (id, customerName, total) => ({ id, number: id, date: '2026-12-14', kind: 'sale', customerName, items: [{ id: 'a', description: 'Hinges', qty: 1, unit: 'Pc', rate: total, amount: total }], total, createdAt: 1 })
    localStorage.setItem('shiv-panel:v7', JSON.stringify({ bills: [bill('1473', '', 961), bill('1472', 'Asha Devi', 22656)] }))
  })
  await page.goto(`${base}/counter.html#/bill-list`, { waitUntil: 'load' })
  await wait(3500)
  if (out) await page.screenshot({ path: `${out}/${name}-c-list.png` })
  const sum = () => page.$eval('.com-sum b', (b) => b.textContent)
  // By its place on the pad, as a finger does; a phone has its own number pad.
  const press = async (n) => {
    const key = await page.evaluateHandle((k) => [...document.querySelectorAll('.no-print.fixed button')].find((b) => b.textContent.trim() === k), n)
    if (key.asElement()) await key.asElement().tap()
    else await page.keyboard.type(n)
    await wait(120)
  }
  await page.tap('[aria-label="Commission on bill 1473"]')
  await wait(600)
  assert.equal(await page.evaluate(() => location.hash), '#/bill-list', 'the bill did not open')
  await press('5')
  assert.equal(await sum(), '₹48')
  if (out) await page.screenshot({ path: `${out}/${name}-c.png` })
  const seen = await page.$eval('.com-sum b', (b) => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) })
  assert.equal(seen, true, 'the sum is in sight over the pad')
  await page.tap('.scc-x')
  await page.tap('[aria-label="Commission on bill 1472"]')
  await wait(600)
  assert.equal(await page.$eval('.com-percent input', (i) => i.value), '5', 'the last percent is there')
  await press('2')
  assert.equal(await sum(), '₹453', 'the first key replaces it')
  await page.evaluate(() => [...document.querySelectorAll('.com-quick button')].find((b) => b.textContent === '10%').click())
  assert.equal(await sum(), '₹2,266')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'nothing runs off the side')
  assert.deepEqual(errors, [])
}
await browser.close()
console.log('commission: all good')
