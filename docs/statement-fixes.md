# Putting a supplier's account right from the command line

The owner's word (5 Dec 2026): "do all from cli or code". When a supplier's
statement or a priced slip shows what the books lack, an AI session fixes it
from the command line with `convex/cliBooks.ts`, not by sending the owner to
the panel. No PIN is typed: these are internal functions only the deploy key
reaches. Each says what it would do first; add `"confirm":true` to do it.

| Paper says | Call |
|---|---|
| A bill for goods already filed as Goods Received (unpriced) | `cliBooks:post` with `"kind":"purchase"`, the amount, and `"grn":["BILL-841"]` (the delivery's reference or id). It bills the delivery as Bills to Come does. |
| A bill the books do not have | `cliBooks:post` `"kind":"purchase"` |
| A payment the books do not have | `cliBooks:post` `"kind":"payment"`, `"mode":"cash"` / `"upi"` / `"online"` |
| A supplier's credit note (rate difference) | `cliBooks:post` `"kind":"return"`: Goods Return to the supplier, the shop owes less |
| "Less 165" when an account was settled | `cliBooks:setDiscount` on the payment's bill: the party is cleared for money plus discount, the discount goes to Discount Received |
| A bill posted on the paper's date that the register enters a day later | `cliBooks:setDate` with the bill number, the register's date and `why`: moved as Save does, the paper date kept in the notes |
| A running slip (goods on several days, paid on one) posted as one purchase on the paid day | `cliBooks:toPayment` on that bill (`paid`, `discount` for a rupee short, `mode`, `why`): it becomes the day's payment, keeping its number and photo; then `cliBooks:post` each purchase on its own day |
| A bill on the wrong one of two people with the same name (slip says "Rmg", books say Chhatar) | `cliBooks:setParty` with the bill number, the right account's exact name and `why`: moved as Save does, lines, money, date and photos kept. It goes by the account the voucher is on, not the bill card's name: on 11 Dec 2026 BILL-882 and 883 already said "Pramod Singh Ji, RMG" on the card while the vouchers sat on Pramod Singh Jee, Chhatar |
| A delivery filed twice (same day, same goods as a priced bill) | `cliBooks:removeDelivery` with `why`: to the Trash, with its bill, restorable |

Photos kept on the shop PC (statement pages, priced slips) are attached by
asking `cliBooks:uploadUrls` for links, POSTing each JPEG to one, and passing
the returned `storageId`s as `"photos"`.

Rules, as in `docs/post-all.md`: the account must already exist; a date a day
off is the same entry; check `possibleDuplicate` before confirming; compare the
statement line by line with the party's vouchers (whole ledger, `--limit 3000`)
before changing anything, and check the balance afterwards
(`migrateLedger:partyStatement` gives the ledger lines; add the opening balance).

A delivery on the same day as a priced bill for the same goods is usually not a
duplicate: it is that bill's own delivery, linked by `billedIn` (Mahadev BILL-31,
214, 403, 416, 456, found 5 Dec 2026, each billed in BILL-164, 488, 487, 486,
485). Look at `billedIn` before calling one a duplicate; `removeDelivery`
refuses a billed one.

The first settlement discount opens **Discount Received** under Purchase
Accounts (Discount Allowed is under Sales Accounts). Bijay Hardware's 166 on
BILL-1106, 5 Dec 2026, was the first.

Tests: `tests/cliBooks.test.ts`.

A running slip is read line by line: each dated block is a purchase on its own
day, and "Rcvd" with a date at the foot is the payment, the only entry on that
day's register (owner, 5 Dec 2026: Haryana Sales slip 82, goods 16/11, 19/11,
30/11, 2/12, total 9081, paid 9080 on 5/12, was first posted as a 5/12
purchase; "9080 sale is not today").

A big order gets an account of its own (owner, 11 Dec 2026): Laxmi Kumar Ji,
Dubhakhet's door order 757/761 of 18 Sep (BILL-978 sale 1,60,000; receipts 979
50,000, 980 80,000, 981 30,000) was moved with `cliBooks:setParty` to the new
account "M/s Laxmi Kumar Ji, Dubhakhet (Order)", which stands at 0. The running
account keeps its 33,712 Dr.
