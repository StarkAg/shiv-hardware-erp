// The bill at the POS: no photo anywhere on it, the customer on one line, the goods, the
// total and Save in view together, and Preview. Nothing leaves this PC (see pos-letters.mjs).
//   node tests/browser/pos-bill.mjs http://localhost:5199 <folder for pictures>
import assert from 'node:assert/strict'
import puppeteer from 'puppeteer-core'

const base = process.argv[2] || 'http://localhost:5199'
const out = process.argv[3]
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
try {
  for (const [width, height] of [[1920, 1080], [1366, 768], [1024, 768], [390, 844]]) {
    const page = await (await browser.createBrowserContext()).newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.setViewport({ width, height, hasTouch: true })
    await page.setRequestInterception(true)
    page.on('request', (r) => (r.url().startsWith(base) || /^(data|blob):/.test(r.url()) ? r.continue() : r.abort()))
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('shiv-device-token', 'test-local-only')
      localStorage.setItem('shiv-counter:pos', '1')
      const line = (i, description, qty, unit, amount, more = {}) => ({ id: `l${i}`, description, qty, unit, amount, ...more })
      const bill = (n, count) => ({
        id: n, number: n, date: '2026-12-10', kind: 'sale', customerName: 'Test Customer', customerPhone: '9000000001', total: 900, createdAt: 1,
        items: [line(1, 'Hinges 5"', 6, 'Pc', 450), line(2, 'Fare', 1, 'Pc', 450, { amountOnly: true }),
          ...Array.from({ length: count }, (_, i) => line(10 + i, `Screw box ${i + 1}`, 2, 'Pkt', 100))],
      })
      if (!localStorage.getItem('shiv-panel:v7')) localStorage.setItem('shiv-panel:v7', JSON.stringify({ bills: [bill('41', 0), bill('42', 14)], units: ['Pc', 'Pkt'] }))
    })
    const shot = (name) => out && page.screenshot({ path: `${out}/bill-${width}-${name}.png` })
    const go = async (hash) => { await page.goto(`${base}/counter.html${hash}`, { waitUntil: 'load' }); await page.evaluate((h) => { location.hash = h }, hash); await wait(1800) }
    const inView = (selector) => page.$eval(selector, (el) => { const b = el.getBoundingClientRect(); const at = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return b.top >= 0 && b.bottom <= innerHeight && el.contains(at) })
    const sideways = () => page.$eval('main', (m) => m.scrollWidth - m.clientWidth)
    const key = (text) => page.evaluateHandle((t) => [...document.querySelectorAll('button')].filter((b) => b.offsetParent || b.closest('.scc')).find((b) => b.textContent.trim() === t), text).then((h) => h.asElement())

    for (const n of ['41', '42']) {
      await go(`#/bills/${n}`)
      await shot(n)
      assert.ok(await sideways() <= 0, 'nothing off the side')
      assert.equal(await page.evaluate(() => /photo|From the phone/i.test(document.querySelector('main').innerText)), false, 'no photo part')
      assert.equal(await page.$('main iframe'), null, 'no print picture under the form')
      if (width >= 768) {
        assert.ok(await inView('[data-bill-save]'), 'Save is in view')
        const tops = await page.evaluate(() => ['customer', 'phone', 'uid', 'ref'].map((k) => document.querySelector(`[data-bill-${k}]`)?.getBoundingClientRect().top).filter((t) => t !== undefined))
        assert.ok(Math.max(...tops) - Math.min(...tops) < 2, 'the customer is on one line')
      }
      const right = await page.$$eval('[data-bill-col=amt]', (all) => all.map((el) => Math.round(el.getBoundingClientRect().right)))
      assert.ok(Math.max(...right) - Math.min(...right) <= 2, `amounts stand under each other (${right})`)
      if (n === '42') {
        const last = (await page.$$('[data-bill-col=amt]')).at(-1)
        await last.evaluate((el) => el.scrollIntoView({ block: 'nearest' }))
        await last.focus(); await wait(500); await shot('42-last')
        assert.ok(await last.evaluate((el) => { const b = el.getBoundingClientRect(); return el === document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) }), 'the last line is not under the foot')
        await page.evaluate(() => document.activeElement.blur()); await wait(400)
      }
      await (await key('Preview')).evaluate((b) => b.click()); await wait(900)
      assert.ok(await page.$('.pos-preview iframe'), 'Preview opens the bill')
      await shot(`${n}-preview`)
      await (await key('Back'))?.evaluate((b) => b.click()); await wait(300)
      assert.equal(await page.$('.pos-preview'), null, 'Back closes the preview')
      assert.ok(await page.$('[data-bill-save]'), 'and the bill is still open')
    }

    // No bin on the lines. A name wiped and Next takes its line off, the next one moving up; Ctrl+D does it at once.
    const names = () => page.$$eval('input[aria-label="Item"]', (all) => all.map((el) => el.value))
    const had = await names()
    const line = (await page.$$('input[aria-label="Item"]'))[3]
    await line.focus(); await wait(500)
    if (width >= 768) {
      assert.ok(await inView('[data-bill-save]'), 'Save stays in view over the keys')
      assert.ok(await line.evaluate((el) => { const b = el.getBoundingClientRect(); return el === document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) }), 'and not over the line in hand')
      await shot('42-keys')
    }
    await line.evaluate((el) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true })) }); await wait(200)
    await (await page.evaluateHandle(() => [...document.querySelectorAll('button[data-haptic=confirm]')].find((b) => /^Next/.test(b.textContent.trim())))).asElement().tap(); await wait(500)
    assert.deepEqual(await names(), had.filter((_, i) => i !== 3), 'the wiped line is gone')
    assert.equal(await page.evaluate(() => document.activeElement.value), had[4], 'on with the line that moved up')
    await page.keyboard.down('Control'); await page.keyboard.press('d'); await page.keyboard.up('Control'); await wait(400)
    assert.deepEqual(await names(), had.filter((_, i) => i !== 3 && i !== 4), 'Ctrl+D takes off the line in hand')
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('pos-bill: all good')
} finally { await browser.close() }
