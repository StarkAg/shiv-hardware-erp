# Day Check: the end of a day's entering

The owner's flow (29 Nov 2026): first post everything in the voucher queue, then
confirm the day's entries against the Day Book and the photo of the paper cash
register, and list anything that does not agree. It is one screen in the panel,
**Transactions → Day Check** (`/day-check`, `src/features/daycheck/DayCheck.tsx`).

## 1. Post all

Every bill photo in the voucher queue (shot on the voucher phone, read by
`ai.readVoucher`) that was read clearly is posted as its voucher, with its
photos, by the same server call the bill form's Save uses (`billLedger.postBill`),
and taken off the queue. "Clearly" is `holdBack` in `src/lib/dayCheck.ts`: read,
its kind known, the party an account already in the books and on the right side,
a date read and not after today, and an amount.

**No AI reading since 8 Dec 2026** (owner: "remove this automatic AI API,
because now you will post yourself"). A new photo is no longer read by
`ai.readVoucher`, and Day Check no longer sends held bills to `ai:settleVoucher`.
Claude reads each photo by eye and posts it from the command line
(`docs/post-all.md`); a new photo waits under "Waiting for Claude". A tile's
Read again in the bill form still asks for one reading by hand. Bills read before
that day keep their readings, and Post all still posts any read clearly.

## 2. The register pages

The day's register page photos are added (several days at once is fine). Each is
read by the Cashier's own reader (`ai.readCashPage`) and dated from the date
written at its top; a date not read, or read wrong, is put right under the photo.
Nothing is saved: the photos are read and let go, and nothing goes to the Cashier.

## 3. The check, by AI

Each date's register readings and its Day Book go to `ai:checkDay` as text
(`convex/lib/dayCheckAi.ts`), which matches them as an accountant would and
lists every disagreement in plain words, marking the tea and staff lines as
expected. The pairing by amount below is kept under it, folded, to check it.

### The pairing by amount

For each date, the Day Book's money is set against that date's register lines
(`compareDay` in `src/lib/dayCheck.ts`, tested in `tests/dayCheck.test.ts`):

- In: receipts, advances from customers, and what was paid at the counter on a sale.
- Out: payments, refunds, advances to suppliers, and what was paid on the spot for a purchase.
- A sale or purchase left on account moved no money, so it is on neither side.
- The register's online repeats (an online receipt written on both sides) are
  matched off first, as the Cashier's page check does (`cash-web/src/pageCheck.js`).

Lines pair by amount, the one whose name is on the register line first. Listed:
an amount that differs (same name, different figure), on the register and not in
the Day Book, in the Day Book and not on the register, cash on one and online on
the other, and the page's own sums that do not add up.

Things written on the register that are never vouchers (tea, staff advances)
show as "on the register, not in the Day Book". That is expected; the list is
for the eye, not an error count to bring to zero.
