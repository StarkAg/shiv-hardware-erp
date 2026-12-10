# The panel's WhatsApp "To send" list

- A sale is listed when it was typed after the list's start (`settings.billWhatsAppFrom`)
  and has not been sent, marked sent or skipped. The date on the slip does not matter:
  until 4 Dec 2026 it did (only slips dated within 7 days of the start), so a slip with
  an older date never showed.
- Today, yesterday and the day before have a list each; everything else is "older".
- On 4 Dec 2026 the owner cleared the past: the start was moved to 4 Dec 2026, 00:00 India
  time. The 137 bills before it are not marked sent; each can still be sent from
  "Older bills".
- Switching automatic sending on moves the start to that moment, so it empties the list.
- "New number" (smile, folded hands, visiting card first) is ticked by whoever asks for
  the send, and the service still skips it for a chat that already has anything in it:
  greeted before, written to by the owner since the link, or sent over by the phone when
  it was linked (the service reads the phone's chat list only at a fresh link). Before
  4 Dec 2026 it greeted whenever ticked, and customers got it twice.
- Every sale bill is followed by one line: "Your bill only for records." A bill on its own
  read as asking to be paid, and customers on account started paying (the owner, 4 Dec 2026).
- A new customer's first bill of one or two items is not sent (the owner, 4 Dec 2026),
  whether it was asked for by hand or not. New means nothing earlier in the books for
  that account, no opening balance, and the account made at most 10 days before the sale's
  date (bills are often typed days later); a walk-in (W/B) is new while their number has never been sent a
  bill. Only a one-page photo can be that small: the service asks the bill reader
  (`ai.itemRows`, Claude) to count its items and records the bill as skipped, "new
  customer, 1 item: not sent". If the count fails, the bill goes as usual.
- A send for later: `billWhatsApp:requestNow` with `notBefore` (ms). The Railway service
  sends it at that time by itself, in the sending hours, with no shop computer on. To
  take one back, `billWhatsApp:sendAgain` with its voucherId.
- **Old papers do not go on WhatsApp** (owner, 10 Dec 2026: "for WhatsApp queue I want
  only the recent papers to send, like only the customer bills"). Old slips filed from
  the voucher queue are typed today, so they land in To send. On 10 Dec 2026 the 106
  sales dated before 1 Dec 2026 were taken off with `billWhatsApp:markSent` reason
  `O/A` (not counted as sent; each can be put back with Send again); the 15 dated
  5 to 9 Dec stayed. After posting old slips, take them off the same way.
- **One list, one history** (owner, 10 Dec 2026: "don't keep things separate"). Open
  quotations wait in To send with the bills (by their date, in the list view's day
  lists; under the bills in the bill view), and the page has one History of bills and
  quotations together. The separate Quotations section is gone.
- **Send now shows the bill and the number** (10 Dec 2026): the photo above an editable
  WhatsApp number box. A number changed there goes for that bill only
  (`requestNow` stores it as `requestedPhone`); the account keeps its own.
