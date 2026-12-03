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
- "New number" (smile, folded hands, visiting card first) is decided by whoever asks for
  the send: `greet` is not checked again by the service.
- A send for later: `billWhatsApp:requestNow` with `notBefore` (ms). The Railway service
  sends it at that time by itself, in the sending hours, with no shop computer on. To
  take one back, `billWhatsApp:sendAgain` with its voucherId.
