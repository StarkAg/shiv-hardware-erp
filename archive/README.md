# Archive

Apps put away on 5 Dec 2026 (Stock and Shiv Bill added the same day) by the owner's choice ("save this to Archive Folder").
They are kept here whole so they can come back, but nothing builds, copies or
deploys them any more: they are out of `scripts/deploy.mjs`, `scripts/copy-signs.mjs`,
`scripts/copy-device-trust.mjs`, the app icons list (`design/icons/icons.mjs`) and
the list of shop apps shown after the PIN (`src/lib/deviceTrust/deviceTrust.js`).

| App | Folder | What it was |
|---|---|---|
| Shiv Mechanic | `mechanic-web/` | A prototype (about 200 lines): the mechanic's list of orders given to him on the panel's Work list, where he typed the site sizes. Its browser test is `mechanic-web/mechanic.browser.mjs`. |
| Orders, and its Workshop panel | `order-web/` | The work-order app (about 4,000 lines): estimate, site measuring, work order, materials, cutting with offcuts, rack and rates; its Workshop panel was a second app for the karigar's phone. Shiv Workshop (`workshop-web/`) does the job now, in photos. |
| Stock (the laptop panel) | `stock-web/` | Archived the same day. A finished app (about 750 lines) that edited the product catalog: hardware sizes and brands, rate categories, guarantee years and sets (`convex/catalog.ts`, one row). The panel's Inventory page edits the same catalog, so nothing is lost. Not the plywood stock count: that is Inventory (`inventory-web/`), which stays. |
| Shiv Bill | `bill-web/` | Archived the same day. A sale bill from a phone (`docs/shiv-bill.md`), built on 20 Nov 2026; the Counter POS home's BILL now does it. |

Their Convex functions and tables (`convex/jobs.ts`, `convex/workOrders.ts`) are
left as they are: the panel still uses the Work list, and a Convex deploy must
never drop functions without checking who calls them.

Their websites (shivhardware-orders / order-web-tan, shivhardware-mechanic,
shivhardware-stock, shivhardware-bill on Vercel) were not taken down when they were archived.

To bring one back: `git mv archive/<folder> <folder>`, then put it back in the
lists above.

Not to be confused with **Shiv Order** (`shiv-order/`, Android): it sends the shop's
door orders to the company (supplier) WhatsApp group, and has nothing to do with
the mechanic or the workshop. It stays.
