// More than one number on a guarantee card: added, on the card, saved, and picked in Send. Nothing leaves this PC:
//   VITE_CONVEX_URL="http://127.0.0.1:5198" npx vite --port 5199 --strictPort --host localhost
//   node tests/browser/card-mobiles.mjs <folder for pictures>
import assert from 'node:assert/strict'
import puppeteer from 'puppeteer-core'

const out = process.argv[2]
const base = 'http://localhost:5199'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
for (const [name, width, height, pos] of [['kb', 1366, 768, 0], ['pos', 1920, 1080, 1], ['phone', 390, 800, 1]]) {
  const page = await (await browser.createBrowserContext()).newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setViewport({ width, height, hasTouch: Boolean(pos) })
  await page.setRequestInterception(true)
  page.on('request', (r) => (r.url().startsWith(base) || /^(data|blob):/.test(r.url()) ? r.continue() : r.abort()))
  await page.evaluateOnNewDocument((on) => {
    localStorage.setItem('shiv-device-token', 'test-local-only')
    localStorage.setItem('shiv-counter:pos', on ? '1' : '0')
    if (localStorage.getItem('shiv-panel:v7')) return
    const dim = (inches, soot = 0) => ({ inches, soot })
    localStorage.setItem('shiv-panel:v7', JSON.stringify({
      guarantees: [{
        id: 'g1', number: 'GC-2026-0091', token: 'TESTTOKEN12345678', date: new Date().toISOString(),
        customer: { id: 'c1', name: 'Asha Devi', mobile: '9000000001', otherMobiles: ['9000000002', '9000000003'], uid: '', address: '' },
        category: 'readymade-door', height: dim(82, 4), width: dim(35, 4), qty: 2,
        items: [{ brandName: 'Signature Gold', guaranteeYears: 10, thickness: '30MM', height: dim(82, 4), width: dim(35, 4), qty: 2, sqftRate: 170, amount: 6916 }],
      }],
    }))
  }, pos)
  await page.goto(`${base}/counter.html#/guarantee/card`, { waitUntil: 'load' })
  await wait(3500)
  const cardLine = () => page.evaluate(() => [...document.querySelectorAll('.gc-preview *')].map((e) => e.childElementCount ? '' : e.textContent).find((t) => t.startsWith('Mob -')))
  await page.click('.gc-mob label input')
  await page.keyboard.type('9000000001')
  for (const [box, number] of [['Mobile 2', '9000000002'], ['Mobile 3', '9000000003']]) {
    await page.click('[aria-label="Add another mobile number"]')
    await wait(150)
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), box, 'the new box takes the typing')
    await page.keyboard.type(number)
  }
  assert.equal(await page.$eval('[aria-label="Add another mobile number"]', (b) => b.disabled), true, 'three at the most')
  await wait(500)
  await page.screenshot({ path: `${out}/${name}-mobiles.png` })
  assert.equal(await cardLine(), 'Mob - 9000000001, 9000000002, 9000000003')
  await page.click('[aria-label="Remove mobile 2"]')
  await wait(200)
  assert.equal(await cardLine(), 'Mob - 9000000001, 9000000003')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'nothing runs off the side')

  await page.evaluate(() => { location.hash = '/guarantee/history' })
  await wait(1200)
  await page.evaluate(() => [...document.querySelectorAll('[aria-label="Send GC-2026-0091 on WhatsApp"]')].find((b) => b.offsetParent).click())
  await page.waitForFunction(() => document.querySelectorAll('.scc-card img').length === 2, { timeout: 15000 })
  assert.match(await page.$eval('.scc-send', (b) => b.textContent), /Send to 9000000001/)
  await page.evaluate(() => document.querySelectorAll('.scc-numbers button')[1].click())
  await page.evaluate(() => document.querySelector('.scc-numbers').scrollIntoView({ block: 'center' }))
  await wait(200)
  assert.match(await page.$eval('.scc-send', (b) => b.textContent), /Send to 9000000002/)
  await page.screenshot({ path: `${out}/${name}-mobiles-send.png` })
  assert.equal(await page.evaluate(() => document.querySelector('.scc-panel').scrollWidth > innerWidth), false)
  assert.deepEqual(errors, [])
}
await browser.close()
console.log('card-mobiles: all good')
