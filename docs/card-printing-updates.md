# Changing the printed guarantee card: how to update it

## Next time: the steps

The card's layout is one file: `print-server/card-html.mjs`. After changing it:

1. **Commit and push.** The panel website and the screens update within a minute.
   - Panel app 0.1.23 or newer on the counter PCs: prints the new card. No installer.
2. **The shop PC (Jarvis):** in `shiv-hardware-erp`, run

   ```powershell
   npm run deploy -- --only quotation,print-server --yes
   ```

   - **Counter app** (`Shiv Counter.exe`): gets the new screens; it reinstalls itself
     only when its shell changed.
   - **Print server:** already restarted by itself when the file changed. It
     prints for the Counter website, phones and the online queue. The deploy only
     checks that it answers.
3. **If the change touches the card's terms** (the "T&C"), change the QR page too.
   Both copies, or one QR link shows the old terms:
   - `qr-redirect/src/App.jsx`, then `npm run deploy -- --only qr`;
   - the shop site repo `StarkAg/shivhardware`, `app/Gaurantee/[number]/page.jsx`,
     then push (it deploys by itself).
4. **Check:** print one card from the Counter app and one from the Panel app.

Also keep the on-screen preview in step: `src/features/print/GuaranteeCard.tsx`
draws the same card in React.

## Why a card change printed the old card (16 Dec 2026)

The card's red Hindi termite line was changed to a small "T&C apply". The preview
showed the new card at once, but prints kept the old one.

- The preview comes from the screens, which update within a minute of a push.
- The printed card was built inside the installed app, from its own copy of
  `print-server/template.mjs`. It changed only with a new installer, and only
  after the app was restarted.
- On the shop PC it was the **Counter** app that printed, not the Panel app. The
  deploy script skipped it, because it only treated a computer named `hp` as the
  shop PC. Since the new shop PC it is `jarvis`; both are now accepted.

## How it works now (Panel app 0.1.23 and newer)

- The screens build each card's HTML from their copy of `card-html.mjs` and send
  it with the print (`html` in `card:print-direct`).
- The app only renders it, in a sandboxed offscreen window, and prints it.
- An app older than 0.1.23 ignores that HTML and prints its own copy. Updating it
  means closing and reopening the app, then clicking **Restart now**.
- `template.mjs` (print server, WhatsApp bills, `scripts/card-job.mjs`) imports
  the same `card-html.mjs`. The installer and the WhatsApp bills deploy carry it.
