/**
 * Cuts a bill's pages out of their photos and joins them into one picture, as
 * Bill Shoot and the WhatsApp bills service do (billcrop.js: cropBill, then
 * stackPages). Off the main thread, so swiping stays smooth while it works.
 *
 * In: { id, urls }. Out: { id, blob } (a JPEG), or { id, error }.
 */
import { cropBill, stackPages } from './billcrop.js'

self.onmessage = async ({ data: { id, urls } }) => {
  try {
    const cut = []
    for (const url of urls) {
      const blob = await (await fetch(url, { mode: 'cors', credentials: 'omit' })).blob()
      const bm = await createImageBitmap(blob)
      // A photo the cutter cannot read (no writing found) goes in whole.
      const r = cropBill(bm)
      cut.push(r ? r.page : bm)
    }
    const sheet = stackPages(cut)
    const out = await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.88 })
    self.postMessage({ id, blob: out })
  } catch (e) {
    self.postMessage({ id, error: e?.message || String(e) })
  }
}
