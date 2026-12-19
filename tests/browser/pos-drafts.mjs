// The POS list of bills: two bills left half made by Back and by Home, and taken up again. Nothing leaves this PC:
// every request but the dev server's own is stopped. Run against a dev server with a cloud
// address that answers nothing:
//   VITE_CONVEX_URL="http://127.0.0.1:5198" npx vite --port 5199
//   node tests/browser/pos-drafts.mjs http://localhost:5199 <folder for pictures>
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
  for (const [width, height] of [[1920, 1080], [1366, 768]]) {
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
    const shot = async (name) => { if (out) await page.screenshot({ path: `${out}/drafts-${width}-${name}.png` }) }

    const text = () => page.evaluate(() => document.querySelector('main').innerText)
    const row = (name) => page.evaluateHandle((n) => [...document.querySelectorAll('[aria-label="Not finished"] button, [aria-label="Bills made"] button')].find((b) => b.textContent.includes(n)), name).then((h) => h.asElement())
    const items = () => page.$$eval('input[aria-label="Item"]', (all) => all.map((e) => e.value))
    const drafts = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('shiv-panel:draft:')).length)

    // Two taps in one place start a bill.
    await go('#/pos')
    const bills = await (await button('Bills')).boundingBox()
    await tap(await button('Bills'), 'Bills'); await wait(500)
    const fresh = await (await button('New bill')).boundingBox()
    const y = bills.y + bills.height / 2
    assert.ok(y > fresh.y && y < fresh.y + fresh.height, 'New bill is where Bills was')
    assert.equal(await keys(), '', 'no keys over the list')
    assert.match(await text(), /Ramesh Sharma[\s\S]*Rajesh Kumar/, 'the latest first')
    await shot('list')

    // Left by Back at once after a letter: nothing lost, nothing asked.
    await tap(await button('New bill'), 'New bill'); await wait(1500)
    await letters('raj'); await next(); await letters('hinges'); await next(); await figures('3')
    await shot('form')
    await tap(await button('Back'), 'Back'); await wait(600)
    assert.ok(page.url().endsWith('#/bill-list'))
    assert.ok(await row('Rajesh Kumar'))
    assert.match(await text(), /Draft[\s\S]*Rajesh Kumar[\s\S]*Hinges/i)

    // A name wiped off a line takes its amount with it; the code waits for Show QR.
    const total = () => page.evaluate(() => document.querySelector('main').innerText.match(/Total\s*₹\s*([\d,.]+)/)?.[1])
    const told = () => page.evaluate(() => JSON.parse(localStorage.getItem('shiv-customer-screen:last')))
    const press = (text) => page.evaluate((t) => [...document.querySelectorAll('main button')].find((b) => b.textContent.trim() === t).click(), text)
    await tap(await button('New bill'), 'New bill'); await wait(1500)
    await letters('asha'); await tap(await page.$('input[data-bill-uid]'), 'UID'); await wait(400); await figures('123456789012'); await wait(200)
    assert.equal((await told()).uid, '123456789012', 'whole while typed')
    if (out) {
      const customer = await page.browserContext().newPage(); await customer.setViewport({ width: 1024, height: 640 })
      await customer.goto(`${base}/#/customer`); await wait(2500); await customer.screenshot({ path: `${out}/drafts-${width}-check.png` }); await customer.close(); await page.bringToFront()
    }
    await tap(await page.$('input[aria-label="Item"]'), 'the item'); await wait(400); await letters('lock'); await next(); await figures('2'); await next(); await figures('48'); await wait(200)
    assert.equal(await total(), '48'); assert.equal((await told()).pay, false)
    await press('Show QR'); await wait(200); assert.equal((await told()).pay, true)
    if (out) {
      const customer = await page.browserContext().newPage(); await customer.setViewport({ width: 1024, height: 640 })
      await customer.goto(`${base}/#/customer`); await wait(2500); await customer.screenshot({ path: `${out}/drafts-${width}-qr.png` }); await customer.close(); await page.bringToFront()
    }
    await figures('0'); await wait(200); assert.equal((await told()).pay, false, 'a new total takes it off')
    const name = await page.$('input[aria-label="Item"]'); await tap(name, 'the item'); await wait(300)
    await page.evaluate(() => { const i = document.querySelector('input[aria-label="Item"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })) }); await wait(200)
    assert.equal(await total(), '0', 'no item, no amount'); await shot('wiped')
    await press('Cancel'); await wait(400)
    await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Leave').pop().click()); await wait(700)

    // The next customer's opens blank, and is left by Home.
    await tap(await button('New bill'), 'New bill'); await wait(1500)
    assert.equal(await value('Customer name'), '')
    await letters('mohan'); await tap(await button('Done'), 'Done'); await wait(400)
    await tap(await button('Home'), 'Home'); await wait(500)
    await tap(await button('Bills'), 'Bills'); await wait(500)
    assert.equal(await drafts(), 2); await shot('two')

    // Taken up again: all there, on the next thing to type.
    await tap(await row('Hinges'), 'the first draft'); await wait(1500)
    assert.equal(await value('Customer name'), 'Rajesh Kumar')
    assert.ok((await items()).includes('Hinges'))
    assert.equal(await page.$eval('[data-bill-col="qty"]', (e) => e.value), '3')
    await tap(await button('Back'), 'Back'); await wait(600)
    assert.equal(await drafts(), 2, 'still two')

    // An earlier bill opens quietly and leaves no draft by itself.
    await tap(await row('Ramesh Sharma'), 'an earlier bill'); await wait(1500)
    assert.equal(await value('Customer name'), 'Ramesh Sharma')
    assert.equal(await keys(), '')
    await tap(await button('Back'), 'Back'); await wait(900)
    assert.equal(await drafts(), 2)
    assert.doesNotMatch(await text(), /Changes not saved/i)

    // Delete a draft; search.
    await tap(await page.$('[aria-label="Delete the draft of Mohan"]'), 'delete'); await wait(400)
    await tap(await page.evaluateHandle(() => [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Delete').pop()).then((h) => h.asElement()), 'Delete'); await wait(500)
    assert.equal(await drafts(), 1)
    await tap(await page.$('input[aria-label="Search bills"]'), 'search'); await wait(400); await letters('ram'); await wait(400)
    assert.doesNotMatch(await text(), /Rajesh/); assert.match(await text(), /Ramesh/)
    await shot('search')
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('pos-drafts: all good')
} finally { await browser.close() }
