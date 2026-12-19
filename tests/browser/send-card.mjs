// The brand filling the design names, then the Send card box: front, back and verify link. Nothing leaves this PC:
//   VITE_CONVEX_URL="http://127.0.0.1:5198" npx vite --port 5199 --strictPort --host localhost
//   node tests/browser/send-card.mjs <folder for pictures>
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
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
    const card = (n, brandName, years, token) => ({
      id: `g${n}`, number: `GC-2026-009${n}`, token, date: new Date().toISOString(), customer: { name: 'Asha Devi', mobile: '9000000002', uid: '', address: '' },
      category: 'readymade-door', height: dim(82, 4), width: dim(35, 4), qty: 2,
      items: [{ brandName, guaranteeYears: years, thickness: '30MM', height: dim(82, 4), width: dim(35, 4), qty: 2, sqftRate: 170, amount: 6916 }],
    })
    const brand = (id, name, rate, guaranteeYears, thicknessMm) => ({ id, category: 'plain-ply', name, rate, guaranteeYears, thicknessMm })
    localStorage.setItem('shiv-panel:v7', JSON.stringify({
      sets: [{ id: 'C1', name: 'C1', brands: [brand('b1', 'Signature Gold', 150, 10, 19), brand('b2', 'Grace', 118, 7, 19)] }],
      guarantees: [card(1, 'Signature Gold', 10, 'TESTTOKEN12345678'), card(2, 'Arya Membrane', 10, undefined)],
    }))
  }, pos)

  await page.goto(`${base}/counter.html#/guarantee/card`, { waitUntil: 'load' })
  await wait(3500)
  if (name === 'kb') {
    // The brand, letter by letter, in the design names; a design number typed on a line stays.
    const row = async (i) => (await page.$$('.gc-row'))[i].$$('input')
    const names = () => page.$$eval('.gc-row', (rows) => rows.map((x) => x.querySelectorAll('input')[1].value))
    const type = async (box, text) => { await box.click(); await page.keyboard.type(text); await page.keyboard.press('Escape') }
    await (await page.$('input[placeholder^="Pick a brand"]')).click()
    await page.keyboard.type('Signature')
    assert.deepEqual(await names(), ['Signature'])
    await page.keyboard.type(' Gold')
    await page.keyboard.press('Escape')
    await type((await row(0))[0], '19MM')
    for (const i of [0, 1]) {
      const r = await row(i)
      await type(r[2], '7')
      await type(r[4], '3')
    }
    await type((await row(1))[1], '9165 CU')
    assert.deepEqual(await names(), ['Signature Gold', '9165 CU', 'Signature Gold'])
    await page.screenshot({ path: `${out}/${name}-brand.png` })
    await type(await page.$('input[placeholder="Pick or type a customer"]'), 'Asha Devi')
    const keysAt = () => page.$$eval('.gc-keys button, .gc-row', (all) => all.map((b) => { const r = b.getBoundingClientRect(); return `${r.x | 0},${r.y | 0}` }).join(' '))
    const before = await keysAt()
    await page.evaluate(() => [...document.querySelectorAll('.gc-keys button')].find((b) => /save/i.test(b.textContent)).click())
    await page.waitForSelector('.gc-send button', { timeout: 8000 })
    await wait(500)
    assert.equal(await keysAt(), before, 'no key moves when Send comes up')
    await page.screenshot({ path: `${out}/${name}-saved.png` })
    await page.click('.gc-send button')
    await wait(2500)
    await page.screenshot({ path: `${out}/${name}-send-new.png` })
    await page.click('.scc-x')
  }

  await page.evaluate(() => { location.hash = '/guarantee/history' })
  await wait(1200)
  const open = (number) => page.evaluate((n) => [...document.querySelectorAll(`[aria-label="Send ${n} on WhatsApp"]`)].find((b) => b.offsetParent).click(), number)
  await open('GC-2026-0091')
  await page.waitForFunction(() => document.querySelectorAll('.scc-card img').length === 2, { timeout: 15000 })
  await wait(400)
  await page.screenshot({ path: `${out}/${name}-send.png` })
  assert.equal(await page.$eval('.scc-backs [aria-pressed="true"]', (b) => b.textContent.trim()), 'Signature 10Yrs')
  assert.equal(await page.$eval('.scc-link', (b) => b.textContent.trim()), 'https://gcvf.vercel.app/GC-2026-0091/TESTTOKEN12345678')
  assert.equal(await page.evaluate(() => document.querySelector('.scc-panel').scrollWidth > innerWidth), false, 'nothing runs off the side')
  if (name === 'kb') {
    const sides = await page.$$eval('.scc-card img', (imgs) => Promise.all(imgs.map(async (i) => {
      const bytes = new Uint8Array(await (await fetch(i.src)).arrayBuffer())
      let s = ''
      for (const x of bytes) s += String.fromCharCode(x)
      return btoa(s)
    })))
    sides.forEach((data, i) => writeFileSync(`${out}/${['front', 'back'][i]}.jpg`, Buffer.from(data, 'base64')))
    await page.click('.scc-send')
    await page.waitForSelector('.scc-error', { timeout: 40000 })
    console.log('no cloud here:', await page.$eval('.scc-error', (e) => e.textContent))
  }
  if (name === 'pos') {
    await page.click('.scc-to input')
    await wait(700)
    await page.screenshot({ path: `${out}/${name}-pad.png` })
  }
  await page.click('.scc-x')
  // No design for the brand, and no secret: nothing is guessed and nothing can be sent yet.
  await open('GC-2026-0092')
  await wait(2500)
  assert.equal(await page.$eval('.scc-send', (b) => b.disabled), true)
  await page.screenshot({ path: `${out}/${name}-pick.png` })
  assert.deepEqual(errors, [])
}
await browser.close()
console.log('send-card: all good')
