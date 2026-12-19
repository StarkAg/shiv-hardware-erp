# 19 Dec 2026: supplier bills from PDFs, and the font of the amounts

Balances and bank details are left out: the repo is public.

1. **Owner: the Krishna Shakti and Jolly PDFs, "see post in panel".** Repeat copies
   were found and left out. Krishna Shakti invoices 2460, 2859 and 2915 billed the
   deliveries already filed (BILL-639, 1098, 1392) as BILL-1478 to 1480; the account
   matches their ledger. Jolly JDN-5367 and JDN-5832 went in as BILL-1481 and 1482,
   the NEFT payment as BILL-1483.
2. **Owner: a newer Jolly ledger and one more ledger.** Two UPI payments of
   28/11/25 posted: BILL-1484 and 1485. The other ledger does not name its supplier:
   held until the owner says whose it is.
3. **Owner: "Change to return".** BILL-566 was the shop's own invoice 411 to Jolly,
   entered as a purchase. Put in the Trash and posted as Goods Return BILL-1486.
4. **Owner: the return was rejected and the goods came back; "keep the trail".**
   BILL-1486 stays, its note says rejected, and BILL-1487 (ref "411 rejected") cancels
   it. The account matches Jolly's ledger to 31/3/26. The date the goods came back is
   not known: BILL-1487 carries the return's date.
5. **Owner: 1,36 in the balance column "looks like 138"; a professional font?** The
   tables' Barlow Semi Condensed closes up the comma. Amount columns changed to
   Segoe UI on branch `fix/clear-amount-figures`; names stay narrow, Shiv Counter is
   unchanged. Not live, waiting for the owner's word.
6. **Owner: "its professional?"** Yes: Windows' own font, already on the panel's totals.

7. **Owner: "Put it live".** Built on the latest main and pushed (e5988b6); the panel
   website was checked and has the new amount font.
8. **Owner: four AMPJ bills and two ledgers.** AMPJ is Amrapali Steels, Jolly's sister
   firm. Posted: invoices 13273, 13527, 13753 and 1710 (BILL-1488, 1489, 1490, 1493),
   five payments (1491, 1492, 1495 to 1497), the cash discount (1494, as a return: no
   goods) and that discount paid back to the shop (1498). The account matches their
   ledger to 17/9/25. The 2024 lines that cancel out are not posted.
9. **Owner: the Amrapali return "was tried but rejected same".** BILL-565 was the shop's
   own invoice 299 entered as a purchase. In the Trash; return BILL-1499 and its
   cancelling entry BILL-1500 keep the trail.
10. **Open.** The ledger with no supplier name looks like Amrapali's for 2026-27. Its
    opening is lower than the books: the entries between 17/9/25 and 31/3/26 are
    missing. Their ledger for 2025-26 is needed.

## A rejected return

A return the supplier refuses is not deleted: keep the return, say "rejected" in its
note, and post a purchase of the same amount with the reference "<no> rejected".
