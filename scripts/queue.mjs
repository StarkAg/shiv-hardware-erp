#!/usr/bin/env node
/**
 * The voucher queue ("From the phone") from the command line: see the waiting
 * photos, file them on a new bill, put them on bills already in the books, or
 * throw them away.
 *
 * Like books.mjs it uses this PC's Convex login and calls the shop's own
 * functions as a trusted device (BOOKS_DEVICE=<id>, else the most recently
 * used Windows panel). Anything that changes the books is a dry run until
 * --yes is added, and is refused when it looks like it is already there.
 *
 *   npm run queue -- list                        waiting slips, oldest first
 *   npm run queue -- add a.jpg b.jpg --yes       photos on this PC (sent in chat, saved from WhatsApp) in as one slip
 *   npm run queue -- show 575 576                saves the photos, prints the files
 *   npm run queue -- find "shyam laminates"      matching accounts and their last bills
 *   npm run queue -- who "Name, Place" --phone 9876543210   existing accounts it could be
 *   npm run queue -- guess "JS 78x36" --amount 1844   whose bill: past suppliers of a like item, at that rate
 *   npm run queue -- amount 10480               bills and vouchers of this amount
 *   npm run queue -- post quotation 573 --party "Name, Place" --date 2026-11-06 --amount 20266
 *   npm run queue -- post sale 592 593 --party "Name, Place" --date 2026-11-18 --amount 57069 --round 1 --paid 30000 --mode cash
 *   npm run queue -- post receipt 593 --party "Name, Place" --date 2026-11-19 --amount 26500 --off 570 --mode upi
 *   npm run queue -- attach 575 --to 24,90,178   photo onto posted bills
 *   npm run queue -- discard 584 586 [--note why]   to the trash for 30 days
 *   npm run queue -- trash                       what was discarded, last 30 days
 *   npm run queue -- restore 584                 back on the queue from the trash
 *   npm run queue -- ask 1244 --q "1,320 or 1,380?" --why "written over" --choices "1,320|1,380" --party "Name" --amount "1,320"
 *                                                a question on the Scan app's Review screen
 *   npm run queue -- asks                        open questions and the owner's answers
 *   npm run queue -- unask 1244                  take a question back
 *   npm run queue -- doubt 1388 1391 --bucket "Sanjay 19,875 B/F" --note "…"
 *                                                set aside in a Doubt bucket on the Review screen
 *   npm run queue -- undoubt 1388                out of doubt, back among the questions
 *
 * Kinds: sale, purchase, receipt, payment, advance, return, quotation.
 * --amount is the goods before --off (discount) and --round (round-up); on a
 * receipt or payment it is the money, and --off is added to what is cleared.
 * Also: --ref, --phone, --note, --new (open a new account), --similar (post
 * although a like entry exists), --for BILL-n (these photos are a newer shot of
 * that bill: it takes them in place of its own, so WhatsApp sends it complete),
 * --keep (leave the photos in the queue).
 * A sale with no prices yet: --pending --lines "item|qty|unit;item|qty|unit"
 * (--amount is then the fare). It waits as a bill with no amount.
 */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CLI = join(ROOT, 'node_modules', 'convex', 'bin', 'main.js')
const run = promisify(execFile)
const KINDS = ['sale', 'purchase', 'receipt', 'payment', 'advance', 'return', 'quotation']
const MONEY = ['receipt', 'payment', 'advance']

async function convex(args) {
  try {
    const { stdout } = await run(process.execPath, [CLI, ...args], { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 })
    return stdout
  } catch (err) {
    const said = String(err.stderr || err.message).split('\n').filter((l) => /Error|error/.test(l)).join('\n')
    throw new Error(said || String(err.message))
  }
}
let device = process.env.BOOKS_DEVICE
async function call(fn, args = {}) {
  if (!device) {
    const rows = (await convex(['data', 'trustedDevices', '--limit', '500', '--format', 'jsonl']))
      .split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)).sort((a, b) => (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0))
    device = (rows.find((d) => /Windows · Panel/.test(d.name ?? '')) ?? rows[0])?._id
    if (!device) throw new Error('No trusted device to act as.')
  }
  const out = await convex(['run', fn, JSON.stringify(args), '--identity', JSON.stringify({ subject: device })])
  return out.trim() ? JSON.parse(out) : null
}

/** An internal function (deploy key only): run as the deployment, with no device identity, which Convex refuses for these. */
async function callInternal(fn, args = {}) {
  const out = await convex(['run', fn, JSON.stringify(args)])
  return out.trim() ? JSON.parse(out) : null
}

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`
const round2 = (n) => Math.round(n * 100) / 100
const fold = (s) => String(s ?? '').toLowerCase().replace(/^\s*m\s*\/?\s*s\.?\s+/, '').replace(/\b(jee|ji)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
const uidOf = (seed) => createHash('sha256').update(seed).digest('hex').slice(0, 16)
const bookDate = (ms) => new Date(ms).toISOString().slice(0, 10)
const taken = (ms) => new Date(ms + 330 * 60_000).toISOString().slice(0, 16).replace('T', ' ')
const billLine = (b) => `${b.kind ?? 'sale'} ${b.number} ${b.date} ${b.customerName} ${inr(b.total)}${b.ref ? ' ref ' + b.ref : ''}`

function parse(argv) {
  const opt = {}, words = []
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { words.push(argv[i]); continue }
    const key = argv[i].slice(2)
    if (['yes', 'new', 'similar', 'keep', 'pending'].includes(key)) { opt[key] = true; continue }
    if (!['lines', 'party','date', 'amount', 'off', 'round', 'paid', 'mode', 'ref', 'phone', 'note', 'to', 'q', 'why', 'choices', 'bucket', 'for'].includes(key)) throw new Error(`Unknown option --${key}`)
    if (argv[i + 1] === undefined) throw new Error(`--${key} needs a value`)
    opt[key] = argv[++i]
  }
  return { opt, words }
}
function num(value, label, fallback) {
  if (value === undefined && fallback !== undefined) return fallback
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) throw new Error(`${label} must be a number, zero or more`)
  return round2(n)
}

/** The waiting photos with these numbers, every one of them, or nothing happens. */
function pick(queue, numbers) {
  if (!numbers.length) throw new Error('Give the photo numbers.')
  return [...new Set(numbers.map(Number))].map((n) => {
    const hit = queue.filter((p) => p.queueNo === n)
    if (hit.length !== 1) throw new Error(`Photo ${n} is not waiting in the queue.`)
    return hit[0]
  })
}
const onBills = (bills, photos) => bills.filter((b) => (b.attachments ?? []).some((a) => photos.some((p) => p.storageId === a.storageId)))

async function list() {
  const queue = (await call('voucherInbox:list')).sort((a, b) => a.queueNo - b.queueNo)
  const groups = new Map()
  for (const p of queue) groups.set(p.groupId, [...(groups.get(p.groupId) ?? []), p])
  for (const ps of groups.values()) console.log(ps.map((p) => p.queueNo).join('+').padEnd(24), taken(ps[0].at), ps[0].read?.status ?? 'unread')
  console.log(`${queue.length} photos, ${groups.size} slips`)
}

async function show(numbers) {
  const photos = pick(await call('voucherInbox:list'), numbers)
  const dir = join(tmpdir(), 'shiv-queue')
  mkdirSync(dir, { recursive: true })
  for (const p of photos) {
    const res = await fetch(p.url)
    if (!res.ok) throw new Error(`Photo ${p.queueNo} could not be fetched (${res.status}).`)
    const type = res.headers.get('content-type') ?? ''
    const file = join(dir, `${p.queueNo}.${/png/.test(type) ? 'png' : /webp/.test(type) ? 'webp' : 'jpg'}`)
    writeFileSync(file, Buffer.from(await res.arrayBuffer()))
    console.log(file)
  }
}

async function find(text) {
  const [masters, snap] = await Promise.all([call('masters:all'), call('bills:get')])
  const words = fold(text).split(' ').filter(Boolean)
  const hits = masters.ledgers.filter((l) => words.every((w) => fold(l.name).includes(w) || String(l.phone ?? '').includes(w)))
  if (!words.length || !hits.length) return console.log('No account matches.')
  for (const l of hits) {
    console.log(`\n${l.name}  [${l.groupName}]  ${l.phone ?? ''}`)
    snap.bills.filter((b) => b.ledgerId === l._id || fold(b.customerName) === fold(l.name))
      .sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8).forEach((b) => console.log('   ' + billLine(b)))
  }
}

/**
 * Whose bill is this? Past purchases and deliveries with an item like it,
 * counted per supplier, the nearest rate first when --amount gives the rate.
 */
async function guess(text, opt) {
  const squash = (s) => String(s ?? '').toLowerCase().replace(/(\d)\s*x\s*(\d)/g, '$1x$2').replace(/[^a-z0-9.]+/g, ' ').trim()
  const words = squash(text).split(' ').filter(Boolean)
  if (!words.length) throw new Error('Give words from the item.')
  const rate = opt.amount === undefined ? null : num(opt.amount, 'amount')
  const found = new Map()
  for (const b of (await call('bills:get')).bills) {
    if (!['purchase', 'grn'].includes(b.kind) || b.deleted) continue
    for (const i of b.items ?? []) {
      const have = ` ${squash(i.description)} `
      if (!words.every((w) => have.includes(` ${w} `) || (w.length > 3 && have.includes(w)))) continue
      const each = Number(i.qty) > 0 && Number(i.amount) > 0 ? round2(i.amount / i.qty) : null
      const row = found.get(b.customerName) ?? { n: 0, gap: Infinity, seen: [] }
      row.n += 1
      if (rate && each) row.gap = Math.min(row.gap, Math.abs(each - rate) / rate)
      row.seen.push(`${b.date} bill ${b.number}: ${i.description}${each ? ` at ${inr(each)}` : ''}`)
      found.set(b.customerName, row)
    }
  }
  if (!found.size) return console.log('No purchase has an item like this.')
  for (const [who, row] of [...found].sort((a, b) => a[1].gap - b[1].gap || b[1].n - a[1].n).slice(0, 6)) {
    console.log(`${who}: ${row.n} time${row.n === 1 ? '' : 's'}${rate && row.gap < Infinity ? `, nearest rate ${Math.round(row.gap * 100)}% off` : ''}`)
    row.seen.sort().slice(-3).forEach((s) => console.log('   ' + s))
  }
}

const skeleton = (s) => s.replace(/h/g, '').replace(/[aeiouy ]/g, '').replace(/(.)\1+/g, '$1')
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}

/** Accounts this slip's name could be: by phone, by how it sounds, by place. Nearest first. */
function alike(ledgers, bills, name, phone) {
  const [who, ...rest] = String(name).split(',')
  const want = fold(who), place = fold(rest.join(' ')), first = want.split(' ')[0]
  const out = []
  for (const l of ledgers) {
    const [lw, ...lr] = l.name.split(',')
    const have = fold(lw), at = fold(lr.join(' ')), head = have.split(' ')[0]
    const own = bills.filter((b) => b.ledgerId === l._id)
    const phones = [l.phone, l.phone2, ...own.flatMap((b) => [b.customerPhone, b.customerPhone2])].filter(Boolean).map(String)
    const why = []
    let score = 0
    if (phone && phones.some((p) => p === phone)) { score += 10; why.push('same phone') }
    else if (phone && phones.some((p) => distance(p, phone) <= 2)) { score += 6; why.push('phone nearly the same') }
    if (have === want) { score += 5; why.push('same name') }
    else if (distance(have, want) <= Math.max(1, Math.floor(want.length / 5)) || (skeleton(want).length > 2 && skeleton(have) === skeleton(want))) { score += 4; why.push('name nearly the same') }
    else if (head && first && head.length > 2 && (head === first || skeleton(head) === skeleton(first))) { score += 2; why.push('first name') }
    if (place && at && (at.includes(place) || place.includes(at) || distance(at, place) <= 2)) { score += 2; why.push('same place') }
    if (score >= 4) out.push({ l, score, why, own })
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 6)
}

async function who(text, opt) {
  const [masters, snap] = await Promise.all([call('masters:all'), call('bills:get')])
  const hits = alike(masters.ledgers, snap.bills, text, opt.phone)
  if (!hits.length) return console.log('new: nobody like this in the books.')
  for (const { l, why, own } of hits) {
    console.log(`${l.name}  [${l.groupName}]  ${l.phone ?? 'no phone'}  (${why.join(', ')})`)
    const money = own.filter((b) => b.kind === 'receipt' || Number(b.paidAmount) > 0)
    const cash = money.filter((b) => b.paymentMode === 'cash').length
    if (own.length) console.log(`   ${own.length} bills, last ${own.map((b) => b.date).sort().at(-1)}${money.length ? `, pays cash ${cash} of ${money.length} times` : ''}`)
    own.sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 3).forEach((b) => console.log('   ' + billLine(b)))
  }
}

async function amount(value) {
  const want = num(value, 'amount')
  const day = await call('reports:dayBook', { from: Date.UTC(2025, 3, 1), to: Date.now() + 86_400_000 })
  const snap = await call('bills:get')
  snap.bills.filter((b) => round2(Number(b.total)) === want).forEach((b) => console.log('bill    ', billLine(b)))
  day.filter((r) => round2(Number(r.amount)) === want).forEach((r) => console.log('voucher ', bookDate(r.date), r.vchType, r.partyName ?? r.party ?? '', inr(r.amount)))
}

async function post(kind, numbers, opt) {
  if (!KINDS.includes(kind)) throw new Error(`Kind must be one of: ${KINDS.join(', ')}`)
  const party = String(opt.party ?? '').trim()
  if (!party) throw new Error('--party is needed')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opt.date ?? '') || Number.isNaN(Date.parse(opt.date))) throw new Error('--date YYYY-MM-DD is needed')
  if (opt.date > new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)) throw new Error('That date is in the future.')
  if (opt.pending) return postPending(kind, party, numbers, opt)
  const gross = num(opt.amount, 'amount')
  const off = num(opt.off, 'off', 0)
  const up = num(opt.round, 'round', 0)
  const isMoney = MONEY.includes(kind)
  if (!gross) throw new Error('--amount must be more than zero')
  if (isMoney && up) throw new Error('--round is for goods bills')
  if (kind === 'advance' && off) throw new Error('An advance takes no discount.')
  const total = isMoney ? round2(gross + off) : round2(gross - off + up)
  if (!(total > 0)) throw new Error('The total must be more than zero')
  const wb = /^w\s*\/?\s*b$/i.test(party.replace(/^m\s*\/?\s*s\.?\s+/i, ''))
  const paid = isMoney || ['quotation', 'return'].includes(kind) ? 0 : wb && kind === 'sale' ? total : num(opt.paid, 'paid', 0)
  if (paid > total) throw new Error('--paid is more than the total')
  if ((isMoney || paid) && !['cash', 'upi'].includes(opt.mode)) throw new Error('--mode cash or upi is needed when money moved')

  const [queue, snap, masters] = await Promise.all([call('voucherInbox:list'), call('bills:get'), call('masters:all')])
  const photos = pick(queue, numbers)
  const side = ['purchase', 'payment'].includes(kind) ? 'Sundry Creditors' : 'Sundry Debtors'
  const account = masters.ledgers.find((l) => fold(l.name) === fold(party))
  if (account && !['return', 'advance'].includes(kind) && account.groupName !== side) throw new Error(`${account.name} is under ${account.groupName}, not ${side}.`)
  if (!account && !opt.new) throw new Error(`No account is named "${party}". Check the spelling with find, or add --new to open it.`)
  const filed = onBills(snap.bills, photos)
  const similar = snap.bills.filter((b) => !b.deleted && round2(Number(b.total)) === total && (b.kind ?? 'sale') === kind &&
    (b.date === opt.date || (account && b.ledgerId === account._id)))
  if ((filed.length || similar.length) && !opt.similar) {
    throw new Error('Looks like it is already there:\n  ' + [...filed, ...similar].map(billLine).join('\n  ') + '\nAdd --similar if it is a different one.')
  }

  // One slip can hold several receipts, so the entry itself is part of its id;
  // the same command run twice still makes the same id, and is refused.
  const seed = [kind, opt.date, total, opt.mode ?? '', photos.map((p) => p.storageId).sort().join(',')].join(':')
  const id = `queue-${uidOf(seed)}`
  const attachments = photos.map((p) => ({ kind: isMoney ? 'receipt' : 'bill', storageId: p.storageId }))
  const items = isMoney ? [] : [
    { id: uidOf(seed + ':bill').slice(0, 8), description: 'Bill', qty: 1, amountOnly: true, amount: gross },
    ...(off ? [{ id: 'auto-discount', description: 'Discount', qty: 0, unit: '', amountOnly: true, auto: 'discount', amount: -off }] : []),
    ...(up ? [{ id: 'auto-round', description: 'Roundup', qty: 0, unit: '', auto: 'round', isRoundup: true, amount: up }] : []),
  ]
  const bill = {
    id, number: '', ...(kind === 'sale' ? {} : { kind }), date: opt.date,
    customerName: party.replace(/^m\s*\/?\s*s\.?\s+/i, ''), customerPhone: opt.phone ?? account?.phone ?? '',
    ref: opt.ref ?? '', items, total, paid: paid > 0 && paid >= total, paymentMode: opt.mode ?? 'upi', upiRef: '', notes: opt.note ?? '',
    ...(paid ? { paidAmount: paid, paidDate: opt.date } : {}),
    ...(isMoney ? { moneyAmount: gross, ...(off ? { discount: off } : {}) } : { ...(off ? { offValue: off } : {}), ...(up ? { round: 'manual', roundValue: up } : {}) }),
    ...(account ? { ledgerId: account._id } : {}), attachments, updatedAt: Date.now(),
  }
  console.log(`${opt.yes ? 'Posting' : 'Would post'}: ${kind} ${opt.date}  ${account ? account.name : `NEW ACCOUNT ${party}`}  ${inr(total)}` +
    `${off ? ` (discount ${inr(off)})` : ''}${up ? ` (round-up ${inr(up)})` : ''}${paid ? `, paid ${inr(paid)} ${opt.mode}` : ''}${isMoney ? `, money ${inr(gross)} ${opt.mode}` : ''}, photos ${photos.map((p) => p.queueNo).join('+')}`)
  // A later shot of a bill already in the books (a payment slip with the same
  // pages, now complete): that bill takes these photos in place of its own, so
  // WhatsApp sends the finished bill (owner, 11 Dec 2026).
  const forBill = opt.for ? snap.bills.find((b) => String(b.number) === String(opt.for).replace(/^BILL-/, '')) : null
  if (opt.for && !forBill) throw new Error(`There is no bill ${opt.for}.`)
  if (forBill && fold(forBill.customerName) !== fold(bill.customerName)) throw new Error(`${opt.for} is ${forBill.customerName}, not ${bill.customerName}.`)
  if (forBill) console.log(`  and BILL-${forBill.number} (${billLine(forBill)}) takes these ${photos.length} photos in place of its ${forBill.attachments?.length ?? 0}`)
  if (!opt.yes) return console.log('Dry run. Add --yes to do it.')

  let saved
  if (kind === 'quotation') {
    const n = (v) => Number(String(v ?? '').replace(/^Q-/i, '')) || 0
    bill.number = `Q-${snap.bills.reduce((m, b) => Math.max(m, b.kind === 'quotation' ? n(b.number) : 0, n(b.fromQuote)), 0) + 1}`
    bill.ledgerId = String(await call('billLedger:ensureParty', { name: bill.customerName, ...(opt.phone ? { phone: opt.phone } : {}) }))
    await call('bills:save', { bills: [bill], billSeq: snap.billSeq })
  } else {
    await call('billLedger:postBill', { bill, attachments, keepAsBill: true, expectedRev: null, ...(account ? { partyLedgerId: account._id } : {}) })
  }
  saved = (await call('bills:get')).bills.find((b) => b.id === id)
  if (!saved || round2(Number(saved.total)) !== total || (kind !== 'quotation' && !saved.voucherId)) {
    throw new Error('The entry did not read back as posted. The photos are left in the queue; look at the books before trying again.')
  }
  if (!opt.keep) await call('voucherInbox:claimAll', { ids: photos.map((p) => p._id) })
  console.log(`Saved ${billLine(saved)}, ${saved.attachments?.length ?? 0} photos. ${opt.keep ? 'Photos kept in the queue.' : 'Photos off the queue.'}`)
  if (forBill) {
    await callInternal('cliBooks:takePhotos', { bill: String(forBill.number), from: String(saved.number), replace: true, confirm: true })
    console.log(`BILL-${forBill.number} now has the newer photos.`)
  }
}

/** A sale whose prices are not written yet: filed as pending, no balance moves. */
async function postPending(kind, party, numbers, opt) {
  // An unpriced purchase is filed by the books as Goods Received.
  if (!['sale', 'purchase'].includes(kind)) throw new Error('--pending is for a sale or a purchase.')
  const side = kind === 'purchase' ? 'Sundry Creditors' : 'Sundry Debtors'
  if (opt.off || opt.round || opt.paid) throw new Error('A pending sale takes no discount, round-up or payment yet.')
  const lines = String(opt.lines ?? '').split(';').map((s) => s.split('|').map((x) => x.trim())).filter(([d]) => d)
  if (!lines.length) throw new Error('--lines "item|qty|unit;item|qty|unit" is needed')
  const fare = num(opt.amount, 'amount', 0)
  const [queue, snap, masters] = await Promise.all([call('voucherInbox:list'), call('bills:get'), call('masters:all')])
  const photos = pick(queue, numbers)
  const account = masters.ledgers.find((l) => fold(l.name) === fold(party))
  if (account && account.groupName !== side) throw new Error(`${account.name} is under ${account.groupName}, not ${side}.`)
  if (!account && !opt.new) throw new Error(`No account is named "${party}". Check the spelling with find, or add --new to open it.`)
  const same = snap.bills.filter((b) => !b.deleted && account && b.ledgerId === account._id && b.date === opt.date)
  const there = [...onBills(snap.bills, photos), ...same]
  if (there.length && !opt.similar) throw new Error('Looks like it is already there:\n  ' + there.map(billLine).join('\n  ') + '\nAdd --similar if it is a different one.')
  const seed = ['pending', opt.date, photos.map((p) => p.storageId).sort().join(',')].join(':')
  const id = `queue-${uidOf(seed)}`
  const attachments = photos.map((p) => ({ kind: 'bill', storageId: p.storageId }))
  const items = [
    ...lines.map(([description, qty, unit], i) => ({ id: uidOf(`${seed}:${i}`).slice(0, 8), description, qty: num(qty, 'qty', 1), unit: unit || 'Pc', amount: 0 })),
    ...(fare ? [{ id: uidOf(seed + ':fare').slice(0, 8), description: 'Fare', qty: 1, amountOnly: true, amount: fare }] : []),
  ]
  console.log(`${opt.yes ? 'Posting' : 'Would post'}: ${kind === 'purchase' ? 'goods received' : 'pending sale'} ${opt.date}  ${account ? account.name : `NEW ACCOUNT ${party}`}, photos ${photos.map((p) => p.queueNo).join('+')}`)
  items.forEach((i) => console.log(`   ${i.qty} ${i.unit ?? ''} ${i.description} ${i.amount || ''}`))
  if (!opt.yes) return console.log('Dry run. Add --yes to do it.')
  const bill = { id, number: '', ...(kind === 'sale' ? {} : { kind }), date: opt.date, customerName: party.replace(/^m\s*\/?\s*s\.?\s+/i, ''), customerPhone: opt.phone ?? account?.phone ?? '',
    ref: opt.ref ?? '', items, total: fare, paid: false, paymentMode: 'cash', upiRef: '', notes: opt.note ?? '', ...(account ? { ledgerId: account._id } : {}), attachments, updatedAt: Date.now() }
  await call('billLedger:postBill', { bill, attachments, keepAsBill: true, expectedRev: null, ...(account ? { partyLedgerId: account._id } : {}) })
  const saved = (await call('bills:get')).bills.find((b) => b.id === id)
  if (!saved?.voucherId) throw new Error('The entry did not read back as posted. The photos are left in the queue.')
  if (!opt.keep) await call('voucherInbox:claimAll', { ids: photos.map((p) => p._id) })
  console.log(`Saved ${billLine(saved)} as pending, ${saved.attachments?.length ?? 0} photos.`)
}

async function attach(numbers, opt) {
  const [queue, snap] = await Promise.all([call('voucherInbox:list'), call('bills:get')])
  const photos = pick(queue, numbers)
  const wanted = String(opt.to ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  if (!wanted.length) throw new Error('--to <bill number>[,<bill number>] is needed')
  const targets = wanted.map((n) => {
    const hits = snap.bills.filter((b) => String(b.number) === n && b.voucherId)
    if (hits.length !== 1) throw new Error(`Bill ${n}: ${hits.length} posted bills have this number.`)
    return hits[0]
  })
  console.log(`${opt.yes ? 'Attaching' : 'Would attach'} ${photos.map((p) => p.queueNo).join('+')} to:`)
  targets.forEach((b) => console.log('  ' + billLine(b)))
  if (!opt.yes) return console.log('Dry run. Add --yes to do it.')
  for (const b of targets) {
    await call('bills:addImages', { billId: b.id, storageIds: photos.map((p) => p.storageId), kind: MONEY.includes(b.kind) ? 'receipt' : 'bill' })
  }
  const after = (await call('bills:get')).bills
  for (const t of targets) {
    const b = after.find((x) => x.id === t.id)
    const ok = photos.every((p) => (b?.attachments ?? []).some((a) => a.storageId === p.storageId))
    if (!ok || b.total !== t.total) throw new Error(`Bill ${t.number} did not read back right. Photos left in the queue.`)
  }
  if (!opt.keep) await call('voucherInbox:claimAll', { ids: photos.map((p) => p._id) })
  console.log(`Attached to ${targets.length} bills. ${opt.keep ? 'Photos kept in the queue.' : 'Photos off the queue.'}`)
}

async function discard(numbers, opt) {
  const photos = pick(await call('voucherInbox:list'), numbers)
  console.log(`${opt.yes ? 'To the trash' : 'Would put in the trash (30 days)'}: ${photos.map((p) => p.queueNo).join(', ')}`)
  if (!opt.yes) return console.log('Dry run. Add --yes to do it. "queue restore <n>" puts one back within 30 days.')
  for (const p of photos) await call('voucherInbox:discard', { id: p._id, ...(opt.note ? { why: opt.note } : {}) })
  const left = await call('voucherInbox:list')
  const still = photos.filter((p) => left.some((q) => q._id === p._id))
  if (still.length) throw new Error(`Still there: ${still.map((p) => p.queueNo).join(', ')}`)
  console.log(`In the trash: ${photos.length}. ${left.length} photos waiting.`)
}

/** The queue's trash: photos discarded in the last 30 days. */
async function trash() {
  const rows = await call('voucherInbox:trash')
  for (const r of rows) console.log(`${String(r.queueNo ?? '-').padEnd(6)} discarded ${taken(r.discardedAt)}${r.why ? '  ' + r.why : ''}`)
  console.log(`${rows.length} in the trash. Gone for good 30 days after discarding.`)
}

/** Discarded photos back on the queue, by their queue numbers. */
async function restore(numbers) {
  const rows = await call('voucherInbox:trash')
  const want = numbers.map(Number)
  const found = rows.filter((r) => want.includes(r.queueNo))
  const missing = want.filter((n) => !found.some((r) => r.queueNo === n))
  if (missing.length) throw new Error(`Not in the trash: ${missing.join(', ')}`)
  for (const r of found) await call('voucherInbox:restore', { id: r._id })
  console.log(`Back on the queue: ${found.map((r) => r.queueNo).join(', ')}`)
}

/** The bill these photos belong to: all of them one bill, or nothing happens. */
function groupOf(queue, numbers) {
  const photos = pick(queue, numbers)
  const groups = [...new Set(photos.map((p) => p.groupId))]
  if (groups.length !== 1) throw new Error('Those photos are not one bill.')
  return groups[0]
}

/** A question on the Scan app's Review screen (docs/queue-review.md). */
async function ask(numbers, opt) {
  if (!opt.q) throw new Error('--q "the question" is needed.')
  const groupId = groupOf(await call('voucherInbox:list'), numbers)
  const choices = opt.choices ? String(opt.choices).split('|').map((c) => c.trim()).filter(Boolean) : []
  await callInternal('voucherInbox:ask', { groupId, question: opt.q, why: opt.why, choices, party: opt.party, amount: opt.amount, note: opt.note })
  console.log(`Asked on ${numbers.join('+')}: ${opt.q}${choices.length ? `  [${choices.join(' | ')}]` : ''}`)
}

async function unask(numbers) {
  const groupId = groupOf(await call('voucherInbox:list'), numbers)
  await callInternal('voucherInbox:unask', { groupId })
  console.log(`Question taken off ${numbers.join('+')}.`)
}

/** Sets bills aside in a Doubt bucket on the Review screen: parked, not posted. */
async function doubt(numbers, opt) {
  if (!opt.bucket) throw new Error('--bucket "name" is needed.')
  const queue = await call('voucherInbox:list')
  const groups = [...new Set(pick(queue, numbers).map((p) => p.groupId))]
  for (const groupId of groups) await callInternal('voucherInbox:doubt', { groupId, bucket: String(opt.bucket), note: opt.note })
  console.log(`${numbers.join(' ')} set aside in doubt: ${opt.bucket} (${groups.length} bills)`)
}

async function undoubt(numbers) {
  const groups = [...new Set(pick(await call('voucherInbox:list'), numbers).map((p) => p.groupId))]
  for (const groupId of groups) await callInternal('voucherInbox:undoubt', { groupId })
  console.log(`${numbers.join(' ')} back among the questions.`)
}

/** Every open question and the owner's answer, if given. */
async function asks() {
  const rows = await call('voucherInbox:asks')
  for (const a of rows) {
    const nos = a.photos.map((p) => p.queueNo).join('+')
    const state = a.answer ? `ANSWERED ${taken(a.answeredAt)}: ${a.answer}` : a.bucket ? `doubt: ${a.bucket}` : 'waiting'
    console.log(`${nos.padEnd(12)} ${state}\n${''.padEnd(13)}Q: ${a.question}`)
  }
  console.log(`${rows.length} questions, ${rows.filter((a) => a.answer).length} answered, ${rows.filter((a) => a.bucket).length} in doubt`)
}

/**
 * Photos on this PC into the queue, as the Scan app sends them: the ones the
 * owner sends in a Claude chat or saves from WhatsApp (owner, 17 Dec 2026:
 * "make a way to directly add pics from here"). The photos of one command are
 * one slip (one bill group); give each slip its own command.
 */
const IMAGE_TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic' }
async function add(files, opt) {
  if (!files.length) throw new Error('Give the photo files.')
  const photos = files.map((file) => {
    const type = IMAGE_TYPES[file.split('.').pop()?.toLowerCase() ?? '']
    if (!type) throw new Error(`${file} is not a photo (jpg, png, webp or heic).`)
    if (!existsSync(file)) throw new Error(`${file} was not found.`)
    const bytes = readFileSync(file)
    return { file, type, bytes, hash: createHash('sha256').update(bytes).digest('hex') }
  })
  if (new Set(photos.map((p) => p.hash)).size < photos.length) throw new Error('The same photo is given twice.')
  console.log(`${opt.yes ? 'Adding' : 'Would add'} as one slip: ${photos.map((p) => `${basename(p.file)} (${Math.round(p.bytes.length / 1024)} KB)`).join(', ')}`)
  if (!opt.yes) return console.log('Dry run. Add --yes to do it.')
  const groupId = `pc-${uidOf(photos.map((p) => p.hash).join(''))}`
  const numbers = []
  for (const p of photos) {
    const url = await call('files:generateUploadUrl')
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': p.type }, body: p.bytes })
    if (!res.ok) throw new Error(`${basename(p.file)} could not be uploaded (${res.status}).`)
    const { storageId } = await res.json()
    await call('voucherInbox:add', { storageId, groupId })
    const row = (await call('voucherInbox:list')).find((q) => q.storageId === storageId)
    numbers.push(row?.queueNo ?? '?')
  }
  console.log(`In the queue: ${numbers.join('+')}`)
}

try {
  const { opt, words: [cmd, ...rest] } = parse(process.argv.slice(2))
  switch (cmd) {
    case 'list': await list(); break
    case 'add': await add(rest, opt); break
    case 'show': await show(rest); break
    case 'find': await find(rest.join(' ')); break
    case 'who': await who(rest.join(' '), opt); break
    case 'guess': await guess(rest.join(' '), opt); break
    case 'amount': await amount(rest[0]); break
    case 'post': await post(rest[0], rest.slice(1), opt); break
    case 'attach': await attach(rest, opt); break
    case 'discard': await discard(rest, opt); break
    case 'trash': await trash(); break
    case 'restore': await restore(rest); break
    case 'ask': await ask(rest, opt); break
    case 'unask': await unask(rest); break
    case 'asks': await asks(); break
    case 'doubt': await doubt(rest, opt); break
    case 'undoubt': await undoubt(rest); break
    default: console.log('npm run queue -- list | add <files> | show <photos> | find <words> | amount <n> | post <kind> <photos> --party --date --amount [...] | attach <photos> --to <bills> | discard <photos>\nChanges are a dry run until --yes. The options are at the top of scripts/queue.mjs.')
  }
} catch (err) {
  console.error(err.message ?? err)
  process.exit(1)
}
