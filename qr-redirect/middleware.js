// The QR short link: <this host>/<card number>/<card secret>.
//
// For a card's first 20 days (from when it was generated, not the date printed on
// it) it redirects to the guarantee page
// on shivhardwarestore.in, which shows the shop's name and logo. After that the card is
// served by this project's own page (src/), which is fully separate from the shop's
// site: nothing proxied from it, nothing linked to it, no name, logo or footer.
import { next } from '@vercel/functions/middleware'
import { waitUntil } from '@vercel/functions'

// The shop site's guarantee page. shivhardware.store lapsed at Namecheap on 19 Nov
// 2026 and its pages went to Namecheap's servers (404), so the cards' QRs broke
// (26 Nov 2026); they were sent to shiv-hardware-store.vercel.app until the shop
// bought shivhardwarestore.in (30 Nov 2026), the same Vercel project.
const SITE = 'https://www.shivhardwarestore.in/Gaurantee'
const CONVEX = 'https://sensible-panther-176.convex.cloud'
// Same as BRANDED_DAYS on the guarantee page (shivhardwarestore.in, app/Gaurantee).
const BRANDED_DAYS = 20

export const config = { matcher: '/:number/:token' }

/**
 * When the card was generated (first saved to the cloud), or 0 if it cannot be
 * found (then it is served here). Not the date printed on it: a card made today
 * for an older sale still gets its 20 branded days. Edits never move it.
 */
async function issuedAt(number, token) {
  try {
    const res = await fetch(`${CONVEX}/api/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: 'documents:getGuaranteeByNumber', args: { number, token }, format: 'json' }),
    })
    const value = (await res.json())?.value
    const doc = value?.document ?? value
    return Number(value?.createdAt) || Date.parse(doc?.date ?? '') || 0
  } catch {
    return 0
  }
}

// Link previews and crawlers fetch the link too; they are not someone scanning a card.
const NOT_A_PERSON = /bot|crawl|spider|slurp|preview|whatsapp|facebookexternalhit|telegram|slack|discord|skype|curl|wget|python|node-fetch|undici|axios|go-http|java\/|headless|lighthouse|vercel/i

function deviceOf(ua) {
  if (/android/i.test(ua)) return 'android'
  if (/iphone|ipad|ipod/i.test(ua)) return 'iphone'
  return 'other'
}

/**
 * Counts the scan (convex/guaranteeScans.ts), after the answer has gone: the
 * customer never waits on it, and a failure here never stops the card opening.
 */
function recordScan(request, number, token) {
  const ua = request.headers.get('user-agent') || ''
  if (request.method !== 'GET' || !ua || NOT_A_PERSON.test(ua)) return
  const geo = (h) => {
    const value = request.headers.get(h)
    try { return value ? decodeURIComponent(value) : undefined } catch { return value || undefined }
  }
  const args = { number, token, via: 'short', device: deviceOf(ua) }
  for (const [key, h] of [['city', 'x-vercel-ip-city'], ['region', 'x-vercel-ip-country-region'], ['country', 'x-vercel-ip-country']]) {
    const value = geo(h)
    if (value) args[key] = value
  }
  waitUntil(
    fetch(`${CONVEX}/api/mutation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: 'guaranteeScans:record', args, format: 'json' }),
    }).catch(() => {}),
  )
}

export default async function middleware(request) {
  const url = new URL(request.url)
  const m = url.pathname.match(/^\/(GC-[A-Za-z0-9-]+)\/([A-Z0-9]{8,64})\/?$/)
  if (!m) return next()
  const [, number, token] = m

  // gc=1: the shop's page sent this card here (an old QR printing its address, past
  // its 20 days). Never send it back, whatever the clocks say: no loop.
  // It was counted where it was first opened, so it is not counted again.
  if (url.searchParams.has('gc')) return next()

  recordScan(request, number, token)

  const issued = await issuedAt(number, token)
  if (issued && Date.now() - issued < BRANDED_DAYS * 24 * 60 * 60 * 1000) {
    const page = new URL(`${SITE}/${encodeURIComponent(number)}`)
    page.searchParams.set('k', token)
    // s=1: counted here already, so the shop's page does not count it again.
    page.searchParams.set('s', '1')
    return Response.redirect(page, 307)
  }
  return next()
}
