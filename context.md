# Context: where things stand (19 Dec 2026)

For picking the work up again. The system as a whole is in `PROJECT_CONTEXT.md`, the
working rules in `AGENTS.md`, the full chat in `docs/sessions/2026-12-19-signature-cards.md`.

## The owner's rule for Shiv Counter

POS mode will be run on a **touch POS machine** at the counter (the Posiflex dual-screen,
`docs/customer-screen.md`). Every Counter screen must be **fast, easy and robust** there:

- Fast: few taps, quick to open, small pictures in lists.
- Easy: big keys for a finger, nothing that needs a mouse, a hover or the keyboard.
- Robust: no double print on a double tap, a clear message when the printer or the
  internet fails, and nothing typed is lost.

POS mode already has a home of big tiles (`src/features/pos/PosHome.tsx`), its own
number pad (`src/components/PosNumberPad.tsx`), the touch look (`html.pos-app` in
`src/counter-signs.css`) and the toggle (`src/lib/posApp.ts`). See `docs/shiv-counter-android.md`.

## Done: the card backs (live)

- 19 card backs, all in one layout: no frame, logo big at the top, seal at 128% at the
  bottom left. Signature 7, 10 and 20 are the same card but for the years: no GOLD or
  GOLD CLUB line.
- The seals said GAURANTEE; they now say GUARANTEE. Gealan's own seal says WARRANTY.
- Milton Super Black 5Yrs removed.
- DDoor's logo is the full width; the 10-year seal has a clean edge.
- Live and checked on the Counter website, the Panel website and the Shiv Counter app on
  the shop PC. The print server prints from `public/card-backs` in this folder.
- The print server's seal pictures (`public/assets/seals`) are corrected too.

| Script | What it does |
|---|---|
| `scripts/make-card-backs.mjs [folder] [names]` | Draws every card; give a folder for drafts |
| `scripts/fix-seal-spelling.mjs` | Letters GUARANTEE on a seal |
| `scripts/fix-seal-images.mjs` | Does that for `public/assets/seals` |
| `scripts/remove-card-frames.mjs` | Takes the old frame off |

They start from the first cards in git at commit 3277405, so they can be run again.
A folder of drafts first, the owner's word, then `public/card-backs`: what is in there prints.

## Open

- **Test print.** None of the new cards has been printed. The one print sent on 19 Dec was an
  earlier Signature 20 draft. Print one wood and one black card before a batch.
- **Online guarantee page.** `qr-redirect/public/assets/seal-*` and the shop site
  (StarkAg/shivhardware) have their own seal pictures, not yet checked or corrected.
  A change there goes to both (`AGENTS.md`).
- **Card backs screen on the touch POS.** Read in the code, not tried on a touch screen: small
  lettering (12px names), a small x to empty a slot, and the slots load the full print
  picture where a smaller one would do.
- **Shiv Hardware Panel app on the shop PC** still has the old cards in its saved screens.
- `scripts/make-jayshiva-back.mjs` and `make-touch-green-back.mjs` still write the old layout
  over the new card: do not run them as they are.

## How the owner likes to work

- Short messages; show a picture first, then change it, then live on their word.
- Do not print unless asked.
