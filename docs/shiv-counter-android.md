# Shiv Counter on Android ("POS for the phone")

Tony asked on 19 Nov 2026 for the Shiv Counter as an Android app that works by
touch, like a POS. A Posiflex POS machine for the counter is planned later; this
is the phone version for now.

## How it fits together

```
Shiv Counter app on the phone (shiv-counter/, in.shivhardware.counter)
   │  a web view of https://shivhardware-counter.vercel.app
   │  user agent + "ShivCounterApp/<version>"
   │  window.ShivCounterAndroid: share(files), print(title), version()
   ▼
The Counter website (counter.html → src/counter.tsx)
   │  src/lib/posApp.ts sees the user agent and switches on:
   │    - html.pos-app: the touch look (counter-signs.css)
   │    - /pos: home screen of big tiles (features/pos/PosHome.tsx)
   │    - the Home bar in place of the swipe bar (CounterLayout)
   │    - the number pad for number boxes (components/PosNumberPad.tsx)
   │    - navigator.share / window.print / save links through the bridge
   ▼
Same Convex, same shop PIN, same print queue as the website
```

The app is only a frame. **A change to the Counter's screens goes out with
`npm run deploy -- --only counter` and reaches the phone at once, with no new
APK.** Only a change inside `shiv-counter/` needs a new build.

The touch look switches on by itself when the user agent has `ShivCounterApp/`.
Anywhere else (the PC app, a tablet, the website) it is the **POS mode** toggle,
at the foot of the Counter's side menu (on a phone, last in the bottom bar):
kept on that device in localStorage (`shiv-counter:pos`), full screen from the
first tap, and turned off with **Exit POS** on the tiles (`src/lib/posApp.ts`).
The phone's own sharing and printing stay the Android app's.

## What the app does that the website cannot

| | How |
|---|---|
| Full screen, screen stays on | Bars hidden (swipe from the edge brings them back), `FLAG_KEEP_SCREEN_ON` |
| Back goes back a page | `onBackPressed`; at the first page the app is put away, not closed |
| Camera and gallery in photo boxes | `onShowFileChooser`, the phone's camera app through a FileProvider (no camera permission) |
| Share a quotation picture to WhatsApp | `posApp.ts` defines `navigator.share`, files go to `ShivCounterAndroid.share` as base64, the phone's share sheet opens |
| Print (the slip, a preview) | `window.print` calls `ShivCounterAndroid.print`, Android's print screen, A4 |
| Save links (a blob with a download name) | Handed to the share sheet, where they can be saved or sent |
| Links to WhatsApp, the dialer, UPI, the guarantee site | Opened in their own app; a blank window pointed at a link (a bill photo, another shop app) is caught the same way |
| No internet | A plain "No internet / Try again" page |

Quotations and guarantee cards print through the shop PC as they do from the
website (`printViaShop`, the print queue). Printing straight to the Epson with
the PC off is still the plan in `docs/one-tap-phone-print.md`.

## The letter keyboard

Only on the touch POS (`posLetterKeys`, `src/lib/posApp.ts`): a phone or tablet keeps its own.
`src/components/PosLetterKeys.tsx`, a phone's QWERTY in its order and shape, comes up for every
box that takes words. Next is the PC's Enter. A real keyboard puts it away. Test, by touch:
`tests/browser/pos-letters.mjs`.

## The number pad

Every number box (type number or tel, or inputmode numeric / decimal / tel)
gets the pad instead of the phone's keyboard. The first key replaces what is
in the box, as on a till. **Next** is the PC's Enter (`lib/enterFlow`): past
the last box it lands on the screen's Print button. **Done** puts it away.
The point key is off for counts and phone numbers. A box can opt out with
`data-pos-pad="off"`.

For the touch POS (owner, 19 Dec 2026: "the buttons are not fast typing friendly"):

- A new quotation opens with the pad up on its first size. Not a saved one, and not
  Size Rates, which starts with the brand.
- A key acts as the finger lands, not as it lifts. Before, a second finger landing
  before the first had lifted lost a figure.
- On a wide screen (1280 and up, lying down) the pad stands at the right, with the
  page at its full height beside it. Across the foot it left one price row in view.
  Between a phone and that, it is the tablet's four-across pad. In a dialog it is
  always at the foot.
- The pad closes only after the finger is up, so a tap on a price set or Print with
  the pad open does not miss its button as the page moves.
- A 0 in the soot moves on. 8 and 9 are greyed there (they were taken as 7).
- Every box has the same keys in the same places; what a box cannot take is greyed, never
  removed. A soot pad of 0 to 7 alone was tried and taken back: the hand works by habit.
- Delete in an empty size box goes back to the size box before it.
- The print preview follows a moment behind the typing (`useDeferredValue`).
- A Windows PC clicks, since Chrome there has `vibrate()` but no motor.
- The rules for a size box are in `src/lib/padRules.ts`, tested in `tests/padRules.test.ts`.

## The shop tablet (portrait) and haptics

The counter tablet is a Lenovo Tab M8 (TB-8705X), held upright. Owner, 6 Dec
2026: "build the Shiv Counter app fully optimized for this tablet size", and
"haptic feedback in the app for the tablet, and while typing numbers in the
keypad".

- **Tablet layout.** A touch screen whose short side is 600 and up (`onTablet`,
  `src/lib/posApp.ts`) gets `html.pos-tablet` in the touch look. PosHome then
  shows the full sign, a bigger Bill key and blue keys, and the rest three
  across. The number pad becomes a counter machine's: four across, with Back and
  Done beside the figures and a tall Next, so its keys are bigger and the pad is
  lower than a phone's. A phone keeps its own layout. To try it against
  `npm run dev`: `counter.html?pos&tablet#/pos`.
- **Upright either way up.** From 1.5 the app is `sensorPortrait`, so a tablet
  in a stand can sit with its charging port at the top.
- **Haptics** (`src/lib/haptics.ts`). Every key and tile buzzes. Pad keys buzz as
  the finger lands; tiles and buttons buzz on the tap, so a scroll stays quiet.
  A control can ask for a kind with `data-haptic="key|tap|confirm|reject"`, or
  `off` for none. In the app the buzz is `ShivCounterAndroid.haptic(kind)`
  (from 1.5, with the VIBRATE permission, which is granted at install). A web
  view has no working `navigator.vibrate`. In a phone browser with the POS
  toggle on, `navigator.vibrate` does it. App 1.4 and older, an iPhone, and a
  tablet with no vibration motor stay silent. `ShivCounterAndroid.hasHaptics()`
  says whether the device can buzz at all.
- **Why 1.5 did not buzz on the tablet, and 1.6 does.** On the TB-8705X the
  owner felt the keyboard's buzz but never the app's (6 Dec 2026). Android's
  vibration log (`adb shell dumpsys vibrator`) showed the difference: the
  keyboard (Gboard) and the Lenovo home screen send Android's own key click
  (`Prebaked{mEffectId=0}`, usage 13, touch feedback), which the device plays
  as its motor needs; 1.5 sent plain 14 to 18 ms pulses (`OneShot`, usage 0),
  too short for that motor to turn. So from 1.6 `haptic()` sends the same
  click as the keyboard: `VibrationEffect.createPredefined` (click for a key
  or tile, heavy click for Next, double click for a dead key) with touch
  feedback attributes. Android 8 and 9 have no preset clicks and get 30 to
  45 ms pulses. If a device's buzz is ever in the log but not felt, compare
  it with what that device's keyboard sends there.
- **Only the plain click works on this tablet.** Owner, 6 Dec 2026, once 1.6
  buzzed: "make it harder and more stiff". Every key was given the heavy click
  (`Prebaked{mEffectId=5}` in the log), and the buzz was gone: "now the
  vibration is gone". The tablet's motor plays only what its own driver
  makes, which is the plain click (`mEffectId=0`). Any other effect (heavy click,
  double click) Android draws as plain pulses, and those, like 1.5's pulses
  and `cmd vibrator vibrate`, do not move it. So the website asks the app for
  `"key"` (the plain click) on every key, tile and Next (`APP_KIND`,
  src/lib/haptics.ts), and a dead key gets two clicks 90 ms apart. No new APK.
- **What the tablet's motor is.** Its vibrator is Android's basic driver
  (`lshal`: `android.hardware.vibrator@1.0`, `vibrator.default.so`), not
  rooted, so its settings files cannot be read or changed. That driver has no
  preset effects and no strength: Android plays its "click" as its own short
  pulse pattern (`config_virtualKeyVibePattern`), and the motor only runs on or
  off. The touch vibration strength was set to high
  (`adb shell settings put system haptic_feedback_intensity 3`, owner's ask,
  6 Dec 2026); Android then marks each click strong (`mEffectStrength=2` in
  the log), but this driver has nothing to do with it.
- **Vibration strength keys (app 1.7).** So the only way to a harder buzz
  is a longer pulse. At the foot of the Counter's Home, **Vibration: Light,
  Medium, Strong, Strongest** (`VibrationKeys`, PosHome.tsx): a tap buzzes
  that level, so it is chosen by feel, and it is kept on that device
  (localStorage `shiv-counter.buzz-level`). Light is Android's click; the
  others are one pulse of the click's length times 1.5, 2 and 3, at most
  150 ms (`ShivCounterAndroid.buzz(ms)`). The click's length comes from
  `ShivCounterAndroid.buzzInfo()`, which reads Android's patterns; the app
  also writes them to the log at start (`adb logcat -s ShivCounter`). The keys
  show only in app 1.7 and up.
- **Clicks and the flash.** Where nothing can buzz (an iPhone), and on the
  tablet while it is still on app 1.5, every key clicks
  (`src/lib/keySound.ts`: a few milliseconds of tone made with Web Audio,
  through the media volume, so the volume key sets it). In the touch look
  every key pressed flashes dark (`.pos-pressed`, counter-signs.css), buzz or
  not. Pad keys click as the finger lands, Next gives two rising ticks, a
  dead key a low double knock.

## The app updates itself

Since version 1.1 (versionCode 2) the app keeps itself up to date
(`shiv-counter/.../Updater.kt`). The Counter's screens never need this; it is
only for changes inside `shiv-counter/`.

1. Raise `versionCode` (and `versionName`) in `shiv-counter/app/build.gradle.kts`,
   commit and push. GitHub builds the APK.
2. `npm run release:counter-android -- --notes "What changed"` waits for that
   build if needed and publishes it as release `counter-v<versionCode>` on the
   public repo **StarkAg/shiv-counter-releases** (only APKs live there; it is
   kept apart from shiv-panel-releases because the deploy script and the
   Windows panel's updater read that repo's newest release as the panel's).
3. On each phone, the next time the app opens (checked at most every 5 minutes; 1.1 waited an hour):
   "Update ready" with **Update now / Later** (Later waits 3 hours). Update now
   downloads it, checks it is Shiv Counter and newer, and opens Android's
   installer: one **Install** tap. Android never lets an app from outside the
   Play Store replace itself without that tap. The first time only, Android
   also asks to allow Shiv Counter to install apps.

Version 1.0 (the first APK, 19 Nov 2026) has no updater: install 1.1 by hand once.

## Build and install

GitHub builds it (`.github/workflows/build-shiv-counter.yml`), so no shop
computer needs the Android tools. It runs on every push that changes
`shiv-counter/`, or by hand. To fetch the file:

```
gh run download <run-id> -n shiv-counter -D shiv-counter-ci
```

Install `Shiv_Counter.apk` on the phone (allow installing from this source
once), open it and enter the shop PIN once.

**Every build given to the phones needs a higher `versionCode`** in
`shiv-counter/app/build.gradle.kts`, or Android refuses to install it over the
last one.

Every build is signed with the shop's one Shiv Counter key, so updates install
over the top. It is stored as the GitHub secrets `SHIV_COUNTER_KEYSTORE_B64`
and `SHIV_COUNTER_KEYSTORE_PASSWORD`, with a copy on the shop PC in
`C:\Users\tonya\Documents\Shiv Counter signing key`. Keep a second copy
somewhere safe. If the key is lost, the app has to be uninstalled and
installed fresh.

## Test on the phone

1. It opens on the tiles. Every tile opens its page; Home comes back.
2. Make a quotation with the number pad only: sizes, quantity, Next to Print.
3. Print it: it comes out at the shop as from the website.
4. Share it: WhatsApp is in the share sheet and the picture arrives.
5. A guarantee card: take the photo with the camera, and pick one from the gallery.
6. Slip: Print opens Android's print screen.
7. Back walks back through pages; at the tiles it puts the app away.
8. Airplane mode, open the app: "No internet", then Try again once back online.
9. Open the website on a phone browser and on the PC: no tiles, no pad, nothing changed.

## Bills in POS mode (19 Dec 2026)

- The Bills key on the home screen opens `/bill-list` (`src/features/pos/PosBills.tsx`): New bill,
  the bills left half made, then the sale bills made, newest first, with a search. New bill covers
  the place the Bills key had, so two taps in one place start a bill.
- Back, at the top left (below), leaves a bill with nothing asked and keeps it as a draft. Home
  does the same. Each half made bill has its own place (`new:sale:<bill id>` in
  `src/lib/formDrafts.ts`), so a second customer's bill never replaces the first's.
- Drafts are on that device only, until saved. Cancel on the form, or the red bin in the list,
  throws one away, and asks first.
- An earlier bill opens with no keyboard over it. Changed and left, it says Changes not saved.
- **C on a bill's row: the commission** (`src/features/pos/CommissionBox.tsx`). The bill's total, a
  percent that can be changed, and what it comes to, to the rupee. The percent used last is there
  the next time, and 5, 10, 13 and 15 are a tap each (the owner's own four). It is a sum only: nothing is written on the
  bill or in the books. Test: `tests/browser/commission.mjs`.
- The Day Book is the key at the top right of the list. Test: `tests/browser/pos-drafts.mjs`.

### The bill form at the POS

Owner, 19 Dec 2026: "make the billing page clean, no pic needed while in POS, so make it 0 pic flow",
"use full display size best way", "give a preview button to see the bill". In POS mode only; the
keyboard Counter and the Panel keep their form (`BillBuilder.tsx`, the `inPosApp` parts, and the
last part of `src/counter-look.css`).

- **No photos.** No photo part, no phone photo opening beside the form, nothing read off one, and a
  save files none from the phone's queue. A bill that has photos already keeps them; to see or add
  one, use the keyboard Counter or the Panel.
- **The whole width.** The bill's number, date, Undo and Redo are in the bar at the top, left of where
  the number pad stands. Name, phone, UID and Ref are on one line; the square plus adds a second number.
  Add item, Stock out and Discount are on one line, the switches and Narration on the next. The list
  panel at the right is gone: each box opens the same list under it.
- **The foot stays in view**: Received, UPI or Cash and the total, then Cancel, Preview, Save,
  Print. While keys stand across the foot of the screen it goes back into the page. On a phone it is
  at the end of the page.
- **Preview** opens the bill as it will print, with Print under it. Back, Close or a touch outside shuts it.
- "Open a downloaded copy" and the "Accounting Voucher Creation" line are not at the POS.
- Test: `tests/browser/pos-bill.mjs`.

Since then (owner, 19 Dec 2026):

- **Ref fills itself** on a new sale in POS mode: `SH-` the day `-` the bill number, SH-191226-1478
  (`src/lib/billRef.ts`). It follows the number and the date; one typed by hand is never changed.
- **The foot stays right above the keys** while they are up, so Save is never scrolled to.
- **No bin on the lines**, as in Tally. Wipe the line's name and press Next, or press Ctrl+D on a
  keyboard. This is the bill form everywhere, the Panel too.
- **On a phone** there are no column names, line numbers or names over the boxes.

### The quotation at the POS

Owner, 19 Dec 2026, of the print preview beside the sizes: "hide it in a button". In POS mode every
quotation has a Preview key after Print (`src/features/quotation/QuotePreview.tsx`); the page opens
over the screen, and Back, Close, Escape or a touch beside it shuts it. The sizes and prices have the
whole width. The Water proof only switch, on block board, stands beside Customer details. The keyboard
Counter keeps the page at the side.

### Back, on every screen

Owner, 19 Dec 2026: "back button in each screen around top". Every POS screen but the tiles has
the same strip at the top, outside the part that scrolls: Back in the left corner, then the
screen's name (`src/components/PosBar.tsx`). Back goes to the screen before (`src/lib/posBack.ts`
keeps its own list, so a saved bill's list is not shown twice and Back never goes in a ring);
opened straight on a screen, to the tiles. A screen with something to keep or ask puts `OwnBack`
on the page: a bill is kept as a draft, changed rates on a quotation are asked about. Home stays
at the foot.
