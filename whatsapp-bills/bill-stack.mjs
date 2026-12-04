/**
 * One picture of a customer's bills: every page cut the owner's way and laid
 * one under another, touching, as if placed on the counter in a row (the
 * owner, 4 Dec 2026; docs/bill-crop.md).
 *
 * The cut is Billshoot's own (billshoot-web/src/billcrop.js), run here in the
 * service's Chromium, so a bill sent from here and one shot in Billshoot are
 * cut alike. `npm run deploy` puts that file beside this one; in the repo it
 * is read from its own folder.
 */
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const CROP = ['./billshoot-web/src/billcrop.js', '../billshoot-web/src/billcrop.js']
  .map((p) => fileURLToPath(new URL(p, import.meta.url)))
  .find((p) => existsSync(p))

let script = null
/** billcrop.js as a plain script for a page: its functions become the page's own. */
async function cropScript() {
  if (script) return script
  if (!CROP) throw new Error('billcrop.js is missing beside the service')
  script = (await readFile(CROP, 'utf8')).replace(/^export /gm, '')
  return script
}

/**
 * The pages as one JPEG. `pages` are { data: Buffer, crop: boolean }: a photo
 * of a paper bill is cut out (crop), a drawn bill goes as it is. A photo the
 * cut cannot read (no writing found) goes whole.
 */
export async function stackPicture(browser, pages) {
  const page = await browser.newPage()
  try {
    await page.setContent('<!doctype html><meta charset="utf-8"><body></body>')
    await page.addScriptTag({ content: await cropScript() })
    const out = await page.evaluate(async (list) => {
      const cut = []
      let whole = 0
      for (const { b64, crop } of list) {
        const blob = await (await fetch(`data:application/octet-stream;base64,${b64}`)).blob()
        const bm = await createImageBitmap(blob)
        // eslint-disable-next-line no-undef
        const r = crop ? cropBill(bm) : null
        if (crop && !r) whole += 1
        cut.push(r ? r.page : bm)
      }
      // eslint-disable-next-line no-undef
      const sheet = stackPages(cut)
      const jpeg = await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.88 })
      const bytes = new Uint8Array(await jpeg.arrayBuffer())
      let s = ''
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return { b64: btoa(s), whole, width: sheet.width, height: sheet.height }
    }, pages.map((p) => ({ b64: p.data.toString('base64'), crop: p.crop })))
    return { image: Buffer.from(out.b64, 'base64'), whole: out.whole, width: out.width, height: out.height }
  } finally {
    await page.close().catch(() => {})
  }
}
