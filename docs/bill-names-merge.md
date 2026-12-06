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

Kept (bookmark)  <=  absorbed (bookmark, now free):

| Kept | Absorbed | Moved |
|---|---|---|
| Pradeep Gupta Jee, Bazaar Tand (S77) | Pradeep Gupta Ji, Ramgarh (S117) | 1 bill |
| K S N Public School Binjhar (S65) | M/s KSN Public School, Bingtar (S12) | 4 bills |
| Parmanand Singh Ji, RMG (S83) | Pramanand Singh Ji, RMG (S425) | nothing but the name |
| Ajay Kumar Ji, Dunni Ghato (S129) | Ajay Kumar Ji, Duni Ghato (S426, ticked) | the tick |
| Dileep Kumar Ji, Cantonment (S255) | Dilip Kumar Ji, Cantonment (S411) | nothing but the name |

Second round, same day ("check and merge the similar names"): a name spelt
two ways, an entry with no place or only "RMG" beside one with the village
(as with Pradeep Gupta), or one phone and one place:

| Kept | Absorbed | Moved |
|---|---|---|
| Subhash Singh Ji (S19) | Subash Singh Ji, Chattar (S423) | nothing but the name |
| M/s Rajesh Kumar Ji, Patratu Basti (S350) | Rajesh Kumar Ji (S235) | nothing but the name |
| M/s Arjun Prajapati Jee, Chutupalu Jaydiha (S357) | M/s Arjun Kumhar Jee, Chutupalu Jaydiha (S177), same phone | nothing but the name |
| Ashish Sharma Jee, Ram (S58) | Ashish Shami Ji (S63) | 1 bill |
| Pramod Singh Jee, Chhatar (S73) | Pramod Singh Ji, RMG (S128) | 1 bill, 3 vouchers, 2 ledger lines |
| Anil Sharma Jee, Bijuliya (S126) | Anil Sharma Ji, RMG (S07) | 1 bill |
| Suresh Rai Ji, Banjari (S98) | Suresh Rai Ji, RMG (S101) | 1 bill |

Backup of round two: `Documents\shiv-backups\bill-names-merge-2026-12-06-round2.json`.

Third round, same day ("same contact number also merge"): every account
sharing a phone (`phone` or `phone2`, last ten digits). One pair of
customers: M/s Ram Kishor Yadav Ji, Chotkakana (S294) kept, M/s Ramkeshwar
Yadav Ji, Chotkakana (S291) absorbed, both on 8002381058; nothing but the
name moved. Backup: `Documents\shiv-backups\bill-names-merge-2026-12-06-round3-phone.json`.
The other shared numbers are rent and deposit accounts (Front Godown and
Sangam Shoes deposit; Advo Pramod Singh, Shop, Back Down Godown), one account
per premises on purpose, and are left apart.

## Search by phone number

The Ledger search takes a phone number as well as a name: four digits or
more, spaces and +91 aside, matched anywhere in a customer's `phone` or
`phone2` (`filing.folders` and `filing.parties` carry both). The number
shows beside each match. A number is never offered as a new customer's name.

No ledger entries or opening balances were on any absorbed account. A copy
of every record involved, taken just before, is on this PC in
`Documents\shiv-backups\bill-names-merge-2026-12-06.json`.

The first run left Parmanand Singh holding S425 by name as well as S83; the
merge now gives such a number back, and `filing:dropStaleHolds` cleared it.

Not merged, same name but two different phones or two separate villages:
Sumit Kumar, Shailendra Singh, Roshan Kumar, Pappu Jee, Vikram Kumar,
Mithlesh Kumar, Sandeep Kumar, Deepak Poddar, Ajay Kumar (Dunni Ghato,
Chotki Dundi, Block), Haresh/Harish Kumar. Ram Kishor Yadav Ji and
Ramkeshwar Yadav Ji: merged in the third round (one phone).
