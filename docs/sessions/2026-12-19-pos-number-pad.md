# 19 Dec 2026: the POS number pad

- **(Screenshot of the Readymade Door screen in POS mode) The buttons are not fast typing
  friendly, I think; see more. Then: find issues and fix.** Found in the code and fixed:
  keys acted on the lift of the finger and lost fast figures; the pad covered half of a wide
  screen and hid the prices (now a column at the right); a tap on a price set or Print with
  the pad open could miss as the page moved; 0 in the soot might not move on, and 8 or 9
  there became 7 without a word; a wrong size could not be reached with Delete; the whole
  print preview was drawn again on every figure; a failed print's message could sit under
  the pad; no key sound on a Windows POS; price set and copies buttons too narrow.
  Details: `docs/shiv-counter-android.md`, "The number pad".
  Type check, build and the new tests pass. 8 other tests and one test file fail the same
  with and without this change. Not looked at in a browser and not tried on the touch POS.
  Pushed to main; the Counter is not deployed yet, asked the owner.
- **Show me first.** Ran the Counter on the shop PC with no cloud, in POS mode, and typed a
  size with real touches at 1920x1080, 1366x768 and 1024x768 (`tests/browser/pos-pad.mjs`);
  sent the pictures. It found one more fault, fixed: a button tapped within half a second
  of the last figure left the pad open. "Guarantee" and "Warranty" no longer run together on
  a smaller screen. Pushed; still not deployed, waiting for the owner's word.
- **(Picture of the soot pad with 8, 9 and the point grey) You can instead make the keypad
  for only till 8.** The soot's pad now has only 0 to 7 (8/8 is a whole inch), the 7 and the
  0 wide, no grey keys; the other figures stay in their places. The point key shows only where
  a point can be typed. Same touch test passes on the three sizes.
- **Make it live.** Counter website and the Shiv Counter app (screens only) deployed at
  7954062; both live copies checked to carry the new pad. `npm run deploy` needs `--yes`
  when it is not run in a terminal. Not deployed, not part of this: Convex and the WhatsApp
  bills server, which show changes waiting. Still to try on the real touch POS.
- **You can auto open the keypad when a quote is opened; you can make such changes yourself,
  please note.** A new quotation now opens with the pad up on its first size (Height; Length
  for Bed Inner Ply). Not on a saved quotation, nor Size Rates, which starts with the brand.
  The touch test opens both from the tiles and passes on the three sizes. The note is in
  `AGENTS.md`. Pushed; asked about going live.
- **(Should small Counter changes like this go live without asking too?) Yes, always.** Noted
  in `AGENTS.md`. The keypad opening by itself deployed to the Counter website and app.
- **(Picture of the soot pad with the wide 7 and 0) No, revert to the earlier one; habit is
  better if it's the same, so you should have stopped me from changing it. Then: note in .md
  for future.** Every box has the same keys in the same places again, 8, 9 and the point
  greyed for the soot. The rule, and to speak up before a change that breaks it, is in
  `DESIGN.md` ("Habit: a key never moves") and `AGENTS.md`. The touch test now checks that no
  key moves from box to box. Deployed to the Counter website and app.
- **Go through the full POS flow when a customer comes, find issues, score it, aim for 10/10.**
  Walked on a local copy, by touch. Fixed: a second size printed from the same quotation screen
  was saved over the first customer's quotation; the bill form squeezed beside the number pad;
  an extra Next on the unit and the rate of every line; the guarantee card's rows cut short;
  "Failed to fetch" when a print fails; narrow icon keys. New and Products keys at the right of
  a quotation, so the next customer does not need Home.
- **How would a name be written, with no keyboard there?** A letter keyboard of the Counter's
  own (`src/components/PosLetterKeys.tsx`), for every box that takes words. Letters and figures
  change places as the boxes are walked. First **use ABCD keyboard**, then **make it phone-like
  QWERTY** and **width also phone-like, as the habit is there**: a phone's order and shape, ten
  keys a row, not stretched. The touch test (`tests/browser/pos-letters.mjs`) makes a whole bill
  by touch, 22 taps with the name and item typed. It found that the last Next of a bill also
  pressed Home behind the keys; fixed in both keyboards.
- **Add to plan.md: items given to staff as the bill is made, a staff Android app with rack
  number, Tick, Can't find, quantity, Buy from dealer approved by the admin; the workshop flow
  in the same POS. Then: guarantee cards made by themselves from the bill, brand-wise, ready to
  print.** Written in `plan.md`, with what exists already and what the owner has to decide.
  Nothing built.
- **There is a customer side screen too; a link to open it on a phone.**
  shiv-panel.vercel.app/#/customer (`docs/customer-screen.md`, "On a phone").
  All of the above is pushed; the Counter is not deployed yet, asked.
- **Make it live.** Counter website and app deployed at 886764d: the letter keyboard and fixes.
- **How can we make it 10?** Fewer taps, and one real run on the POS. The slip and the pad bill
  now open blank with the keys up once the last one is printed or sent; a slip's Next goes item,
  quantity, amount, next line; Last slip brings the printed one back.
- **The bill should show live on the customer screen, only when that page is open on some
  device.** Built (`docs/customer-screen.md`, "On a phone"); needs the Convex deploy, asked.
- **A drop-down can be given for units.** Tapping Unit on a bill at the POS opens the shop's
  units as big keys; New unit to type one.
- **Please update the Shiv Counter app. Do not do much testing, I test myself.** Type check and
  build only, then deployed to the Counter website and app. The new slip, pad bill and unit
  picking were not walked through by touch.
- **Done?** Yes: Counter website and app at 9da5590.
- **Update it (the main server, for the customer screen).** Compared with the live server: only
  `customerScreen:opened`, `closed` and `screens` are new, nothing live would be removed.
  `npm run deploy:convex` refused: an untracked `Door_Brand_Comparison.xlsx` here, an old
  `package.json` on hp (4 weeks) and `qr-only.png` on mac (10 days), none of them server files.
  Not forced and nothing deployed: asked the owner.
- **I override (the safety check).** Convex deployed past it: three functions added
  (`customerScreen:opened`, `closed`, `screens`), none removed. The three leftover files were left alone.
- **Bills should show the earlier bills and New bill, with a Back in a bill that keeps it as a
  draft; do such things on your own, note the intelligence I expect.** Built (`docs/shiv-counter-android.md`,
  "Bills in POS mode"). Back was first put at the top of the form, where it scrolled out of sight;
  moved to the foot beside Home. Two half made bills, taking one up, deleting one and the search
  were gone through by touch on a local copy. Put live on the Counter website and app.
- **48?** (an empty bill showing a total of 48). An item's name wiped off left its amount behind,
  hidden. Wiping the name now clears the amount; kept drafts that had it are put right on opening.
- **Don't show the QR upfront while billing.** Show QR key on the bill, left of the total; the code
  is on the customer screen only then, and goes when the total changes.
- **Show name, contact and Aadhaar live too, so the customer can check.** Done
  (`docs/customer-screen.md`). Aadhaar whole only while typed, then its last four figures.
- **Make it good looking (the guarantee card screen).** White, ruled in black, keys at the left,
  number and date at the right, boxes that can be seen, black for the card in hand, no red years.
  The card itself is not changed. Only in POS mode, from a tablet up.
- **Back button in each screen, around the top.** One strip on all 19 screens
  (`docs/shiv-counter-android.md`, "Back, on every screen"); the bill's Back moved up to it from the foot.
  Checked by touch on a local copy; put live on the Counter website and app.
- Live: Counter website and app at 17d7d67, the Panel website (the customer screen page) by its push.
- **Guarantee card: pick up the rate I give to the 1st line, and match thickness.** A new line takes
  the thickness of the line above as soon as anything is typed in it, and the rate of the first line
  of that thickness, before the quotation's rate. A rate given to the first line afterwards goes to
  the lines under it of the same thickness; a rate typed on a line of its own stays. Another design
  that the price list prices itself keeps that price. Duplicate last row follows the same rate
  (`editSizeRows`, `givenRate` in `src/lib/guaranteeRate.ts`). Put live on the Counter and Panel.
- **Fix the keyboard one too (the guarantee card screen without POS mode).** The same look on the
  keyboard Counter, with smaller boxes and keys (`--gc` sizes in `src/counter-signs.css`). New, Save,
  Generate, Print and From a bill keep their order but start at the left, as at the POS.
  Checked by `tests/browser/card-keyboard.mjs`. Put live on the Counter website and app.
- **Pass all screens through this clean look, POS and not.** Started: pictures of every screen taken
  (`tests/browser/all-screens.mjs`) and the look planned. Waiting behind the owner's next asks.
- **First get me a way to send a digital copy of the guarantee card, front and back, and the verify
  link.** Built (`docs/send-guarantee-card.md`): the green key in Card History, and a Send key on the
  Card screen after Save or Print. Checked on a local copy with made up cards; no real WhatsApp was sent.
- **When anything is typed in the brand, type the same in the design name too.** Done, letter by letter;
  a design number typed on a line stays (same page, last part).
- **Auto calculate commission in a box, from a C button in the bill row, with an editable %, by the
  total.** Built on the POS Bills list (`docs/shiv-counter-android.md`, "Bills in POS mode"). A sum only,
  nothing saved. This, the Send card and the brand in the design names go live together.
- Live: Counter website and app at 1e19a11 (Send card, brand in the design names, C for commission).
- **It's 5, 10, 13, 15 (the quick percents of the commission box).** Changed.
- **In the guarantee card allow more than 1 number.** Up to three, with a plus key beside Mobile; on the
  printed card, in Card History and to pick from in Send (`docs/send-guarantee-card.md`, last part). The
  page the QR opens still shows the first only: both its copies have to change together, so asked.
- Live: Counter website and app at d5eb137 (more numbers on a card, 5 / 10 / 13 / 15).
- **Pass all screens through this clean look, for both POS and non POS.** Done for all 29 screens
  (`src/counter-look.css`, row in `DESIGN.md`). The keys keep their order; the Day Book's
  search row stands one line higher on a wide screen, as Loading now fits beside it. The guarantee card screen and everything that
  prints are the same as before, checked element by element. Two old faults on a phone in POS mode put
  right on the way: the Pad bill's boxes were squeezed beside its picture, and Toto's marks covered the
  drivers' names. The Day Book was seen only while loading (no cloud on the test copy). Asked first.
- **Make it live.** Live: the clean look, Counter website and app at ca18ca3.
- **In POS mode make the billing page clean; no pic needed, a 0 pic flow. Use the full display size the
  best way. Give a preview button to see the bill.** Built, POS mode only (`docs/shiv-counter-android.md`,
  "The bill form at the POS"). The keyboard form is the same, compared picture to picture. Bills made by
  touch on a local copy at four screen sizes; no real save or print. Asked first.
- **Make it live.** Live: the new POS bill page, Counter website and app at 5189ce8.
- **Hide the quotation's print preview in a button.** A Preview key after Print, on every quotation, POS
  mode only (`docs/shiv-counter-android.md`, "The quotation at the POS"). Checked by touch on a local copy
  at four screen sizes. Put live on the Counter website and app.
- **Hide the QR things for now.** The Show QR key is off every bill, so no UPI code comes on the
  customer's screen. One word brings it back (`docs/customer-screen.md`). Put live on the Counter website
  and app; the Panel by its push.
- **In POS auto generate ref.** A new POS sale fills its own Ref, like SH-191226-1478.
- **These buttons keep at their place only, so no scroll** (Cancel, Preview, Save, Print). They stay
  right above the keys now.
- **Remove this bin, Tally doesn't have it; see what else is missing against Tally.** The bin is off the
  bill lines; a wiped name and Next, or Ctrl+D, takes a line off. The comparison is still to be given.
- **From phone hide all these** (the bill's column names and line numbers), **use least scroll.** Done on
  the phone bill.
- **We don't bill on a phone: focus on quotations, least scroll, preview behind a button.** Being worked
  on; nothing of it is in this push.
- **Git push before the tokens finish.** Pushed the bill changes above. Not yet put live on the Counter.
