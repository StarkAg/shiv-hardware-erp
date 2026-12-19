# Plan: staff app, the workshop in the POS, and guarantee cards from bills

Asked for by the owner on 19 Dec 2026. **A plan only: nothing here is built yet.**

## What it should do

While a bill is being made at the POS, each item on it goes at once to one staff member's
phone. They see what to take out and which rack it is in, and answer with one tap. The
bill's line on the POS shows the answer as it comes.

## 1. The staff app (Android)

Every staff member has it on their own phone, under their own name.

A job on the phone shows: item, quantity and unit, **rack number**, bill number and
customer, and how long it has been waiting. The phone rings and buzzes for a new one, with
the screen off too.

| Key | What happens |
|---|---|
| **Tick** (taken out) | The line turns green on the POS. |
| **Can't find** | The line turns red on the POS. The counter gives it to someone else, sends it to a dealer, or takes it off the bill. |
| **Quantity** | "Only 2 here": the staff member sends how many there are. The POS shows "2 of 6"; the counter decides what to do with the rest. It can also correct the stock count. |
| **Buy from dealer** | Asks to buy it outside. Waits for the admin. |

## 2. Giving items out, at the POS

- An item is given out by itself once its line is finished (item and quantity), not while
  it is still being typed.
- It goes to a staff member who is present today (Attendance) and has the fewest jobs open.
- The staff member's name shows on the line; a tap gives it to someone else.
- A quantity changed or a line removed changes or cancels the job on the phone.
- The bill never waits for the staff: it can be saved and printed with items still out.

## 3. Buying from a dealer

1. Staff taps **Buy from dealer**: item, quantity, dealer, and the price if known.
2. It comes to the **admin (the owner)**: **Approve** or **Refuse**. Nobody else can approve.
3. Approved, the staff member goes and buys it, then sends the price paid and a photo of the
   dealer's bill.
4. The photo goes to the voucher queue as a purchase, to be posted as purchases are now. The
   staff app writes nothing into the books itself.

## 4. The workshop, in the same POS

A **Workshop** tile in POS mode, so the counter needs no second app:

- make a work order, from the bill on the screen or from nothing;
- see the open jobs and where each stands: measuring, work order, assembling, go-ahead, fitting;
- send photographs, ask for goods to be ordered, give the go-ahead.

These are the same jobs as in the Workshop and Workshop Desk apps, not a second list.

## 5. Guarantee cards made from the bill

When a bill is saved, its guarantee cards make themselves and wait, **ready to print**.

- **One card for each brand on the bill.** Two DDoor doors are one card; a DDoor door and a
  Milton Super ply are two.
- Each card is filled from the bill: customer, mobile, UID, date, that brand's items with
  their sizes, pieces and rates.
- The brand sets the guarantee years, the termite line, and which card back goes with it.
- Items with no guarantee (hinges, screws) make no card.
- The POS shows "2 cards ready" on the saved bill, with one key to print them. They also
  wait in the **To make** list until printed.
- A card prints only when someone taps Print. Two cards go on one tray, as now.
- The bill changes before printing: the card follows it. After printing: the card stays as
  printed and is marked "bill changed", for someone to look at.
- Something missing (a brand not known, no size) does not stop the bill: the card waits
  marked with what it needs.
- The card gets its number and QR only when it is printed, so a cancelled bill uses up none.

## What is there already

| Needed | Already there | Missing |
|---|---|---|
| Rack number | `stockItems.place` in `convex/schema.ts`, set in the Stock app | Racks filled in, for hardware above all; bill items matched to stock items |
| Stock count | `stockCounts`, `convex/inventory.ts` | A count sent by staff |
| Staff and who is present | Attendance (`convex/attendance.ts`) | A sign-in for each staff member |
| Workshop jobs | `workshopJobs`, `convex/workshop.ts`, `workshop-web/` | A POS screen for them |
| Cards from a bill | "From a bill" on the Card screen, the cards by brand (`BillBrandCardsPage.tsx`), the To make list, card backs by brand and years (`cardBacks.json`) | Making them by itself on Save; the brand read from an item typed by hand |
| Purchases from a photo | The voucher queue (`docs/voucher-queue.md`) | The dealer request and its approval |
| Android app | `shiv-counter/`, `shiv-order/` to copy from | The staff app, and its ringing with the screen off |

To add in Convex: a table of pick jobs (bill, line, item, quantity, rack, staff, state,
times) and one of dealer requests (item, quantity, dealer, price, state, who approved). A
staff phone must be able to read and change only its own jobs: today a trusted device is
trusted for the whole app, so this has to be made first.

## Order of work

1. Racks filled in, and bill items matched to them. Without this the phone can show no rack.
2. Giving out, Tick, Can't find and Quantity, with one or two staff.
3. Buy from dealer, with the owner's approval.
4. The Workshop tile in the POS.
5. Guarantee cards from the bill.

4 and 5 need nothing from 1 to 3, so either can come first. Most of 5 is there already, so
it is the quickest to have.

## To be decided by the owner

- Should an item go to the staff member with the fewest jobs, or each to their own racks?
- Does the staff app show prices and the customer's name, or only item, quantity and rack?
- When nobody answers, after how many minutes does the item go to someone else?
- Does every dealer purchase need approval, or only above an amount?
- Guarantee cards: for every bill with a guaranteed brand, or only when the bill's
  Guarantee card switch is on?
- Do all the staff have Android phones with internet in the shop?
