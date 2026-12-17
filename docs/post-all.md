# "Post all": posting the voucher queue

When the owner says **"post all"** to an AI session, it means: post every bill
waiting in the voucher queue into the books, carefully, the way the voucher flow
posts them (owner, 29 Nov 2026). The session does it from the command line with
two internal functions that only the deploy key reaches, so no PIN is typed
anywhere. On the panel the same job is Day Check's **Post all** (`docs/day-check.md`).

**Show first, then ask** (owner, 7 Dec 2026: "ALWAYS show me, then you can ask
something"). Before any question about the queue, put the photos themselves in
front of the owner (a page of the slips, grouped, each with what it says). Never
ask about a bill, or summarise one from memory, without showing it. The review goes
out as the browser link to the panel's Day Check page, first in the reply, never as
a claude.ai artifact or only a local file (owner, 8 Dec 2026: "you always have to
release that review link", "give me the browser link, not the artifact"):
https://shiv-panel.vercel.app/#/day-check (the panel uses hash routes: a link
without `#/` is a Vercel 404). Since 8 Dec 2026 the held bills go on the **Scan
app's Review screen** instead, bill on the left and question and answers on the
right: https://shivhardware-voucher.vercel.app (the Review key). Every held bill
gets its question there with `npm run queue -- ask`, and the owner's answers are
read with `npm run queue -- asks` (`docs/queue-review.md`).

**The stage after posting** (owner, 8 Dec 2026: "Always automatically give me the
stage when the queue items are left after posting"). After any posting, list the
queue again and end the report, unasked, with:
`Queue stage: N slips left (M photos). Review: <the Review link>`, then one line
per slip left (photo numbers, party, amount, why it is held). If nothing is left:
"Queue stage: all posted, nothing left."

**No AI reader.** On 7 Dec 2026 every read came back `failed` with "402
Insufficient balance" from the AI provider, and on 8 Dec the owner had the
automatic reading taken out ("now you will post yourself"; `docs/day-check.md`).
The queue is read by hand from the photos (`npm run queue -- show <nos>`) and
posted with the same calls below.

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
   accounts (`npx convex data ledgers --prod`); if no account has it, open an
   account named **WB-<phone>** (for example WB-9876543210) and post there, so
   the buyer's next slips gather in one place (owner, 17 Dec 2026, replacing the
   old "post to No Name"). With no phone either, post to **No Name**. When the
   phone is on two accounts, the one with recent bills is the likely one: ask.

   **Already in the books?** Before posting, list the party's vouchers of the
   last two weeks (`npx convex data vouchers --prod`). Order slips (advance on the
   order date, sale and receipt on delivery) and multi-page slips are often
   posted already, with their photos.

   **Never post a bill twice; keep the latest photo set** (owner, 11 Dec 2026:
   "always keep latest pic set in a sale, never double while posting"). Rishikesh
   Kumar's slip 59 (sale and receipt of 16,000) went in on 5 Sep and again on
   7 Sep from a second set of photos. When the queue holds newer photos of a bill
   already in the books, do not post it: put the new set on the posted bill in
   place of the old one,
   `npx convex run --prod voucherInbox:swapPhotos '{"groupId":"…","bill":"59"}'`
   (dry run, then `"confirm":true`; the figures stay, the older photos come off).
   `postQueued` with `confirm` refuses a bill when the account already has the
   same amount within three days. Only a truly separate bill of the same amount
   (another slip number, other goods) goes through, with `"notDuplicate":"why"`.
   For a photo already on a bill, see `docs/duplicate-photos.md`.

   **Only the most relevant photos go on a voucher** (owner, 17 Dec 2026: "keep
   the most relevant image, not duplicates or subsets"). Before posting a slip
   group, look at every photo in it and attach only this voucher's own pages,
   one clear shot of each:
   - a second shot of the same page: keep the clearer one, or the one with more
     written on it (a later payment, a date); the other goes;
   - a subset: a shot showing fewer pages, or a part of a page another shot
     shows whole, goes;
   - a paper that is a different voucher goes on that voucher, not on this one.
     SAL-0911 (Vinod Kumar, Patratu) carried the shop's SGC/CCP price sheet as
     page 6; it was a quotation, taken off and posted as Q-26. With `post`, name
     only the right photo numbers; post the rest on their own voucher or
     discard them.

   **A date a day off is the same entry** (owner, 5 Dec 2026). A supplier's
   statement or the register can show a payment or bill a day early or late,
   because one side records it the next day: Murli Plywood's statement said
   25,000 paid 23/11, and the books have it on 22/11 (BILL-759, cheque). Match by
   party and amount within a day or two before calling anything missing, and do
   not post it again. Search the party's whole ledger, not a short list of recent
   vouchers (`npx convex data vouchers --prod --limit 3000`).

   **Duplicates** may be deleted (owner, 29 Nov 2026): a queue photo whose file
   is already on a voucher, a second photo of a bill already posted with its own
   photos, or a second copy of the same paper.
   `npx convex run --prod voucherInbox:discardQueued '{"groupId":"…","why":"…","confirm":true}'`
   takes it off the queue; a file a voucher still holds is never deleted.
   **No need to ask** (owner, 5 Dec 2026): when the bill or its photo is already
   in the books, delete the queue copy straight away, after checking it
   thoroughly: same party, date, slip number, goods and amount, by looking at
   the photo the voucher already holds (`billFlow:photoUrls` with the voucher's
   bill card gives its URL). A priced copy of a slip already filed as unpriced
   Goods Received counts too: write its price in `why`, keep a copy in
   `Code_Play\statement-photos\`, and report the price, because the GRN is
   priced on the panel (Bills to Come), not from the command line.

   **Goods with no price** (a challan) are filed as Goods Received (GRN), to be
   priced when the bill comes, against a supplier already in the books:
   `"kind":"purchase","amount":0,"goods":[{"description":"…","qty":50,"unit":"Set"}]`
   in the `postQueued` call.

   **A customer's slip with no prices** (old credit slips, owner 10 Dec 2026:
   post every slip on its own date) is filed the same way with `"kind":"sale"`
   (or `"return"` for a goods return), `"amount":0` and its `goods`: a pending
   sale with its photo and no entries, priced on the panel later. A sale may
   open a new account; a return needs one already there. A slip priced only in
   part (a fare but no rates) is unpriced too.

   **An account the reader got wrong** (opened under a misread name, like "Amar
   Hardware, Kuju" for "Amar Handloom, Rmg") is renamed, not moved:
   `npx convex run --prod masters:renameLedger '{"from":"…","to":"…","confirm":true}'`
   (dry run first, without confirm). It is the same rename as the panel's Edit
   account, which carries the new name onto the account's bills.

   **The register** (the day's handwritten sheet listing purchases, payments and
   amounts on account, dated at the top) is not a voucher: it is not posted. It is
   what the day's entries are checked against once the queue is posted (Day Check,
   `docs/day-check.md`): every line on it should be in the Day Book.
   The register is the owner's own record of the day, so where a slip names only
   a person, the register line with the same amount names the account (owner,
   5 Dec 2026: slip 82 "Sri Tony Bhaiya", 9081 paid 5/12, is the register's
   "9080 Haryana Sales, Rmg"). A running slip like that is not one purchase on
   the day it was paid: each line is a purchase on its own day, and the day it
   was paid is a payment (`cliBooks:toPayment`, then `cliBooks:post` per line).
   Done 6 Dec 2026: BILL-1096 became the 5/12 payment of 9080 (1 let off),
   purchases BILL-1135 to 1138 on 16/11, 19/11, 30/11 and 2/12.
   The register's date is the entry date: a bill or challan on today's register
   goes in today, even when the paper is dated a day earlier (owner, 5 Dec 2026:
   Krishna Shakti challan 1646, dated 4/12, on the 5/12 register, goes in on 5/12;
   "the register is like 80% right"). A bill already posted on the paper's date is
   moved with `cliBooks:setDate` (`docs/statement-fixes.md`).
   **Follow the register, don't just note it** (owner, 6 Dec 2026: "I told
   register should be right, follow that"). That same challan was written down
   here on 5 Dec but left on 4/12 (BILL-1098), and the owner had to point at it on
   the 4 Dec Day Paper. So when the books and the register disagree on a day,
   party or amount, change the books to the register's, then report what was
   changed. Hold back and ask only when the paper itself plainly proves the register
   wrong (the roughly 20%), and say why.
   A running slip with several dated blocks and "Rcvd" at the foot is several
   purchases on their own days and one payment on the paid day; only the payment
   is today's (Haryana Sales slip 82, 5 Dec 2026).
   **Any mismatch with the register is reported to the owner straight away**,
   plainly, as a likely staff mistake: a register amount, party, date or item that
   differs from the paper or the books, or a line on one and not the other. It is
   never evened out with a round-off or a guess (owner, 5 Dec 2026: "if any
   mismatch happens with the register paper flag it and tell it straight to me,
   it means staff is making a mistake").
   Once its lines are checked it leaves the queue (the owner keeps the queue
   clear, one photo per open doubt at most), but first its photo is saved on the
   shop PC as `Code_Play\register-photos\register-YYYY-MM-DD.jpg`, because
   `discardQueued` deletes a photo no voucher holds (owner, 5 Dec 2026).

6. **Hold back what is not clear, and report it.** Do not post a bill when:
   the amount cannot be read for certain; the party cannot be told apart from two
   accounts; it is a later page of another bill; it looks already entered
   (`possibleDuplicate`); or the kind cannot be decided from the paper. Leave it
   in the queue for the bill form.

7. **Check what was done.** List the queue again (only the held-back bills and the
   register should be left), and read the new vouchers back
   (`npx convex data vouchers --prod`): each with its date, kind, party, amount and
   photo. Then the register: every line on it should now be in the Day Book; say
   which are, and which are not and why.

8. **Report to the owner.** What was posted (bill no., party, amount, date, paid
   and how), every new account opened, every duplicate deleted and what it
   duplicated, every bill held back with the reason, and the register check.

## How a queue photo turns out to be a duplicate

The queue's rows carry file ids (`npx convex data voucherInbox --prod`), and so do
the vouchers' attachments. A row whose file is already on a voucher is a leftover:
the voucher was posted with it and the row was never taken off. A different file
of a bill already posted (the same slip photographed again) is a duplicate too.
In both cases the queue row is discarded; in the first, the file stays, because
the voucher holds it.

On 29 Nov 2026, 6 of 19 queued bills were already in the books this way (order
slips posted as advance, sale and receipt; multi-page slips with their photos),
and one order slip (824) was a newer photo showing a payment the books did not
have yet, posted as a receipt.

## Notes

- Nothing is posted without a dry run first, and never more than one bill per call.
- From a script, call the CLI through Node, not through a shell:
  `node node_modules/convex/bin/main.js run --prod voucherInbox:postQueued '<json>'`
  with the JSON as one argument (`execFileSync(process.execPath, [...])`). Through
  `npx` with `shell: true` on Windows the quotes inside the JSON are stripped and
  every call fails to parse (nothing is written).
- A slip with no "online" written beside the payment is taken as cash, as the
  earlier passes did; say so in `notes`.
- **Count the "online" notes** (owner, 8 Dec 2026: "see both online, paid 2000
  and else"). A slip whose total has an amount taken off ("28500 / 2000 /
  26500") with "online + date" written twice was paid in two online payments,
  the 2,000 and the rest, not 26,500 with 2,000 still due. Shivpoojan Singh,
  Chattar: sale BILL-1166 with 26,500 paid, and the 2,000 as receipt BILL-1169,
  both 7/12.
- An order slip (Order No., advance, delivery date) is usually posted in parts:
  the advance on the order date, the sale and the receipt on delivery. Look for
  each part in the party's vouchers before posting any of it.
- **A slip that pays two things at once** (6 Dec 2026): `postQueued` posts one
  voucher per slip, so post the slip's own sale there (with `paid`), then the
  other part as a receipt from the command line, dry run first:
  `npx convex run --prod cliBooks:post '{"kind":"receipt","party":"…","date":"YYYY-MM-DD","amount":15000,"mode":"cash","refNo":"Order 828","notes":"… Photo on BILL-1132."}'`
  Used for an order's advance missing from the books (Parmeshwar Rajwar, order
  828, advance 15000 on 26/11). Its `possibleDuplicate` then
  names the sale it pays, which is not a duplicate. `billLedger:postBill` from
  the command line is refused (shop PIN), so use this.
- **RULE: a slip with a B/F that is paid is ONE payment of the amount written**
  (owner, 9 Dec 2026: "always post like a payment of the mentioned amount, not
  the part payment ... Always do this"). When a slip carries an old balance
  brought forward (B/F) plus new goods, and is marked paid or received, the
  money is one receipt (or, for a supplier, one payment) of the final amount
  written on the slip, B/F included. Cash unless "online" is written. The new
  goods are their own sale (or purchase) with **nothing paid** on it: the
  slip's goods plus fare, with its round-off. Never post part of the money on
  the sale and the B/F as a second receipt.
  Example, Vinayka Tractors slip 5/12: B/F 18874 + mica 5248 + 3540 + fare 200
  = 27862, -12 = 27850, received. Sale 8988 - 12 = 8976 with nothing paid,
  and one cash receipt of 27850 on 5/12 (it had been posted as a sale of 8964
  with 8964 paid, the round-off taken twice, and a separate B/F receipt).
- **The same total is not the same order** (6 Dec 2026): Suresh Prasad's order
  822 (29300, 25/11) matched BILL-865/866 (29300) by amount, but the photo on
  BILL-865 is order 801 of 6/11, a separate order for the same goods. Compare
  the order number and dates on the photo, not only the amount.
- **One queue bill that is several customers' slips** (9 Dec 2026: photos
  1265 to 1267 were Kalam Ansari's, Sandeep Bediya's and Pankaj Thakur's advance
  slips shot as one bill). `voucherInbox:split` needs the shop PIN, so it cannot
  be run from the command line, and `postQueued` would put every slip's photo on
  one voucher. Post nothing from it. The owner removes it and uploads the slips
  again one by one (owner: "do it one by one. Post that's unique. If already
  posted, don't post"). Watch the queue: post each slip that is new, and remove
  each one already in the books with `discardQueued`; the owner uploads the next
  slip once one is removed.
- **Supplier names that are not on the paper** (10 Dec 2026): a slip on a
  *Doorito* estimate pad is from **M/s Bharat Metal, RMG** (Doorito is the
  brand printed on the pad), and *Sri Ram Trading Co., Rnc* is **M/s SRT, Ratu,
  Ranchi**. The day's register page names the supplier for each amount: read it
  before opening a new supplier account. A purchase posted to a wrong new
  account is moved with
  `npx convex run --prod merge:accounts '{"pairs":[{"keep":"…","absorb":"…"}],"dryRun":true}'`
  (then without `dryRun`), as BILL-1320 was.
- **"Return Slip" or "GR" on a customer's slip is a GOODS RETURN, not a sale**
  (owner, 13 Dec 2026: "its a gr u posted wrong"). M/s Pappu Jee, Naisarai's
  return slip 04 of 17/8/26 (six lines, 10,965, "GR" at the foot) had gone in
  as sale SAL-0040, so the account showed 10,965 owed instead of 10,965 off,
  21,930 out. Post it as a return, which credits the party against Sales Return:
  `cliBooks:post '{"kind":"return","party":"…","date":"YYYY-MM-DD","amount":…,"refNo":"…","photos":["kg2…"]}'`
  (dry run first; its `possibleDuplicate` names the wrong sale). Done as GR-0039
  (bill 1412). `vouchers:retype` cannot make a sale a goods return, and
  `vouchers:remove`/`createGoodsReturn` need the shop PIN, so the wrong sale is
  deleted on the panel by the owner (it goes to Trash).
- `voucherInbox:postQueued` refuses a date after today and a bill no longer in the
  queue (posted from the panel meanwhile).
- Tests: `tests/postQueued.test.ts`.

- **RULE: a newer shot of a posted bill, with a payment added, goes on with `--for`**
  (owner, 11 Dec 2026). Post the payment as its own receipt and add `--for BILL-n` (the
  bill the slip is): that bill takes the newer pages in place of its old ones, so the
  customer is sent the finished bill on WhatsApp, not the one from before it was paid.
  Details: `docs/voucher-queue.md`.
