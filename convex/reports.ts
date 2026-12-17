import { query } from "./lib/guarded";
import { v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { round2, signed, sideOf } from "./lib/money";
import { GRN_TYPE, allBills, billOf, isGoods } from "./lib/receipts";
import { sentAt } from "./billWhatsApp";
import { knockOffOf } from "./lib/knockOff";

/**
 * What happened first, when several vouchers share a date.
 *
 * Voucher numbers run in their own series per type, so comparing them across
 * types is meaningless — RCT-0014 is not earlier than SAL-0022, it is simply
 * the fourteenth receipt. On one day the goods move first, then anything
 * adjusting the bill, then the money: a receipt cannot precede the sale it
 * pays for, and a running balance that shows it doing so reads as nonsense.
 */
const SAME_DAY_ORDER: Record<string, number> = {
  Purchase: 1,
  Sale: 1,
  "Goods Return": 2,
  "Purchase Return": 2,
  Discount: 3,
  Receipt: 4,
  Payment: 4,
  // A refund can only follow the return that left the customer in credit.
  Refund: 4,
  Advance: 4,
  // A month falling due is the charge; any payment that day comes after it.
  Journal: 1,
};
const dayRank = (typeName?: string) => SAME_DAY_ORDER[typeName ?? ""] ?? 5;

/** The party's side that money taken with a bill lands on. */
const SETTLED_SIDE: Record<string, "Dr" | "Cr"> = { Sale: "Cr", Purchase: "Dr" };
/** The party's side a bill itself is posted on. A Goods Return goes either way (from a customer, Cr; to a supplier, Dr) and takes no money with it. */
const BILL_SIDE: Record<string, "Dr" | "Cr" | "either"> = { Sale: "Dr", Purchase: "Cr", "Goods Return": "either" };
/** Where a settlement discount is written (billLedger: allowed on a receipt, received on a payment). */
const DISCOUNT_ACCOUNTS = new Set(["Discount Allowed", "Discount Received"]);
/** Where a settlement discount is posted: allowed on a receipt, received on a payment. */
const DISCOUNT_ACCOUNT = /^Discount (Allowed|Received)$/;

async function context(ctx: QueryCtx) {
  const [ledgers, groups, types] = await Promise.all([
    ctx.db.query("ledgers").collect(),
    ctx.db.query("groups").collect(),
    ctx.db.query("voucherTypes").collect(),
  ]);
  return {
    ledgerById: new Map(ledgers.map((l) => [l._id, l])),
    groupById: new Map(groups.map((g) => [g._id, g])),
    typeById: new Map(types.map((t) => [t._id, t])),
    ledgers,
    groups,
  };
}

/**
 * Vouchers that exist only because a slip was named on the sorting side.
 *
 * Naming a bill in the sorter opens the customer's account and writes a
 * pending voucher to hang the photographs on — it carries no amount and no
 * entries, so it has never touched a balance. What it did do was appear: two
 * hundred-odd blank SAL- lines in the day book and on the customers' own
 * ledgers, for paper that has only been sorted, not yet read.
 *
 * So the books ignore them until somebody prices one. The moment an amount is
 * entered the voucher becomes final and every report treats it as the ordinary
 * sale it now is — nothing is hidden from the books, only from the pages that
 * are meant to show what has actually been entered.
 *
 * The pricing queue (`pendingBills`, and the `unpriced` count on the front
 * page) is deliberately NOT filtered: that queue is the list of these very
 * bills, and it is how they get priced.
 */
async function sortingOnly(ctx: QueryCtx): Promise<Set<string>> {
  const filed = await ctx.db.query("filing").collect();
  return new Set(filed.map((row) => String(row.voucherId)));
}

/** A voucher the books should not show yet: sorted, but not priced. */
const unpricedFromSorting = (
  vch: { _id: unknown; status: string },
  sorted: Set<string>
) => vch.status === "pending" && sorted.has(String(vch._id));

const openingSigned = (l: Doc<"ledgers">) => signed(l.openingSide, l.openingBalance);

type Attachment =
  | Id<"_storage">
  | { storageId: Id<"_storage">; kind: string; previewStorageId?: Id<"_storage"> };

/**
 * Resolves a voucher's documents for display, numbering the pages within each
 * kind — so two challan photos read "Challan 1 of 2" and "Challan 2 of 2"
 * while the invoice beside them is simply "Bill".
 */
async function urlsFor(ctx: QueryCtx, docs: Attachment[]) {
  const flat = docs.map((d) =>
    typeof d === "string"
      ? { storageId: d, kind: "bill", previewStorageId: undefined }
      : d
  );
  const counts = new Map<string, number>();
  for (const d of flat) counts.set(d.kind, (counts.get(d.kind) ?? 0) + 1);
  const seen = new Map<string, number>();

  return Promise.all(
    flat.map(async (d) => {
      const n = (seen.get(d.kind) ?? 0) + 1;
      seen.set(d.kind, n);
      const of = counts.get(d.kind)!;
      // Convex storage URLs carry no file extension, so the only honest way to
      // know a PDF from a photo is to ask the store what it holds.
      const meta = await ctx.db.system.get(d.storageId);
      return {
        storageId: d.storageId,
        kind: d.kind,
        page: n,
        pages: of,
        label: of > 1 ? `${d.kind} ${n} of ${of}` : d.kind,
        contentType: meta?.contentType ?? null,
        url: await ctx.storage.getUrl(d.storageId),
        // What to show. For a photo this is the photo itself.
        previewUrl: d.previewStorageId
          ? await ctx.storage.getUrl(d.previewStorageId)
          : await ctx.storage.getUrl(d.storageId),
      };
    })
  );
}

const vchLabel = (abbr: string, no: number) => `${abbr}-${String(no).padStart(4, "0")}`;

/**
 * One account, laid out the way a Tally ledger is: opening balance, every
 * voucher that touched it in date order, running balance, then closing —
 * with the Dr/Cr side spelled out, because the sign alone is not an answer.
 */
export const ledger = query({
  args: {
    ledgerId: v.id("ledgers"),
    from: v.optional(v.number()),
    to: v.optional(v.number()),
  },
  handler: async (ctx, { ledgerId, from, to }) => {
    const { ledgerById, typeById } = await context(ctx);
    const account = ledgerById.get(ledgerId);
    if (!account) return null;

    const lines = await ctx.db
      .query("voucherEntries")
      .withIndex("by_ledger", (q) => q.eq("ledgerId", ledgerId))
      .collect();

    const vouchers = new Map<Id<"vouchers">, Doc<"vouchers">>();
    for (const line of lines) {
      if (!vouchers.has(line.voucherId)) {
        const voucher = await ctx.db.get(line.voucherId);
        if (voucher) vouchers.set(line.voucherId, voucher);
      }
    }

    /**
     * Tally names the *other* side of the entry in Particulars — money paid to
     * a supplier came from Bank or Cash, and saying which is the point of the
     * column.
     *
     * "Other side" is taken per line, not per voucher. A sale paid on the spot
     * puts the customer on both sides of one voucher — debited for the goods,
     * credited for the money — and naming every other ledger in the voucher
     * wrote "Cash, Sales" against both lines, so neither said which it was.
     * Named by the opposite side instead, the goods line reads Sales and the
     * money line reads Cash, which is what the two lines actually are.
     *
     * For an ordinary one-sided entry the answer is unchanged: a sale's only
     * opposite line is Sales, a receipt's only opposite line is Cash.
     */
    const contra = new Map<Id<"vouchers">, { Dr: string[]; Cr: string[]; all: string[]; discount: { Dr: number; Cr: number } }>();
    await Promise.all(
      [...vouchers.keys()].map(async (voucherId) => {
        const all = await ctx.db
          .query("voucherEntries")
          .withIndex("by_voucher", (q) => q.eq("voucherId", voucherId))
          .collect();
        const others = all.filter((l) => l.ledgerId !== ledgerId);
        const named = (side: "Dr" | "Cr") => [
          ...new Set(
            others.filter((l) => l.side === side).map((l) => ledgerById.get(l.ledgerId)?.name ?? "—"),
          ),
        ];
        // The discount let go at settlement, by side, so a statement can show
        // a receipt of 30,080 as the 29,830 handed over and the 250 let off.
        const discountOn = (side: "Dr" | "Cr") =>
          round2(
            others
              .filter((l) => l.side === side && DISCOUNT_ACCOUNT.test(ledgerById.get(l.ledgerId)?.name ?? ""))
              .reduce((t, l) => t + l.amount, 0),
          );
        contra.set(voucherId, {
          Dr: named("Dr"),
          Cr: named("Cr"),
          all: [...new Set(others.map((l) => ledgerById.get(l.ledgerId)?.name ?? "—"))],
          discount: { Dr: discountOn("Dr"), Cr: discountOn("Cr") },
        });
      }),
    );
    /**
     * The knock-off a bill took off its own figure ("52,098 - 98 = 52,000"),
     * by voucher. The bill is posted at its net total; the statement shows it
     * at the gross figure with the knock-off as an "Adjusted" line of its own
     * (lib/knockOff.ts, docs/adjusted-line.md).
     */
    const billTotal = new Map<Id<"vouchers">, { off: number; total: number }>();
    await Promise.all(
      [...vouchers.values()].map(async (voucher) => {
        const ref = String(voucher.refNo ?? "");
        if (!ref.startsWith("BILL-")) return;
        const rows = await ctx.db
          .query("bills")
          .withIndex("by_number", (q) => q.eq("number", ref.slice("BILL-".length)))
          .collect();
        const bill = rows.map((r) => r.bill).find((b) => b && !b.deleted && (!b.voucherId || String(b.voucherId) === String(voucher._id)));
        const off = knockOffOf(bill);
        if (off > 0) billTotal.set(voucher._id, { off, total: round2(Number(bill.total) || 0) });
      }),
    );
    /** The knock-off to show beside this line: only the bill's own line, not the money taken with it. */
    const knockOffFor = (voucherId: Id<"vouchers">, typeName: string | undefined, side: "Dr" | "Cr", amount: number) => {
      const k = billTotal.get(voucherId);
      const billSide = BILL_SIDE[typeName ?? ""];
      if (!k || !billSide || (billSide !== "either" && billSide !== side)) return 0;
      return round2(amount) === k.total ? k.off : 0;
    };
    /** What a line of this account was posted against: the opposite side. */
    const contraFor = (voucherId: Id<"vouchers">, side: "Dr" | "Cr") => {
      const c = contra.get(voucherId);
      if (!c) return [];
      const opposite = side === "Dr" ? c.Cr : c.Dr;
      // A voucher with nothing on the opposite side cannot balance, so this is
      // only ever reached by something malformed — say everything rather than
      // nothing.
      return opposite.length ? opposite : c.all;
    };
    /** The part of a line that is a settlement discount rather than money. */
    const discountFor = (voucherId: Id<"vouchers">, side: "Dr" | "Cr", amount: number) => {
      const c = contra.get(voucherId);
      if (!c) return 0;
      return Math.min(side === "Dr" ? c.discount.Cr : c.discount.Dr, amount);
    };

    const sorted = lines
      .filter((l) => vouchers.has(l.voucherId))
      .sort((a, b) => {
        const va = vouchers.get(a.voucherId)!;
        const vb = vouchers.get(b.voucherId)!;
        // Same day: what actually happened first. The goods move, then any
        // adjustment to the bill, then the money — a receipt cannot precede
        // the sale it pays for. Only then does the order they were written in
        // break the tie; voucher numbers never can, since PUR-0040 and
        // PAY-0016 come from separate counters.
        return (
          a.date - b.date ||
          dayRank(typeById.get(va.typeId)?.name) - dayRank(typeById.get(vb.typeId)?.name) ||
          va.createdAt - vb.createdAt ||
          va.voucherNo - vb.voucherNo ||
          // Two lines of one voucher on this account: the goods and then the
          // money, in the order the posting wrote them. Left to chance, a sale
          // paid on the spot could show the credit first and the balance dip
          // into Cr for a line before coming back to nil.
          a._creationTime - b._creationTime
        );
      });

    let running = openingSigned(account);
    let openingForWindow = running;
    const rows = [];
    let debit = 0;
    let credit = 0;

    for (const line of sorted) {
      // Sorted by date, so the first line past the window ends the account —
      // and the closing balance is the balance as of `to`, not as of today.
      if (to !== undefined && line.date > to) break;

      const voucher = vouchers.get(line.voucherId)!;
      running = round2(running + signed(line.side, line.amount));

      if (from !== undefined && line.date < from) {
        // Rolls into the opening balance for the window rather than showing.
        openingForWindow = running;
        continue;
      }

      if (line.side === "Dr") debit += line.amount;
      else credit += line.amount;

      const type = typeById.get(voucher.typeId);
      rows.push({
        voucherId: voucher._id,
        date: line.date,
        vchType: type?.name ?? "—",
        vchNo: voucher.voucherNo,
        vchLabel: vchLabel(type?.abbr ?? "VCH", voucher.voucherNo),
        refNo: voucher.refNo ?? "",
        narration: voucher.narration ?? "",
        contra: contraFor(voucher._id, line.side),
        discount: discountFor(voucher._id, line.side, line.amount),
        knockOff: knockOffFor(voucher._id, type?.name, line.side, line.amount),
        side: line.side,
        amount: line.amount,
        balance: running,
        balanceSide: sideOf(running),
        commissionPaid: voucher.commissionPaid === true,
        // The money taken with a sale or a purchase, on the party's other side.
        // It can be taken out on its own, leaving the bill on credit.
        settlement: SETTLED_SIDE[type?.name ?? ""] === line.side,
        attachmentUrls: await urlsFor(ctx, voucher.attachments),
      });
    }

    const fromSorting = await sortingOnly(ctx);
    const pending = (
      await ctx.db
        .query("vouchers")
        .withIndex("by_party", (q) => q.eq("partyLedgerId", ledgerId))
        .collect()
    ).filter((vch) => vch.status === "pending" && !unpricedFromSorting(vch, fromSorting));

    /**
     * Deliveries from this supplier. They carry no entries, so they never touch
     * the running balance — they sit among the rows on their dates, the open
     * ones waiting for a bill and the billed ones naming the purchase.
     */
    const received = [];
    for (const vch of await ctx.db
      .query("vouchers")
      .withIndex("by_party", (q) => q.eq("partyLedgerId", ledgerId))
      .collect()) {
      if (vch.status !== "received") continue;
      const billed = vch.billedIn ? await ctx.db.get(vch.billedIn) : null;
      received.push({
        ...vch,
        vchLabel: vchLabel(typeById.get(vch.typeId)?.abbr ?? "GRN", vch.voucherNo),
        vchType: typeById.get(vch.typeId)?.name ?? "Goods Received",
        open: !billed,
        billedLabel: billed
          ? vchLabel(typeById.get(billed.typeId)?.abbr ?? "PUR", billed.voucherNo)
          : null,
        attachmentUrls: await urlsFor(ctx, vch.attachments),
      });
    }

    // When each sale went to the customer's WhatsApp (convex/billWhatsApp.ts).
    const onWhatsApp = await sentAt(ctx, rows.map((r) => r.voucherId));

    return {
      account,
      received,
      opening: Math.abs(openingForWindow),
      openingSide: sideOf(openingForWindow),
      openingAsOf: account.openingAsOf,
      rows: rows.map((r) => ({ ...r, whatsappAt: onWhatsApp.get(String(r.voucherId)) ?? null })),
      totals: { debit: round2(debit), credit: round2(credit) },
      closing: Math.abs(running),
      closingSide: sideOf(running),
      pendingCount: pending.length,
      pending: await Promise.all(
        pending.map(async (vch) => ({
          ...vch,
          // Without this the queue had no voucher number to show, and the
          // viewer drew an empty badge where PUR-0034 belongs.
          vchLabel: vchLabel(
            typeById.get(vch.typeId)?.abbr ?? "VCH",
            vch.voucherNo
          ),
          vchType: typeById.get(vch.typeId)?.name ?? "—",
          attachmentUrls: await urlsFor(ctx, vch.attachments),
        }))
      ),
    };
  },
});

/** Every voucher, newest work first — Tally's Day Book. */
/**
 * Every advance on the books, newest first: money taken from a customer
 * before the sale, or paid to a supplier before their bill. Which way it went
 * is read off the party's own line — credited, it came in from them; debited,
 * it went out to them.
 */
export const advances = query({
  args: {},
  handler: async (ctx) => {
    const { ledgerById, typeById, groupById } = await context(ctx);
    const type = [...typeById.values()].find((t) => t.name === "Advance");
    if (!type) return [];
    const all = await ctx.db.query("vouchers").withIndex("by_date").order("desc").collect();
    const bills = await allBills(ctx);

    // Each party's balance now. Zero means the advance has been used up — the
    // goods went, or the bill came — and the party's work is done.
    const balanceOf = new Map<string, number>();
    for (const vch of all) {
      if (vch.typeId !== type._id || balanceOf.has(vch.partyLedgerId)) continue;
      const account = ledgerById.get(vch.partyLedgerId);
      const lines = await ctx.db
        .query("voucherEntries")
        .withIndex("by_ledger", (q) => q.eq("ledgerId", vch.partyLedgerId))
        .collect();
      balanceOf.set(
        vch.partyLedgerId,
        round2((account ? openingSigned(account) : 0) + lines.reduce((t, l) => t + signed(l.side, l.amount), 0)),
      );
    }

    return Promise.all(
      all
        .filter((vch) => vch.typeId === type._id)
        .map(async (vch) => {
          const lines = await ctx.db
            .query("voucherEntries")
            .withIndex("by_voucher", (q) => q.eq("voucherId", vch._id))
            .collect();
          const party = ledgerById.get(vch.partyLedgerId);
          const own = lines.find((l) => l.ledgerId === vch.partyLedgerId);
          return {
            _id: vch._id,
            date: vch.date,
            vchLabel: vchLabel(type.abbr, vch.voucherNo),
            party: party?.name ?? "—",
            partyLedgerId: vch.partyLedgerId,
            partyGroup: party ? groupById.get(party.groupId)?.name ?? "" : "",
            direction: own?.side === "Dr" ? "paid" : "received",
            via: lines
              .filter((l) => l.ledgerId !== vch.partyLedgerId)
              .map((l) => ledgerById.get(l.ledgerId)?.name ?? "—"),
            refNo: vch.refNo ?? "",
            narration: vch.narration ?? "",
            amount: vch.amount ?? 0,
            billId: billOf(bills, vch)?.id ?? null,
            partyBalance: Math.abs(balanceOf.get(vch.partyLedgerId) ?? 0),
            partySide: sideOf(balanceOf.get(vch.partyLedgerId) ?? 0),
            settled: Math.abs(balanceOf.get(vch.partyLedgerId) ?? 0) < 0.5,
            // Photos of the slip, for the paperclip, as the ledger lines carry.
            attachmentUrls: await urlsFor(ctx, vch.attachments),
          };
        })
    );
  },
});

export const dayBook = query({
  args: { from: v.optional(v.number()), to: v.optional(v.number()) },
  handler: async (ctx, { from, to }) => {
    const { ledgerById, typeById, groupById } = await context(ctx);
    const sorted = await sortingOnly(ctx);
    const all = await ctx.db.query("vouchers").withIndex("by_date").collect();
    const inWindow = all.filter(
      (vch) =>
        (from === undefined || vch.date >= from) &&
        (to === undefined || vch.date <= to) &&
        // A slip that has only been sorted is not a day's work yet.
        !unpricedFromSorting(vch, sorted)
    );
    inWindow.sort(
      (a, b) =>
        a.date - b.date ||
        dayRank(typeById.get(a.typeId)?.name) - dayRank(typeById.get(b.typeId)?.name) ||
        a.createdAt - b.createdAt ||
        a.voucherNo - b.voucherNo
    );

    // A delivery has no amount to show, so it is known by what came: the
    // first thing on its slip, and how many. Bills are read only on a day that
    // has one.
    const isGrn = (vch: Doc<"vouchers">) => typeById.get(vch.typeId)?.name === GRN_TYPE;
    const bills = inWindow.some(isGrn) ? await allBills(ctx) : [];
    const firstItem = (vch: Doc<"vouchers">) => {
      const goods = (billOf(bills, vch)?.items ?? []).filter(isGoods);
      if (!goods.length) return undefined;
      const i = goods[0];
      const qty = Number(i.qty) || 0;
      return {
        text: [String(i.description).trim(), qty ? `${qty} ${String(i.unit ?? "").trim()}`.trim() : ""]
          .filter(Boolean)
          .join(" · "),
        more: goods.length - 1,
        // How many came in all, by unit: "7 Pc", or "6 Pc + 2 Sht" when mixed.
        count: [...goods.reduce((m: Map<string, number>, g: any) => {
          const u = String(g.unit ?? "").trim();
          return m.set(u, (m.get(u) ?? 0) + (Number(g.qty) || 0));
        }, new Map<string, number>())]
          .filter(([, n]) => n > 0)
          .map(([u, n]) => `${n} ${u}`.trim())
          .join(" + "),
      };
    };

    return Promise.all(
      inWindow.map(async (vch) => {
        const type = typeById.get(vch.typeId);
        const lines = await ctx.db
          .query("voucherEntries")
          .withIndex("by_voucher", (q) => q.eq("voucherId", vch._id))
          .collect();
        return {
          contra: lines
            .filter((l) => l.ledgerId !== vch.partyLedgerId)
            .map((l) => ledgerById.get(l.ledgerId)?.name ?? "—"),
          _id: vch._id,
          date: vch.date,
          // When it was written, as against the date on it — the day book lists
          // the latest entry first, whatever day the bill itself is dated.
          createdAt: vch.createdAt,
          vchType: type?.name ?? "—",
          vchLabel: vchLabel(type?.abbr ?? "VCH", vch.voucherNo),
          party: ledgerById.get(vch.partyLedgerId)?.name ?? "—",
          partyLedgerId: vch.partyLedgerId,
          // Which side the party is on — a goods return can be either.
          partyGroup: groupById.get(ledgerById.get(vch.partyLedgerId)?.groupId as never)?.name,
          refNo: vch.refNo ?? "",
          narration: vch.narration ?? "",
          amount: vch.amount,
          status: vch.status,
          // Money taken with the bill: on a sale paid at the counter the
          // customer is debited the bill and credited what they handed over,
          // on the one voucher. A purchase paid on the spot is the mirror.
          settled: SETTLED_SIDE[type?.name ?? ""]
            ? round2(
                lines
                  .filter((l) => l.ledgerId === vch.partyLedgerId && l.side === SETTLED_SIDE[type!.name])
                  .reduce((t, l) => t + l.amount, 0)
              )
            : 0,
          // Let off when the account was settled (Discount Received on a
          // payment, Allowed on a receipt). The voucher clears the party for
          // money and discount together; the day paper lists only the money
          // that moved (owner, 5 Dec 2026: Bijay 9,586 less 166, paid 9,420).
          discount: round2(
            lines
              .filter((l) => DISCOUNT_ACCOUNTS.has(ledgerById.get(l.ledgerId)?.name ?? ""))
              .reduce((t, l) => t + l.amount, 0)
          ),
          firstItem: isGrn(vch) ? firstItem(vch) : undefined,
          attachmentUrls: await urlsFor(ctx, vch.attachments),
        };
      })
    );
  },
});

/**
 * One side of the party ledgers, folded from the entries: creditors (what the
 * shop owes) or debtors (what the shop is owed). Both are running accounts —
 * no receipt is allocated against a particular bill, because neither the
 * suppliers' statements nor the shop's own slips work that way.
 */
export async function partyRows(ctx: QueryCtx, groupName: string) {
  const { ledgers, groupById } = await context(ctx);
  const parties = ledgers.filter((l) => groupById.get(l.groupId)?.name === groupName);

  const allLines = await ctx.db.query("voucherEntries").collect();
  const byLedger = new Map<string, typeof allLines>();
  for (const line of allLines) {
    const key = line.ledgerId as string;
    if (!byLedger.has(key)) byLedger.set(key, []);
    byLedger.get(key)!.push(line);
  }

  // Sorted-but-unpriced slips are left out here too, so a party's "3 pending"
  // badge can never disagree with the empty list behind it.
  const sorted = await sortingOnly(ctx);
  const pendingAll = (
    await ctx.db
      .query("vouchers")
      .withIndex("by_status", (q) => q.eq("status", "pending"))
      .collect()
  ).filter((vch) => !unpricedFromSorting(vch, sorted));

  return parties.map((account) => {
    const lines = byLedger.get(account._id as string) ?? [];
    const debits = lines.filter((l) => l.side === "Dr").reduce((t, l) => t + l.amount, 0);
    const credits = lines.filter((l) => l.side === "Cr").reduce((t, l) => t + l.amount, 0);
    const closingSignedValue = round2(
      openingSigned(account) + lines.reduce((t, l) => t + signed(l.side, l.amount), 0)
    );
    return {
      ledger: account,
      opening: account.openingBalance,
      openingSide: account.openingSide,
      debits: round2(debits),
      credits: round2(credits),
      closing: Math.abs(closingSignedValue),
      closingSide: sideOf(closingSignedValue),
      signedClosing: closingSignedValue,
      pendingCount: pendingAll.filter((p) => p.partyLedgerId === account._id).length,
      voucherCount: new Set(lines.map((l) => l.voucherId)).size,
      // The latest bill or payment, for a list sorted by recent activity.
      lastDate: lines.reduce((t, l) => Math.max(t, l.date), 0) || null,
    };
  });
}

/** Finished with: nothing owed either way, and no bill left unpriced. */
const settled = (r: { signedClosing: number; pendingCount: number }) =>
  Math.abs(r.signedClosing) < 0.005 && r.pendingCount === 0;

function partyTotals(rows: Awaited<ReturnType<typeof partyRows>>) {
  // Netted, not added up in absolute terms: a party on the wrong side of their
  // usual balance reduces the total rather than adding to it.
  const net = round2(rows.reduce((t, r) => t + r.signedClosing, 0));
  return {
    debits: round2(rows.reduce((t, r) => t + r.debits, 0)),
    credits: round2(rows.reduce((t, r) => t + r.credits, 0)),
    closing: Math.abs(net),
    closingSide: sideOf(net),
    pendingCount: rows.reduce((t, r) => t + r.pendingCount, 0),
  };
}

/**
 * What each supplier sold the shop in the last 365 days: their purchase bills
 * less what went back to them, by supplier. SRT's older bills, entered off
 * their own statement, are purchases too and count the same way.
 */
async function boughtLastYear(ctx: QueryCtx) {
  const from = Date.now() - 365 * 24 * 60 * 60 * 1000;
  const types = await ctx.db.query("voucherTypes").collect();
  const sign = new Map<string, number>();
  for (const t of types) {
    if (t.name === "Purchase") sign.set(t._id as string, 1);
    if (t.name === "Purchase Return") sign.set(t._id as string, -1);
  }
  const bought = new Map<string, number>();
  for (const [typeId, s] of sign) {
    const vouchers = await ctx.db
      .query("vouchers")
      .withIndex("by_type_fy", (q) => q.eq("typeId", typeId as Id<"voucherTypes">))
      .collect();
    for (const vch of vouchers) {
      if (vch.status !== "final" || !vch.amount || vch.date < from) continue;
      const key = vch.partyLedgerId as string;
      bought.set(key, (bought.get(key) ?? 0) + s * vch.amount);
    }
  }
  return bought;
}

/** What the shop owes — Tally's Outstanding Payables. */
export const outstanding = query({
  args: {},
  handler: async (ctx) => {
    const [parties, bought] = await Promise.all([
      partyRows(ctx, "Sundry Creditors"),
      boughtLastYear(ctx),
    ]);
    const rows = parties.map((r) => ({ ...r, boughtYear: round2(bought.get(r.ledger._id as string) ?? 0) }));
    // Whatever still needs doing comes first; settled accounts fall to the
    // bottom, where they can be scrolled past rather than read.
    rows.sort(
      (a, b) =>
        Number(settled(a)) - Number(settled(b)) || a.signedClosing - b.signedClosing
    );
    return { rows, totals: partyTotals(rows) };
  },
});

/** What the shop is owed — the customers running on credit. */
export const receivables = query({
  args: {},
  handler: async (ctx) => {
    const rows = await partyRows(ctx, "Sundry Debtors");
    rows.sort(
      (a, b) =>
        Number(settled(a)) - Number(settled(b)) || b.signedClosing - a.signedClosing
    );
    return { rows, totals: partyTotals(rows) };
  },
});

/**
 * The number that identifies a bill within one party's own series.
 *
 * Refs arrive both ways: "MS/2147/26-27" off a printed invoice, and a bare
 * "57" off a handwritten slip. In the printed form the financial year comes
 * along for the ride, so the bill number is the longest run of digits in the
 * ref — 2147, not the 26 or the 27 beside it.
 */
const billNo = (ref?: string) =>
  (String(ref ?? "").match(/\d+/g) ?? []).sort(
    (a, b) => b.length - a.length || Number(b) - Number(a)
  )[0] ?? "";

/**
 * Vouchers already in the books that look like the same bill as this one.
 *
 * A bill gets photographed into the queue and then, days later, entered again
 * off the supplier's statement — and the pending copy sits there for good,
 * because nothing ever told anyone it had been dealt with.
 *
 * The voucher type always has to agree, on every arm below. That is not
 * fussiness: a sale and the receipt against it carry the *same slip number*
 * quite properly, and seven such pairs sit in these books — ignoring type
 * would call every one of them a duplicate.
 *
 * What the match rests on is returned with it, because the three arms are not
 * equally sure of themselves and the queue is no use if it cries wolf:
 *
 * - `ref`  — same party, same bill number. As near certain as this gets.
 * - `slip` — same bill number and the same day, but a different party. The
 *   party is the field that gets misread (see src/lib/match.js: two customers
 *   can be one pen-stroke apart), so this is worth raising. It has to be the
 *   same day: slip numbers do come round again on these books — 04, 37, 59,
 *   64, 87 and 100 each sit on two unrelated sales weeks apart — and only the
 *   date tells a repeat from a re-entry.
 * - `date` — neither voucher carries a number at all, same party, same day.
 *   A question rather than a finding.
 */
type Twin = { voucher: Doc<"vouchers">; on: "ref" | "slip" | "date" };

function twinsOf(vch: Doc<"vouchers">, all: Doc<"vouchers">[]): Twin[] {
  const no = billNo(vch.refNo);
  const twins: Twin[] = [];

  for (const other of all) {
    if (other._id === vch._id) continue;
    if (other.typeId !== vch.typeId) continue;

    const otherNo = billNo(other.refNo);
    const sameParty = other.partyLedgerId === vch.partyLedgerId;
    const sameDay = other.date === vch.date;

    if (no && otherNo === no) {
      if (sameParty) twins.push({ voucher: other, on: "ref" });
      else if (sameDay) twins.push({ voucher: other, on: "slip" });
      continue;
    }
    if (!no && !otherNo && sameParty && sameDay) twins.push({ voucher: other, on: "date" });
  }

  return twins;
}

/** Bills filed without an amount — the queue that Tally has no place for. */
export const pendingBills = query({
  args: {},
  handler: async (ctx) => {
    const { ledgerById, typeById } = await context(ctx);
    // Every voucher, not just the pending ones: what makes this queue hard to
    // work is not knowing whether a bill is already in the books.
    const all = await ctx.db.query("vouchers").withIndex("by_date").collect();
    const pending = all.filter((vch) => vch.status === "pending");
    pending.sort((a, b) => a.date - b.date);
    return Promise.all(
      pending.map(async (vch) => ({
        _id: vch._id,
        date: vch.date,
        vchLabel: vchLabel(typeById.get(vch.typeId)?.abbr ?? "VCH", vch.voucherNo),
        party: ledgerById.get(vch.partyLedgerId)?.name ?? "—",
        partyLedgerId: vch.partyLedgerId,
        refNo: vch.refNo ?? "",
        narration: vch.narration ?? "",
        attachmentUrls: await urlsFor(ctx, vch.attachments),
        alreadyIn: twinsOf(vch, all).map(({ voucher: twin, on }) => ({
          _id: twin._id,
          vchLabel: vchLabel(typeById.get(twin.typeId)?.abbr ?? "VCH", twin.voucherNo),
          date: twin.date,
          amount: twin.amount ?? null,
          refNo: twin.refNo ?? "",
          party: ledgerById.get(twin.partyLedgerId)?.name ?? "—",
          partyLedgerId: twin.partyLedgerId,
          status: twin.status,
          on,
        })),
      }))
    );
  },
});

/**
 * Proof the books are square: every ledger's closing balance, by side.
 *
 * Every voucher balances — the mutations refuse one that does not — so the only
 * thing that can leave this report lopsided is the opening balances, which were
 * taken from the suppliers' statements with no contra side to enter them
 * against. Tally shows exactly that as "Difference in Opening Balances", and so
 * does this; with that line in, the totals agree.
 */
export const trialBalance = query({
  args: {},
  handler: async (ctx) => {
    const { ledgers, groupById } = await context(ctx);
    const lines = await ctx.db.query("voucherEntries").collect();

    const byLedger = new Map<string, typeof lines>();
    for (const line of lines) {
      const key = line.ledgerId as string;
      if (!byLedger.has(key)) byLedger.set(key, []);
      byLedger.get(key)!.push(line);
    }

    // Cash and bank are not being kept yet — only money going out is booked, so
    // their balances would be a half-story. They are left out of the report and
    // their net shown on one line, which is the only way the totals can still
    // be true.
    const NOT_KEPT = ["Cash-in-Hand", "Bank Accounts"];

    const all = ledgers
      .map((account) => {
        const mine = byLedger.get(account._id as string) ?? [];
        const bal = round2(
          openingSigned(account) +
            mine.reduce((t, l) => t + signed(l.side, l.amount), 0)
        );
        return {
          ledgerId: account._id,
          name: account.name,
          group: groupById.get(account.groupId)?.name ?? "—",
          debit: bal > 0 ? bal : 0,
          credit: bal < 0 ? -bal : 0,
        };
      })
      .filter((r) => r.debit !== 0 || r.credit !== 0);

    const rows = all.filter((r) => !NOT_KEPT.includes(r.group));
    const held = all.filter((r) => NOT_KEPT.includes(r.group));
    const heldNet = round2(held.reduce((t, r) => t + r.debit - r.credit, 0));
    const notMaintained = {
      debit: heldNet > 0 ? heldNet : 0,
      credit: heldNet < 0 ? -heldNet : 0,
      count: held.length,
    };

    rows.sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));

    // The openings net to a credit; the balancing figure sits opposite them.
    const openingNet = round2(ledgers.reduce((t, l) => t + openingSigned(l), 0));
    const openingDifference = {
      debit: openingNet < 0 ? -openingNet : 0,
      credit: openingNet > 0 ? openingNet : 0,
    };

    const debit = round2(
      rows.reduce((t, r) => t + r.debit, 0) + openingDifference.debit + notMaintained.debit
    );
    const credit = round2(
      rows.reduce((t, r) => t + r.credit, 0) + openingDifference.credit + notMaintained.credit
    );

    return {
      rows,
      openingDifference,
      notMaintained,
      debit,
      credit,
      difference: round2(debit - credit),
    };
  },
});

/**
 * The shop's front page, in one question.
 *
 * Home used to ask six separate queries and each of them walked the whole
 * ledger, so opening the panel took six passes over the same three tables to
 * answer things that share every one of their reads. This does the walk once.
 *
 * It answers only what the front page shows: the day, the two directions money
 * is owed, twelve months of trade, and who the largest balances belong to.
 * Anything more detailed is a screen of its own, and this should not grow into
 * a second copy of those.
 */
export const dashboard = query({
  args: {
    from: v.number(),
    to: v.number(),
    months: v.optional(v.number()),
    // This month so far, and last month up to the same day, for comparing.
    monthFrom: v.optional(v.number()),
    lastMonthFrom: v.optional(v.number()),
    lastMonthTo: v.optional(v.number()),
  },
  handler: async (ctx, { from, to, months, monthFrom, lastMonthFrom, lastMonthTo }) => {
    const { ledgers, groupById, typeById } = await context(ctx);
    const [vouchers, lines] = await Promise.all([
      ctx.db.query("vouchers").collect(),
      ctx.db.query("voucherEntries").collect(),
    ]);

    // ── the day ──────────────────────────────────────────────────────────
    const today = vouchers.filter((v) => v.date >= from && v.date <= to && v.status === "final");
    const sumOf = (name: string) =>
      round2(today.filter((v) => typeById.get(v.typeId)?.name === name)
        .reduce((t, v) => t + (v.amount ?? 0), 0));
    // An advance is money in from a customer or out to a supplier, so it is
    // counted with the day's receipts or payments by whose account it is on.
    const supplierIds = new Set(ledgers
      .filter((l) => groupById.get(l.groupId)?.name === "Sundry Creditors")
      .map((l) => l._id as string));
    const advances = (paid: boolean) =>
      round2(today.filter((v) => typeById.get(v.typeId)?.name === "Advance"
        && supplierIds.has(v.partyLedgerId as string) === paid)
        .reduce((t, v) => t + (v.amount ?? 0), 0));

    // ── a span of days: sales, money in, money out ────────────────────────
    const finals = vouchers.filter((v) => v.status === "final");
    const spanOf = (start: number, end: number) => {
      const inSpan = finals.filter((v) => v.date >= start && v.date <= end);
      const total = (name: string, supplier?: boolean) => round2(inSpan
        .filter((v) => typeById.get(v.typeId)?.name === name &&
          (supplier === undefined || supplierIds.has(v.partyLedgerId as string) === supplier))
        .reduce((t, v) => t + (v.amount ?? 0), 0));
      return {
        sales: total("Sale"),
        received: round2(total("Receipt") + total("Advance", false)),
        paid: round2(total("Payment") + total("Advance", true)),
      };
    };

    /**
     * When each kind of entry was last written, by the date on it. The books are
     * typed up after the day, so "today: 0" says nothing; how far behind they are
     * is what the counter needs to see.
     */
    const lastOf = (name: string) => finals
      .filter((v) => typeById.get(v.typeId)?.name === name && v.date <= to)
      .reduce<number | null>((at, v) => (at === null || v.date > at ? v.date : at), null);

    // ── twelve months of trade, oldest first ─────────────────────────────
    const span = months ?? 12;
    const edge = new Date(to);
    const series: { ym: string; label: string; sales: number; purchases: number }[] = [];
    const slot = new Map<string, number>();
    for (let back = span - 1; back >= 0; back--) {
      const d = new Date(Date.UTC(edge.getUTCFullYear(), edge.getUTCMonth() - back, 1));
      const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      slot.set(ym, series.length);
      series.push({
        ym,
        // "Apr" is enough on an axis; the year rides on the tooltip.
        label: d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" }),
        sales: 0,
        purchases: 0,
      });
    }
    /**
     * A supplier's old statement copied in goes through its own "... Old History"
     * account (SRT, Nov 2026). Those lines are a year of someone else's ledger in a
     * single day's typing, not the shop's trade month by month, so the chart leaves
     * them out.
     */
    const history = new Set(ledgers.filter((l) => /old history$/i.test(l.name)).map((l) => l._id as string));
    const historical = new Set(lines.filter((l) => history.has(l.ledgerId as string)).map((l) => l.voucherId as string));
    for (const voucher of vouchers) {
      if (voucher.status !== "final" || !voucher.amount) continue;
      if (historical.has(voucher._id as string)) continue;
      const d = new Date(voucher.date);
      const at = slot.get(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
      if (at === undefined) continue;
      const name = typeById.get(voucher.typeId)?.name;
      if (name === "Sale") series[at].sales = round2(series[at].sales + voucher.amount);
      else if (name === "Purchase") series[at].purchases = round2(series[at].purchases + voucher.amount);
    }

    // ── who owes, and who is owed ────────────────────────────────────────
    const byLedger = new Map<string, number>();
    for (const line of lines) {
      const key = line.ledgerId as string;
      byLedger.set(key, (byLedger.get(key) ?? 0) + signed(line.side, line.amount));
    }
    const balances = ledgers.map((account) => ({
      ledgerId: account._id,
      name: account.name,
      group: groupById.get(account.groupId)?.name ?? "—",
      signed: round2(openingSigned(account) + (byLedger.get(account._id as string) ?? 0)),
    }));

    const debtors = balances.filter((b) => b.group === "Sundry Debtors");
    const creditors = balances.filter((b) => b.group === "Sundry Creditors");
    // The last money each party paid, or was paid: how long a balance has sat.
    const lastMoney = new Map<string, number>();
    for (const voucher of finals) {
      const name = typeById.get(voucher.typeId)?.name;
      if (name !== "Receipt" && name !== "Payment" && name !== "Advance") continue;
      const key = voucher.partyLedgerId as string;
      if (voucher.date > (lastMoney.get(key) ?? 0)) lastMoney.set(key, voucher.date);
    }
    const top = (rows: typeof balances, sign: 1 | -1) =>
      rows.filter((r) => r.signed * sign > 0)
        .sort((a, b) => (b.signed - a.signed) * sign)
        .slice(0, 6)
        .map((r) => ({
          ledgerId: r.ledgerId, name: r.name, amount: Math.abs(r.signed),
          lastMoney: lastMoney.get(r.ledgerId as string) ?? null,
        }));
    const pending = vouchers.filter((v) => v.status === "pending");

    return {
      day: {
        sales: sumOf("Sale"),
        purchases: sumOf("Purchase"),
        received: round2(sumOf("Receipt") + advances(false)),
        paid: round2(sumOf("Payment") + advances(true)),
        entries: today.length,
      },
      /**
       * Owed each way, gross — not netted against each other.
       *
       * The party reports net every balance into one figure, which turns
       * ₹2.35L owed by customers and ₹2.02L of customer money held against no
       * bill into a single "₹32,635 receivable" that is true of nobody. A
       * front page has to show both sides or it is worse than showing neither.
       */
      receivable: round2(debtors.reduce((t, r) => t + Math.max(r.signed, 0), 0)),
      payable: round2(creditors.reduce((t, r) => t + Math.max(-r.signed, 0), 0)),
      // Money taken from a customer with no sale behind it, and the same the
      // other way round — advances, or a bill somebody has not written up.
      customerCredit: round2(debtors.reduce((t, r) => t + Math.max(-r.signed, 0), 0)),
      supplierAdvance: round2(creditors.reduce((t, r) => t + Math.max(r.signed, 0), 0)),
      months: series,
      topOwing: top(debtors, 1),
      topOwed: top(creditors, -1),
      unpriced: pending.length,
      // The oldest of them, so a backlog reads as one, not as today's work.
      unpricedSince: pending.reduce<number | null>((at, v) => (at === null || v.date < at ? v.date : at), null),
      last: { sale: lastOf("Sale"), receipt: lastOf("Receipt"), payment: lastOf("Payment") },
      month: monthFrom === undefined ? null : spanOf(monthFrom, to),
      lastMonth: lastMonthFrom === undefined || lastMonthTo === undefined ? null : spanOf(lastMonthFrom, lastMonthTo),
    };
  },
});

/**
 * The shop's quotations, for the accounts app to leaf through on a phone:
 * every one given (a mechanic's visit order is not one), newest first, with
 * its goods lines, total and photos — and whether it is still open or became
 * a sale, and which bill. Only what the screen shows, not every bill.
 */
export const quotations = query({
  args: {},
  handler: async (ctx) => {
    const bills = (await allBills(ctx))
      .filter((b: any) => (b?.kind === "quotation" && !b?.workOrder) || b?.fromQuote)
      .sort((a: any, b: any) =>
        String(b.date ?? "").localeCompare(String(a.date ?? "")) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    return Promise.all(bills.map(async (b: any) => {
      const open = b.kind === "quotation";
      return {
        id: String(b.id),
        label: `QTN-${String((open ? b.number : b.fromQuote) ?? "").replace(/^Q-/i, "")}`,
        date: String(b.date ?? ""),
        customerName: String(b.customerName ?? ""),
        customerPhone: String(b.customerPhone ?? ""),
        lines: (Array.isArray(b.items) ? b.items : []).filter(isGoods).map((i: any) => ({
          description: String(i.description ?? ""),
          qty: Number(i.qty) || 0,
          unit: String(i.unit ?? ""),
          amount: Number(i.amount) || 0,
        })),
        total: round2(Number(b.total) || 0),
        notes: String(b.notes ?? ""),
        open,
        soldAs: open ? null : String(b.number ?? ""),
        attachmentUrls: await urlsFor(ctx, b.attachments ?? []),
      };
    }));
  },
});
