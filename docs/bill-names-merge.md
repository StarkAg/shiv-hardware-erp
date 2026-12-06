# Bill Names: merging one customer written two ways

Owner, 6 Dec 2026, with two searches on the Bill Names Ledger: "Pradeep Gupta
Jee, Bazaar Tand" (S77) beside "Pradeep Gupta Ji, Ramgarh" (S117), and "K S N
Public School Binjhar" (S65) beside "M/s KSN Public School, Bingtar" (S12):
"merge all these types".

## On the phone

1. Ledger, search the name. When two or more come up, **Merge** shows under
   the search box.
2. Tap the ones that are one customer (when the search found exactly two,
   both are already ticked). **Merge** at the foot.
3. **Keep which name?** The one with the most bills is chosen; tap another to
   keep that instead. **Merge**.
4. The screen shows the kept bookmark large and says which bookmarks to empty
   onto it ("Put the bills on S117 onto S77"). Those numbers are free again.

Which accounts are the same person is the shop's call, so nothing is merged
by itself: two Pradeep Guptas in two towns may be two people.

## What happens (`filing.mergeCustomers`, `convex/merge.ts`)

- The kept customer keeps their name and bookmark. The others' slips still in
  the stack or on the table move onto that bookmark; filed ones stay filed.
- The accounts are merged in the books with the same `mergeAccounts` the CLI
  uses (`npm run books`, `merge:accounts`): vouchers and their lines, the bin,
  statements, scanned bill lines, cash entries, lessons, workshop jobs, a staff
  pay profile, the counter's saved bills, the filing rows, a bookmark held by
  name and a tick. Opening balances are added; a phone, place, GSTIN, Aadhaar,
  folder or tag only the other had is kept. The other account is deleted.
- Two different folders stay two pieces of paper: the screen names the one to
  empty into the kept customer's.
- A customer and a supplier are never merged (two sides of the books).
- It cannot be undone from the app. Each merge is in History as
  "ledger.merge-duplicates ... (Bill Names)".
