/**
 * Shiv WhatsApp Bills: each sale bill to the customer's own chat, from the
 * shop owner's own WhatsApp (Railway service `whatsapp-bills`).
 *
 * The shop has always kept its bills on WhatsApp, each in the party's chat on
 * the owner's phone. This service is linked to that WhatsApp as one of its
 * linked devices (the QR on /login, scanned from the phone: WhatsApp,
 * Linked devices, Link a device), so what it sends shows in the owner's own
 * chats as sent by him. The shop PC's WhatsApp, a second number, keeps its
 * own work (auto-print, guarantee messages) and sends no bills.
 *
 * The books say what is due and keep what was sent (convex/billWhatsApp.ts):
 * final sales saved after the sending was switched on, to a customer with a
 * mobile, each once. Gently, because WhatsApp blocks numbers that send like a
 * machine: one bill at a time, a minute or three apart, at most a day's
 * worth, and each bill only once it has rested a while after its last save,
 * so one typed wrong can be put right or deleted before it goes.
 *
 * Nothing reaches a customer at night. Every send, Send now included, goes
 * between 9 am and 9 pm India time; one saved or asked for outside those hours
 * stays in the queue and goes from 9 am, oldest first, asked-for ones ahead.
 * The queue is the books themselves (what is due and not yet recorded as
 * sent), so a restart loses nothing; and a restart waits for a bill being
 * sent to finish and be recorded, so none goes twice.
 * All of a customer's bills due at the time go as ONE picture: every page cut
 * out the owner's way (his paper's edge with a strip of counter round it, made
 * level: bill-stack.mjs, the same cut as Billshoot) and laid one under
 * another, touching (the owner, 4 Dec 2026; docs/bill-crop.md). A bill typed
 * in the panel is drawn with the shop PC's own template and laid in as it is.
 * Then, for a sale, one line saying it is only for records.
 *
 * A customer who writes "hi" (hello, namaste...) to this number for the first
 * time gets the greeting and visiting card at once, the same as a new bill's
 * chat: the counter's QR (docs/whatsapp-hi-card.md) opens this chat with "Hi"
 * typed. Once per number, ever; never to a chat the owner has written to.
 *
 * The link is kept for good. It lives on the service's volume, so a restart
 * or an update picks it up again; a dropped connection is redialled for ever,
 * and a link stuck for ten minutes is redialled afresh. When WhatsApp says the
 * device is logged out, the old link is moved aside, not deleted, and a new QR
 * is shown, exactly as whatsapp-reminders does (since 25 Nov 2026). What ends the link for real is the owner removing it under Linked
 * devices, or his phone being off WhatsApp for about 14 days, which is
 * WhatsApp's own rule for every linked device.
 *
 * Environment (Railway variables):
 *   CONVEX_URL          the shop's deployment
 *   SHIV_DEVICE_TOKEN   this service's key: npx convex run --prod devices:issueServerKey '{"name":"whatsapp-bills"}'
 *   LOGIN_KEY           the secret in the /login link, so only the shop sees the QR
 *   AUTH_DIR            where the WhatsApp link is kept, on the service's volume (/data/auth)
 *                       (greeted.json beside it: the chats already greeted, see the hi-reply)
 *   BILL_WHATSAPP_REST_MIN, BILL_WHATSAPP_DAILY_MAX (10, 40)
 */
import http from 'node:http'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { keepSentMessages, memoryCache, useSqliteAuthState } from './auth-store.mjs'
import { createLinkWatch } from './link-watch.mjs'
import { createGroupPrinter } from './group-print.mjs'
import { claudeReady, countBillItems, isBillSlip } from './slip-check.mjs'
import { stackPicture } from './bill-stack.mjs'

const PORT = Number(process.env.PORT || 8080)
const AUTH_DIR = process.env.AUTH_DIR || '/data/auth'
const LOGIN_KEY = process.env.LOGIN_KEY || ''
const REST_MS = Number(process.env.BILL_WHATSAPP_REST_MIN || 10) * 60_000
const DAILY_MAX = Number(process.env.BILL_WHATSAPP_DAILY_MAX || 40)
/** The shop's visiting card, sent once to a number before its first bill. */
const CARD = fileURLToPath(new URL('./visiting-card.jpg', import.meta.url))
/** Every chat already greeted or already written to, kept beside the link on the volume. */
const KNOWN_FILE = join(dirname(AUTH_DIR), 'greeted.json')
/**
 * The two payment QRs Shiv Intro can send, each as the picture with its UPI
 * link under it, the way they are posted in the SHS Accounts group.
 */
const QRS = {
  shop: {
    file: fileURLToPath(new URL('./qr-shop.jpg', import.meta.url)),
    caption: ['upi://pay?pa=MSWIPE.2530091626717162%40MSWIPESBM&pn=SHIV%20HARDWARE%20STORE&cu=INR', 'Shiv Hardware Store - MSwipe'].join('\n\n'),
  },
  harsh: {
    file: fileURLToPath(new URL('./qr-harsh.jpg', import.meta.url)),
    caption: ['upi://pay?pa=HARSH4141%40PTAXIS&pn=HARSH%20AGARWAL&cu=INR', 'UPI Number - 8709964141', 'Harsh Agarwal'].join('\n\n'),
  },
}
/** The hours a customer can be sent anything, India time: never at night, the owner's rule. */
const HOURS = [9, 21]
const GAP_MS = [60_000, 180_000]
const COUNTRY = '91'

const state = { status: 'starting', qr: null, readyAt: null, me: null, lastError: null, lastSent: null, pairing: null }
let sock = null
// The connection being made, before it is open: a pairing code is asked on it.
let linking = null
// Tony's number, the only one this service may be linked to by code.
const PAIR_NUMBER = String(process.env.FROM_NUMBER || '918092850954').replace(/\D/g, '')
// What WhatsApp may ask of us again (baileys.wiki, Troubleshooting): the
// messages this device sent, for a retry, and how often each was retried.
const sentMessages = new Map()
const retryCounts = memoryCache()
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const log = (...a) => console.log(new Date().toISOString(), ...a)

/**
 * Supplier chats whose paper bills print at the shop by themselves: every
 * photo and PDF posted there goes to the shop PC's print server, black and
 * white on the HP (owner's ask, 26 Nov 2026, the Simran Ply chat). Railway
 * variable PRINT_AUTO_CHATS ("chat name=bw" split by ";", "off" for none)
 * replaces the default. The shop group is not read here: the Shop number
 * prints it (whatsapp-reminders), and Tony is in it too.
 */
// The supplier's chat is a saved contact, not a group: found by its number
// (+91 95781 00086, owner, 27 Nov 2026); the name stays for a saved-name match.
const DEFAULT_AUTO_CHATS = '919578100086=bw,paper;Simran Ply Rajan Rnc Pulkari Sunmica=bw,paper'
const groupPrint = createGroupPrinter({
  env: { ...process.env, PRINT_AUTO_CHATS: process.env.PRINT_AUTO_CHATS ?? DEFAULT_AUTO_CHATS },
  dataDir: dirname(AUTH_DIR),
  log,
  silent: { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {}, child() { return this } },
  shopGroup: false,
  // Only the supplier's bill slips print: Claude looks at each first (slip-check.mjs, owner, 28 Nov 2026).
  checkSlip: isBillSlip,
})

/* ── the WhatsApp link ───────────────────────────────────────────────────── */
const silent = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {}, child() { return silent } }
let relogin = async () => {}
let redial = () => {}
let since = Date.now()
const setStatus = (status) => { if (state.status !== status) since = Date.now(); state.status = status }
/** A link put aside rather than deleted, so a logout WhatsApp did not mean can be undone by hand. */
const putAside = () => rename(AUTH_DIR, `${AUTH_DIR}-${new Date().toISOString().replace(/[:.]/g, '-')}`).catch(() => {})

// The connection is made exactly as in whatsapp-reminders/server.mjs, which
// links and stays linked (owner's ask, 25 Nov 2026): Baileys' own WhatsApp Web
// version (the latest is fetched only if WhatsApp refuses it), a logout believed
// the first time and the old login moved aside for a fresh QR, and a redial
// after 10 s, 20 s, ... up to a minute otherwise. Before, this service fetched
// the latest version at every start and counted three 401s (a "conflict"
// among them) before giving up, and a scan on 25 Nov was thrown away that way.
let gen = 0

async function startWhatsApp() {
  const baileys = await import('@whiskeysockets/baileys')
  const { makeWASocket, DisconnectReason, makeCacheableSignalKeyStore, fetchLatestBaileysVersion, fetchLatestWaWebVersion } = baileys
  const qrcode = await import('qrcode')
  // The login in AUTH_DIR/session.db (auth-store.mjs), taken over from the old files.
  const auth = await useSqliteAuthState(AUTH_DIR, baileys, log)
  let attempts = 0
  let version = null

  async function connect() {
    const mine = ++gen
    const s = makeWASocket({
      ...(version ? { version } : {}),
      auth: { creds: auth.state.creds, keys: makeCacheableSignalKeyStore(auth.state.keys, silent) },
      logger: silent,
      browser: ['Shiv Hardware Bills', 'Chrome', '1.0'],
      syncFullHistory: false,
      // The owner's phone keeps its notifications: this device never shows as online.
      markOnlineOnConnect: false,
      getMessage: async (key) => sentMessages.get(key.id),
      msgRetryCounterCache: retryCounts,
    })
    linking = s
    keepSentMessages(s, sentMessages)
    s.ev.on('creds.update', () => auth.saveCreds())
    // A customer's hi, and the chats the owner writes to (the hi-reply, below).
    s.ev.on('messages.upsert', ({ messages, type }) => {
      if (mine !== gen) return
      for (const msg of messages) {
        if (type === 'notify' || msg.key?.fromMe) void onMessage(msg)
        // A paper bill in a supplier chat prints at the shop (group-print.mjs).
        void groupPrint.handle(s, baileys.downloadMediaMessage, msg, type).catch((err) => log('[print] failed:', err?.message ?? err))
      }
    })
    // Saved contact names, so a supplier's one-to-one chat is found by its name (group-print.mjs).
    s.ev.on('contacts.upsert', (list) => groupPrint.noteContacts(list))
    s.ev.on('contacts.update', (list) => groupPrint.noteContacts(list))
    // Every chat the phone already has, sent over when this device is linked:
    // a customer the owner has ever written to is never greeted again.
    s.ev.on('messaging-history.set', ({ chats, contacts, messages }) => {
      groupPrint.noteContacts(contacts)
      void loadKnown.then(() => {
        const before = known.size
        remember(...(chats ?? []).map((chat) => chat.id).filter(personal), ...(messages ?? []).map((msg) => msg.key).filter(Boolean))
        log(`[hi] ${known.size - before} chats from the phone's history, ${known.size} known`)
      })
    })
    s.ev.on('chats.upsert', (list) => { void loadKnown.then(() => remember(...list.map((chat) => chat.id).filter(personal))) })
    s.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
      if (mine !== gen) return
      if (qr) {
        setStatus('qr')
        state.qr = await qrcode.toDataURL(qr, { margin: 1, width: 320 }).catch(() => null)
      }
      if (connection === 'open') {
        sock = s
        attempts = 0
        setStatus('ready')
        state.qr = null
        state.pairing = null
        state.readyAt = new Date().toISOString()
        state.me = s.user?.id?.split(':')[0]?.split('@')[0] ?? null
        state.lastError = null
        log('[whatsapp] linked as', state.me)
        // Its QR is on a public page (/link): a phone that is not Tony's is
        // logged out again at once, so nobody else's WhatsApp sends the bills.
        if (PAIR_NUMBER && state.me !== PAIR_NUMBER) {
          log(`[whatsapp] +${state.me} is not +${PAIR_NUMBER}: logging it out`)
          void s.logout().catch(() => {})
        }
      }
      if (connection === 'close') {
        if (sock === s) sock = null
        const code = lastDisconnect?.error?.output?.statusCode
        const message = String(lastDisconnect?.error?.message ?? '')
        setStatus(code === DisconnectReason.loggedOut ? 'logged_out' : 'reconnecting')
        state.lastError = message ? { at: new Date().toISOString(), code, message } : null
        // WhatsApp refused the client version: the newest is asked for at every
        // refusal. Asked only once, it went stale and the 405s never ended (1 Dec 2026).
        if (code === 405 || /connection failure/i.test(message)) {
          const web = await fetchLatestWaWebVersion().catch(() => null)
          const latest = web?.isLatest ? web : await fetchLatestBaileysVersion().catch(() => null)
          if (latest?.isLatest) version = latest.version
        }
        log(`[whatsapp] closed code=${code}${message ? ` (${message.slice(0, 120)})` : ''}`)
        if (state.status !== 'logged_out') {
          // Right after a scan or a pairing code WhatsApp closes the connection on
          // purpose ("restart required", 515) and wants a new one at once
          // (baileys.wiki, QR code: "Keeping the connection alive").
          if (code === DisconnectReason.restartRequired) {
            attempts = 0
            setTimeout(() => { if (mine === gen) void connect() }, 250)
            return
          }
          attempts += 1
          setTimeout(() => { if (mine === gen) void connect() }, Math.min(60_000, 10_000 * attempts))
          return
        }
        // The phone removed this link, so its login is no good. It is moved
        // aside (kept, dated) and a fresh one started, so /login shows a new QR.
        auth.close?.()
        await putAside()
        log('[whatsapp] logged out; old login put aside, asking for a new scan')
        setTimeout(() => { if (mine === gen) void startWhatsApp() }, 2_000)
      }
    })
  }

  relogin = async () => {
    gen++
    try { await sock?.logout?.() } catch { /* already gone */ }
    try { sock?.end?.(new Error('relogin')) } catch { /* gone */ }
    sock = null
    setStatus('starting')
    state.qr = null
    auth.close?.()
    await putAside()
    void startWhatsApp()
  }

  // Redial with the saved link, as a stuck connection needs.
  redial = () => {
    gen++
    try { sock?.end?.(new Error('redial')) } catch { /* gone */ }
    sock = null
    setStatus('reconnecting')
    void connect()
  }

  void connect()
}

/* ── the books ───────────────────────────────────────────────────────────── */
let convex = null
let anyApi = null
async function books() {
  if (convex) return convex
  if (!process.env.CONVEX_URL || !process.env.SHIV_DEVICE_TOKEN) return null
  const { ConvexClient } = await import('convex/browser')
  anyApi = (await import('convex/server')).anyApi
  convex = new ConvexClient(process.env.CONVEX_URL)
  convex.setAuth(async () => process.env.SHIV_DEVICE_TOKEN)
  return convex
}

/* ── a typed bill, drawn as it prints ────────────────────────────────────── */
let browser = null
/** The service's Chromium: it draws typed bills and cuts the photos out. */
async function chromium() {
  if (!browser?.connected) {
    const puppeteer = await import('puppeteer-core')
    browser = await puppeteer.default.launch({
      executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
    })
  }
  return browser
}
async function billPicture(bill) {
  const { buildBillHtml } = await import('./print-server/template.mjs')
  const page = await (await chromium()).newPage()
  try {
    await page.setViewport({ width: 559, height: 793, deviceScaleFactor: 2 })
    await page.setContent(buildBillHtml(bill), { waitUntil: 'networkidle0', timeout: 30_000 })
    return Buffer.from(await page.screenshot({ type: 'jpeg', quality: 88, fullPage: true }))
  } finally {
    await page.close().catch(() => {})
  }
}

/* ── sending ─────────────────────────────────────────────────────────────── */
/** A mobile as WhatsApp addresses it; null when it cannot be one. */
function jidOf(raw) {
  let digits = String(raw ?? '').replace(/\D/g, '')
  // Two numbers written together ("8340785465 / 9000000000"): the first.
  if (digits.length === 20) digits = digits.slice(0, 10)
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  if (digits.length === 10) digits = `${COUNTRY}${digits}`
  if (digits.length < 11 || digits.length > 15) return null
  return `${digits}@s.whatsapp.net`
}

function caption(item) {
  const day = new Date(item.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
  const amount = item.amount != null ? ` · ₹${Math.round(item.amount).toLocaleString('en-IN')}` : ''
  // The walk-in account's name is the shop's own word for it, not the buyer's.
  const to = item.shared ? '' : `, ${item.name}`
  // A receipt or a quotation goes as its pages alone, no text: the
  // owner asked for that. A refund or a return still says what it is.
  // A sale says it is only for records: a bill on its own read as asking to be
  // paid, and customers on account started paying (the owner, 4 Dec 2026).
  if (!item.kind || item.kind === 'Sale') return 'Your bill only for records.'
  if (item.kind === 'Receipt' || item.kind === 'Quotation') return ''
  return `Namaste${to}.\nHere is the ${item.kind.toLowerCase()} copy for online records.\n\n${item.kind} dated ${day}${amount}\nShiv Hardware Store`
}

const indiaHour = () => new Date(Date.now() + 19_800_000).getUTCHours()
const inHours = () => indiaHour() >= HOURS[0] && indiaHour() < HOURS[1]
let busy = false
let stopping = false
let nextAt = 0

/**
 * The way the shop greets a new number by hand: a smile, folded hands, then the
 * visiting card. The one place emoji are allowed (AGENTS.md), written as code points.
 */
async function greet(jid) {
  remember(jid)
  for (const text of ['\u{1F642}', '\u{1F64F}\u{1F3FB}']) {
    await sock.sendMessage(jid, { text })
    await new Promise((resolve) => setTimeout(resolve, 1_000 + Math.random() * 1_000))
  }
  await sock.sendMessage(jid, { image: await readFile(CARD) })
}

/* ── the hi-reply ────────────────────────────────────────────────────────── */
/*
 * A customer's first "hi" gets the greeting and card straight back. The chats
 * already greeted (by a bill, Shiv Intro or a hi) and every chat the owner has
 * written to are kept in KNOWN_FILE, so a number gets the card once, and the
 * owner's friends, family and running customers are not sent it once he has
 * written to them since this went live.
 */
const known = new Set()
let knownSaving = null
const loadKnown = readFile(KNOWN_FILE, 'utf8')
  .then((text) => { for (const id of JSON.parse(text)) known.add(id) }, () => {})
/** The number part of a chat id ("9180...@s.whatsapp.net", "1234:5@lid" → "1234@lid"). */
const chatKey = (jid) => {
  const [user = '', server = ''] = String(jid ?? '').split('@')
  const id = user.split(':')[0]
  return id ? (server === 'lid' ? `${id}@lid` : id) : ''
}
/** A one-to-one chat, not a group, a channel or a status. */
const personal = (jid) => /@(s\.whatsapp\.net|lid)$/.test(jid ?? '')
/**
 * Whether this chat already has anything in it, as far as this device has
 * seen: greeted before (a bill, Shiv Intro, a hi), written to by the owner
 * since the link, or a chat the phone sent over when it was linked. WhatsApp
 * may know the chat by its number or by its private id (lid), so both are tried.
 */
async function chatKnown(jid) {
  await loadKnown
  const ids = [chatKey(jid)]
  try {
    const lid = await sock?.signalRepository?.lidMapping?.getLIDForPN?.(jid)
    if (lid) ids.push(chatKey(lid))
  } catch { /* no lid known: the number alone */ }
  return ids.some((id) => id && known.has(id))
}
/** A personal chat's ids: WhatsApp may name it by number or by its private id (lid), or both. */
const keysOf = (key) => [key?.remoteJid, key?.remoteJidAlt]
  .filter((jid) => /@(s\.whatsapp\.net|lid)$/.test(jid ?? '')).map(chatKey).filter(Boolean)
function remember(...jids) {
  let added = false
  for (const id of jids.flatMap((jid) => (jid && typeof jid === 'object' ? keysOf(jid) : [chatKey(jid)]))) {
    if (id && !known.has(id)) { known.add(id); added = true }
  }
  if (added && !knownSaving) {
    knownSaving = setTimeout(() => {
      knownSaving = null
      writeFile(KNOWN_FILE, JSON.stringify([...known])).catch((err) => log('[hi] could not save:', err?.message ?? err))
    }, 2_000)
  }
}

/** Words a greeting is made of; at least one must be a greeting itself (GREETS). */
const GREETS = new Set(['hi', 'ram', 'hii', 'hey', 'hy', 'hai', 'hello', 'helo', 'hlo', 'hlw', 'hallo', 'namaste', 'namastey', 'namaskar',
  'pranam', 'gm', 'morning', 'afternoon', 'evening', 'नमस्ते', 'नमस्कार', 'प्रणाम', 'हाय', 'हेलो', 'हैलो', 'राम'])
const HI_WORDS = new Set([...GREETS, 'good', 'jai', 'shri', 'sri', 'sir', 'ji', 'bhaiya', 'bhai', 'uncle', 'there',
  'shiv', 'hardware', 'store', 'जय', 'श्री', 'जी'])
/** "Hi", "Hiii sir", "Hello Shiv Hardware", "नमस्ते जी": a greeting and nothing more. */
function isHi(text) {
  const words = String(text ?? '').toLowerCase()
    .replace(/[^\p{L}\p{M}\s]/gu, ' ').split(/\s+/).filter(Boolean)
    // "hiiii", "heyyy", "hellooo": a letter held down is the same word.
    .map((word) => word.replace(/(\p{L})\1{2,}/gu, '$1'))
  return words.length > 0 && words.length <= 5 && words.every((word) => HI_WORDS.has(word)) && words.some((word) => GREETS.has(word))
}
const textOf = (message) => message?.conversation ?? message?.extendedTextMessage?.text ?? ''

/** What comes in: the owner's own writing marks a chat as his; a customer's first hi is greeted. */
async function onMessage(msg) {
  const keys = keysOf(msg.key)
  if (!keys.length) return
  await loadKnown
  if (msg.key.fromMe) { remember(msg.key); return }
  // Paused by the owner: HI_REPLY=off on Railway. Delete the variable to turn it back on.
  if (process.env.HI_REPLY === 'off') return
  if (!msg.message || !sock || state.status !== 'ready' || stopping) return
  if (keys.some((id) => known.has(id))) return
  // A hi from hours ago, delivered when the link came back, is left to the owner.
  const at = Number(msg.messageTimestamp ?? 0) * 1000
  if (at && Date.now() - at > 6 * 60 * 60_000) return
  if (!isHi(textOf(msg.message))) return
  try {
    await new Promise((resolve) => setTimeout(resolve, 1_500 + Math.random() * 1_500))
    if (keys.some((id) => known.has(id))) return
    remember(msg.key)
    await greet(msg.key.remoteJid)
    log(`[hi] greeted ${msg.key.remoteJidAlt ?? msg.key.remoteJid}`)
  } catch (err) {
    log('[hi] failed:', err?.message ?? err)
  }
}

/**
 * Shiv Intro's Send button (convex/shivIntro.ts): whichever were ticked, the
 * greeting and card and either QR, in that order, to one customer at a time,
 * taking turns with the bills. A person pressed it, so
 * it does not wait for the bills' gap; outside the hours it waits like they do.
 */
async function sendIntro() {
  if (busy || stopping || !sock || state.status !== 'ready' || !inHours()) return
  const db = await books().catch(() => null)
  if (!db) return
  busy = true
  let item = null
  const record = (status, reason) => db.mutation(anyApi.shivIntro.recordSend, { id: item.id, status, ...(reason ? { reason } : {}) })
  try {
    const [next] = await db.query(anyApi.shivIntro.toSend, {})
    if (!next) return
    if (!(await db.mutation(anyApi.shivIntro.claimSend, { id: next.id }))) return
    item = next
    const jid = jidOf(item.phone)
    if (!jid) { await record('skipped', `not a mobile number: ${item.phone}`); return }
    try {
      const [check] = await sock.onWhatsApp(jid)
      if (check && check.exists === false) { await record('skipped'); return }
    } catch { /* the check failed: send anyway */ }
    const what = item.what?.length ? item.what : ['card']
    for (const [i, part] of what.entries()) {
      if (i) await new Promise((resolve) => setTimeout(resolve, 1_000 + Math.random() * 1_000))
      if (part === 'card') await greet(jid)
      else if (QRS[part]) await sock.sendMessage(jid, { image: await readFile(QRS[part].file), caption: QRS[part].caption })
    }
    await record('sent')
    log(`[intro] ${what.join(' + ')} sent to ${item.name}`)
  } catch (err) {
    log('[intro]', item?.name ?? 'check', 'failed:', err?.message ?? err)
    if (item) await record('failed', String(err?.message ?? err)).catch(() => {})
  } finally {
    busy = false
  }
  // Anyone else already waiting goes next, not at the next tick.
  if (item) setTimeout(() => { void sendIntro() }, 2_000)
}

/** Send goes the moment it is pressed: the books tell this service at once. */
async function listenForIntros() {
  const db = await books().catch(() => null)
  if (!db) return
  db.onUpdate(anyApi.shivIntro.toSend, {}, (rows) => { if (rows?.length) void sendIntro() },
    (err) => log('[intro] listening failed:', err?.message ?? err))
}

/** A new customer's first bill of this many items or fewer is not sent. */
const SMALL_FIRST = 2

/** The items on a one-photo bill, counted by Claude Code; null when it could not. */
async function countItemsOf(it) {
  const photo = it.photos[0]
  if (!claudeReady() || !photo || /pdf/i.test(photo.contentType ?? '')) return null
  const res = await fetch(photo.url)
  if (!res.ok) return null
  const buffer = Buffer.from(await res.arrayBuffer())
  return countBillItems({ buffer, mediaType: photo.contentType || 'image/jpeg' })
    .catch((err) => { log(`[bills] Claude could not count the items of ${it.label}:`, err?.message ?? err); return null })
}

async function sendDue() {
  if (busy || stopping || !sock || state.status !== 'ready') return
  // Outside the hours everything waits in the queue, Send now too.
  if (!inHours()) return
  const db = await books().catch(() => null)
  if (!db) return
  busy = true
  let group = []
  // A quotation has no voucher: its sending is recorded against its bill.
  const record = (it, status, extra = {}) => db.mutation(anyApi.billWhatsApp.record,
    { ...(it.billId ? { billId: it.billId } : { voucherId: it.voucherId }), status, ...extra })
  try {
    const due = await db.query(anyApi.billWhatsApp.due, { before: Date.now() - REST_MS, limit: 30 })
    if (!due?.items?.length || due.sentToday >= DAILY_MAX) return
    const item = due.items[0]
    // A person pressing Send now is intentional: it can go while the regular
    // schedule is off and without waiting for its gap, but in the hours only.
    if (!item.onDemand && (!due.on || Date.now() < nextAt)) return
    group = [item]
    const jid = jidOf(item.phone)
    if (!jid) { await record(item, 'skipped', { reason: `not a mobile number: ${item.phone}` }); return }
    // The customer's other bills due now go with it, in the same picture (the
    // owner, 4 Dec 2026). Only ones that may go now: asked for, or the regular
    // sending is on. A quotation goes on its own.
    if (item.kind !== 'Quotation') {
      group = due.items.filter((o) => o.kind !== 'Quotation' && jidOf(o.phone) === jid && (o.onDemand || due.on))
        .slice(0, Math.max(1, DAILY_MAX - due.sentToday))
    }
    try {
      const [check] = await sock.onWhatsApp(jid)
      if (check && check.exists === false) {
        for (const it of group) await record(it, 'skipped', { to: jid, reason: 'not on WhatsApp' })
        return
      }
    } catch { /* the check failed: send anyway */ }

    // A new customer's first bill of one or two items is not sent (the owner,
    // 4 Dec 2026; docs/bill-crop.md), asked for by hand or not. Only a one-page
    // photo can be that small: the bill reader counts its items.
    const kept = []
    for (const it of group) {
      if (it.firstBill && it.kind === 'Sale' && it.voucherId && it.photos.length === 1) {
        // Claude Code counts them (slip-check.mjs); the bill reader in Convex
        // (MeshAPI) only when Claude could not.
        const rows = await countItemsOf(it)
          .then((n) => n ?? db.action(anyApi.ai.itemRows, { voucherId: it.voucherId }).then((r) => r.rows))
          .catch((err) => { log(`[bills] the items of ${it.label} could not be counted, it goes:`, err?.message ?? err); return 0 })
        if (rows >= 1 && rows <= SMALL_FIRST) {
          await record(it, 'skipped', { reason: `new customer, ${rows} ${rows === 1 ? 'item' : 'items'}: not sent` })
          log(`[bills] ${it.label} not sent: ${item.name} is a new customer and the bill has ${rows} ${rows === 1 ? 'item' : 'items'}`)
          continue
        }
      }
      kept.push(it)
    }
    group = kept
    if (!group.length) return

    // Every page of every bill, in queue order: a photo is cut out, a typed
    // bill is drawn; a PDF goes as a document of its own.
    const pages = [], documents = [], sending = []
    for (const it of group) {
      const had = pages.length + documents.length
      for (const photo of it.photos) {
        const res = await fetch(photo.url)
        if (!res.ok) throw new Error(`a photo of ${it.label} could not be fetched (${res.status})`)
        const data = Buffer.from(await res.arrayBuffer())
        if (/pdf/i.test(photo.contentType ?? '')) documents.push({ document: data, mimetype: 'application/pdf', fileName: `${it.label}.pdf` })
        else pages.push({ data, crop: true })
      }
      if (pages.length + documents.length === had && it.bill) pages.push({ data: await billPicture(it.bill), crop: false })
      if (pages.length + documents.length === had) { await record(it, 'skipped', { reason: 'nothing to send' }); continue }
      sending.push(it)
    }
    if (!sending.length) return

    // One picture. Should making it fail, the pages go as they are rather than not at all.
    let picture = null
    if (pages.length) {
      try { picture = await stackPicture(await chromium(), pages) } catch (err) { log('[bills] the one picture could not be made, the pages go as they are:', err?.message ?? err) }
    }
    const media = [...(picture ? [{ image: picture.image }] : pages.map((p) => ({ image: p.data }))), ...documents]

    // A new number is greeted, when the counter ticked it and the chat is
    // really empty: never a customer already greeted or already written to.
    if (sending.some((it) => it.newChat)) {
      if (await chatKnown(jid)) log(`[bills] ${item.name} already has a chat, not greeted`)
      else {
        await greet(jid)
        await new Promise((resolve) => setTimeout(resolve, 2_000 + Math.random() * 2_000))
      }
    }

    // The picture, then the line saying what the bills are, once each, as
    // its own message: a note on the picture read as being about it alone.
    for (const m of media) {
      await sock.sendMessage(jid, m)
      await new Promise((resolve) => setTimeout(resolve, 2_000 + Math.random() * 2_000))
    }
    for (const note of new Set(sending.map(caption).filter(Boolean))) await sock.sendMessage(jid, { text: note })
    for (const it of sending) await record(it, 'sent', { to: jid })
    const labels = sending.map((it) => it.label).join(', ')
    state.lastSent = { at: new Date().toISOString(), label: labels, name: item.name }
    log(`[bills] sent ${labels} to ${item.name}: ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}${picture ? ' in one picture' : ''}${picture?.whole ? ` (${picture.whole} not cut: no writing found)` : ''}${documents.length ? `, ${documents.length} PDF` : ''}`)
    nextAt = Date.now() + GAP_MS[0] + Math.random() * (GAP_MS[1] - GAP_MS[0])
  } catch (err) {
    log(`[bills] ${group.map((it) => it.label).join(', ') || 'check'} failed:`, err?.message ?? err)
    for (const it of group) await record(it, 'failed', { reason: String(err?.message ?? err) }).catch(() => {})
    nextAt = Date.now() + 5 * 60_000
  } finally {
    busy = false
  }
}

/* ── linking with a pairing code ─────────────────────────────────────────── */
// Instead of the QR: WhatsApp, Linked devices, Link a device, "Link with phone
// number instead", and the 8-character code shown on /login (baileys.wiki,
// "Pairing code"). Only PAIR_NUMBER (Tony's) may be linked here.
async function requestPairing(raw) {
  let number = String(raw ?? '').replace(/\D/g, '')
  if (number.length === 10) number = `91${number}`
  if (number.length < 11 || number.length > 15) throw new Error(`Enter the number with its country code, e.g. ${PAIR_NUMBER}.`)
  if (PAIR_NUMBER && number !== PAIR_NUMBER) throw new Error(`Only +${PAIR_NUMBER} can be linked here.`)
  if (state.status === 'ready') throw new Error('Already linked.')
  // A code can only be asked while WhatsApp is offering a QR.
  for (let waited = 0; waited < 20_000 && state.status !== 'qr'; waited += 250) await sleep(250)
  if (state.status !== 'qr' || !linking) throw new Error('WhatsApp is not ready to link yet. Try again in a moment.')
  if (linking.authState?.creds?.registered) throw new Error('A link is already being made.')
  const code = await linking.requestPairingCode(number)
  state.pairing = { number, code, at: Date.now() }
  log(`[whatsapp] pairing code asked for ${number}`)
  return code
}
const pairingShown = () => state.pairing && Date.now() - state.pairing.at < 3 * 60_000 ? state.pairing : null
const codeText = (code) => String(code).replace(/^(.{4})(.{4})$/, '$1-$2')

/* ── the login page ──────────────────────────────────────────────────────── */
const page = (body, refresh = true) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>WhatsApp Bills</title>${refresh ? '<meta http-equiv="refresh" content="5">' : ''}
<style>body{margin:0;font:17px/1.4 system-ui,sans-serif;background:#fff;color:#111;display:flex;justify-content:center}
main{max-width:420px;padding:24px 16px;text-align:center}main:has(.both){max-width:760px}
.both{display:flex;flex-wrap:wrap;gap:24px 40px;justify-content:center}.both section{width:320px}h2{font-size:19px;margin:16px 0 4px}h1{font-size:22px;margin:0 0 8px}img{width:280px;max-width:100%;border:4px solid #111}
.ok{color:#137333;font-weight:700}.wait{background:#ffcc00;padding:6px 10px;display:inline-block}small{color:#555}
form{margin-top:28px}button{font:inherit;padding:10px 16px;border:2px solid #b3202a;color:#b3202a;background:#fff}
.bad{color:#b3202a;font-weight:700}.code{font:700 40px/1.2 ui-monospace,monospace;letter-spacing:.08em;border:4px solid #111;padding:12px 16px;display:inline-block}
input{font:inherit;padding:10px;border:2px solid #111;width:220px}button.go{border-color:#0b57d0;color:#fff;background:#0b57d0}</style></head><body><main>${body}</main></body></html>`

function loginPage(key) {
  const head = '<h1>WhatsApp Bills</h1>'
  const pairing = pairingShown()
  if (state.status !== 'ready' && pairing) {
    return page(`${head}<p>On the phone with +${pairing.number}: WhatsApp, Settings, Linked devices, Link a device, <b>Link with phone number instead</b>. Enter this code:</p><p class="code">${codeText(pairing.code)}</p><p><small>It works for about 3 minutes. <a href="/pair?key=${encodeURIComponent(key)}">Ask for a new one</a></small></p>`)
  }
  if (state.status === 'ready') {
    return page(`${head}<p class="ok">Linked to +${state.me ?? ''}</p>
<p><small>Since ${state.readyAt ?? ''}${state.lastSent ? `<br>Last bill sent: ${state.lastSent.label}, ${state.lastSent.name}, ${state.lastSent.at}` : ''}</small></p>
<form method="post" action="/logout?key=${encodeURIComponent(key)}"><button>Unlink this WhatsApp</button></form>`)
  }
  if (state.status === 'qr' && state.qr) {
    return page(`${head}<p>On the shop owner's phone: WhatsApp, Settings, Linked devices, Link a device. Scan this.</p><img alt="QR to link WhatsApp" src="${state.qr}"><p><a href="/pair?key=${encodeURIComponent(key)}">Link with phone number instead</a></p>`)
  }
  return page(`${head}<p class="wait">${state.status === 'logged_out' ? 'Unlinked. A new QR is coming.' : 'Connecting'}</p>`)
}

/* ── the public link page: both numbers at once ───────────────────────────── */
// /link, no key (the owner asked for it public): Tony's QR from here and the
// Shop number's from whatsapp-reminders, side by side, each with a pairing
// code for its own number only. Only the two shop phones can link: any other
// number is logged out at once. Unlinking stays on the keyed /login pages.
const SHOP_LINK = (process.env.SHOP_LINK_URL || 'https://whatsapp-reminders-production-bdaf.up.railway.app').replace(/\/$/, '')
const htmlText = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
async function shopLink() {
  try {
    const res = await fetch(`${SHOP_LINK}/qr.json`, { signal: AbortSignal.timeout(5_000) })
    return res.ok ? await res.json() : null
  } catch { return null }
}
function linkPart(title, which, link) {
  const head = `<h2>${title}</h2><p><small>+${htmlText(link?.number ?? '')}</small></p>`
  if (!link) return `${head}<p class="wait">Not answering</p>`
  if (link.status === 'ready') return `${head}<p class="ok">Linked to +${htmlText(link.me ?? '')}</p>`
  if (link.pairing) return `${head}<p>On that phone: WhatsApp, Settings, Linked devices, Link a device, <b>Link with phone number instead</b>. Enter:</p><p class="code">${htmlText(link.pairing.code)}</p><p><small>Works for about 3 minutes.</small></p>`
  const code = `<form method="post" action="/link/code?n=${which}"><button class="go">Link with a code instead</button></form>`
  if (link.qr) return `${head}<p>On that phone: WhatsApp, Settings, Linked devices, Link a device. Scan this.</p><img alt="QR to link ${title}" src="${link.qr}">${code}`
  return `${head}<p class="wait">${link.status === 'logged_out' ? 'Unlinked. A new QR is coming.' : 'Connecting'}</p>`
}
async function linkPage(error) {
  const pairing = state.status !== 'ready' ? pairingShown() : null
  const tony = { status: state.status, number: PAIR_NUMBER, me: state.status === 'ready' ? state.me : null, qr: state.status === 'qr' ? state.qr : null, pairing: pairing ? { code: codeText(pairing.code) } : null }
  return page(`<h1>Link WhatsApp</h1>${error ? `<p class="bad">${htmlText(error)}</p>` : ''}<div class="both"><section>${linkPart('Tony: bills', 'tony', tony)}</section><section>${linkPart('Shop: shares and reminders', 'shop', await shopLink())}</section></div>`)
}

/* ── a picture to a typed number, from Bill Photos ──────────────────────── */
/*
 * Bill Photos (gallery-web) sends a bill's joined picture to a number typed on
 * the phone, from this number, the way a bill goes from here (owner's ask,
 * 4 Dec 2026): a new chat is greeted first, the picture, then the same line
 * the panel's bills carry (caption). Not at night, the owner's rule.
 *
 * Who may: a phone given the shop PIN. Its pass (the device token) is sent as
 * the Bearer and checked with the shop's database (devices:me) before anything
 * goes; a pass that checks out is trusted for ten minutes.
 */
// Bill Shoot sends to a typed number through here too (owner's ask, 4 Dec 2026).
const GALLERY_ORIGINS = new Set(['https://shivhardware-gallery.vercel.app', 'http://localhost:5190', 'https://shivhardware-billshoot.vercel.app', 'http://localhost:5182'])
const passed = new Map() // token -> checked until
async function deviceTrusted(token) {
  if (!token || token.length > 4000) return false
  if ((passed.get(token) ?? 0) > Date.now()) return true
  if (!process.env.CONVEX_URL) return false
  const { ConvexHttpClient } = await import('convex/browser')
  const { anyApi: api } = await import('convex/server')
  const client = new ConvexHttpClient(process.env.CONVEX_URL)
  client.setAuth(token)
  const me = await client.query(api.devices.me, {}).catch(() => null)
  if (!me?.trusted) return false
  passed.set(token, Date.now() + 10 * 60_000)
  return true
}

/**
 * The 6-digit code from Google Authenticator that lets a phone see Bill Photos
 * of any date, not only the last three days (owner's ask, 4 Dec 2026). The
 * secret is the Railway variable GALLERY_TOTP_SECRET (base32), added to the
 * owner's Google Authenticator once; it never goes to a phone. Standard TOTP:
 * SHA-1, 30 seconds, 6 digits, the step before and after allowed for a slow
 * clock. Five wrong codes in ten minutes stop it for the rest of those ten.
 */
const crypto = await import('node:crypto')
function base32(text) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = '', out = []
  for (const ch of String(text).toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += abc.indexOf(ch).toString(2).padStart(5, '0')
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(out)
}
function totpAt(key, step) {
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(step))
  const h = crypto.createHmac('sha1', key).update(msg).digest()
  const o = h[h.length - 1] & 15
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}
const wrongCodes = []
function codeRight(code) {
  const secret = process.env.GALLERY_TOTP_SECRET
  if (!secret) throw new Error('The code is not set up on the server yet.')
  const now = Date.now()
  while (wrongCodes.length && wrongCodes[0] < now - 10 * 60_000) wrongCodes.shift()
  if (wrongCodes.length >= 5) throw new Error('Too many wrong codes. Try again in 10 minutes.')
  const typed = String(code ?? '').replace(/\D/g, '')
  const key = base32(secret)
  const step = Math.floor(now / 30_000)
  const ok = typed.length === 6 && [-1, 0, 1].some((d) => crypto.timingSafeEqual(Buffer.from(totpAt(key, step + d)), Buffer.from(typed)))
  if (!ok) wrongCodes.push(now)
  return ok
}

async function sendPicture({ mobile, data, kind, name, date, amount, greet: tick }) {
  if (!sock || state.status !== 'ready') throw new Error("Tony's WhatsApp is not linked right now.")
  if (!inHours()) throw new Error(`Nothing goes to a customer at night: try after ${HOURS[0]} am.`)
  const jid = jidOf(mobile)
  if (!jid) throw new Error('Type a 10-digit mobile number.')
  const image = Buffer.from(String(data ?? ''), 'base64')
  if (!image.length) throw new Error('Nothing to send.')
  const [check] = await sock.onWhatsApp(jid).catch(() => [])
  if (check && check.exists === false) throw new Error(`${mobile} is not on WhatsApp.`)
  // The phone's tick decides; with none, a chat never written to is greeted.
  if (tick === true || (tick !== false && !(await chatKnown(jid)))) {
    await greet(jid)
    await new Promise((resolve) => setTimeout(resolve, 2_000 + Math.random() * 2_000))
  }
  await sock.sendMessage(jid, { image })
  remember(jid)
  const note = kind === 'none' ? '' : caption({ kind, name, date: date ?? Date.now(), amount, shared: !name })
  if (note) {
    await new Promise((resolve) => setTimeout(resolve, 2_000 + Math.random() * 2_000))
    await sock.sendMessage(jid, { text: note })
  }
  log(`[gallery] sent ${kind || 'a bill'} picture (${image.length} bytes)${name ? ` of ${name}` : ''} to ${jid}`)
  return { jid }
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/send-picture') {
    const origin = req.headers.origin
    const cors = GALLERY_ORIGINS.has(origin) ? { 'access-control-allow-origin': origin, vary: 'origin' } : {}
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { ...cors, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '600' })
      res.end()
      return
    }
    const answer = (code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors }); res.end(JSON.stringify(body)) }
    if (req.method !== 'POST') return answer(405, { ok: false, error: 'POST only' })
    try {
      const token = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
      if (!(await deviceTrusted(token))) return answer(401, { ok: false, error: 'This phone is not trusted. Enter the shop PIN.' })
      const text = await new Promise((resolve, reject) => {
        let t = ''
        req.on('data', (c) => { t += c; if (t.length > 12_000_000) { reject(new Error('The picture is too big.')); req.destroy() } })
        req.on('end', () => resolve(t))
        req.on('error', reject)
      })
      const body = JSON.parse(text)
      // The authenticator code for other dates: right or not.
      if (url.searchParams.get('unlock') === '1') {
        const ok = codeRight(body.code)
        log(`[gallery] other-dates code ${ok ? 'right' : 'wrong'}`)
        return answer(200, { ok: true, right: ok })
      }
      // Asked before sending: would this number get the greeting first?
      if (url.searchParams.get('check') === '1') {
        const jid = jidOf(body.mobile)
        if (!jid) return answer(200, { ok: true, valid: false })
        return answer(200, { ok: true, valid: true, greet: !(await chatKnown(jid)), linked: !!sock && state.status === 'ready' })
      }
      return answer(200, { ok: true, ...(await sendPicture(body)) })
    } catch (err) {
      log('[gallery] send failed:', err?.message ?? err)
      return answer(400, { ok: false, error: String(err?.message ?? err) })
    }
  }
  const keyOk = LOGIN_KEY && url.searchParams.get('key') === LOGIN_KEY
  if (url.pathname === '/health') {
    // Read by the panel's WhatsApp page: whether the link is up, and to which number.
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' })
    res.end(JSON.stringify({ ok: true, status: state.status, me: state.status === 'ready' ? state.me : null, since: state.readyAt, hours: HOURS, dailyMax: DAILY_MAX, restMin: REST_MS / 60_000 }))
    return
  }
  if (url.pathname === '/link' && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    res.end(await linkPage(url.searchParams.get('error')))
    return
  }
  if (url.pathname === '/link/code' && req.method === 'POST') {
    let error = ''
    try {
      if (url.searchParams.get('n') === 'shop') {
        const r = await fetch(`${SHOP_LINK}/pair-code`, { method: 'POST', signal: AbortSignal.timeout(30_000) })
        const body = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(body.error || `the Shop service answered ${r.status}`)
      } else {
        await requestPairing(PAIR_NUMBER)
      }
    } catch (err) { error = String(err?.message ?? err) }
    res.writeHead(303, { location: `/link${error ? `?error=${encodeURIComponent(error)}` : ''}` })
    res.end()
    return
  }
  if (!keyOk) { res.writeHead(404); res.end(); return }
  if (url.pathname === '/login' && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    res.end(loginPage(url.searchParams.get('key')))
    return
  }
  if (url.pathname === '/pair') {
    const form = (error = '') => page(`<h1>WhatsApp Bills</h1><p>Link with a code instead of the QR. The phone number to link:</p>${error ? `<p class="bad">${error}</p>` : ''}<form method="post" action="/pair?key=${encodeURIComponent(LOGIN_KEY)}"><p><input name="number" inputmode="numeric" value="${PAIR_NUMBER}"></p><p><button class="go">Get the code</button></p></form><p><small><a href="/login?key=${encodeURIComponent(LOGIN_KEY)}">Back to the QR</a></small></p>`, false)
    if (req.method === 'POST') {
      try {
        const body = await new Promise((resolve, reject) => { let t = ''; req.on('data', (c) => { t += c; if (t.length > 2000) req.destroy() }); req.on('end', () => resolve(t)); req.on('error', reject) })
        await requestPairing(new URLSearchParams(body).get('number'))
        res.writeHead(303, { location: `/login?key=${encodeURIComponent(LOGIN_KEY)}` })
        res.end()
      } catch (err) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
        res.end(form(String(err?.message ?? err)))
      }
      return
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    res.end(form())
    return
  }
  if (url.pathname === '/logout' && req.method === 'POST') {
    void relogin()
    res.writeHead(303, { location: `/login?key=${encodeURIComponent(LOGIN_KEY)}` })
    res.end()
    return
  }
  res.writeHead(404)
  res.end()
}).listen(PORT, () => log(`WhatsApp Bills on :${PORT}; ${HOURS.join('-')}h, at most ${DAILY_MAX} a day, after ${REST_MS / 60_000} min`))

if (!LOGIN_KEY) log('LOGIN_KEY is not set: the login page answers nobody')
void startWhatsApp().catch((err) => { setStatus('error'); state.lastError = { message: String(err?.message ?? err) }; log('[whatsapp] could not start', err) })
setInterval(() => { void sendDue() }, 30_000)

// The Shop number (whatsapp-reminders) watched from here: the owner hears
// when it has been unlinked for 10 minutes (link-watch.mjs, ALERT_TO).
const linkWatch = createLinkWatch({
  send: (jid, text) => sock.sendMessage(jid, { text }),
  canSend: () => !!sock && state.status === 'ready',
  log,
})
linkWatch.start()
setInterval(() => { void sendIntro() }, 30_000)
void listenForIntros()

// Watchdog: a link that is neither up nor waiting for a scan for ten minutes
// is redialled with the saved link, never thrown away.
setInterval(() => {
  if (['ready', 'qr', 'logged_out'].includes(state.status)) return
  if (Date.now() - since > 10 * 60_000) {
    log(`[whatsapp] watchdog: "${state.status}" for ten minutes, redialling with the saved link`)
    since = Date.now()
    redial()
  }
}, 60_000)

// Nothing WhatsApp throws stops the service.
process.on('unhandledRejection', (err) => log('[process] unhandled', err?.message ?? err))
process.on('uncaughtException', (err) => log('[process] uncaught', err?.message ?? err))

// An update or a restart: no new bill is started, one being sent is finished
// and recorded (railway.json gives it a minute), so it neither goes half nor
// goes again; then the connection is closed, never logged out, so the saved
// link is there when the service comes back.
process.on('SIGTERM', async () => {
  stopping = true
  log(`[process] stopping${busy ? ' once the bill being sent is recorded' : ''}; the WhatsApp link stays saved`)
  for (let waited = 0; busy && waited < 50_000; waited += 500) await new Promise((resolve) => setTimeout(resolve, 500))
  try { sock?.end?.(undefined) } catch { /* gone */ }
  setTimeout(() => process.exit(0), 1500)
})
