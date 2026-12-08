import { convexTest } from './trustedConvex'
import { describe, expect, it } from 'vitest'
import schema from '../convex/schema'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'

const modules = import.meta.glob('../convex/**/*.ts')
const MIN = 60_000

describe('sale bills to the customer\'s WhatsApp', () => {
  it('sends final sales made after it was switched on, once each, after they have rested', async () => {
    const t = convexTest(schema, modules)
    const photo = () => t.run((ctx) => ctx.storage.store(new Blob(['photo'], { type: 'image/jpeg' })))
    const { sale, purchase, sanjay, nophone, supplier, wb } = await t.run(async (ctx) => {
      const groupId = await ctx.db.insert('groups', { name: 'Sundry Debtors', nature: 'asset', normalSide: 'Dr', sort: 1 })
      const ledger = (name: string, phone?: string) => ctx.db.insert('ledgers', { name, groupId, openingBalance: 0, openingSide: 'Dr', openingAsOf: 0, active: true, createdAt: 1, updatedAt: 1, ...(phone ? { phone } : {}) } as never)
      return {
        sale: await ctx.db.insert('voucherTypes', { name: 'Sale', abbr: 'SAL', sort: 1 }),
        purchase: await ctx.db.insert('voucherTypes', { name: 'Purchase', abbr: 'PUR', sort: 2 }),
        sanjay: await ledger('M/s Sanjay Mahto Ji', '83407 85465'),
        nophone: await ledger('Walk-in'),
        wb: await ledger('WB', '7742804390'),
        supplier: await ledger('Sri Ram Trading', '9000000000'),
      }
    })
    const voucher = (typeId: Id<'voucherTypes'>, party: Id<'ledgers'>, no: number, at: number, extra: Record<string, unknown> = {}) =>
      t.run((ctx) => ctx.db.insert('vouchers', { typeId, voucherNo: no, fy: '2026-27', date: at, partyLedgerId: party, status: 'final', amount: 4500, attachments: [], createdAt: at, updatedAt: at, ...extra } as never))
    const now = Date.now()

    // A bill from before the sending was switched on is not sent by it.
    const before = await voucher(sale, sanjay, 40, now - 60 * MIN, { attachments: [await photo()] })
    expect(await t.query(api.billWhatsApp.due, { before: now })).toMatchObject({ on: false, items: [] })
    await t.mutation(api.billWhatsApp.setOn, { on: true })
    const from = (await t.query(api.billWhatsApp.status, {})).from!
    const at = (ms: number) => from + ms

    const withPhoto = await voucher(sale, sanjay, 41, at(MIN), { attachments: [{ storageId: await photo(), kind: 'bill' }] })
    await voucher(sale, nophone, 42, at(2 * MIN), { attachments: [await photo()] })
    await voucher(purchase, supplier, 7, at(3 * MIN), { attachments: [await photo()] })
    await voucher(sale, sanjay, 43, at(4 * MIN), { status: 'pending', amount: undefined, attachments: [await photo()] })
    const last = await voucher(sale, sanjay, 44, at(5 * MIN), { attachments: [await photo()] })
    // Typed in the panel with no photo, or only a PDF: computer-made, never sent.
    const typed = await voucher(sale, sanjay, 47, at(5 * MIN))
    const pdfFile = await t.run(async (ctx) => {
      const id = await ctx.storage.store(new Blob(['pdf'], { type: 'application/pdf' }))
      // convex-test does not keep a stored file's type.
      await ctx.db.patch(id as never, { contentType: 'application/pdf' } as never)
      return id
    })
    const pdf = await voucher(sale, sanjay, 48, at(5 * MIN), { attachments: [pdfFile] })
    await t.run((ctx) => ctx.db.insert('bills', { billId: 'b47', number: '47', updatedAt: at(5 * MIN), bill: { voucherId: typed, number: '47', total: 4500 } }))

    // Not yet rested: a bill saved a moment ago waits.
    expect((await t.query(api.billWhatsApp.due, { before: at(30 * 1000) })).items).toEqual([])
    // Rested: the sales to a customer with a phone, priced or not, the oldest first.
    let due = await t.query(api.billWhatsApp.due, { before: at(20 * MIN), limit: 10 })
    expect(due.items.map((i) => [i.label, i.name, i.photos.length, i.bill ? 'printed' : 'photo'])).toEqual([
      ['SAL-0041', 'Sanjay Mahto Ji', 1, 'photo'],
      ['SAL-0043', 'Sanjay Mahto Ji', 1, 'photo'],
      ['SAL-0044', 'Sanjay Mahto Ji', 1, 'photo'],
    ])
    expect(due.items.map((i) => i.voucherId)).not.toContain(before)
    // The automatic sender never greets: only a Send now ticked New number does.
    expect(due.items.every((i) => !i.newChat)).toBe(true)

    // Nor by hand: a bill with no photo is refused, and there is nothing to see.
    for (const id of [typed, pdf]) await expect(t.mutation(api.billWhatsApp.requestNow, { voucherId: id })).rejects.toThrow('no photo')
    expect(await t.query(api.billWhatsApp.preview, { voucherId: typed })).toMatchObject({ photos: [] })
    const unpriced = (await t.query(api.billWhatsApp.queue, {})).waiting.find((w) => w.label === 'SAL-0043')!
    await t.mutation(api.billWhatsApp.markSent, { voucherId: unpriced.voucherId })

    // Sent once. A failure is tried again, three times in all.
    await t.mutation(api.billWhatsApp.record, { voucherId: withPhoto, status: 'sent', to: '918340785465@s.whatsapp.net' })
    for (let i = 0; i < 2; i++) {
      await t.mutation(api.billWhatsApp.record, { voucherId: last, status: 'failed', reason: 'timed out' })
      expect((await t.query(api.billWhatsApp.due, { before: at(20 * MIN), limit: 10 })).items.map((x) => x.label)).toEqual(['SAL-0044'])
    }
    await t.mutation(api.billWhatsApp.record, { voucherId: last, status: 'failed', reason: 'timed out' })
    due = await t.query(api.billWhatsApp.due, { before: at(20 * MIN), limit: 10 })
    expect(due.items).toEqual([])
    expect(due.sentToday).toBe(2)

    // An edit makes it wait again before it goes.
    const edited = await voucher(sale, sanjay, 45, at(6 * MIN), { updatedAt: at(19 * MIN), attachments: [await photo()] })
    expect((await t.query(api.billWhatsApp.due, { before: at(15 * MIN), limit: 10 })).items).toEqual([])
    expect((await t.query(api.billWhatsApp.due, { before: at(20 * MIN), limit: 10 })).items.map((x) => x.voucherId)).toEqual([edited])

    // The panel's page: what still waits and why, what happened lately, and a send again.
    const q = await t.query(api.billWhatsApp.queue, {})
    expect(q.waiting.map((w) => [w.label, w.held])).toEqual([
      ['SAL-0045', null],
      ['SAL-0047', 'No photo of the bill'],
      ['SAL-0048', 'No photo of the bill'],
      ['SAL-0042', 'No mobile number on the account'],
    ])
    expect(q.recent.map((r) => [r.label, r.status])).toEqual([['SAL-0044', 'failed'], ['SAL-0041', 'sent'], ['SAL-0043', 'sent']])
    await t.mutation(api.billWhatsApp.sendAgain, { voucherId: withPhoto })
    expect((await t.query(api.billWhatsApp.due, { before: at(20 * MIN), limit: 10 })).items.map((x) => x.label)).toContain('SAL-0041')

    // W/B is a shared walk-in account: its saved number is never used for an
    // automatic bill. The counter has to enter the actual customer's number.
    const shared = await voucher(sale, wb, 46, at(6 * MIN), { attachments: [await photo()] })

    // Switched off, automatic sending stops. A person can still explicitly
    // request this one voucher without turning the automatic sender on.
    await t.mutation(api.billWhatsApp.setOn, { on: false })
    expect((await t.query(api.billWhatsApp.due, { before: at(20 * MIN), limit: 10 })).items).toEqual([])
    const qWithShared = await t.query(api.billWhatsApp.queue, {})
    expect(qWithShared.waiting.find((x) => x.voucherId === shared)).toMatchObject({ needsRecipient: true, phone: '' })
    await expect(t.mutation(api.billWhatsApp.requestNow, { voucherId: shared })).rejects.toThrow('10-digit WhatsApp number')
    await t.mutation(api.billWhatsApp.requestNow, { voucherId: shared, phone: '99345 58177', newNumber: true })
    due = await t.query(api.billWhatsApp.due, { before: at(20 * MIN), limit: 10 })
    expect(due.on).toBe(false)
    expect(due.items.map((x) => [x.label, x.phone, x.onDemand, x.shared, x.newChat])).toEqual([['SAL-0046', '9934558177', true, true, true]])
    await t.mutation(api.billWhatsApp.markSent, { voucherId: shared })
    expect((await t.query(api.billWhatsApp.queue, {})).waiting.map((x) => x.label)).not.toContain('SAL-0046')
    expect((await t.query(api.billWhatsApp.queue, {})).recent.find((x) => x.voucherId === shared)).toMatchObject({ status: 'sent', markedSent: true })
    await t.mutation(api.billWhatsApp.setOn, { on: true })
    expect((await t.query(api.billWhatsApp.status, {})).from).not.toBeNull()

    // An older bill: found under its customer, never sent on its own, and
    // sent when asked for, with sending switched off.
    expect((await t.query(api.billWhatsApp.due, { before: at(20 * MIN), limit: 10 })).items.map((x) => x.voucherId)).not.toContain(before)
    const older = await t.query(api.billWhatsApp.older, { partyLedgerId: sanjay })
    expect(older.find((o) => o.voucherId === before)).toMatchObject({ label: 'SAL-0040', final: true, status: null })
    await t.mutation(api.billWhatsApp.setOn, { on: false })
    await t.mutation(api.billWhatsApp.requestNow, { voucherId: before })
    due = await t.query(api.billWhatsApp.due, { before: at(20 * MIN), limit: 10 })
    expect(due.items.map((x) => [x.label, x.onDemand])).toEqual([['SAL-0040', true]])
    expect((await t.query(api.billWhatsApp.queue, {})).waiting.find((w) => w.voucherId === before)).toMatchObject({ requested: true })
    await expect(t.mutation(api.billWhatsApp.requestNow, { voucherId: before })).rejects.toThrow('already being sent')
    await t.mutation(api.billWhatsApp.record, { voucherId: before, status: 'sent', to: '918340785465@s.whatsapp.net' })
    expect((await t.query(api.billWhatsApp.older, { partyLedgerId: sanjay })).find((o) => o.voucherId === before)).toMatchObject({ status: 'sent' })
    // A receipt with its photo can be sent by hand too; the automatic sender never takes one.
    const receiptType = await t.run((ctx) => ctx.db.insert('voucherTypes', { name: 'Receipt', abbr: 'RCT', sort: 3 }))
    const receipt = await voucher(receiptType, sanjay, 193, now - 30 * MIN, { attachments: [await photo()] })
    expect((await t.query(api.billWhatsApp.older, { partyLedgerId: sanjay })).find((o) => o.voucherId === receipt)).toMatchObject({ label: 'RCT-0193', kind: 'Receipt', hasPicture: true })
    await t.mutation(api.billWhatsApp.requestNow, { voucherId: receipt })
    expect((await t.query(api.billWhatsApp.due, { before: at(20 * MIN), limit: 10 })).items.map((x) => [x.label, x.kind])).toEqual([['RCT-0193', 'Receipt']])
    // Asked for ahead of time: it waits for its hour, then goes, greeted if asked.
    const timed = await voucher(sale, sanjay, 49, now - 20 * MIN, { attachments: [await photo()] })
    await t.mutation(api.billWhatsApp.record, { voucherId: receipt, status: 'sent' })
    await t.mutation(api.billWhatsApp.requestNow, { voucherId: timed, newNumber: true, notBefore: Date.now() + 60 * MIN })
    expect((await t.query(api.billWhatsApp.due, { before: at(20 * MIN), limit: 10 })).items).toEqual([])
    expect((await t.query(api.billWhatsApp.queue, {})).waiting.find((w) => w.voucherId === timed)).toMatchObject({ requested: true, notBefore: expect.any(Number) })
    // Nor does switching the automatic sender on send it early.
    await t.run(async (ctx) => { await ctx.db.patch((await ctx.db.query('settings').first())!._id, { billWhatsAppOn: true, billWhatsAppFrom: now - 90 * MIN }) })
    expect((await t.query(api.billWhatsApp.due, { before: at(20 * MIN), limit: 10 })).items.map((x) => x.voucherId)).not.toContain(timed)
    await t.mutation(api.billWhatsApp.setOn, { on: false })
    await t.mutation(api.billWhatsApp.sendAgain, { voucherId: timed })
    await t.mutation(api.billWhatsApp.requestNow, { voucherId: timed, newNumber: true, notBefore: Date.now() - MIN })
    expect((await t.query(api.billWhatsApp.due, { before: at(20 * MIN), limit: 10 })).items.map((x) => [x.label, x.newChat])).toEqual([['SAL-0049', true]])
    // A purchase is never sendable, old or new.
    const bought = await voucher(purchase, supplier, 8, now - 90 * MIN)
    await expect(t.mutation(api.billWhatsApp.requestNow, { voucherId: bought })).rejects.toThrow('bill or receipt')
  })

  it('keeps a bill put back in the queue usable, however old it is', async () => {
    const t = convexTest(schema, modules)
    const now = Date.now()
    const id = await t.run(async (ctx) => {
      const groupId = await ctx.db.insert('groups', { name: 'Sundry Debtors', nature: 'asset', normalSide: 'Dr', sort: 1 })
      const party = await ctx.db.insert('ledgers', { name: 'Navlesh Singh Ji', phone: '6206394059', groupId, openingBalance: 0, openingSide: 'Dr', openingAsOf: 0, active: true, createdAt: 1, updatedAt: 1 } as never)
      const typeId = await ctx.db.insert('voucherTypes', { name: 'Sale', abbr: 'SAL', sort: 1 })
      const photo = await ctx.storage.store(new Blob(['photo'], { type: 'image/jpeg' }))
      return ctx.db.insert('vouchers', { typeId, voucherNo: 590, fy: '2026-27', date: now - 90 * MIN, partyLedgerId: party, status: 'final', amount: 8442, attachments: [photo], createdAt: now - 90 * MIN, updatedAt: now - 90 * MIN } as never)
    })
    const waiting = async () => (await t.query(api.billWhatsApp.queue, {})).waiting.map((w) => w.voucherId)
    const due = async () => (await t.query(api.billWhatsApp.due, { before: Date.now(), limit: 10 })).items
    const putBack = async () => {
      await t.mutation(api.billWhatsApp.record, { voucherId: id, status: 'skipped', reason: 'new customer' })
      await t.mutation(api.billWhatsApp.requeue, { voucherId: id })
    }
    // Switched on after the bill was made.
    await t.mutation(api.billWhatsApp.setOn, { on: true })
    await t.mutation(api.billWhatsApp.setOn, { on: false })

    // Back in the list, waiting while sending is off, and it can be marked sent.
    await putBack()
    expect(await waiting()).toEqual([id])
    expect(await due()).toEqual([])
    await t.mutation(api.billWhatsApp.markSent, { voucherId: id })
    expect(await waiting()).toEqual([])
    expect((await t.query(api.billWhatsApp.queue, {})).recent[0]).toMatchObject({ status: 'sent', markedSent: true, reason: 'Already sent' })
    const sentMarks = async () => (await t.query(api.billWhatsApp.sent, {})).map((r) => r.voucherId)
    expect(await sentMarks()).toEqual([id])

    // O/A, W/B and no WhatsApp close it too, without claiming it reached WhatsApp.
    for (const reason of ['O/A', 'W/B', 'No WhatsApp'] as const) {
      await putBack()
      await t.mutation(api.billWhatsApp.markSent, { voucherId: id, reason })
      expect(await waiting()).toEqual([])
      expect((await t.query(api.billWhatsApp.queue, {})).recent[0]).toMatchObject({ status: 'sent', markedSent: true, reason })
      expect(await sentMarks()).toEqual([])
      expect((await t.query(api.billWhatsApp.due, { before: Date.now() })).sentToday).toBe(0)
    }

    // Sent for real afterwards, it is no longer a marked one.
    await t.mutation(api.billWhatsApp.requestNow, { voucherId: id })
    await t.mutation(api.billWhatsApp.record, { voucherId: id, status: 'sent' })
    expect((await t.query(api.billWhatsApp.queue, {})).recent[0]).toMatchObject({ status: 'sent', markedSent: false, reason: '' })
    expect(await sentMarks()).toEqual([id])

    // Undo of a mark on an old bill leaves it waiting.
    await putBack()
    await t.mutation(api.billWhatsApp.markSent, { voucherId: id, reason: 'O/A' })
    await t.mutation(api.billWhatsApp.unmark, { voucherId: id })
    expect(await waiting()).toEqual([id])
    // Undo of a mark on one the automatic sender has leaves no trace of it.
    const fresh = await t.run(async (ctx) => {
      const { _id, _creationTime, ...old } = (await ctx.db.get(id))!
      return ctx.db.insert('vouchers', { ...old, voucherNo: 591, createdAt: Date.now(), updatedAt: Date.now() })
    })
    await t.mutation(api.billWhatsApp.markSent, { voucherId: fresh, reason: 'No WhatsApp' })
    await t.mutation(api.billWhatsApp.unmark, { voucherId: fresh })
    expect(await waiting()).toContain(fresh)
    expect(await t.run((ctx) => ctx.db.query('billWhatsApp').withIndex('by_voucher', (q) => q.eq('voucherId', fresh)).unique())).toBeNull()
    await t.run((ctx) => ctx.db.delete(fresh))

    // It can be sent now by hand.
    await putBack()
    await t.mutation(api.billWhatsApp.requestNow, { voucherId: id })
    expect((await due()).map((i) => i.onDemand)).toEqual([true])

    // Sending on: it goes by itself, not skipped again, and a failure is retried.
    await putBack()
    await t.mutation(api.billWhatsApp.setOn, { on: true })
    expect(await due()).toMatchObject([{ voucherId: id, firstBill: false }])
    for (let i = 0; i < 2; i++) {
      await t.mutation(api.billWhatsApp.record, { voucherId: id, status: 'failed', reason: 'timed out' })
    }
    await t.mutation(api.billWhatsApp.requeue, { voucherId: id })
    await t.mutation(api.billWhatsApp.record, { voucherId: id, status: 'failed', reason: 'timed out' })
    expect(await waiting()).toEqual([id])
    expect((await due()).map((i) => i.voucherId)).toEqual([id])
    for (let i = 0; i < 2; i++) await t.mutation(api.billWhatsApp.record, { voucherId: id, status: 'failed', reason: 'timed out' })
    expect(await waiting()).toEqual([])
    expect(await due()).toEqual([])
  })

  it('sends a bill with no account number to the number typed for it, never on its own', async () => {
    const t = convexTest(schema, modules)
    const old = Date.now() - 90 * MIN
    const { noName, named, noNameParty, namedParty, typeId } = await t.run(async (ctx) => {
      const groupId = await ctx.db.insert('groups', { name: 'Sundry Debtors', nature: 'asset', normalSide: 'Dr', sort: 1 })
      const ledger = (name: string) => ctx.db.insert('ledgers', { name, groupId, openingBalance: 0, openingSide: 'Dr', openingAsOf: 0, active: true, createdAt: 1, updatedAt: 1 } as never)
      const typeId = await ctx.db.insert('voucherTypes', { name: 'Sale', abbr: 'SAL', sort: 1 })
      const photo = await ctx.storage.store(new Blob(['photo'], { type: 'image/jpeg' }))
      const sale = (party: Id<'ledgers'>, no: number, narration: string) => ctx.db.insert('vouchers', { typeId, voucherNo: no, fy: '2026-27', date: old, partyLedgerId: party, status: 'final', amount: 900, attachments: [photo], narration, createdAt: old, updatedAt: old } as never)
      const noNameParty = await ledger('No Name')
      const namedParty = await ledger('M/s Ravi Ji')
      return {
        typeId, noNameParty, namedParty,
        noName: await sale(noNameParty, 779, 'Extra goods with bill 993, phone 8551044967'),
        named: await sale(namedParty, 805, 'Phones on slip +91 98355 31492, 9835538459. Total 1200000000'),
      }
    })
    const row = async (id: Id<'vouchers'>) => (await t.query(api.billWhatsApp.queue, {})).waiting.find((w) => w.voucherId === id)
    const due = async () => (await t.query(api.billWhatsApp.due, { before: Date.now(), limit: 10 })).items
    const send = (voucherId: Id<'vouchers'>, phone?: string) => t.mutation(api.billWhatsApp.requestNow, { voucherId, ...(phone ? { phone } : {}) })

    // Old bills, found under their party before anything has happened to them.
    expect((await t.query(api.billWhatsApp.older, { partyLedgerId: noNameParty }))[0]).toMatchObject({ needsRecipient: true, slipPhones: ['8551044967'] })
    expect((await t.query(api.billWhatsApp.older, { partyLedgerId: namedParty }))[0]).toMatchObject({ needsRecipient: true, slipPhones: ['9835531492', '9835538459'] })

    // Refused with no number or a bad one; sent to the typed one.
    await expect(send(noName)).rejects.toThrow('10-digit')
    await expect(send(named, '12345')).rejects.toThrow('10-digit')
    await expect(send(named, '9835531492 9835538459')).rejects.toThrow('10-digit')
    await send(noName, '85510 44967')
    expect(await row(noName)).toMatchObject({ requested: true, sendable: true, held: null, needsRecipient: true })
    expect(await due()).toMatchObject([{ voucherId: noName, phone: '8551044967', shared: true, onDemand: true }])
    await t.mutation(api.billWhatsApp.record, { voucherId: noName, status: 'sent' })
    await send(named, '9835531492')
    expect(await due()).toMatchObject([{ voucherId: named, phone: '9835531492', shared: false, name: 'Ravi Ji' }])

    // A failure is not tried again on its own, and it can be asked for again.
    await t.mutation(api.billWhatsApp.setOn, { on: true })
    await t.run(async (ctx) => { await ctx.db.patch((await ctx.db.query('settings').first())!._id, { billWhatsAppFrom: old - MIN }) })
    await t.mutation(api.billWhatsApp.record, { voucherId: named, status: 'failed', reason: 'timed out' })
    expect(await due()).toEqual([])
    expect(await row(named)).toMatchObject({ requested: false, sendable: true, tries: 1, lastError: 'timed out' })
    await send(named, '9835538459')
    expect((await due()).map((i) => i.phone)).toEqual(['9835538459'])
    await t.mutation(api.billWhatsApp.record, { voucherId: named, status: 'sent' })

    // Put back in the queue, marked and unmarked: never sent on its own.
    await t.mutation(api.billWhatsApp.requeue, { voucherId: noName })
    await t.mutation(api.billWhatsApp.requeue, { voucherId: named })
    expect(await row(noName)).toMatchObject({ sendable: true, slipPhones: ['8551044967'] })
    expect(await row(named)).toMatchObject({ sendable: true, held: 'No mobile number on the account' })
    expect(await due()).toEqual([])
    for (const id of [noName, named]) {
      await t.mutation(api.billWhatsApp.markSent, { voucherId: id, reason: 'O/A' })
      expect(await row(id)).toBeUndefined()
      await t.mutation(api.billWhatsApp.unmark, { voucherId: id })
      expect(await row(id)).toBeDefined()
    }
    expect(await due()).toEqual([])

    // Once the account has a number, it is used and the typed one is forgotten.
    await t.run((ctx) => ctx.db.patch(namedParty, { phone: '9000012345' }))
    await send(named)
    expect((await due()).map((i) => i.phone)).toEqual(['9000012345'])

    // With no photo there is still nothing to send.
    const bare = await t.run((ctx) => ctx.db.insert('vouchers', { typeId, voucherNo: 806, fy: '2026-27', date: Date.now(), partyLedgerId: noNameParty, status: 'final', amount: 1, attachments: [], createdAt: Date.now(), updatedAt: Date.now() } as never))
    expect(await row(bare)).toMatchObject({ sendable: false, held: 'No photo of the bill', slipPhones: [] })
    await expect(send(bare, '8551044967')).rejects.toThrow('no photo')
  })
})
