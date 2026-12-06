# Bill Names: merging one customer written two ways

Owner, 6 Dec 2026, with two searches on the Bill Names Ledger: "Pradeep Gupta
Jee, Bazaar Tand" (S77) beside "Pradeep Gupta Ji, Ramgarh" (S117), and "K S N
Public School Binjhar" (S65) beside "M/s KSN Public School, Bingtar" (S12):
"merge all these types". Then: "not merge button, you do the merging, tell me
what you merged", and "retain marked if merged".

So there is no Merge button on the phone. Merges are done by hand with the
CLI, after looking at the candidates, and reported to the owner.

## Doing a merge

1. Find candidates: dump `ledgers`, `groups`, `filing`, `filingHolds`,
   `sortMarks` with `npx convex data <table> --limit 8000 --format jsonl`, and
   compare customers' names and places with honorifics ("M/s", "Ji", "Jee")
   and punctuation removed, by spelling distance.
2. Merge only the same person: one name spelt two ways in one place, or what
   the owner names. A common name in two villages (Sumit Kumar, Mini Market
   and Barkakana; different phones) is two customers. A shared phone with two
   different names is asked about, not merged.
3. Keep the account with the most bills, then the lower bookmark.
4. Dry run, then for real:

   ```
   npx convex run filing:mergeCustomers '{"keep":"<id>","absorb":["<id>"],"dryRun":true}'
   npx convex run filing:mergeCustomers '{"keep":"<id>","absorb":["<id>"]}'
   ```

5. Tell the owner which bookmarks to empty onto which (`freed` in the answer).

## What happens (`filing.mergeCustomers`, `convex/merge.ts`)

- The kept customer keeps their name and bookmark. The others' slips still in
  the stack or on the table move onto that bookmark; filed ones stay filed.
  The others' bookmarks come free.
- A tick on either stays on the merged customer, at the later time.
- The accounts are merged in the books with the same `mergeAccounts` that
  `npm run books` uses (`merge:accounts`): vouchers and their lines, the bin,
  statements, scanned bill lines, cash entries, lessons, workshop jobs, a staff
  pay profile, the counter's saved bills, the filing rows and a bookmark held
  by name. Opening balances are added; a phone, place, GSTIN, Aadhaar, folder
  or tag only the other had is kept. The other account is deleted.
- A customer and a supplier are never merged (two sides of the books).
- Each merge is in History as "ledger.merge-duplicates ... (Bill Names)".

## Merged, 6 Dec 2026

See the list at the end of this file (added after the merge ran).
