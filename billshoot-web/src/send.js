/**
 * The finished picture, into the shop's WhatsApp group: through the shop's
 * database (convex/shopWhatsApp.ts), which alone holds the key to the Shop
 * WhatsApp on Railway. Only a device given the shop PIN gets this far.
 *
 * A plain request rather than the live link, so no signal says so at once
 * instead of waiting for one and sending the picture later, unseen.
 */
import { deviceToken } from './deviceTrust/deviceTrust.js'

export const CONVEX_URL = import.meta.env.VITE_CONVEX_URL || 'https://sensible-panther-176.convex.cloud'

const base64Of = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''))
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

export async function sendToGroup(blob, fileName) {
  const data = await base64Of(blob)
  let res
  try {
    res = await fetch(`${CONVEX_URL.replace(/\/+$/, '')}/api/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deviceToken()}` },
      body: JSON.stringify({
        path: 'shopWhatsApp:sendDocument',
        args: { mobile: 'group', fileName, mimetype: 'image/jpeg', data },
        format: 'json',
      }),
      signal: AbortSignal.timeout(90_000),
    })
  } catch {
    throw new Error('No connection to the shop. Check the signal and try again.')
  }
  const body = await res.json().catch(() => ({}))
  if (body.status === 'success') return body.value
  const said = body.errorData
  throw new Error((typeof said === 'string' ? said : said?.message) || body.errorMessage || `The shop did not answer (${res.status}).`)
}

/**
 * The picture to a typed number, from Tony's WhatsApp (whatsapp-bills on
 * Railway, the same way Bill Photos sends; owner's ask, 4 Dec 2026). A number
 * never written to before gets the shop's greeting and visiting card first,
 * unless the tick says otherwise; then the picture, then the panel's sale line
 * ("Your bill only for records."). The phone's shop-PIN pass is checked there.
 */
export const BILLS_SENDER = 'https://whatsapp-bills-production.up.railway.app'

async function toSender(query, payload) {
  let res
  try {
    res = await fetch(`${BILLS_SENDER}/send-picture${query}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deviceToken()}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(90_000),
    })
  } catch {
    throw new Error("No connection to Tony's WhatsApp. Check the signal and try again.")
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.ok) throw new Error(body.error || `Tony's WhatsApp did not answer (${res.status}).`)
  return body
}

export async function sendToNumber(blob, mobile, greet) {
  const data = await base64Of(blob)
  return toSender('', { mobile, data, kind: 'Sale', name: '', date: Date.now(), greet })
}

/** Before sending: { valid, greet (a new number), linked }. */
export const greetAhead = (mobile) => toSender('?check=1', { mobile })
