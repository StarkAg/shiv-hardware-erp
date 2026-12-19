// The guarantee card screen with a keyboard, and at the POS: two lines typed, pictures taken. Nothing leaves this PC:
//   VITE_CONVEX_URL="http://127.0.0.1:5198" npx vite --port 5199 --strictPort --host localhost
//   node tests/browser/card-keyboard.mjs <folder for pictures>
import assert from 'node:assert/strict'
import puppeteer from 'puppeteer-core'

const out = process.argv[2]
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
for (const [name, width, height, pos] of [['kb-1920', 1920, 1000, 0], ['kb-1366', 1366, 680, 0], ['pos-1920', 1920, 1080, 1]]) {
  const page = await (await browser.createBrowserContext()).newPage()
  await page.setViewport({ width, height })
  await page.evaluateOnNewDocument((on) => {
    localStorage.setItem('shiv-device-token', 't')
    localStorage.setItem('shiv-counter:pos', on ? '1' : '0')
  }, pos)
  await page.goto('http://localhost:5199/counter.html#/guarantee/card')
  await wait(3500)
  if (out) await page.screenshot({ path: `${out}/${name}-empty.png` })
  if (pos) continue
  const type = async (box, text) => { await box.click(); await page.keyboard.type(text); await page.keyboard.press('Escape') }
  const row = async (i) => (await page.$$('.gc-row'))[i].$$('input')
  await type(await page.$('input[placeholder="Pick or type a customer"]'), 'Asha Devi')
  await type(await page.$('input[placeholder^="Pick a brand"]'), 'grace')
  let r = await row(0)
  await type(r[0], '19MM'); await type(r[2], '6'); await type(r[4], '4'); await type(r[6], '8'); await type(r[7], '118')
  r = await row(1)
  await type(r[2], '6'); await type(r[4], '3'); await type(r[6], '2')
  const lines = await page.$$eval('.gc-row', (rows) => rows.map((x) => [...x.querySelectorAll('input')].map((i) => i.value).join('|')))
  if (out) await page.screenshot({ path: `${out}/${name}-full.png` })
  // The brand shows in the design names; the second line takes the first one's thickness and rate (lib/guaranteeRate editSizeRows).
  assert.deepEqual(lines.slice(0, 2), ['19MM|grace|6||4||8|118|22656', '19MM|grace|6||3||2|118|4248'])
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'nothing runs off the side')
}
await browser.close()
console.log('card-keyboard: all good')
