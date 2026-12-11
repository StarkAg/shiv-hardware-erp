# Two photos of the same paper on one bill

Owner, 11 Dec 2026: "both attached bills are same i wanna remove old one",
then "in all ledgers", "like the same ones only right".

## What counts as the same

Only a second photo of the SAME sheet of paper on ONE bill. These are not:

- A carbon copy and its top sheet (Bijay Hardware estimates: the carbon has blue
  smudges). Two papers.
- The same bill written out twice, on a pad page and on a plain slip
  (Pramod Singh, BILL-882). Two papers.
- Page 1 and page 2 of a statement, or two invoices for the same amount
  (Mahadev Sales BILL-1122, Shree Ganesh BILL-346). Two papers.
- Two bank slips of one payment (Rajat Hardware BILL-941: 47,500 + 48,000).
- One order slip on several bills of one party (Kalicharan 867-869, Arjun
  Prajapati 871-874). That is normal; only the extra shots inside it go.

When the two shots differ, keep the one with more writing on it (a return or a
payment written in later). If each shot has writing the other lacks, leave both
(Jaykaran Singh, BILL-617).

## Which one is older

The file's upload time: `npx convex data _storage --prod --format jsonLines`
gives `_creationTime` for each file id.

## How it was taken off

1. Copy the photo to `Code_Play/removed-duplicate-photos/` first.
2. `vouchers:removeAttachment` takes it off the ledger entry.
3. `cliBooks:dropPhoto '{"bill":"428","storageId":"kg2…"}'` (dry run, then
   `"confirm":true`) takes it off the bill card too. `bills:removeImage` is NOT
   for this: it puts the photo back into the Scan queue as a paper to file.

A file is deleted only when no bill, voucher or queue holds it any more.

## Done on 11 Dec 2026

Contact sheets of all 239 bills with 2+ photos were looked at. Older copy taken
off: SAL-0580 (Pappu Jee), BILL-1019 (Kapil Prasad; the newer shot has the
3,800 return), BILL-699 (Advo Pramod Singh), BILL-668 (Sanjay Bose), BILL-428
(Pappu Jee, Naisarai), BILL-867/868/869 (Kalicharan Mahto: slips 803 and 804
were shot three times; the last pair, with the 6,000 payment, kept).
