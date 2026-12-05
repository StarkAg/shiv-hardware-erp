# App names

Renamed on 5 Dec 2026 at the owner's word, to read like one family of
professional apps: one plain word for what the app does, no "Shiv" in front on
the phone (the full name says "Shiv Hardware"). The web addresses did not change.

| Was | Now | What it is | Folder |
|---|---|---|---|
| Cashier | Cash Book | the cash register book | `cash-web/` |
| Shiv Accounts | Accounts | accounts to read | `khata-web/` |
| Shiv Money | Profit | is the business making money | `money-web/` |
| Bill Shoot | Send Bill | photograph a sale bill, send it to the customer | `billshoot-web/` |
| Voucher Bill Shooter | Scan | photograph every paper (sale, purchase, customer, anything) into the books | `voucher-web/` |
| Sort | Bill Names | name the bill photos | `sort-web/` |
| Shiv Print | Print | | `print-web/` |
| Shiv Intro | New Customer | save a new customer to the phone, send the card | `intro-web/` |
| Inventory | Stock | the plywood stock now; called Stock for all stock later | `inventory-web/` |
| Workshop Counter | Workshop Desk | the shop's side of the workshop app ("Counter" means the POS) | `workshop-web/` |
| Shiv Order (Android) | Company Order | the door order to the company's WhatsApp group | `shiv-order/` |

| Shiv Quotation / Shiv Counter | Counter | the counter website and its Android app; icon a till (5 Dec 2026), the most used app (`counter.html`, `public/counter/`, `shiv-counter/`) | |

Unchanged: Panel, Bill Photos, Attendance, Mica Match, Price List, QR Pay, Workshop.

The name an app gives its PIN screen (`<PinGate app=...>`: Cash, Vouchers, Sort,
Inventory, Money, Bill Shoot, Shiv Intro, Workshop Counter) did **not** change.
It is saved with every trusted phone, and `convex/shivIntro.ts` finds the New
Customer phones by "Shiv Intro". The PIN screen shows the new name through
`appName()` in `src/lib/deviceTrust/deviceTrust.js`.

A phone that already has an app on its home screen keeps the old name under the
icon until the app is removed and added again; iPhone takes the name when it is added.

An app's service worker must not keep its icon or manifest cache-first: they
keep their file names when they change. The Counter's did (`public/counter-sw.js`
v1), and Chrome kept offering the old icon to install after the till went live;
v2 fetches `/counter/` from the network first.
