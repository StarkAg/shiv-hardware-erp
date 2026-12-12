# Pad bill (Counter)

The shop's letterhead pad, typed: an order and the advance taken for it, on the
quotation banner, A4. Counter > Pad bill (`src/features/pad/`). Nothing goes in
the books. Made 12 Dec 2026 from photos of the handwritten pad.

## What the owner asked for

- The heading is the shop letterhead (`assets/letterhead/shiv-letterhead.png`).
- Typed: Date, Ref. No., M/s. and place, Mob., an optional line under it, the
  order (numbered 1. 2.), the advance. Ref. No. and Date in one size, each
  centred on its line.
- By hand, never typed: the PAID stamp, its date, cash or online, and any note.
- **Print gives two copies** (customer and shop). There is no Print all and no
  Paste. Share (Save image on the PC) sends the sheet as a picture.
- No ready-made sheets. The page first came with five typed from photos; a
  device that still had them dropped them once (`dropFirstSheets`, known by a
  fingerprint of date and mobile so no customer's details stay in the code).

## Advance history: one list for every device

Every sheet is kept in Convex (`padBills` table, `convex/padBills.ts`), so the
PC, the phone and the tablet show the same Advance history, newest at the top.

Each device also keeps its own copy in localStorage (`shiv.pad.bills`), so the
page opens at once and works with no internet:

- A sheet is sent a moment after typing stops, once something is typed on it
  (a blank new sheet stays on that device). No internet: tried again every 20 s.
- `updatedAt` decides between two copies of a sheet; the newer one wins, on the
  server too (`save` refuses an older copy).
- A sheet sent before and now missing from Convex was deleted on another
  device, so it goes here too. Delete removes it from every device.
- The rule is `mergeSheets` in `src/features/pad/pad.ts`, tested in
  `tests/padBill.test.ts`; the server side in `tests/padBillsConvex.test.ts`.

Releasing a change here that touches `convex/`: `npm run deploy:convex` FIRST,
then the sites (`npm run deploy -- --only counter,panel`). A site that calls a
Convex function not yet deployed breaks the page.
