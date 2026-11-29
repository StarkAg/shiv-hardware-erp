# "Post all": posting the voucher queue

When the owner says **"post all"** to an AI session, it means: post every bill
waiting in the voucher queue into the books, carefully, the way the voucher flow
posts them (owner, 29 Nov 2026). The session does it from the command line with
two internal functions that only the deploy key reaches, so no PIN is typed
anywhere. On the panel the same job is Day Check's **Post all** (`docs/day-check.md`).

## The steps

1. **Sync.** `npm run sync`, so the functions below are the deployed ones.

2. **List the queue.**
   `npx convex run --prod voucherInbox:queueReview`
   Every bill, oldest first: its `groupId`, its photos (URLs), when shot, and the
   reader's draft (kind, party, account side, date, bill no., total, paid, notes),
   with `settled`/`aiNote` where the AI already decided it.

3. **Look at every bill's photo.** Download each photo into its own scratch folder
   and look at it. Check the reader's draft against the paper, line by line:
   - **Kind**: a supplier's bill to the shop is a purchase, the shop's bill or
     slip to a customer is a sale; money a customer paid is a receipt, money paid
     to a supplier a payment.
   - **Party**: which account it is.
     `npx convex run --prod voucherInbox:settleInput '{"groupId":"…"}'` lists
     every account with its side. Use the account's exact name. A new party only
     when it is plainly none of them.
   - **Date** as written (the day it was shot when none is written; never after today).
   - **Amount**: the bill's total, or the money on a receipt or payment.
   - **Paid** at the counter on a sale or purchase, and **mode**: `cash` (Cash
     account) or `upi`/`online` (Bank). Default is upi, as the bill form.
   - **Bill no.** printed or written on it.

4. **Dry run first, every bill.**
   `npx convex run --prod voucherInbox:postQueued '{"groupId":"…","kind":"purchase","party":"…","date":"YYYY-MM-DD","amount":0,"refNo":"…","paid":0,"mode":"cash"}'`
   It changes nothing and answers with the plan: which account (or **NEW**), and
   `possibleDuplicate` when that account already has the same amount within three
   days. A duplicate is not posted; it is reported.

5. **Post.** The same call with `"confirm":true`. It posts through the same code
   as Save in the bill form (`billLedger.postBillWith`): the voucher, its lines,
   the bill, its photos, and takes the bill off the queue.

   A round-off written under the total ("-56") goes as `"roundoff":-56`, with
   `amount` the total before it; `phone` gives a new account its number.

   **No name on the slip** (owner, 29 Nov 2026): look the phone number up in the
   accounts (`npx convex data ledgers --prod`); if no account has it, post to the
   account **No Name**, with the phone in `notes`.

   **Already in the books?** Before posting, list the party's vouchers of the
   last two weeks (`npx convex data vouchers --prod`). Order slips (advance on the
   order date, sale and receipt on delivery) and multi-page slips are often
   posted already, with their photos.

   **Duplicates** may be deleted (owner, 29 Nov 2026): a queue photo whose file
   is already on a voucher, a second photo of a bill already posted with its own
   photos, or a second copy of the same paper.
   `npx convex run --prod voucherInbox:discardQueued '{"groupId":"…","why":"…","confirm":true}'`
   takes it off the queue; a file a voucher still holds is never deleted.

   **The register** (the day's handwritten sheet listing purchases, payments and
   amounts on account, dated at the top) is not a voucher: it is not posted. It is
   what the day's entries are checked against once the queue is posted (Day Check,
   `docs/day-check.md`): every line on it should be in the Day Book.

6. **Hold back what is not clear, and report it.** Do not post a bill when:
   the amount cannot be read for certain; the party cannot be told apart from two
   accounts; it is a later page of another bill; it looks already entered
   (`possibleDuplicate`); or the kind cannot be decided from the paper. Leave it
   in the queue for the bill form.

7. **Report to the owner.** What was posted (bill no., party, amount, date), every
   new account opened, and every bill held back with the reason.

## Notes

- Nothing is posted without a dry run first, and never more than one bill per call.
- `voucherInbox:postQueued` refuses a date after today and a bill no longer in the
  queue (posted from the panel meanwhile).
- Tests: `tests/postQueued.test.ts`.
