// The POS letter keyboard and a whole bill made by touch alone. Nothing leaves this PC:
// every request but the dev server's own is stopped. Run against a dev server with a cloud
// address that answers nothing:
//   VITE_CONVEX_URL="http://127.0.0.1:5198" npx vite --port 5199
//   node tests/browser/pos-letters.mjs http://localhost:5199 <folder for pictures>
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
  for (const [width, height] of [[1920, 1080], [1366, 768], [1024, 768]]) {
    const page = await (await browser.createBrowserContext()).newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('dialog', (d) => d.accept())
    await page.setViewport({ width, height, hasTouch: true })
    await page.setRequestInterception(true)
    page.on('request', (r) => (r.url().startsWith(base) || /^(data|blob):/.test(r.url()) ? r.continue() : r.abort()))
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('shiv-device-token', 'test-local-only')
      localStorage.setItem('shiv-counter:pos', '1')
      const bill = (id, customerName, customerPhone) => ({ id, number: id, date: '2026-12-10', kind: 'sale', customerName, customerPhone, items: [], total: 0, createdAt: 1 })
      const brands = [{ id: 'a', category: 'readymade-door', name: 'Arya Membrane', rate: 170, guaranteeYears: 0 }]
      if (!localStorage.getItem('shiv-panel:v7')) localStorage.setItem('shiv-panel:v7', JSON.stringify({
        bills: [bill('1', 'Rajesh Kumar', '9000000001'), bill('2', 'Ramesh Sharma', '')],
        units: ['Pc', 'Set', 'Kg', 'Sheet', 'Pkt'],
        sets: [{ id: 'C1', name: 'C1', brands }],
      }))
    })
    let taps = 0
    const tap = async (handle, what) => {
      const box = await handle?.boundingBox()
      assert.ok(box, `${what} is on the screen`)
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
      taps++
      await wait(90)
    }
    const button = (text) => page.evaluateHandle((t) => [...document.querySelectorAll('button, a')].filter((b) => b.offsetParent && !b.disabled).find((b) => b.textContent.trim().startsWith(t)), text).then((h) => h.asElement())
    const letters = async (text) => { for (const c of text) await tap(await page.$(`button[data-letter='${c}']`), `the key ${c}`) }
    const figures = async (text) => { for (const c of text) await tap(await page.$(`button[data-haptic="key"][aria-label="${c}"]`), `the key ${c}`) }
    const next = async () => { const h = await page.evaluateHandle(() => [...document.querySelectorAll('button[data-haptic=confirm]')].find((b) => /^Next/.test(b.textContent.trim()))); await tap(h.asElement(), 'Next'); await wait(450) }
    const on = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim())
    const keys = () => page.evaluate(() => [document.querySelector('[aria-label="Letter keys"]') && 'letters', document.querySelector('[aria-label="Delete one figure"]') && 'figures'].filter(Boolean).join('+'))
    const value = (label) => page.$eval(`input[aria-label="${label}"]`, (el) => el.value)
    const go = async (hash) => { await page.goto(`${base}/counter.html${hash}`, { waitUntil: 'load' }); await page.evaluate((h) => { location.hash = h }, hash); await wait(1800) }
    const shot = async (name) => { if (out) await page.screenshot({ path: `${out}/letters-${width}-${name}.png` }) }

    // A bill for a saved customer.
    await go('#/pos')
    taps = 0
    await tap(await button('Bills'), 'Bills'); await wait(400); await tap(await button('New bill'), 'New bill'); await wait(1500)
    assert.equal(await on(), 'Customer name')
    assert.equal(await keys(), 'letters', 'the letters come up by themselves')
    const order = await page.$$eval('button[data-letter]', (all) => all.map((b) => b.dataset.letter).filter((c) => /[a-z]/.test(c)).join(''))
    assert.equal(order, 'qwertyuiopasdfghjklzxcvbnm', 'in a phone\'s order')
    const widths = await page.$$eval('button[data-letter]', (all) => all.filter((b) => /^[a-z]$/.test(b.dataset.letter)).map((b) => Math.round(b.getBoundingClientRect().width)))
    assert.ok(Math.max(...widths) - Math.min(...widths) <= 1, 'every letter the same width')
    assert.ok(Math.min(...widths) >= 48, 'and wide enough for a finger')
    await letters('raj')
    assert.equal(await value('Customer name'), 'Raj', 'the first letter is raised')
    await shot('name')
    await next()
    assert.equal(await value('Customer name'), 'Rajesh Kumar', 'Next takes the saved name')
    assert.equal(await on(), 'Item', 'and goes to the goods')
    await letters('hinges 5"'); await wait(400); await shot('item')
    assert.deepEqual(await page.$$eval('.pos-pressed', (all) => all.map((b) => b.getAttribute('aria-label'))), [], 'no key stays dark')
   ; await next()
    assert.equal(await value('Item'), 'Hinges 5"')
    assert.equal(await page.evaluate(() => document.activeElement.dataset.billCol), 'qty')
    assert.equal(await keys(), 'figures', 'letters give way to figures')
    await figures('6'); await next()
    assert.equal(await page.evaluate(() => document.activeElement.dataset.billCol), 'amt', 'past the unit')
    await figures('450'); await shot('amount'); await next()
    assert.equal(await on(), 'Item', 'a priced line opens the next')
    await next(); await wait(300)
    await shot('end')
    assert.match(await on(), /^Save/, 'an empty line is the end')
    assert.equal(await keys(), '', 'and the keys go')
    console.log(`${width}x${height}: one-item bill, ready to save, in ${taps} taps`)

    // Delete, held and in the middle of a word; a real keyboard.
    await go('#/customers'); await go('#/guarantee/card')
    const name = await page.$('input[placeholder="Pick or type a customer"]')
    await tap(name, 'the name box')
    await letters('abcd')
    await page.evaluate(() => document.activeElement.setSelectionRange(2, 2))
    await tap(await page.$('[aria-label="Delete one letter"]'), 'Delete')
    assert.equal((await name.evaluate((el) => el.value)).toLowerCase(), 'acd', 'Delete works at the caret')
    const del = await (await page.$('[aria-label="Delete one letter"]')).boundingBox()
    await page.evaluate(() => document.activeElement.setSelectionRange(9, 9))
    const held = await page.touchscreen.touchStart(del.x + 9, del.y + 9)
    await wait(1000); await held.end()
    assert.equal(await name.evaluate((el) => el.value), '', 'Delete held empties the box')
    await wait(200)
    await letters('z')
    await page.keyboard.type('x'); await wait(200)
    assert.equal(await keys(), '', 'a real keyboard puts the letters away')
    await tap(name, 'the name box'); await wait(200)
    assert.equal(await keys(), 'letters', 'a touch brings them back')
    await tap(await button('Done'), 'Done'); await wait(250)
    assert.equal(await keys(), '')

    // Two customers on one quotation screen are two quotations.
    await go('#/product/readymade-door')
    const history = async () => { await go('#/history'); return page.evaluate(() => (document.querySelector('main').innerText.match(/SH-\d{4}-\d{4}/g) ?? []).length) }
    await figures('840360'); await tap(await button('Print'), 'Print'); await wait(2200)
    await tap(await page.$('input[aria-label="Height"]'), 'Height')
    await figures('780300'); await tap(await button('Print'), 'Print'); await wait(2200)
    assert.equal(await history(), 2, 'the second does not write over the first')
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('pos-letters: all good')
} finally { await browser.close() }
