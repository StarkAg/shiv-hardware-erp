# Old bills set aside

Owner, 11 Dec 2026: a customer's account began with a 21,000 receipt (RCT-0006,
19 Dec 2025) dated before the account's opening (19 Sep 2026). "Customer never
pays like this much advance, it's probably old bills ... I don't want it to be
mixed with new records." Left in, it made the new bills look paid (802 Cr
instead of 20,198 Dr).

On a party's ledger, each entry has a box icon next to its pencil: **Set aside
as old bills**. It moves the entry, with its bill if it has one, to a side
account named `<name> (Old Bills)` in the same group, opened the first time it
is needed (same place and phone, opening 0). Nothing is deleted, and the books
still balance: the customer's own account shows only the new bills, and the
side account keeps the old money.

- The account page links the two: "Old bills set aside" on the customer,
  "Back to <name>" on the side account.
- On the side account the same icon reads **Bring back** and moves the entry
  home again.
- The side account is a normal account: it appears in the Customers list with
  its own balance (a receipt there shows as Cr).

Code: `convex/oldBills.ts` (`setAside`, `bringBack`; a bill-backed voucher is
moved through `postBillWith`, as `cliBooks:setParty` does). Tests:
`tests/oldBills.test.ts`.
