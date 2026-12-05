import { mutation, query } from "./lib/guarded";
import { v, ConvexError } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { round2, fyOf, lastPostableDate } from "./lib/money";
import { record, money, day } from "./lib/history";
import { nextVoucherNo, voucherCounterName } from "./lib/numbering";
import { writeLines, clearLines } from "./lib/entries";
import { requirePin } from "./lib/pin";
import { attachmentIds, deleteUnreferencedFiles, describeAttachments } from './lib/attachmentFiles';
import { GRN_ABBR, GRN_TYPE } from './lib/receipts';
import { dropBill, readBills, writeBills } from './lib/billRows';
import { ensureVoucherFlow } from './lib/billFlow';

const attachmentKind = v.union(
  v.literal("bill"),
  v.literal("challan"),
  v.literal("estimate"),
  v.literal("receipt"),
  v.literal("other")
);

const attachmentDoc = v.object({
  storageId: v.id("_storage"),
  previewStorageId: v.optional(v.id("_storage")),
  kind: attachmentKind,
});

const attachmentsArg = v.optional(v.array(attachmentDoc));

/** How a voucher is named in the history: "PUR-0035 · Mahadev Sales · 1,580.00". */
async function describe(
  ctx: MutationCtx,
  abbr: string,
  no: number,
  partyId: Id<"ledgers">,
  amount?: number
) {
  const party = await ctx.db.get(partyId);
  return `${abbr}-${String(no).padStart(4, "0")} · ${party?.name ?? "—"} · ${money(amount)}`;
}

/** The same, for a voucher already on the books. */
async function describeVoucher(ctx: MutationCtx, id: Id<"vouchers">) {
  const voucher = await ctx.db.get(id);
  if (!voucher) return String(id);
  const type = await ctx.db.get(voucher.typeId);
  return describe(ctx, type?.abbr ?? "VCH", voucher.voucherNo, voucher.partyLedgerId, voucher.amount);
}

async function typeByName(ctx: MutationCtx, name: string) {
  const type = await ctx.db
    .query("voucherTypes")
    .withIndex("by_name", (q) => q.eq("name", name))
    .unique();
  if (!type) throw new Error(`Voucher type "${name}" is not set up`);
  return type;
}

async function goodsReceivedType(ctx: MutationCtx) {
  const existing = await ctx.db.query('voucherTypes')
    .withIndex('by_name', (q) => q.eq('name', GRN_TYPE)).unique();
  if (existing) return existing;
  const id = await ctx.db.insert('voucherTypes', { name: GRN_TYPE, abbr: GRN_ABBR, sort: 11 });
  return (await ctx.db.get(id))!;
}

/**
 * Purchase: Dr Purchase Accounts, Cr the supplier — the supplier is a Sundry
 * Creditor, so buying from them grows a credit balance.
 *
 * Without an amount this is a Goods Received Note: no lines or balance, and
 * it waits under Bills to Come until the supplier's priced bill arrives.
 */
export const createPurchase = mutation({
  args: {
    date: v.number(),
    partyLedgerId: v.id("ledgers"),
    purchaseLedgerId: v.id("ledgers"),
    amount: v.optional(v.number()),
    refNo: v.optional(v.string()),
    narration: v.optional(v.string()),
    attachments: attachmentsArg,
  },
  handler: async (ctx, args) => {
    if (args.amount !== undefined && args.amount !== null && args.amount < 0) {
      throw new Error('Enter an amount above zero');
    }
    const pending = !(Number(args.amount) > 0);
    const type = pending ? await goodsReceivedType(ctx) : await typeByName(ctx, "Purchase");
    const fy = fyOf(args.date);
    const now = Date.now();
    const voucherNo = await nextVoucherNo(ctx, type, fy);

    const voucherId = await ctx.db.insert("vouchers", {
      typeId: type._id,
      voucherNo,
      fy,
      date: args.date,
      partyLedgerId: args.partyLedgerId,
      refNo: args.refNo,
      narration: args.narration,
      status: pending ? "received" : "final",
      amount: pending ? undefined : round2(args.amount!),
      attachments: args.attachments ?? [],
      createdAt: now,
      updatedAt: now,
    });

    if (!pending) {
      await writeLines(ctx, voucherId, args.date, [
        { ledgerId: args.purchaseLedgerId, side: "Dr", amount: args.amount! },
        { ledgerId: args.partyLedgerId, side: "Cr", amount: args.amount! },
      ]);
    }
    await record(
      ctx,
      "voucher.create",
      `${type.name} ${await describe(ctx, type.abbr, voucherNo, args.partyLedgerId, args.amount)} on ${day(args.date)}`,
      { entity: "voucher", entityId: voucherId }
    );
    await ensureVoucherFlow(ctx, {
      voucherId, kind: pending ? 'grn' : 'purchase',
      party: (await ctx.db.get(args.partyLedgerId))?.name ?? '',
      date: new Date(args.date).toISOString().slice(0, 10), amount: args.amount,
      photos: (args.attachments ?? []).map(a => a.storageId),
    });
    return voucherId;
  },
});

/** Payment: Dr the supplier, Cr whatever it was paid from. */
export const createPayment = mutation({
  args: {
    date: v.number(),
    partyLedgerId: v.id("ledgers"),
    paidFromLedgerId: v.id("ledgers"),
    amount: v.number(),
    refNo: v.optional(v.string()),
    narration: v.optional(v.string()),
    attachments: attachmentsArg,
  },
  handler: async (ctx, args) => {
    if (!(args.amount > 0)) throw new Error("A payment needs an amount");
    const type = await typeByName(ctx, "Payment");
    const fy = fyOf(args.date);
    const now = Date.now();
    const voucherNo = await nextVoucherNo(ctx, type, fy);

    const voucherId = await ctx.db.insert("vouchers", {
      typeId: type._id,
      voucherNo,
      fy,
      date: args.date,
      partyLedgerId: args.partyLedgerId,
      refNo: args.refNo,
      narration: args.narration,
      status: "final",
      amount: round2(args.amount),
      attachments: args.attachments ?? [],
      createdAt: now,
      updatedAt: now,
    });

    await writeLines(ctx, voucherId, args.date, [
      { ledgerId: args.partyLedgerId, side: "Dr", amount: args.amount },
      { ledgerId: args.paidFromLedgerId, side: "Cr", amount: args.amount },
    ]);
    await record(
      ctx,
      "voucher.create",
      `Payment ${await describe(ctx, type.abbr, voucherNo, args.partyLedgerId, args.amount)} on ${day(args.date)}`,
      { entity: "voucher", entityId: voucherId }
    );
    await ensureVoucherFlow(ctx, {
      voucherId, kind: 'payment', party: (await ctx.db.get(args.partyLedgerId))?.name ?? '',
      date: new Date(args.date).toISOString().slice(0, 10), amount: args.amount,
      photos: (args.attachments ?? []).map(a => a.storageId),
    });
    return voucherId;
  },
});

/**
 * Sale on credit: Dr the customer, Cr Sales. The customer is a Sundry Debtor,
 * so selling to them grows a debit balance — the mirror of a purchase.
 *
 * Goods often leave the shop on a slip that lists quantities and no prices, so
 * like a purchase this can be filed with no amount at all: no lines, no effect
 * on any balance, and it waits in the pending queue until it is priced.
 */
export const createSale = mutation({
  args: {
    date: v.number(),
    partyLedgerId: v.id("ledgers"),
    salesLedgerId: v.id("ledgers"),
    amount: v.optional(v.number()),
    refNo: v.optional(v.string()),
    narration: v.optional(v.string()),
    attachments: attachmentsArg,
  },
  handler: async (ctx, args) => {
    if (args.amount !== undefined && !(args.amount > 0)) {
      throw new Error("Enter an amount above zero");
    }
    const pending = args.amount === undefined || args.amount === null;
    const type = await typeByName(ctx, "Sale");
    const fy = fyOf(args.date);
    const now = Date.now();
    const voucherNo = await nextVoucherNo(ctx, type, fy);

    const voucherId = await ctx.db.insert("vouchers", {
      typeId: type._id,
      voucherNo,
      fy,
      date: args.date,
      partyLedgerId: args.partyLedgerId,
      refNo: args.refNo,
      narration: args.narration,
      status: pending ? "pending" : "final",
      amount: pending ? undefined : round2(args.amount!),
      attachments: args.attachments ?? [],
      createdAt: now,
      updatedAt: now,
    });

    if (!pending) {
      await writeLines(ctx, voucherId, args.date, [
        { ledgerId: args.partyLedgerId, side: "Dr", amount: args.amount! },
        { ledgerId: args.salesLedgerId, side: "Cr", amount: args.amount! },
      ]);
    }
    await record(
      ctx,
      "voucher.create",
      `Sale ${await describe(ctx, type.abbr, voucherNo, args.partyLedgerId, args.amount)} on ${day(args.date)}`,
      { entity: "voucher", entityId: voucherId }
    );
    await ensureVoucherFlow(ctx, {
      voucherId, kind: 'sale', party: (await ctx.db.get(args.partyLedgerId))?.name ?? '',
      date: new Date(args.date).toISOString().slice(0, 10), amount: args.amount,
      photos: (args.attachments ?? []).map(a => a.storageId),
    });
    return voucherId;
  },
});

/** Receipt: Dr wherever the money landed, Cr the customer it came from. */
export const createReceipt = mutation({
  args: {
    date: v.number(),
    partyLedgerId: v.id("ledgers"),
    receivedIntoLedgerId: v.id("ledgers"),
    amount: v.number(),
    refNo: v.optional(v.string()),
    narration: v.optional(v.string()),
    attachments: attachmentsArg,
  },
  handler: async (ctx, args) => {
    if (!(args.amount > 0)) throw new Error("A receipt needs an amount");
    const type = await typeByName(ctx, "Receipt");
    const fy = fyOf(args.date);
    const now = Date.now();
    const voucherNo = await nextVoucherNo(ctx, type, fy);

    const voucherId = await ctx.db.insert("vouchers", {
      typeId: type._id,
      voucherNo,
      fy,
      date: args.date,
      partyLedgerId: args.partyLedgerId,
      refNo: args.refNo,
      narration: args.narration,
      status: "final",
      amount: round2(args.amount),
      attachments: args.attachments ?? [],
      createdAt: now,
      updatedAt: now,
    });

    await writeLines(ctx, voucherId, args.date, [
      { ledgerId: args.receivedIntoLedgerId, side: "Dr", amount: args.amount },
      { ledgerId: args.partyLedgerId, side: "Cr", amount: args.amount },
    ]);
    await record(
      ctx,
      "voucher.create",
      `Receipt ${await describe(ctx, type.abbr, voucherNo, args.partyLedgerId, args.amount)} on ${day(args.date)}`,
      { entity: "voucher", entityId: voucherId }
    );
    return voucherId;
  },
});

/**
 * An advance with no bill behind it, written from the terminal — money that
 * reached the drawer or the bank before Advance was a voucher, and never made
 * it into the books. A customer's is received (Dr Cash or Bank, Cr them); a
 * supplier's is paid (Dr them, Cr Cash or Bank). On the counter an advance is
 * written as a bill instead (billLedger, kind "advance").
 *
 *   npx convex run --prod vouchers:writeAdvance '{"date": …, "partyLedgerId": "…", "account": "Bank", "amount": 50000}'
 */
export const writeAdvance = internalMutation({
  args: {
    date: v.number(),
    partyLedgerId: v.id("ledgers"),
    account: v.union(v.literal("Cash"), v.literal("Bank")),
    amount: v.number(),
    narration: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (!(args.amount > 0)) throw new Error("An advance needs an amount");
    const party = await ctx.db.get(args.partyLedgerId);
    if (!party) throw new Error("That account is no longer in the books.");
    const supplier = (await ctx.db.get(party.groupId))?.name === "Sundry Creditors";
    const drawer = await ctx.db.query("ledgers").filter((q) => q.eq(q.field("name"), args.account)).first();
    if (!drawer) throw new Error(`The "${args.account}" account is missing`);
    let type = await ctx.db.query("voucherTypes").withIndex("by_name", (q) => q.eq("name", "Advance")).unique();
    if (!type) {
      const id = await ctx.db.insert("voucherTypes", { name: "Advance", abbr: "ADV", sort: 12 });
      type = (await ctx.db.get(id))!;
    }
    const fy = fyOf(args.date);
    const now = Date.now();
    const voucherNo = await nextVoucherNo(ctx, type, fy);
    const voucherId = await ctx.db.insert("vouchers", {
      typeId: type._id,
      voucherNo,
      fy,
      date: args.date,
      partyLedgerId: args.partyLedgerId,
      narration: args.narration ?? "Advance",
      status: "final",
      amount: round2(args.amount),
      attachments: [],
      createdAt: now,
      updatedAt: now,
    });
    await writeLines(ctx, voucherId, args.date, [
      { ledgerId: args.partyLedgerId, side: supplier ? "Dr" : "Cr", amount: args.amount },
      { ledgerId: drawer._id, side: supplier ? "Cr" : "Dr", amount: args.amount },
    ]);
    await record(
      ctx,
      "voucher.create",
      `Advance ${await describe(ctx, type.abbr, voucherNo, args.partyLedgerId, args.amount)} on ${day(args.date)}`,
      { entity: "voucher", entityId: voucherId }
    );
    return `${type.abbr}-${String(voucherNo).padStart(4, "0")}`;
  },
});

/**
 * Which ledger sits on which side, by voucher type. The party is a creditor on
 * a purchase and a debtor on a sale, so the two sides swap with the type — and
 * an edit has to know that to rewrite the lines correctly.
 */
const SIDES: Record<string, { party: "Dr" | "Cr"; account: "Dr" | "Cr" }> = {
  Purchase: { party: "Cr", account: "Dr" },
  Payment: { party: "Dr", account: "Cr" },
  Sale: { party: "Dr", account: "Cr" },
  Receipt: { party: "Cr", account: "Dr" },
  // Goods handed back. On the sales side the customer owes less, so the party
  // is credited and the value lands in Sales Return — kept as its own account
  // rather than netted into Sales, or a month of returns becomes invisible.
  "Goods Return": { party: "Cr", account: "Dr" },
  "Purchase Return": { party: "Dr", account: "Cr" },
  // Money knocked off a bill. Like a return it credits the customer, but the
  // goods never came back — so it lands in its own account and never pretends
  // to be stock.
  Discount: { party: "Cr", account: "Dr" },
  // Money spent on the shop itself — fare, cartage, tea, repairs. The expense
  // account takes the debit and the cash or bank it came out of takes the
  // credit; there is no customer or supplier involved.
  Expense: { party: "Dr", account: "Cr" },
  // A month's salary or rent falling due: Dr Salary or Rent, Cr the person or
  // premises — owed, not yet paid. The payment that clears it is a Payment.
  Journal: { party: "Cr", account: "Dr" },
  // Money handed back to a customer — what was left over after a return.
  // The customer is debited, the drawer or bank credited.
  Refund: { party: "Dr", account: "Cr" },
};

/**
 * Fill in the amount on a bill filed without one. The sides come from the
 * voucher's own type — pricing a sale the way a purchase is priced would post
 * it backwards and grow the debt instead of the debtor.
 */
export const price = mutation({
  args: {
    id: v.id("vouchers"),
    amount: v.number(),
    accountLedgerId: v.id("ledgers"),
    refNo: v.optional(v.string()),
  },
  handler: async (ctx, { id, amount, accountLedgerId, refNo }) => {
    if (!(amount > 0)) throw new Error("Enter an amount above zero");
    const voucher = await ctx.db.get(id);
    if (!voucher) throw new Error("Voucher not found");
    if (voucher.refNo?.startsWith('CASH-staff-pay-')) throw new Error('Manage this payment in Cashier → Staff Payments.');
    await refuseIfFromBill(ctx, voucher);
    const type = await ctx.db.get(voucher.typeId);
    const sides = SIDES[type?.name ?? ""];
    if (!sides) throw new Error(`Cannot price a ${type?.name ?? "unknown"} voucher`);

    await clearLines(ctx, id);
    await writeLines(ctx, id, voucher.date, [
      { ledgerId: voucher.partyLedgerId, side: sides.party, amount },
      { ledgerId: accountLedgerId, side: sides.account, amount },
    ]);
    await ctx.db.patch(id, {
      amount: round2(amount),
      status: "final",
      ...(refNo ? { refNo } : {}),
      updatedAt: Date.now(),
    });
    await record(ctx, "voucher.price", `Priced ${await describeVoucher(ctx, id)}`, {
      entity: "voucher",
      entityId: id,
      detail: { amount: round2(amount), refNo },
    });
  },
});

/**
 * The commission tick on one bill.
 *
 * Only asked about on a party whose account names somebody in `commissionTo` —
 * a walk-in owes nobody a cut, and their ledger never shows the column. Kept
 * as a plain yes/no rather than a figure: the shop settles these in cash by
 * arrangement, and what is wanted here is which jobs are still outstanding,
 * not a second set of books.
 *
 * Written to the history like any other change to a voucher, because "did we
 * pay Ramesh for that job" is exactly the question asked three months later.
 */
export const setCommissionPaid = mutation({
  args: { id: v.id("vouchers"), paid: v.boolean() },
  handler: async (ctx, { id, paid }) => {
    const voucher = await ctx.db.get(id);
    if (!voucher) throw new Error("Voucher not found");
    if ((voucher.commissionPaid === true) === paid) return;
    await ctx.db.patch(id, { commissionPaid: paid, updatedAt: Date.now() });
    const party = await ctx.db.get(voucher.partyLedgerId);
    await record(
      ctx,
      "voucher.commission",
      `Commission on ${await describeVoucher(ctx, id)} marked ${paid ? "paid" : "not paid"}` +
        (party?.commissionTo ? ` to ${party.commissionTo}` : ""),
      { entity: "voucher", entityId: id, detail: { paid } }
    );
  },
});

/** One voucher with everything an edit needs: both ledgers, and its photos. */
export const detail = query({
  args: { id: v.id("vouchers") },
  handler: async (ctx, { id }) => {
    const voucher = await ctx.db.get(id);
    if (!voucher) return null;
    const type = await ctx.db.get(voucher.typeId);
    const lines = await ctx.db
      .query("voucherEntries")
      .withIndex("by_voucher", (q) => q.eq("voucherId", id))
      .collect();
    const other = lines.find((l) => l.ledgerId !== voucher.partyLedgerId);

    // A ledger-only sale opens in the bill editor. Carry its settlement back
    // into that editor so a credit sale does not acquire the new default-paid
    // value merely because somebody opened and saved it. New postings have a
    // second party line; older netted postings have only the Cash/Bank line.
    const paymentSide = type?.name === "Sale" ? "Cr" : type?.name === "Purchase" ? "Dr" : null;
    const partyPayment = paymentSide
      ? lines.filter((l) => l.ledgerId === voucher.partyLedgerId && l.side === paymentSide)
          .reduce((sum, l) => sum + l.amount, 0)
      : 0;
    const legacyPayment = paymentSide && !partyPayment
      ? (await Promise.all(lines.map(async (l) => ({ line: l, ledger: await ctx.db.get(l.ledgerId) }))))
          .filter(({ line, ledger }) => line.ledgerId !== voucher.partyLedgerId
            && (ledger?.name === "Cash" || ledger?.name === "Bank")
            && line.side !== paymentSide)
          .reduce((sum, { line }) => sum + line.amount, 0)
      : 0;

    /**
     * Where the money went and what was let off, so saving it unchanged
     * writes it back unchanged. Without these the editor fell back to its own
     * defaults: a cash receipt went back in as Bank (new vouchers default to
     * UPI), and 900 received with 100 off went back in as 1,000 received.
     */
    const named = await Promise.all(lines.map(async (l) => ({ line: l, name: (await ctx.db.get(l.ledgerId))?.name ?? "" })));
    const moneyLines = named.filter(({ line, name }) => line.ledgerId !== voucher.partyLedgerId && (name === "Cash" || name === "Bank"));
    const paymentMode = moneyLines.length
      ? (moneyLines.some(({ name }) => name === "Cash") ? "cash" : "upi")
      : undefined;
    const settles = type?.name === "Receipt" || type?.name === "Payment" || type?.name === "Refund" || type?.name === "Advance";
    const discount = settles
      ? named.filter(({ line, name }) => line.ledgerId !== voucher.partyLedgerId && /^Discount (Allowed|Received)$/.test(name))
          .reduce((sum, { line }) => sum + line.amount, 0)
      : 0;
    const moneyAmount = settles ? Math.round(((voucher.amount ?? 0) - discount) * 100) / 100 : undefined;

    return {
      _id: voucher._id,
      kind: (type?.name ?? "Purchase").toLowerCase(),
      ...(paymentMode ? { paymentMode } : {}),
      ...(settles ? { moneyAmount, discount } : {}),
      rev: voucher.rev ?? 0,
      vchLabel: `${type?.abbr ?? "VCH"}-${String(voucher.voucherNo).padStart(4, "0")}`,
      date: voucher.date,
      partyLedgerId: voucher.partyLedgerId,
      // The name as well as the id: the bill builder files a voucher against
      // the party by name, the way a bill written at the counter does.
      partyName: (await ctx.db.get(voucher.partyLedgerId))?.name ?? "",
      accountLedgerId: other?.ledgerId ?? null,
      amount: voucher.amount,
      ...(paymentSide ? { paidAmount: partyPayment || legacyPayment } : {}),
      refNo: voucher.refNo ?? "",
      narration: voucher.narration ?? "",
      status: voucher.status,
      attachments: await Promise.all(
        voucher.attachments.map(async (doc) => {
          const storageId = typeof doc === "string" ? doc : doc.storageId;
          const meta = await ctx.db.system.get(storageId);
          const preview = typeof doc === "string" ? undefined : doc.previewStorageId;
          return {
            storageId,
            kind: typeof doc === "string" ? "bill" : doc.kind,
            contentType: meta?.contentType ?? null,
            url: await ctx.storage.getUrl(storageId),
            previewUrl: preview ? await ctx.storage.getUrl(preview) : null,
          };
        })
      ),
    };
  },
});

/**
 * Rewrites a voucher in place. Correcting a purchase to an unpriced delivery
 * changes its type and gives it a number from the Goods Received series. Both ledgers, the amount,
 * the date and the wording can all be put right, and the Dr/Cr lines are
 * written again from scratch so no balance is left describing the old version.
 *
 * Clearing the amount on a purchase files it as Goods Received.
 */
export const edit = mutation({
  args: {
    id: v.id("vouchers"),
    date: v.number(),
    partyLedgerId: v.id("ledgers"),
    accountLedgerId: v.id("ledgers"),
    amount: v.optional(v.number()),
    refNo: v.optional(v.string()),
    narration: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const voucher = await ctx.db.get(args.id);
    if (!voucher) throw new Error("Voucher not found");
    if (voucher.refNo?.startsWith('CASH-staff-pay-')) throw new Error('Manage this payment in Cashier → Staff Payments.');
    await refuseIfFromBill(ctx, voucher);
    const type = await ctx.db.get(voucher.typeId);
    const sides = SIDES[type?.name ?? ""];
    if (!sides) throw new Error(`Cannot edit a ${type?.name ?? "unknown"} voucher`);

    /**
     * This form writes exactly two lines, so it must not be handed a voucher
     * that has more than two. A sale that took part of its money at the
     * counter carries three — the customer, the drawer and Sales — and
     * rewriting it as a pair would move the cash silently back onto the
     * customer and out of the drawer, still balanced, still wrong.
     */
    const existingLines = await ctx.db
      .query("voucherEntries")
      .withIndex("by_voucher", (q) => q.eq("voucherId", args.id))
      .collect();
    if (existingLines.length > 2) {
      throw new Error(
        "This voucher has more than two lines — open the bill it came from and edit it there."
      );
    }

    const pending = args.amount === undefined || args.amount === null;
    if (pending && type?.name !== "Purchase" && type?.name !== "Sale") {
      throw new Error(`A ${type?.name?.toLowerCase()} needs an amount`);
    }
    if (!pending && !(args.amount! > 0)) throw new Error("Enter an amount above zero");
    const toGrn = pending && type?.name === 'Purchase';
    if (toGrn && (await readBills(ctx)).some((bill: any) => String(bill.voucherId) === String(args.id))) {
      throw new Error('Open the bill and save it without an amount to file it as Goods Received.');
    }
    const targetType = toGrn ? await goodsReceivedType(ctx) : type!;

    await clearLines(ctx, args.id);
    if (!pending) {
      await writeLines(ctx, args.id, args.date, [
        { ledgerId: args.partyLedgerId, side: sides.party, amount: args.amount! },
        { ledgerId: args.accountLedgerId, side: sides.account, amount: args.amount! },
      ]);
    }

    // Into another series, or into the same series in another financial year
    // when the date moved across 1 April: either way it takes that series' next number.
    const reseries = toGrn || voucher.fy !== fyOf(args.date);
    await ctx.db.patch(args.id, {
      ...(reseries ? { typeId: targetType._id, voucherNo: await nextVoucherNo(ctx, targetType, fyOf(args.date)), fy: fyOf(args.date) } : {}),
      date: args.date,
      partyLedgerId: args.partyLedgerId,
      refNo: args.refNo,
      narration: args.narration,
      amount: pending ? undefined : round2(args.amount!),
      status: toGrn ? "received" : pending ? "pending" : "final",
      // A bill editor holding the older count can no longer save over this.
      rev: (voucher.rev ?? 0) + 1,
      updatedAt: Date.now(),
    });

    // Only what actually moved, so the history reads as a list of changes
    // rather than a dump of every field.
    const changes: string[] = [];
    if (voucher.date !== args.date) changes.push(`date ${day(voucher.date)} → ${day(args.date)}`);
    if (voucher.amount !== (pending ? undefined : round2(args.amount!)))
      changes.push(`amount ${money(voucher.amount)} → ${pending ? "—" : money(round2(args.amount!))}`);
    if (voucher.partyLedgerId !== args.partyLedgerId) {
      const before = await ctx.db.get(voucher.partyLedgerId);
      const after = await ctx.db.get(args.partyLedgerId);
      changes.push(`party ${before?.name ?? "—"} → ${after?.name ?? "—"}`);
    }
    if ((voucher.refNo ?? "") !== (args.refNo ?? ""))
      changes.push(`ref ${voucher.refNo || "—"} → ${args.refNo || "—"}`);
    if ((voucher.narration ?? "") !== (args.narration ?? ""))
      changes.push(`particulars ${voucher.narration || "—"} → ${args.narration || "—"}`);

    await record(
      ctx,
      "voucher.edit",
      `Edited ${await describeVoucher(ctx, args.id)}${changes.length ? `: ${changes.join(", ")}` : ""}`,
      { entity: "voucher", entityId: args.id, detail: changes }
    );
  },
});

export const update = mutation({
  args: {
    id: v.id("vouchers"),
    date: v.optional(v.number()),
    refNo: v.optional(v.string()),
    narration: v.optional(v.string()),
  },
  handler: async (ctx, { id, ...patch }) => {
    const voucher = await ctx.db.get(id);
    if (!voucher) throw new Error("Voucher not found");
    if (voucher.refNo?.startsWith('CASH-staff-pay-')) throw new Error('Manage this payment in Cashier → Staff Payments.');
    // The narration is the voucher's own; its date and reference are the bill's.
    if (patch.date !== undefined || patch.refNo !== undefined) await refuseIfFromBill(ctx, voucher);
    let renumber = {};
    if (patch.date !== undefined) {
      if (patch.date > lastPostableDate(Date.now())) throw new ConvexError(`The date ${day(patch.date)} is after today. Check the day and the year.`);
      // Moved across 1 April: it takes the next number in that year's series,
      // as edit does, or it would be numbered in one year and dated in another.
      if (fyOf(patch.date) !== voucher.fy) {
        const type = await ctx.db.get(voucher.typeId);
        if (!type) throw new Error("Voucher type not found");
        renumber = { fy: fyOf(patch.date), voucherNo: await nextVoucherNo(ctx, type, fyOf(patch.date)) };
      }
    }
    await ctx.db.patch(id, { ...patch, ...renumber, updatedAt: Date.now() });
    if (patch.date !== undefined) {
      const lines = await ctx.db
        .query("voucherEntries")
        .withIndex("by_voucher", (q) => q.eq("voucherId", id))
        .collect();
      for (const line of lines) await ctx.db.patch(line._id, { date: patch.date });
    }
    await record(ctx, "voucher.update", `Updated ${await describeVoucher(ctx, id)}`, {
      entity: "voucher",
      entityId: id,
      detail: patch,
    });
  },
});

/**
 * Refuses anything that is still a PDF.
 *
 * Rendering happens in the browser on the way in, but that is a convention a
 * new code path can forget — and a PDF that slips through is invisible until
 * somebody opens a voucher months later and finds a viewer that cannot show
 * it. Cheaper to make it impossible than to sweep up again.
 */
async function refusePdfs(ctx: MutationCtx, storageIds: Id<"_storage">[]) {
  for (const storageId of storageIds) {
    const meta = await ctx.db.system.get(storageId);
    if (meta?.contentType === "application/pdf") {
      throw new Error(
        "PDFs are not stored — render the pages to images before attaching them"
      );
    }
  }
}

export const addAttachments = mutation({
  args: {
    id: v.id("vouchers"),
    documents: v.array(attachmentDoc),
  },
  handler: async (ctx, { id, documents }) => {
    await refusePdfs(ctx, documents.map((d) => d.storageId));
    const voucher = await ctx.db.get(id);
    if (!voucher) throw new Error("Voucher not found");
    await ctx.db.patch(id, {
      attachments: [...voucher.attachments, ...documents],
      updatedAt: Date.now(),
    });
    await record(
      ctx,
      "attachment.add",
      `Attached ${documents.map((d) => d.kind).join(", ")} to ${await describeVoucher(ctx, id)}`,
      { entity: "voucher", entityId: id }
    );
  },
});

/** Says what a document is — the challan, the bill, a receipt. */
export const setAttachmentKind = mutation({
  args: { id: v.id("vouchers"), storageId: v.id("_storage"), kind: attachmentKind },
  handler: async (ctx, { id, storageId, kind }) => {
    const voucher = await ctx.db.get(id);
    if (!voucher) throw new Error("Voucher not found");
    await ctx.db.patch(id, {
      attachments: voucher.attachments.map((a) =>
        typeof a !== "string" && a.storageId === storageId ? { ...a, kind } : a
      ),
      updatedAt: Date.now(),
    });
  },
});

/**
 * Deleting a voucher moves it to the trash rather than destroying it. The
 * books stop counting it immediately — its lines are gone — but the voucher,
 * its lines and its bill photos are kept whole until someone purges them, so a
 * mistake costs one click to undo.
 */
/** Attaches a rendered picture to a document that cannot be shown directly. */
export const setPreview = mutation({
  args: {
    id: v.id("vouchers"),
    storageId: v.id("_storage"),
    previewStorageId: v.id("_storage"),
  },
  handler: async (ctx, { id, storageId, previewStorageId }) => {
    const voucher = await ctx.db.get(id);
    if (!voucher) throw new Error("Voucher not found");
    await ctx.db.patch(id, {
      attachments: voucher.attachments.map((a) =>
        typeof a !== "string" && a.storageId === storageId
          ? { ...a, previewStorageId }
          : a
      ),
      updatedAt: Date.now(),
    });
    await record(ctx, "attachment.preview", `Preview rendered for ${await describeVoucher(ctx, id)}`, {
      entity: "voucher",
      entityId: id,
    });
  },
});

/**
 * Swaps one document for another — a straightened, cropped, smaller copy of
 * the same photo — keeping its type and its place in the order, and destroying
 * the file it replaces.
 */
export const replaceAttachment = mutation({
  args: {
    id: v.id("vouchers"),
    storageId: v.id("_storage"),
    newStorageId: v.id("_storage"),
  },
  handler: async (ctx, { id, storageId, newStorageId }) => {
    const voucher = await ctx.db.get(id);
    if (!voucher) throw new Error("Voucher not found");
    await ctx.db.patch(id, {
      attachments: voucher.attachments.map((a) => {
        const current = typeof a === "string" ? a : a.storageId;
        if (current !== storageId) return a;
        return { storageId: newStorageId, kind: typeof a === "string" ? "bill" : a.kind };
      }),
      updatedAt: Date.now(),
    });
    await record(ctx, "attachment.replace", `Document replaced on ${await describeVoucher(ctx, id)}`, {
      entity: "voucher",
      entityId: id,
    });
    await deleteUnreferencedFiles(ctx, attachmentIds(voucher.attachments.filter((doc) =>
      (typeof doc === 'string' ? doc : doc.storageId) === storageId)));
  },
});

/** Detaches one photo from a voucher and destroys the file behind it. */
export const removeAttachment = mutation({
  args: { id: v.id("vouchers"), storageId: v.id("_storage") },
  handler: async (ctx, { id, storageId }) => {
    const voucher = await ctx.db.get(id);
    if (!voucher) throw new Error("Voucher not found");
    await ctx.db.patch(id, {
      attachments: voucher.attachments.filter((a) =>
        typeof a === "string" ? a !== storageId : a.storageId !== storageId
      ),
      updatedAt: Date.now(),
    });
    await deleteUnreferencedFiles(ctx, attachmentIds(voucher.attachments.filter((doc) =>
      (typeof doc === 'string' ? doc : doc.storageId) === storageId)));
  },
});

export const remove = mutation({
  args: { id: v.id("vouchers") },
  handler: async (ctx, { id }) => {
    const voucher = await ctx.db.get(id);
    if (!voucher) return null;
    if (voucher.refNo?.startsWith('CASH-staff-pay-')) {
      const cash = await ctx.db.query('cashEntries').withIndex('by_entry_id', q => q.eq('entryId', voucher.refNo!.slice(5))).unique();
      if (!cash?.deleted) throw new Error('Reverse this payment in Cashier → Staff Payments.');
    }

    const voucherTrashId = await trashVoucher(ctx, id);
    await binBillOf(ctx, voucher, voucherTrashId);
    return voucherTrashId;
  },
});

/**
 * The bill a voucher was written from, if any: the one that names it, or —
 * for bills older than that link — the one whose BILL-n reference it carries,
 * for the same party.
 */
export async function billForVoucher(ctx: MutationCtx, voucher: Doc<"vouchers">): Promise<any | null> {
  const bills = await readBills(ctx);
  const id = String(voucher._id);
  const ref = String(voucher.refNo ?? "");
  return bills.find((b: any) => String(b?.voucherId ?? "") === id)
    ?? (ref.startsWith("BILL-")
      ? bills.find((b: any) => !b?.voucherId && b?.kind !== "quotation" && `BILL-${b?.number}` === ref &&
          (!b?.ledgerId || String(b.ledgerId) === String(voucher.partyLedgerId)))
      : undefined)
    ?? null;
}

/**
 * One writer, as Tally has it: a voucher written from a bill changes only by
 * saving the bill (billLedger.postBill), which rewrites both in one step. A
 * change made to the voucher alone left the two disagreeing — bill 76 priced
 * in the ledger at 12,600 while the bill still said 0.
 */
async function refuseIfFromBill(ctx: MutationCtx, voucher: Doc<"vouchers">) {
  const bill = await billForVoucher(ctx, voucher);
  if (bill) throw new ConvexError(`This voucher is bill ${bill.number}. Open bill ${bill.number} to change it.`);
}

/**
 * Tally's rule: the voucher is the record. Deleting one from the books takes
 * the bill it was written from to the bills' Trash with it, linked to the
 * voucher, so restoring either brings both back.
 *
 * Left behind, the bill stayed in the day book as "Posted" for an entry that
 * was gone (RCT-445, Harsh, 14 Oct 2026). Deleting the bill already took the
 * voucher; this is the other way round. `bills.remove` trashes its voucher
 * directly, so a bill is never binned twice.
 */
export async function binBillOf(ctx: MutationCtx, voucher: Doc<"vouchers">, voucherTrashId: Id<"trash"> | null) {
  if (!voucherTrashId) return;
  const bill = await billForVoucher(ctx, voucher);
  if (!bill?.id) return;

  const deletedAt = Date.now();
  const tombstone = await ctx.db.query("billTombstones")
    .withIndex("by_bill", (q) => q.eq("billId", bill.id)).unique();
  if (!tombstone) {
    await ctx.db.insert("billTombstones", {
      billId: bill.id,
      number: bill.number ? String(bill.number) : undefined,
      deletedAt,
    });
  }
  await ctx.db.insert("billsTrash", {
    billId: bill.id,
    bill,
    deletedAt,
    voucherRef: voucher.refNo ?? `BILL-${bill.number}`,
    voucherTrashId,
  });
  await dropBill(ctx, bill.id);
}

/**
 * Takes out the money that was taken with a bill, and leaves the bill.
 *
 * A sale paid on the spot is one voucher: the customer debited the bill and
 * credited what they paid, with the drawer taking that cash. When the money
 * was never actually taken — a credit sale saved as paid — deleting the
 * voucher would lose the sale too. This drops only the payment half, so the
 * sale stands and the customer owes it. A purchase paid on the spot is the
 * mirror.
 */
export const dropSettlement = mutation({
  args: { id: v.id("vouchers") },
  handler: async (ctx, { id }) => {
    const voucher = await ctx.db.get(id);
    if (!voucher) throw new Error("Voucher not found");
    const type = await ctx.db.get(voucher.typeId);
    const paidSide = type?.name === "Sale" ? "Cr" : type?.name === "Purchase" ? "Dr" : null;
    if (!paidSide) throw new Error("Only a sale or a purchase carries money taken with it.");
    const drawerSide = paidSide === "Cr" ? "Dr" : "Cr";

    const lines = await ctx.db
      .query("voucherEntries")
      .withIndex("by_voucher", (q) => q.eq("voucherId", id))
      .collect();
    const paid = lines.filter((l) => l.ledgerId === voucher.partyLedgerId && l.side === paidSide);
    const taken = round2(paid.reduce((t, l) => t + l.amount, 0));
    if (!(taken > 0)) throw new Error("Nothing was taken with this bill, so there is nothing to remove.");

    // The drawer's side of that money: Cash or Bank, as much as was taken.
    const drawers = new Set(
      (await ctx.db.query("ledgers").collect())
        .filter((l) => l.name === "Cash" || l.name === "Bank")
        .map((l) => String(l._id))
    );
    let left = taken;
    const dropped = new Set(paid.map((l) => String(l._id)));
    const trimmed = new Map<string, number>();
    for (const l of lines) {
      if (!(left > 0)) break;
      if (l.side !== drawerSide || !drawers.has(String(l.ledgerId))) continue;
      const cut = Math.min(l.amount, left);
      left = round2(left - cut);
      if (cut >= l.amount) dropped.add(String(l._id));
      else trimmed.set(String(l._id), round2(l.amount - cut));
    }
    if (left > 0) throw new Error("This voucher's cash lines do not match what was taken. Edit it instead.");

    const kept = lines
      .filter((l) => !dropped.has(String(l._id)))
      .map((l) => ({ ledgerId: l.ledgerId, side: l.side, amount: trimmed.get(String(l._id)) ?? l.amount }));
    await clearLines(ctx, id);
    await writeLines(ctx, id, voucher.date, kept);
    await ctx.db.patch(id, { updatedAt: Date.now() });

    // The bill must agree, or saving it again would take the money a second time.
    const ref = voucher.refNo ?? "";
    const bill = (await readBills(ctx)).find(
      (b) => String(b?.voucherId ?? "") === String(id) || (ref.startsWith("BILL-") && String(b?.number) === ref.slice(5))
    );
    if (bill) await writeBills(ctx, [{ ...bill, paidAmount: 0, paid: false, paidDate: undefined, updatedAt: Date.now() }]);

    await record(
      ctx,
      "voucher.unsettle",
      `Took ${money(taken)} received off ${await describeVoucher(ctx, id)} — now on credit`,
      { entity: "voucher", entityId: id }
    );
    return { removed: taken };
  },
});

/**
 * Moves a voucher and its lines to the Trash, where it can be put back.
 * Shared by `remove` and by the cash book unposting its own vouchers.
 */
export async function trashVoucher(ctx: MutationCtx, id: Id<"vouchers">) {
  const voucher = await ctx.db.get(id);
  if (!voucher) return null;
  const lines = await ctx.db
    .query("voucherEntries")
    .withIndex("by_voucher", (q) => q.eq("voucherId", id))
    .collect();

  const { _id, _creationTime, ...fields } = voucher;
  const trashId = await ctx.db.insert("trash", {
    ...fields,
    entries: lines.map((l) => ({
      ledgerId: l.ledgerId,
      side: l.side,
      amount: l.amount,
    })),
    deletedAt: Date.now(),
  });

  const named = await describeVoucher(ctx, id);
  for (const line of lines) await ctx.db.delete(line._id);
  await ctx.db.delete(id);
  await record(ctx, "voucher.delete", `Deleted ${named} → Trash`, {
    entity: "voucher",
    entityId: id,
  });

  // A W/B sale's receipt goes with it; it records nothing but that sale's cash.
  if (voucher.refNo?.startsWith("BILL-")) {
    const receipts = await ctx.db
      .query("vouchers")
      .filter((q) => q.eq(q.field("paysFor"), voucher.refNo))
      .collect();
    for (const r of receipts) await trashVoucher(ctx, r._id);
  }
  return trashId;
}

/**
 * Changes what kind of voucher this is, and rewrites its sides to match.
 *
 * A sale booked against a supplier is not a small mistake — it makes them a
 * debtor, so the bills and the payments both push the balance the same way and
 * the account runs away from you. Editing cannot fix it: a voucher's type
 * decides which side the party sits on, so the type itself has to change, and
 * the voucher takes a new number in its new series.
 */
export const retype = mutation({
  args: {
    id: v.id("vouchers"),
    to: v.union(
      v.literal("Purchase"),
      v.literal("Payment"),
      v.literal("Sale"),
      v.literal("Receipt")
    ),
    accountLedgerId: v.optional(v.id("ledgers")),
  },
  handler: async (ctx, { id, to, accountLedgerId }) => {
    const voucher = await ctx.db.get(id);
    if (!voucher) throw new Error("Voucher not found");
    if (voucher.refNo?.startsWith('CASH-staff-pay-')) throw new Error('Manage this payment in Cashier → Staff Payments.');
    await refuseIfFromBill(ctx, voucher);

    const was = await ctx.db.get(voucher.typeId);
    if (was?.name === to) return { changed: false };

    const type = await ctx.db
      .query("voucherTypes")
      .withIndex("by_name", (q) => q.eq("name", to))
      .unique();
    if (!type) throw new Error(`There is no ${to} voucher type`);

    const sides = SIDES[to];
    // The other side of the entry: whatever was named, else the account the
    // old voucher used, which is right whenever only the direction was wrong.
    const existing = await ctx.db
      .query("voucherEntries")
      .withIndex("by_voucher", (q) => q.eq("voucherId", id))
      .collect();
    const contra =
      accountLedgerId ??
      existing.find((l) => l.ledgerId !== voucher.partyLedgerId)?.ledgerId;
    if (!contra) throw new Error("Nothing to post the other side against");
    // Same reason as `edit`: retyping rewrites the voucher as a pair, and a
    // voucher that carries a counter payment is three lines, not two.
    if (existing.length > 2) {
      throw new Error(
        "This voucher has more than two lines — open the bill it came from and change it there."
      );
    }

    await clearLines(ctx, id);
    if (voucher.status === "final" && voucher.amount) {
      await writeLines(ctx, id, voucher.date, [
        { ledgerId: voucher.partyLedgerId, side: sides.party, amount: voucher.amount },
        { ledgerId: contra, side: sides.account, amount: voucher.amount },
      ]);
    }

    await ctx.db.patch(id, {
      typeId: type._id,
      voucherNo: await nextVoucherNo(ctx, type, voucher.fy),
      updatedAt: Date.now(),
    });

    const named = await describeVoucher(ctx, id);
    await record(ctx, "voucher.retype", `${was?.name ?? "Voucher"} → ${to}: ${named}`, {
      entity: "voucher",
      entityId: id,
    });
    return { changed: true, from: was?.name, to };
  },
});

/** Goods a customer handed back: their account owes that much less. */
export const createGoodsReturn = mutation({
  args: {
    date: v.number(),
    partyLedgerId: v.id("ledgers"),
    returnLedgerId: v.id("ledgers"),
    amount: v.number(),
    refNo: v.optional(v.string()),
    narration: v.optional(v.string()),
    attachments: attachmentsArg,
    typeName: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<Id<"vouchers">> => {
    if (!(args.amount > 0)) throw new Error("A goods return needs an amount");
    const type = await typeByName(ctx, args.typeName ?? "Goods Return");
    const fy = fyOf(args.date);
    const now = Date.now();
    const voucherNo = await nextVoucherNo(ctx, type, fy);

    const voucherId = await ctx.db.insert("vouchers", {
      typeId: type._id,
      voucherNo,
      fy,
      date: args.date,
      partyLedgerId: args.partyLedgerId,
      refNo: args.refNo,
      narration: args.narration,
      status: "final",
      amount: round2(args.amount),
      attachments: args.attachments ?? [],
      createdAt: now,
      updatedAt: now,
    });

    await writeLines(ctx, voucherId, args.date, [
      { ledgerId: args.returnLedgerId, side: "Dr", amount: args.amount },
      { ledgerId: args.partyLedgerId, side: "Cr", amount: args.amount },
    ]);

    const named = await describe(ctx, type.abbr, voucherNo, args.partyLedgerId, args.amount);
    await record(ctx, "voucher.create", `${type.name} ${named}`, {
      entity: "voucher",
      entityId: voucherId,
    });
    return voucherId;
  },
});

/** Sets up the return voucher types and the account they post into. */
export const setUpReturns = mutation({
  args: { pin: v.string() },
  handler: async (ctx, { pin }) => {
    requirePin(pin);
    const made: string[] = [];
    // The slips say GR, so the vouchers say GR — a label nobody has to
    // translate back into the shop's own shorthand.
    const gr = await ctx.db
      .query("voucherTypes")
      .withIndex("by_name", (q) => q.eq("name", "Goods Return"))
      .unique();
    if (gr && gr.abbr !== "GR") {
      await ctx.db.patch(gr._id, { abbr: "GR" });
      made.push("Goods Return renamed to GR");
    }
    for (const t of [
      { name: "Goods Return", abbr: "GR", sort: 5 },
      { name: "Discount", abbr: "DIS", sort: 7 },
      { name: "Expense", abbr: "EXP", sort: 8 },
      { name: "Purchase Return", abbr: "PRN", sort: 6 },
    ]) {
      const has = await ctx.db
        .query("voucherTypes")
        .withIndex("by_name", (q) => q.eq("name", t.name))
        .unique();
      if (!has) {
        await ctx.db.insert("voucherTypes", t);
        made.push(t.name);
      }
    }

    let groups = await ctx.db.query("groups").collect();
    if (!groups.some((g) => g.name === "Indirect Expenses")) {
      await ctx.db.insert("groups", {
        name: "Indirect Expenses",
        nature: "expense",
        normalSide: "Dr",
        sort: 7,
      });
      made.push("Indirect Expenses");
      groups = await ctx.db.query("groups").collect();
    }
    const ledgers = await ctx.db.query("ledgers").collect();
    const now = Date.now();
    for (const [name, groupName] of [
      ["Sales Return", "Sales Accounts"],
      ["Discount Allowed", "Sales Accounts"],
      ["Fare & Cartage", "Indirect Expenses"],
      ["Shop Expenses", "Indirect Expenses"],
      ["Purchase Return", "Purchase Accounts"],
      // The other half of a settlement discount: what a supplier knocked off
      // when the shop paid them. Credit side, like a purchase return.
      ["Discount Received", "Purchase Accounts"],
    ] as const) {
      if (ledgers.some((l) => l.name === name)) continue;
      const group = groups.find((g) => g.name === groupName);
      if (!group) continue;
      await ctx.db.insert("ledgers", {
        name,
        groupId: group._id,
        openingBalance: 0,
        openingSide: groupName === "Purchase Accounts" ? "Cr" : "Dr",
        openingAsOf: now,
        active: true,
        createdAt: now,
        updatedAt: now,
      });
      made.push(name);
    }
    return { made };
  },
});

/**
 * Puts a voucher series back in order after its abbreviation changed.
 *
 * Numbering is counted per abbreviation, so renaming a type mid-year starts a
 * fresh count under the new name and two vouchers end up wearing the same
 * number. This walks the type's vouchers in date order, renumbers them, and
 * leaves the counter where the next one should carry on.
 */
export const renumberSeries = mutation({
  args: { pin: v.string(), typeName: v.string(), fy: v.string()},
  handler: async (ctx, { pin, typeName, fy }) => {
    requirePin(pin);
    const type = await ctx.db
      .query("voucherTypes")
      .withIndex("by_name", (q) => q.eq("name", typeName))
      .unique();
    if (!type) throw new Error(`No voucher type called ${typeName}`);

    const rows = (
      await ctx.db
        .query("vouchers")
        .withIndex("by_type_fy", (q) => q.eq("typeId", type._id).eq("fy", fy))
        .collect()
    ).sort((a, b) => a.date - b.date || a.createdAt - b.createdAt);

    let no = 0;
    for (const row of rows) {
      no += 1;
      if (row.voucherNo !== no) await ctx.db.patch(row._id, { voucherNo: no });
    }

    const name = voucherCounterName(type.abbr, fy);
    const counter = await ctx.db
      .query("counters")
      .withIndex("by_name", (q) => q.eq("name", name))
      .unique();
    if (counter) await ctx.db.patch(counter._id, { value: no });
    else await ctx.db.insert("counters", { name, value: no });

    return { renumbered: rows.length, nextIs: no + 1 };
  },
});

/**
 * The paper on an account's newest voucher that has any: what a receipt or a
 * payment is most likely written against. Shown beside the form as the
 * voucher for that account opens. Null when no voucher of the account has a
 * photo or a file.
 */
export const lastPaper = query({
  args: { ledgerId: v.id("ledgers") },
  handler: async (ctx, { ledgerId }) => {
    const vouchers = await ctx.db
      .query("vouchers")
      .withIndex("by_party", (q) => q.eq("partyLedgerId", ledgerId))
      .collect();
    // A bill: a receipt or a payment carries the paper of the money, not of
    // what it is paid against, so it is passed over.
    const types = new Map((await ctx.db.query("voucherTypes").collect()).map((t) => [t._id, t.name]));
    const money = new Set(["Receipt", "Payment", "Refund", "Advance", "Contra", "Journal"]);
    const newest = vouchers
      .filter((vch) => !money.has(types.get(vch.typeId) ?? ""))
      .filter((vch) => (vch.attachments ?? []).some((a: any) => typeof a === "string" || a.kind !== "receipt"))
      .sort((a, b) => b.date - a.date || b._creationTime - a._creationTime)[0];
    if (!newest) return null;
    const type = await ctx.db.get(newest.typeId);
    return {
      voucherId: newest._id,
      date: newest.date,
      vchLabel: `${type?.abbr ?? "VCH"}-${String(newest.voucherNo).padStart(4, "0")}`,
      attachmentUrls: await describeAttachments(ctx, (newest.attachments ?? []).filter((a: any) => typeof a === "string" || a.kind !== "receipt") as never),
    };
  },
});

/**
 * Gives one voucher the next free number in its series, and nothing else
 * changes (admin only — `npx convex run --prod vouchers:giveFreshNumber`).
 * For a number the books found used twice: the later of the two moves on.
 */
export const giveFreshNumber = internalMutation({
  args: { id: v.id("vouchers") },
  handler: async (ctx, { id }) => {
    const voucher = await ctx.db.get(id);
    if (!voucher) throw new Error(`No voucher ${id}`);
    const type = await ctx.db.get(voucher.typeId);
    if (!type) throw new Error(`Voucher ${id} has no type`);
    const twin = (await ctx.db
      .query("vouchers")
      .withIndex("by_type_fy", (q) => q.eq("typeId", voucher.typeId).eq("fy", voucher.fy))
      .collect()).find((x) => x._id !== id && x.voucherNo === voucher.voucherNo);
    if (!twin) throw new Error(`${type.abbr}-${voucher.voucherNo} ${voucher.fy} is not used twice — left as it is`);
    const voucherNo = await nextVoucherNo(ctx, type, voucher.fy);
    await ctx.db.patch(id, { voucherNo, updatedAt: Date.now() });
    const from = `${type.abbr}-${String(voucher.voucherNo).padStart(4, "0")}`;
    const to = `${type.abbr}-${String(voucherNo).padStart(4, "0")}`;
    await record(ctx, "voucher.update", `Renumbered ${from} ${voucher.fy} to ${to}: ${from} was used twice`, { entity: "voucher", entityId: id });
    return { from, to };
  },
});
