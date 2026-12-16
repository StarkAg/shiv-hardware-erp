# Why a card change printed the old card, and how it updates now

16 Dec 2026: the card's red Hindi termite line was changed to a small "T&C apply".
The preview in the app showed the new card at once, but the counter PCs kept
printing the old one.

**Why:** the app's screens (and so the preview) come from the panel website and
update within a minute of a push. But the printed card was built inside the
installer, from its own copy of `print-server/template.mjs`, so it changed only
with a new app version, and only once the app was restarted.

**Now (from app 0.1.23):** the card's layout is in `print-server/card-html.mjs`.
The screens build each card's HTML from their copy of that file and send it with
the print (`html` in `card:print-direct`). The app only renders it, in a
sandboxed offscreen window, and prints it. A card change reaches the counters
with a push, like any screen, with no installer.

- An app older than 0.1.23 ignores the HTML and still prints its own copy.
- The print server on the shop PC (`template.mjs`) uses the same file; it still
  needs a `git pull` there.
- The QR page's terms (`qr-redirect/` and the shop site) are shipped as before:
  `npm run deploy -- --only qr` and a push to the shop site repo.
