# A bill's knock-off shows as its own "Adjusted" line

Owner, 17 Dec 2026: "show 98 as separate line like adjusted, do in all ledgers".

A slip often takes something off its own figure: "52,098 - 98 = 52,000", a
discount, or a round-down to a round number. The bill is saved with that
knock-off as a line of its own (the worked-out Discount from `offValue`, or a
Roundup below zero) and posts to the books at its **net** total, one line on
the party's account.

Every ledger now shows it the way the slip reads:

| Date | Type | Particulars | Debit | Credit | Balance |
|---|---|---|---|---|---|
| 12 Dec | Sale | Sales | 52,098.00 | | 52,098.00 Dr |
| 12 Dec | Adjusted | 52,098.00 less 98.00 | | 98.00 | 52,000.00 Dr |
| 12 Dec | Receipt | Cash | | 52,000.00 | 0.00 |

## How it works

It is a display split, not a posting. Nothing in the books changed, so every
balance is the same as before, the Sales account still shows what was sold
for, and GST still reads the taxable value after the discount.

- `convex/lib/knockOff.ts` `knockOffOf(bill)`: rupees the bill knocked off. It
  counts a negative line that is the worked-out Discount (`auto: 'discount'`),
  a Roundup below zero (`auto: 'round'` or `isRoundup`), a line flagged
  `isDiscount`, or a hand line named Discount / Less / Round off / Adjusted. Not
  counted: "Less B/f" (old dues taken back out of a paper total), any other
  negative line (a fare given back), a round-up above zero, and money slips
  (receipts and payments have their own settlement Discount line).
- `convex/reports.ts` `ledger`: each row carries `knockOff`, on the bill's own
  line only (Sale Dr, Purchase Cr, Goods Return either way), found through the
  voucher's `BILL-n` reference; the money taken with the bill carries 0.
- `src/features/ledger/lib/format.js` `entryParts`: a row with a knock-off
  becomes the bill at its gross figure, then an Adjusted line on the other side.
  `statementLines` (printed statement, print packet, the PDF sent on WhatsApp),
  `withDiscountLines` (the panel ledger, its due slip, the mobile panel) and
  `shownTotals` (the Debit / Credit totals, which take the knock-off on both
  sides so the columns still add up) all go through it.
- `khata-web/src/App.jsx` `withAdjusted`: the same split in the Khata phone app.

The Adjusted line has no edit or delete of its own: it is changed with the bill
above it (open the bill, change the discount).

## Already done by hand

BILL-1461 (17 Dec 2026, before this) was put right by hand: the sale raised to
52,098 and a separate Discount voucher of 98. It already shows two lines (the
second reads "Discount", against Discount Allowed). Do not do this by hand any
more: save the bill with its discount (`npm run queue -- post ... --off 98`) and
the ledger shows the Adjusted line by itself.

Tests: `tests/adjustedLine.test.ts`.
