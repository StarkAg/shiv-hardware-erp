# Shiv design language: "Signs"

One look for every Shiv Hardware app. Chosen by Tony on 11 Oct 2026, first
built in the two Workshop apps (`workshop-web/`). The shared part (colours,
lettering, buttons) is `design/signs/signs.css`, copied into each app by
`node scripts/copy-signs.mjs`; `workshop-web/src/index.css` is the fullest
example of the rest. Copy from them, do not re-invent.

## The idea

A screen is read like the signs on a factory floor, by trained staff who use
it every day. White ground, black print, three colours that each mean one
thing, and one action per screen in a fixed place.

It must be:

- **Easy**: one glance says where a thing stands and what to do next.
- **Industrial**: plain, square, heavy lettering. No decoration.
- **Readable in the sun** and with one hand.

## Colour: one meaning each

| Colour | Hex | Means | Used for |
|---|---|---|---|
| White | `#ffffff` | the wall | every screen's ground |
| Black | `#0e1318` | print | text, rules, the selected filter |
| Grey print | `#4c5660` | small print | labels, times, secondary lines |
| Hairline | `#c9cfd5` | a division | lines between rows, outlines of steps to come |
| Key grey | `#edf0f3` | a quiet button | secondary buttons, filter boxes |
| **Blue** | `#0054b4` | **do this** | the step that is yours, the button that does it, call buttons |
| **Green** | `#007a3d` | **done** | finished steps, the button that finishes or sends |
| **Yellow** | `#ffcc00` | **wait** | a step that is with the other side (black print on it) |
| **Red** | `#b3202a` | **delete** | delete and errors, nothing else |

Rules:

- Never use a colour for anything but its meaning. No colour for decoration.
- Yellow is a ground, never a text colour. Print on yellow is black.
- White print only on blue, green, red or black.
- There is no dark mode. A sign is white. Set `color-scheme: light`.
- The one exception is Mica Match: it judges colour around a camera picture, and a
  white frame would throw the eye off. Its wall is the black of the print and its
  print is white (`mica-web/src/index.css` swaps the tokens); the rest is the same.

### Money

In the apps that read money (Accounts, Cashier and the like) a figure keeps the
colours of every account book: **green is money to come, red is money to pay**.
On figures and their labels only (the Cashier's Received and Paid keys, and its
drawer panel, are the one place a ground takes them). Chosen by Tony,
11 Oct 2026.

### Attendance marks

A mark is a box with its letter: **present green, half a day yellow, absent solid
black**, closed grey. Red is not used for absent; it stays for delete and for a
past day that was changed.

## Shape: two shapes

- **Circle** = do this now (a blue round call button, the blue step that is yours).
- **Square** = a state (done, waiting, to come) and every ordinary button.
- No rounded corners anywhere else. No drop shadows. No gradients. No cards
  inside cards: divide with space and hairlines.
- A quiet button shows it can be pressed with a 4px darker bottom edge
  (`box-shadow: inset 0 -4px 0 #c9cfd5`), and moves down 2px when pressed.
- Heavy 4px black rules mark the edges of a screen: under the header, above
  the foot button. A 2px black rule opens a list of rows.

## Lettering: Barlow

The free relative of the DIN lettering used on signs. The font files ship
inside each app (`src/fonts/`, latin subset, SIL Open Font License) so the
app looks the same offline.

- **Barlow Condensed** 700/800, UPPERCASE: names, titles, labels, buttons, big figures.
- **Barlow Semi Condensed** 500/600: everything read as a line (addresses, values, sentences).

| Use | Size |
|---|---|
| Smallest text allowed | 12px (only filter labels) |
| Label, small print | 14 to 15px |
| A line of text | 16px |
| A value (a phone number, a figure in a row) | 19 to 20px |
| A row's name in a list | 22px condensed |
| Screen title | 27 to 28px condensed |
| The step in hand | 34px condensed |
| The big figure | 72px condensed |

Always `font-variant-numeric: tabular-nums` on numbers. Uppercase labels get
3 to 5% letter spacing. Nothing under 12px, ever.

## Layout: the same places every time

1. **Header**: back, the name, a round blue call button. 4px rule under it.
2. **Where it stands**: steps as a row of signs (green tick, blue circle or
   yellow square with the number, grey outline for steps to come).
3. **The step in hand**: one panel. Blue if it is yours, yellow if it is with
   someone else, green when finished. Its title at the left, whose turn at the right.
4. **Facts as rows**: a grey label, the value, one action at the end of the row.
5. **The one action**: a single full-width button at the foot of the screen,
   always in the same place under the thumb. Blue to start a thing (take the
   photo, new order), green to finish or send it.

A list is rows divided by hairlines, each opening with its sign, not boxes.

Boxes stacked one under another line up (Tony, 21 Nov 2026): every label in
the stack takes the same width, as wide as the longest, so each box starts at
the same place and ends at the same place, the same size. A box never starts
where its own label happens to end.

Picture tiles (a grid of photos, as in Bill Photos) carry a black label across
the foot of the picture, laid out the same way every time (Tony, 4 Dec 2026,
"note this design i want for future"): the name first, in white uppercase
Barlow, up to two lines; then the amount on its own line under it, at the left,
in light grey; every label in the grid the same height, whether the name takes
one line or two. No time on the tile. Example: `gallery-web/src/App.jsx`
(`.tile-tag` in `gallery-web/src/index.css`).

Sizes that do not change: tap targets at least 44px (main buttons 56 to
64px), 12px side margins, app column at most 640px wide on a big screen.

### Habit: a key never moves

Owner, 19 Dec 2026: "habit is better if it's the same". The hand learns where a key is.

- The same keys, in the same place and size, on every box and every screen.
- A key that does not apply is greyed where it stands. It is never removed, and its
  neighbours never grow into its place.
- If someone asks for a change that breaks this, the owner included, say what it costs in
  one line and recommend against it before changing anything.

What taught it: the number pad for the soot was cut to 0 to 7 with a wide 7 and 0. It was
taken back the same day.

## Words

- App names: one plain word for what the app does, no "Shiv" in front (`docs/app-names.md`).

- Short and plain. The staff are trained: no instructions where the button says it.
- Say whose turn it is: "Yours to do", "With the shop", "With the workshop".
- Count work in **pieces**, not boards (a job may be an aluminium door or windows).
- Sentence case in lines, UPPERCASE only through the condensed lettering.
- No emojis (`npm run check:emoji`). Icons are inline SVG, 2px stroke, one set.

## App icons

Every app's icon is a sign too (Tony, 4 Dec 2026: "always use this type of
icons"). A new app gets one as part of being made, never a placeholder:

- A square in the blue `#0054b4`, edge to edge, with one simple white sign
  for what the app does (a rupee for Cashier, a printer for Shiv Print).
  Blue may cut into the white for detail. Square corners, no gradients, no
  shadows, no lettering, no emojis.
- Clearly different from every other app's icon at phone size: look at the
  home-screen grid at the top of the catalog before choosing.
- Drawn once, in `design/icons/icons.mjs` (add to `ICONS` and `APPS`), then
  `node scripts/make-app-icons.mjs <key>` writes the app's `icon.svg` and its
  PNGs (`icon-192`, `icon-512`, `icon-maskable-512` with the sign at 80%,
  `apple-touch-icon`; create empty ones first for a new app so they get written).
- `node scripts/make-app-icons.mjs --catalog design/icons/catalog.html`
  rebuilds the catalog of every icon, old beside new.
- The manifest's `theme_color` and `background_color` stay `#ffffff`.

## Must pass before shipping

- Every text passes contrast (4.5 to 1). Grey print `#4c5660` is the lightest allowed on white.
- Every field has a label (`aria-label` if none is shown).
- Focus can be seen on every button and field (black ring; white ring on blue or green).
- Nothing clipped at 320px wide; nothing scrolls sideways.
- A screen under an open sheet cannot be tabbed into (`Sheet` in `workshop-web/src/ui.jsx`).

To check a screen, the web-designer skill's scan does all of this:

```
node ~/.claude/skills/web-designer/scripts/shoot.mjs http://localhost:PORT/ --app --widths 320,390,768,1280
```

## Bringing an app over

1. Add the app to the list in `scripts/copy-signs.mjs` and run it. That puts
   the shared sheet and its lettering in the app's `src/signs/` (the source is
   `design/signs/`: tokens, base rules, `.key`, `.dock`, `.round`, `.sign`).
   Begin the app's stylesheet with `@import "./signs/signs.css";`.
2. Replace the app's colours with the tokens. Map by meaning, not by look:
   the main action becomes blue or green, status becomes a sign, delete stays red.
3. Remove rounded corners, shadows, tinted icon squares and any dark mode.
4. Move the screen's one main action to a `.dock` at the foot.
5. Set `theme-color` and the manifest colours to `#ffffff`. Bump the service
   worker version, and let it keep fonts (`.woff2`) for use offline.
6. Shoot every screen with the command above and look at each picture.

## Where it is live

| App | Folder | State |
|---|---|---|
| Shiv Workshop, Workshop Desk | `workshop-web/` | Signs, 11 Oct 2026 |
| Shiv Mechanic | `archive/mechanic-web/` | archived 5 Dec 2026, not deployed |
| QR Pay | `pay-web/` | Signs, 11 Oct 2026 |
| Scan (was Voucher Bill Shooter) | `voucher-web/` | Signs, 11 Oct 2026 |
| Print | `print-web/` | Signs, 11 Oct 2026 |
| Stock (was Inventory) | `inventory-web/` | Signs, 11 Oct 2026 |
| Stock (the laptop panel) | `archive/stock-web/` | archived 5 Dec 2026, not deployed |
| Attendance | `attendance-web/` | Signs, 11 Oct 2026 |
| Bill Names (was Sort) | `sort-web/` | Signs, 11 Oct 2026 |
| Cash Book (was Cashier) | `cash-web/` | Signs round the book, 11 Oct 2026: the register page stays the drawn paper page, and Online keeps its yellow highlighter |
| Bill Photos | `gallery-web/` | Signs, 4 Dec 2026 (built in it; the viewer is black so white paper stands out) |
| Send Bill (was Bill Shoot) | `billshoot-web/` | Signs, 12 Oct 2026 |
| Profit (was Shiv Money) | `money-web/` | Signs, 23 Oct 2026 (built in it) |
| Orders, and its Workshop panel | `archive/order-web/` | archived 5 Dec 2026, not deployed |
| Price List | `prices-web/` | Signs, 14 Oct 2026 (built in it) |
| Mica Match | `mica-web/` | Signs lettering and shapes on a dark ground, 11 Oct 2026 |
| Shiv Counter (desktop app and shivhardware-counter site) | `src/counter.tsx`, `src/counter-signs.css`, `src/counter-look.css` | The clean look of its guarantee card screen on every screen, with a keyboard and at the POS, 19 Dec 2026 (`counter-look.css`: white wall, parts ruled in black and not boxed, seen boxes, keys in capitals; `tests/browser/all-screens.mjs` takes a picture of each and checks that nothing printed is changed by it). Signs, 26 Oct 2026, as a layer over the screens it shares with the panel (the panel's `stone` and brass colours read variables that only the counter changes). What prints, and its preview, is unchanged: `.a4-page`, `.print-root` and `.print-doc` keep the old look |
| The shop PIN screen | `src/lib/deviceTrust/PinGate.jsx` | wears Signs in any app that has it |
| Accounts (was Shiv Accounts) | `khata-web/` | kept in the older parchment and brass look: Tony tried Signs on it on 11 Oct 2026 and wanted the earlier version back |
| Everything else | | still the older parchment and brass look |

## The one exception: the attendance cricket theme

The attendance app has a switchable cricket theme that leaves the Signs look on purpose. It stays off unless turned on, and off means the plain Signs screen with none of its code downloaded. Rules and reasons: `docs/cricket-theme-design.md`.
