// The POS number pad, with real touches. Run against a dev server with no cloud:
//   VITE_CONVEX_URL="" npx vite --port 5199
//   node tests/browser/pos-pad.mjs http://localhost:5199 <folder for pictures>
import assert from 'node:assert/strict'
import puppeteer from 'puppeteer-core'

const base = process.argv[2] || 'http://localhost:5199'
const out = process.argv[3]
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--host-resolver-rules=MAP *.convex.cloud ~NOTFOUND, MAP *.convex.site ~NOTFOUND'],
})
try {
  for (const [width, height] of [[1920, 1080], [1366, 768], [1024, 768]]) {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.setViewport({ width, height, hasTouch: true })
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('shiv-device-token', 'test-local-only')
      localStorage.setItem('shiv-counter:pos', '1')
      const brand = (name, rate, guaranteeYears, accentColor) => ({ id: name, category: 'readymade-door', name, rate, guaranteeYears, accentColor })
      const brands = [
        brand('Arya Membrane', 170, 0), brand('Arya 3D Lamination', 170, 0, '#ffccff'), brand('Arya Sunmica', 240, 0, '#ccff99'),
        brand('DDoor 3D Lamination', 230, 7, '#ffccff'), brand('DDoor Sunmica', 280, 10, '#ccff99'), brand('DDoor Sunmica PM', 320, 10, '#ccff99'),
        brand('DDoor Melamine', 245, 10), brand('DDoor Melamine PM', 445, 10), brand('DDoor Wpc', 330, 10),
      ]
      const sets = ['C1', 'C2', 'C3'].map((name) => ({ id: name, name, brands }))
      if (!localStorage.getItem('shiv-panel:v7')) localStorage.setItem('shiv-panel:v7', JSON.stringify({ sets }))
    })
    await page.goto(`${base}/counter.html#/product/readymade-door`, { waitUntil: 'load' })
    await page.waitForSelector('input[aria-label="Height"]', { timeout: 60000 })
    await new Promise((r) => setTimeout(r, 1500))
    const shot = async (name) => { if (out) await page.screenshot({ path: `${out}/pad-${width}-${name}.png` }) }
    const at = (sel) => page.$eval(sel, (el) => { const b = el.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })
    const key = (k) => at(`button[data-haptic][aria-label="${k}"]`)
    const value = (label) => page.$eval(`input[aria-label="${label}"]`, (el) => el.value)
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim())
    const tap = async (k) => page.touchscreen.tap(...(await key(k)))

    // The pad is up by itself, on the height.
    assert.equal(await focused(), 'Height', 'a new quotation opens on its height')
    assert.ok(await page.$('button[aria-label="Delete one figure"]'), 'with the pad up')
    await new Promise((r) => setTimeout(r, 400))
    await shot('open')
    const layout = () => page.$$eval('button[data-haptic][aria-label]', (keys) => keys.map((k) => { const b = k.getBoundingClientRect(); return [k.getAttribute('aria-label'), b.x, b.y, b.width, b.height].join(' ') }))
    const inches = await layout()
    // Two fingers: the second lands before the first lifts.
    const one = await page.touchscreen.touchStart(...(await key('8')))
    const two = await page.touchscreen.touchStart(...(await key('4')))
    await one.end(); await two.end()
    assert.equal(await value('Height'), '84', 'two-finger typing keeps both figures')
    assert.equal(await focused(), 'Height soot')
    assert.equal(await page.$eval('button[data-haptic][aria-label="8"]', (b) => b.disabled), true, 'the 8 is grey for the soot')
    await new Promise((r) => setTimeout(r, 400))
    assert.deepEqual(await layout(), inches, 'every key stays in its place from box to box')
    await tap('0')
    assert.equal(await focused(), 'Width', 'a 0 soot moves on')
    await tap('3'); await tap('6')
    assert.equal(await value('Width'), '36')
    assert.equal(await focused(), 'Width soot')
    await tap('Delete one figure')
    assert.equal(await focused(), 'Width', 'Delete in an empty box goes back')
    await tap('3'); await tap('6')
    await new Promise((r) => setTimeout(r, 400))
    await shot('typed')
    // A mouse press on a price set with the pad open reaches its button.
    await page.evaluate(() => { window.hits = 0; document.addEventListener('click', (e) => { if (e.target.closest?.('button')?.textContent.trim() === 'C2') window.hits++ }, true) })
    const spot = await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'C2').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2, b.bottom <= innerHeight] })
    const covered = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.textContent.trim() !== 'C2', spot)
    if (!covered) {
      await page.mouse.move(spot[0], spot[1]); await page.mouse.down(); await new Promise((r) => setTimeout(r, 150)); await page.mouse.up()
      assert.equal(await page.evaluate(() => window.hits), 1, 'the tap lands')
    } else await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Done').click())
    await new Promise((r) => setTimeout(r, 400))
    assert.equal(await page.$('button[aria-label="Delete one figure"]'), null, 'the pad goes')
    assert.deepEqual(errors, [])
    await shot('closed')
    // From the tiles, as at the counter: tap a product, the pad is up.
    for (const [product, box] of [['readymade-door', 'Height'], ['bed-inner-ply', 'Length in feet']]) {
      await page.evaluate(() => { location.hash = '#/quote-options' })
      await page.waitForSelector(`a[href="#/product/${product}"]`)
      await page.$eval(`a[href="#/product/${product}"]`, (a) => a.scrollIntoView({ block: 'center' }))
      await new Promise((r) => setTimeout(r, 300))
      await page.touchscreen.tap(...(await at(`a[href="#/product/${product}"]`)))
      await new Promise((r) => setTimeout(r, 700))
      assert.equal(await focused(), box, `${product} opens on its size`)
      assert.ok(await page.$('button[aria-label="Delete one figure"]'), `${product} opens the pad`)
    }
    console.log(`${width}x${height} ok${covered ? ' (price set under the pad)' : ''}`)
    await page.close()
  }
} finally { await browser.close() }
