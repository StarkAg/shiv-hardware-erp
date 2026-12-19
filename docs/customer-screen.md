# The customer's screen (second display of the counter POS)

Bought for the till: a Posiflex dual-screen touch POS. Its second display
faces the customer. Windows sees it as a second monitor once it is set to
**Extend** (Win + P, Extend). A model with only a 2-line pole display (PD
series, on a COM port) is a different thing and is not covered here.

## What it shows

- No bill open: the shop's logo and name, "Welcome".
- A sale or quotation being typed: every line (item, qty, rate, amount), the
  newest lit yellow for a moment, then discount/GST/round-off and the total
  in big figures. With money taken: Paid and Balance.
- The customer's name, phone, other phone and Aadhaar as they are typed, so the customer can
  check them: large under "Please check your details" until the first item, then one line over
  the items (owner, 19 Dec 2026). The Aadhaar is whole only while it is typed by hand and for 30
  seconds after; then, and when it comes with a picked name, only its last four figures, since
  others in the shop can see the screen.
- **No UPI code for now** (owner, 19 Dec 2026: "hide this QR things for now"): the Show QR key is
  hidden, so the code never comes up. `SHOW_QR_KEY = true` in `BillBuilder.tsx` brings back what
  follows.
- A UPI code for the amount due, **only after Show QR is pressed on the bill** (left of the
  total; owner, 19 Dec 2026: "don't show QR upfront while billing"). Hide QR takes it off, and
  so does any change to the total. It pays to the shop's UPI ID 8709964141@ptyes
  (`VITE_SHOP_UPI_ID` overrides it; `VITE_SHOP_UPI_NAME` the payee name).
- The sale saved: "Thank you", the total, for 8 seconds, then back to the name.

Purchases, payments and the other vouchers never reach it.

## How it works

- Page: `#/customer` (`src/features/customer/CustomerScreen.tsx`). It only reads.
- The bill form (`BillBuilder`) sends what it shows through
  `src/lib/customerDisplay.ts`: Electron IPC in the desktop app, a
  BroadcastChannel and localStorage in a browser. From a Counter in POS mode it also goes
  through Convex to a screen open on another device ("On a phone" below).
- The desktop panel (`electron/main.cjs`) finds the monitor it is not on,
  and opens `#/customer` there full screen, unfocusable (a customer's tap
  never takes the keyboard from the counter). It looks again when a monitor
  is plugged in or taken away. One monitor: nothing opens.
- `SHIV_CUSTOMER_SCREEN=window` opens it as an ordinary window instead (to
  try on a one-screen PC); `=off` never opens it.

## Showing it without the POS

In a browser: `npm run dev`, then two windows side by side,
`http://localhost:5180/#/bills` and `http://localhost:5180/#/customer`.
Start a sale in the first; the second follows.

In the desktop app on one screen:
`SHIV_CUSTOMER_SCREEN=window npm run desktop:dev`.

## On a phone

`https://shiv-panel.vercel.app/#/customer`, opened in the phone's browser (the shop PIN once).
It shows the bill as it is typed on any Counter in POS mode: the website, the Android app or
the PC app.

The bill is sent only while this page is open on another device (owner, 19 Dec 2026). The page
says it is open every minute (`customerScreen:opened`) and when it is closed or put away
(`closed`); the bill form on the POS listens (`src/features/customer/CustomerScreenFeed.tsx`)
and sends from the moment there is one. Not heard from for two and a half minutes, it counts as
closed. Two POS typing at once: the screen shows whichever typed last.

Its functions in `convex/customerScreen.ts` went live on 19 Dec 2026. On a cloud without them the
website and the Android app always send, and the PC app does not.

## Bills typed on the phone POS

The Shiv Counter Android app has a BILL tile on its home screen (since
2026-11-20). It opens the panel's own bill form and day book
(`BillBuilder`, routes `/bills`, `/day` in `src/counter.tsx`, only inside the
app), saving to the same books through Convex, with the post and photo queues
running as on the PC. Ledger links from the form come back to the day book.

The phone has no customer-facing screen of its own, so its bill form also
sends what it shows to Convex (`convex/customerScreen.ts`, one row, newest
wins, one call at a time). The counter's customer screen listens to that row
as well as to its own PC:

- whichever device sent the last bill or thanks is on screen;
- an "idle" (a form closed) only clears the screen if it came from the device
  on screen, so the phone leaving its form never blanks a PC bill, or back;
- a phone bill older than 10 minutes is not shown when the screen opens;
- a cloud fault switches off only the phone feed (`QuietFail`), never the
  screen.
