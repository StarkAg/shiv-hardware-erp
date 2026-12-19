# Sending a guarantee card's digital copy

Shiv Counter sends a card to the customer's WhatsApp (owner, 19 Dec 2026): a picture
of the **front** (customer, items, QR) with the **verify link** under it, then a
picture of the **back** (the brand's design).

- **Where:** Card History, the green WhatsApp key of a card. And on the Card screen,
  "Send GC-…" comes up beside the Card 1 / Card 2 tabs once a card is saved, printed
  or generated; it stays after Print has emptied the form.
- **From which number:** the Shop WhatsApp (79705 50954), like quotations. The PC can be off.
- **Nothing goes until Send is pressed.** The key itself says the number it sends to,
  and what is on the screen is exactly what goes.
- **The link is tried first.** A card saved a second ago may still be on its way to the
  cloud, and the customer would see "Card not found". If it does not open, nothing is
  sent and the box says so.
- **The back design** is found from the brand and the years, both. A design of the same
  brand for other years is never taken by itself: it would promise the wrong guarantee.
  When none fits, staff pick one (or "No back"), and that pick is remembered on that
  device for the brand and years.
- **If the back fails after the front went,** Send becomes "Send back to …" and sends
  only the back, so the customer does not get the front twice.
- **Share** gives the same two pictures and the words to the phone's own share list, or
  saves the pictures where a browser cannot share. **Copy link** is the link alone.
- A card older than the QR secrets has no link; its pictures go without one.
- The front shows the customer's UID, as the printed card does.

Code: `src/features/guarantee/SendCardCopy.tsx`, `src/lib/cardCopy.ts`. Check:
`tests/browser/send-card.mjs` (it sends nothing).

The key in Card History used to send Meta's "card ready" text template. That message
still goes by itself, from the Shop number, when a card is printed or generated.

## The brand in the design name

What is typed in "Brand for this card" shows in every line's Type box as it is typed.
A line left so prints the brand; a design number typed over it stays when the brand
changes. Nothing is stored in the line itself (a blank Type has always printed the
brand), so the empty line at the foot, where it shows in grey, is not a line on the card.

## More than one number on a card

The plus key beside Mobile adds a second and a third number (owner, 19 Dec 2026). Three is
the most the card's one "Mob" line holds at a size that can be read. They print as
"Mob - first, second, third"; Card History shows and finds all of them; the Send box has a
key for each, and sends to one at a time. Card from a bill brings the bill's second number.

- The first number is still the customer's own: their account in the books, and the
  WhatsApp message that goes by itself on Print, use that one only.
- Kept as `customer.otherMobiles` on the card (`src/lib/cardMobiles.ts`); a card with one
  number is saved exactly as before, so nothing on the server changed.
- The page the QR opens (both copies, `qr-redirect/` and the shop site) still shows the
  first number only. Test: `tests/browser/card-mobiles.mjs`.
