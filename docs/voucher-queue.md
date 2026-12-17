# Filing the voucher queue

The waiting phone photos are filed with `npm run queue` (the commands are at the
top of `scripts/queue.mjs`). What was learned filing them by hand, November 2026.

## Before posting

1. **Look for it in the books first.** Search the party, the phone and the amount.
   A purchase is often already there in parts (bills 24 + 90 + 178 are one
   invoice), in a supplier's opening balance, or as Goods Received. Then the photo
   is attached and nothing is posted.
2. **The sale may be there without its payment.** Post only the missing receipt.
3. **Look for an existing customer** by phone, then close spelling, then place,
   before opening an account. The same name in another place is another person
   (Vikram Kumar of Nawadih Chainpur is not Vikram Kumar of Kaitha).
4. **Look for the other copy of the slip.** A carbon or photocopy is often a later
   photo. The payment modes are sometimes written only on the copy.
5. **Add up the slip.** Use the last total after shortage, return and round-off.
6. The AI's own reading is only a hint. It has had the wrong party and dates.

## A purchase with no supplier name

Find who it is from the books: the same item code or brand, the same size and
rate on an earlier bill, then a payment of the same amount or day.

| Seen on the slip | Supplier | How it was known |
|---|---|---|
| JS flush doors | Bharat Metal, RMG | Bill 642, the same door at about the same rate |
| Frame 100 X 65 at 140 | Poornima Enterprises | Bill 557, and the payment slip of the same day |

| JS F door, 81x38 at 2,010 | Bharat Metal, RMG | Same rate as the JS slip above; the owner agreed |
| "Gattani" pad, Fevicol Marine | Balaji Hardware Store, Ramgarh | The owner said so; a Gattani list later matched Balaji's bills of 12 Oct, 26 Oct and 1 Nov |
| "Gypshield / Gypcore" estimate, "Radhay Radhay" ledger, "Vijay Hardware Store" | Bijay Hardware, RMG | Bills 457 and 461 match, and the statement total then matches |
| Sri Ram Trading, Rnc | SRT, Ratu, Ranchi | Same account; after credit note 366 the balance matches invoice 4911 |
| Haryana Steel, Block | Haryana Sales, Ramgarh | Its 3,300 of 21 Sept is bill 170 |
| "Pinex Decor" estimate pad, block capitals, no supplier name | Shree Shyam Traders, Ranchi | The owner knows their pad; the 2 Nov register agreed |
| "New Haryana Steel Sales, Chatti" | Its own account, not Haryana Sales | Own running dues (760 + 1,560, paid 2,320); Haryana Steel, Block was paid 8,974 separately |
| "Bheem (Mica A/c)" | Maa Vaishno Plywood, RNC | Bills 517, 519, 520, 521 match |
| "Jai 24-25" printed ledger, bills numbered M26, M81, M73 | Arihant Trading, RNC | Arihant's bills carry M numbers (goods return M74); the owner thought so too (photo 1162, 4 Dec 2026). It ends 22 Jun 2026, before the books' opening balance of 22 Aug, so it is attached, not posted |

A supplier's handwritten month note (Shri Murli Plywood "Grace", photo 1141) can
list only that month's bills and payments, without the dues carried in. Its 77,771
against the books' 98,379 was exactly the October bills 175, 178 and 182 (20,608).

The shop's daily register page (photos 930, 955, 1024) lists goods in and payments on top,
receipts and credit sales below: use it to check a day's slips, line by line,
before saying they are done. A purchase is dated the day the register shows the
goods in, not the date on the supplier's slip (the owner's rule, 27 November 2026).

A slip on a brand pad with no supplier (Pinex roll, 2 Nov) is found from that
day's register: the goods-in line with the same goods (there, Shree Shyam Traders).

`npm run queue -- guess "<item>" --amount <rate>` does this search. It is a guess
until the owner agrees; add what they agree to here. A supplier's printed pad
(SkyDecor, Amulya) is a free pad and names nobody, but some suppliers always
use the same one: Gattani is Balaji, Pinex is Shree Shyam Traders.

Shubham Agency, Ramgarh (Fevicol) is paid against a dues list the shop writes on a
Peacock slip (photo 1230, 7 Dec 2026: 12,585 + 3,254 + 12,929 + 11,224 + 8,639 =
48,631, paid by SBI transfer that day). The list's dates run two or three days
before the invoice dates (23/11 for invoice 3862 of 26/11, 30/11 for 4049 of 2/12,
6/12 for 4098 of 7/12); the bills were posted on the invoice dates, pending the
owner's word on which is right.

## Customers known by more than one name

`npm run queue -- who "Name, Place" --phone <phone>` searches all accounts by
phone, sound of the name and place, with how that customer usually pays. Run it
for every slip before saying "new", and add what the owner confirms below.

| On the slip | Account |
|---|---|
| Luxmi Mahto, Dubhakhet | Laxmi Kumar Ji, Dubhakhet |
| Vikram Kumar, Chainpur | Vikram Kumar Ji, Nawadih Chainpur (same phone) |
| Rajesh Kumar, Patratu Basti | His own account, not Rajesh Barnwal's, though the phones are one digit apart |
| Balkishor Mahto, Ormanjhi | Kalicharan Mahto Ji, Ormanji (same phone and advance; owner to confirm) |
| SP Enterprises, Thana Chowk | SP Enterprises, RMG (same phone) |
| Vinayka Tractors, Rmg | Vinayka Tractors, Ranchi Road |
| "Tasou" Water Park, Ormanjhi | Tarang Water Park, Ormanjhi |
| Lalan Singh (phone 7991183504), Ranchi Road or Ghato AIC | Lalan Singh Jee, Ranchi Road. One man: the 3 Aug receipt is written "Lalan Singh Ji (Ghato AIC), Ranchi Road" (Ghato AIC is his site), the 13 May slip carries the Ranchi Road phone, and his dues list (photo 773) adds 3,700 of 13 May to 36,240 of 20 May. The Ghato AIC ledger was emptied into Ranchi Road on 27 Nov 2026 |
| Santosh Kr. Singh / Santosh Kumar, Purni Mandap (8340451943) | Santosh Singh Jee, Purni Mandap |
| Taranath Saw / Sahu, Kujju | Taranath Sahu Ji, Ramgarh |
| Sahil Raza, Ghutwa (any phone) | Sahil Raza Ji, Ghutwa |
| Vijay Verma Jee, Ranchi Road | M/s Vijay Kumar Verma Ji, Ramgarh (receipt 2,495 of 27/2/26 pays his 25/2 sale of 2,494; 10 Dec 2026) |
| Sanjay Prasad Jee (Mukhiya jee), Chainpur, phone 9835747608 | M/s Sanjay Prasad Ji, Chainpur (7091641566); the slip's number is his second (owner, 10 Dec 2026) |
| Jitendra Kumar Ji, LRDC Farsabasti | M/s Jitendra Munda Ji, LRDC (owner, 10 Dec 2026) |
| Arun Agarwal Ji, Panchwati | Taken as Arun Agarwal Jee, RMG (return slip 48 of 8/2/26); not yet confirmed by the owner |
| Sidhi Vinayak Hardware, Rmg | Mainly a supplier that sometimes buys from us: one ledger for both. Our Peacock slip with O/A, listed under credit sales on the register = a sale to them; their own bill or goods-in on the register = a purchase |

The order number slips (784 to 806) run: order date = advance, delivery date =
sale, signed date = final payment.

## Asking the owner

- **Ask in the chat only, not on the panel or the Review screen** (owner, 10 Dec
  2026: "ask me things here only, not in the panel"). Send the slip photos in
  the chat first, then the question, with choices.
- **Points, not paragraphs** (owner, 10 Dec 2026). Each question as short
  bullet lines: the figures, then what to do.
- **Give a % sure with every proposal** (owner, 10 Dec 2026: "this is the most
  probable thing, so show % surety too next time"). Put the likeliest answer
  first with how sure it is, e.g. "Sale 2,010 on 16/2 (85% sure)", and why.
- **RULE: a slip with only a name, a date, one amount and O/A is always a SALE**
  on account on its own date (owner, 10 Dec 2026: "these type of bills are
  always same ... SALE"). No goods are written, there is no "Received", and a "?"
  after the amount changes nothing. Post it as a sale, don't ask. Its amount
  usually turns up as B/F on the next slip that was paid. Examples: Sanjay
  Prasad (Mukhiya jee) slip 97, 47,965 of 2/2/26 (BILL-1335); Amrish Singh,
  Ukrid, "2010 ?" of 16/2/26 (BILL-1331); Arun Agarwal, RMG, 2,658 of 8/12/25
  (BILL-1332). If "Received" is written, it is a receipt instead (Vijay
  Verma, "Received 2495").
- A cheque is posted as bank money (`--mode upi`), with "cheque" in the note.
- "Paisa wapas" (money back) on a summary slip is paid on the day of the goods
  return it comes from, not on a later return with no amount (Binod Gupta,
  Chutupalu: 2,612 paid back in cash on 20/5/26, the day of G/R 7,993).

- **Slip against register:** when the day's register page shows only a
  party's B/F (the old balance) but his slip works out the full sum (B/F + new
  goods - goods return = paid), go by the slip: post the sale, the return and
  the receipt from it. The register wrote the figure the staff looked up, not
  what was paid (owner, 17 Dec 2026: Kapil Prasad, Chitarpur, register 10,530,
  slip 10,530 + 2,256 - 1,086 = 11,700 paid online 13/12).

- **Add up every slip.** Check each line (qty x rate) and the total before
  posting. When the written total is wrong, always flag it to the owner, with
  what the lines add to and the difference, and write both in the note (owner,
  17 Dec 2026: slip 71, ten DDLNT doors at 170 add to 36,587, written 36,857).

- **Quotations one at a time.** `queue post quotation` numbers a quotation
  from the highest Q- number it reads, so two posted at the same moment get the
  same number (17 Dec 2026: two Q-24s; the second was renumbered Q-25 through
  `bills:save`). Post quotations one after another, never in parallel.

## Reading a slip

- Mode not written means cash (the owner's rule, 26 November 2026). "Online" is
  written when it was online.
- The rubber-stamp number on the slip is its bookmark, kept as the ref. It can
  hide a figure written under it.
- O/A in a circle is on account. Q in a circle is a quotation.
- No payment, no PAID stamp and not on that day's register page: almost always
  a quotation (Rajesh Barnwal ₹55,279, Sanjay Mahto ₹9,276, Vikash Kedia
  ₹40,276; 26 November 2026). Even with O/A, a slip the owner calls "not final
  yet" is a quotation (Jaykaran Mistry ₹35,449). Propose quotation first.
- A quotation with no date takes the day its photo was taken.
- A crossed-out or struck figure is not the amount.

## Posting

- Advance, sale and receipt are separate entries on their own dates. The photo
  goes on each.
- A difference is a discount only if the slip or the owner says so. Else it stays due.
- No prices: file it as pending (`--pending`). A purchase becomes Goods Received.
- The advance has its own letterhead slip, often a later photo. It gives the true
  date and mode, so look for it before posting the advance.
- A discount on a supplier payment fails until the books have a "Discount
  Received" account.
- A return with no price waits in the queue.
- No date on a sale: use its advance's date (the owner's rule). No dated advance:
  use the first payment's date for the sale and the advance. Nothing dated at
  all: look at the photos taken just before and after it (they are filed in
  order); if both carry the same date, use it. Else ask.
- The owner's priority: every photo in the right ledger. Ask only when the
  ledger is unsure; other details go in the note for later checking.
- Never file a duplicate. A slip already in the books with a photo stays in the
  queue as a duplicate; one without a photo gets the photo attached.
- Same phone on the slip as an account = that account, whatever place is written.
- Save every pattern the owner teaches here at once, without being asked.
- An order-slip total can be cut later: Suresh Prasad's 29,340 shows on the
  register, but the paid copy took 40 off and he paid 29,300. The books follow
  the final paid figure; the register shows the bill as first written.
- Deleting a ledger needs the owner's ledger PIN: leave it for the owner.

## A goods return to a supplier

A return goes whichever way its account's group says (`billLedger`): under Sundry
Debtors it is a customer's return and adds to what the shop owes. Sidhi Vinayak
Hardware, RMG sat under Sundry Debtors, so its 21,395 return of 6/12/26 first went
the wrong way (binned, 10 Dec 2026). Move a supplier to Sundry Creditors (panel,
Edit account) before posting its return. Its book (photos 1513-1518) is posted as
BILL-1338 to 1361, with the old dues 3,46,466 as its opening balance (owed to them).

Since 10 Dec 2026 an account's group is changed from the command line:
`npm run books -- group <party> "Sundry Creditors"` (dry run; `--yes` to do it). Sidhi
Vinayak was moved that way and its return posted as BILL-1363: balance 3,45,299 owed to
them, as in their book.

`npm run deploy:convex -- --force` does not force: the flag goes to `convex deploy`, not
to the check. When the owner says to force it, run the two steps:
`node scripts/autosave.mjs check --force && npx convex deploy --yes --typecheck enable`.

## Learnt 11 Dec 2026

- **A no-name slip whose phone is on two accounts** goes to the one that bought the
  same item variant (owner: "who bought same mica variant"). Slip 1536, mica 8318 ML,
  phone 8789806293 on Ravinder Singh and Soni Singh: Soni Singh (BILL-1384).
- **An exchange slip** (an item sold, another written below it and taken off) is one
  sale of the difference: 1544, 19mm PF 1,624 less 6mm PF 1,008 = 616 (BILL-1383).
- **A rounding down** on a slip ("-23") goes in as `--off 23`, as the bill form's
  discount; `--round` takes only a round-up.
- **An order paid in full ahead** (Wakil Rajwar, orders 838 + 842, 10/12) is posted as
  advances, one per payment and mode (10,000 cash, 17,265 online: BILL-1364, 1365);
  the sale goes in on delivery (14/12).
- **A pending goods return priced by a later slip**: `npm run books -- price BILL-1019
  "20in telescopic SS|5|Set|3800" "why" --yes` (`cliBooks:setSale` takes returns
  since 11 Dec 2026). Kapil Prasad's 3/12 return is 3,800 (slip 1558, copy in
  `Code_Play\statement-photos\kapil-gr-3800-1558.jpg`).
- **Two price columns side by side, each with its own highlighted total, is a QUOTATION**
  (owner: "quotation, pls learn it"). Mahendra Mahto, Taliyatu (1489+1490): pink 68,335 and
  green 72,794 for the same goods, posted as quotation Q-20 with both totals in the note.
- **"15% of N = ... + mica 16 pc x 100 = ..." under a bill, with a "CF(-)" taken off the
  total, is the carpenter's commission worked out, not part of the bill.** Post the bill's
  own total (owner: "no CF, it's commission calculation, use 77137"): Loukush Sharma 2/9/26,
  BILL-1385, 77,137 O/A.
- **The Sanjay Prasad Feb 2026 slips** (19,875 B/F chain) were attached to BILL-953 as photos
  and taken off the queue; BILL-953 stands as it is (owner 11/12).
- **Doubt has its own section on the Scan app's queue list**, one yellow heading per bucket,
  apart from "Waiting for a voucher" (owner 11/12).
- **A slip for a bill already in the books is ATTACHED to that bill, never discarded**
  (owner 11/12: "you didn't post this photo? do pls"). Kapil's 3/12 return slip (1558)
  was discarded and had to be put back from the PC copy (queue 1565) and attached to
  BILL-1019. Discard only true duplicates of a photo the bill already holds, blank
  paper, or what the owner says to remove; the register page is saved to the PC first.
- **Discarded queue photos go to a trash for 30 days** (owner 11/12/26). `queue discard`
  and the Scan app's Discard move the photo and its file to `voucherInboxTrash`;
  `npm run queue -- trash` lists it, `npm run queue -- restore <n>` puts one back, and
  the Scan app has a Trash section with Put back. A nightly job (`voucherInbox:purgeTrash`)
  deletes what is older than 30 days, files included.
- **Pricing a pending goods return**: `npm run books -- price BILL-n "item|qty|unit|amount"
  "why" --yes` (live since 11/12/26). Kapil Prasad's BILL-1019 priced 3,800; he owes 10,530,
  as the slip says.
- **A payment slip that is a newer shot of a bill already posted** (same pages, now with
  the last payment written in) is posted with `--for BILL-n`: the receipt is saved, and
  BILL-n takes these photos in place of its own, so its WhatsApp card and message show
  the finished bill (owner 11/12/26: "I want to send the latest bill with the receipt").
  Example: Santosh Soni's receipt BILL-1366 (4,200 on 10/12); his sale SAL-0874 / BILL-1316
  now carries those pages (`npm run books -- take-photos BILL-1316 BILL-1366 --replace --yes`
  does the same for one already posted).
