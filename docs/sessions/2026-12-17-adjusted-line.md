# 17 Dec 2026: a bill's knock-off as its own "Adjusted" line

Side session started from the voucher-queue session.

## The ask

Owner (relayed): "show 98 as separate line like adjusted, do in all ledgers".
BILL-1461's 98 had been split out by hand (sale raised to 52,098, a Discount
voucher of 98). Every ledger should show a bill's knock-off that way.

## What was done

- Chose a display split, not new postings: the books keep the bill at its net
  total, so every balance, the Sales account and the GST figures stay as they
  were; each ledger shows the bill at its gross figure and the knock-off on an
  "Adjusted" line. The rule and the code: `docs/adjusted-line.md`.
- Server: `convex/lib/knockOff.ts`, and `reports.ledger` sends `knockOff` on
  each bill line.
- Screens: panel ledger, print packet, WhatsApp PDF, mobile panel, Khata app.
- Tests: `tests/adjustedLine.test.ts` (new) and the posting tests pass. Eight
  older tests (bookmarks, workshop, naming) fail on main too, unrelated.
- Committed and pushed to `main` (fd9a0ac).
- Deployed (owner: "Deploy from main", then "Yes, force it"). From the main
  checkout after `npm run sync`: Khata app with `npm run deploy -- --only khata
  --yes`; Convex with the deploy check forced past an untracked xlsx and two
  stale files on the other computers (a 4-week-old `package.json` version, a
  PNG; no Convex functions). The live ledger now sends the knock-off:
  Jaykaran Singh Ji's SAL-0574 carries 76 and SAL-0709 120, closing 10,038 Dr.

## Before and after, one account (Jaykaran Singh Ji, Lawalong)

Before:

```
12-10  SAL-0574  Sale                        49,500.00            49,500.00 Dr
16-10  ...
01-11  SAL-0709  Sale                         3,526.00             9,598.00 Dr
```

After:

```
12-10  SAL-0574  Sale                        49,576.00            49,576.00 Dr
12-10            Adjusted - 49,576 less 76               76.00    49,500.00 Dr
01-11  SAL-0709  Sale                         3,646.00             9,718.00 Dr
01-11            Adjusted - 3,646 less 120              120.00     9,598.00 Dr
```

Closing balance 10,038.00 Dr before and after.

## Not done

BILL-1461 still carries the hand-made shape (sale 52,098 plus a Discount
voucher of 98) while its bill also keeps `offValue: 98`. Reopened and saved in
the bill editor, the editor would add the 98 discount line again and take the
sale to 52,000, with the separate Discount voucher still there: the account
would come out 98 short. Putting it back to the plain shape (sale 52,000 with
its discount line, Discount voucher removed) shows the same Adjusted line and
removes that trap; left for the owner's word.

## "deploy" (owner)

`npm run deploy -- --yes` from the main checkout at 80ed945: WhatsApp bills
(Railway) and the Shiv Counter app's screens went out. The counter website
failed once ("Could not find .counter-dist") and went out on a second run with
`--only counter` (at 5d8b652). Convex was refused by its check again (the same
untracked xlsx and two stale files); nothing under `convex/` changed since the
forced deploy at 70ecfc9, so the live functions are already current.
