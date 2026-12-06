# Bill Photos: seeing a date past the three days (the hidden "Other date")

Bill Photos (`gallery-web/`) shows Today, Yesterday and the day before. Any
other date is hidden on purpose (owner's ask, 4 Dec 2026), and was asked
about again on 6 Dec 2026 ("in bill photos there is a way to see other
dates"), so here is how it opens:

1. Tap the **Shiv Hardware logo** at the top left **five times quickly**
   (within two seconds). The phone gives a short buzz.
2. An **Other date** key appears beside the days. It stays until the app is
   closed.
3. Tap it. The first time on a phone it asks for the **6-digit code from
   Google Authenticator**. Once a phone gets it right, it never asks again
   (`shiv-gallery:other-dates:v1` in that phone's storage).
4. Pick the date and press **Show**. That day's bill photos open like any
   other day; the calendar key beside it picks another.

The code is checked by the WhatsApp bills sender on Railway
(`whatsapp-bills`, `/send-picture?unlock=1`), which holds the secret, so the
date picker needs a signal. Code: `gallery-web/src/App.jsx` (`tapLogo`) and
`gallery-web/src/OtherDate.jsx`.
