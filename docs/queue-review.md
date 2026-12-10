# Review: Claude's questions about the voucher queue

The owner answers Claude's questions about held bills on the **Scan app's
Review screen**: https://shivhardware-voucher.vercel.app, the blue **Review**
key at the top (it shows how many are waiting; it is there only when Claude has
asked something). Built 8 Dec 2026, when the owner asked for "the bills visible
on one side and the answers on the other side", in the voucher app, with a copy
button, and for a permanent link instead of a page at an IP address.

- Each held bill: its photos big on the left (tap one for full screen), and on
  the right Claude's question, why it is asked, answers to tap, a box to write
  one, **Send** and **Copy**. The answers stay in view while a long bill scrolls.
- **Send** saves the answer with the bill (`voucherInbox:answer`); the queue
  watch reads it and acts on it. **Copy** puts "1244: 1,380" on the clipboard
  to paste into the chat. **Copy all answers** at the foot copies every sent answer.
- An answered bill stays, green, until Claude posts it; it leaves the screen
  when the bill leaves the queue (its question is deleted with it).

## For Claude

    npm run queue -- ask 1244 --q "Is the amount 1,320 or 1,380?" --why "The figure is written over." --choices "1,320|1,380" --party "Dwij Kumar Ji, Barkakana" --amount "1,320 / 1,380" --note "Sale, paid online 6 Dec"
    npm run queue -- asks          every open question and the owner's answer
    npm run queue -- unask 1244    take a question back

Asking again replaces the question and clears its answer. `voucherInbox:queueReview`
carries `ask: { question, answer, answeredAt }` on each bill too. Code:
`convex/voucherInbox.ts` (ask, unask, asks, answer; table `queueAsks`),
`voucher-web/src/Review.jsx`.

Every held bill gets its question here as it is held, and the reply to the
owner still starts with the review link (`docs/post-all.md`), now
https://shivhardware-voucher.vercel.app (Review key).

## Doubt buckets

Built 10 Dec 2026 (owner: "place these bills in the doubt center, make a new
bucket"). A bill that cannot be settled yet, and should not stay among the
questions waiting for an answer, is set aside in a named **Doubt bucket**:

    npm run queue -- doubt 1388 1389 1391 --bucket "Sanjay Prasad: 19,875 B/F chain" --note "…"
    npm run queue -- undoubt 1388      back among the questions

On the Review screen it shows on the **Doubt** tab (yellow, beside "To
answer"), grouped by bucket name, each bill with its photos and its question.
It is not counted on the Review key and is never posted from there. The owner
can still answer it; `npm run queue -- asks` marks it `doubt: <bucket>`.
Code: `queueAsks.bucket`, `voucherInbox:doubt` / `undoubt`, `voucher-web/src/Review.jsx`.
