# Inventing a new card: the flow

For a new guarantee card design (the "card back": brand name, background and
seal), from the owner's ask to a printed card. The name side, with the
customer's details, is a different file: `docs/card-printing-updates.md`.

## 1. Get the facts

- The brand name exactly as it should print (for example "Jayshiva Door").
- The guarantee years.
- A logo, if there is one. If not, the name goes in plain simple lettering.
- What the guarantee covers: every seal we have says "Against Borer".

## 2. Look at the cards we already have

Open `public/card-backs/`. Two families are in use:

| Family | Cards | Look |
|---|---|---|
| Wood | Amron, Milton Super, Mayura Gold, Hillstar | Real wood photo, thin frame |
| Cream | Grace, Addwell, Touch Green, Jayshiva Door | Cream, thin frame, dark lettering |

## 3. Show choices before building

Draw 2 to 4 clearly different designs, side by side on one sheet, cropped to the
card and labelled A, B, C. The owner picks one. Keep these drafts out of the app.

## 4. Draw the chosen one

Copy the nearest script: `scripts/make-touch-green-back.mjs` (7 years) or
`scripts/make-jayshiva-back.mjs` (5 years), both on the cream card. For a full-colour
background with the seal cut out: `git show 98edc8c:scripts/make-jayshiva-back.mjs`.

- Size: 1696 x 2604 px, JPEG. That is 60 x 92 mm: the 54 x 86 mm card plus 3 mm
  of bleed on every side. The outer 85 px are cut off, so the background runs
  to the edge and nothing important sits there.
- Name at the top, seal at the bottom left, as on the other cards.
- `public/assets/seals/` has 1, 3, 7, 10, 20 and 25 years. There is no 5-year
  file: start from `grace-5yrs.jpg`, or cut it out of there.

The script writes three things:

1. `public/card-backs/<brand>-<n>yrs.jpg`, the print
2. `public/card-backs/<brand>-<n>yrs-thumb.jpg`, the preview, 260 px wide
3. an entry in `src/features/guarantee/cardBacks.json` (name, file, thumb, years)

That entry is all the Card backs screen needs; no screen code changes.

## 5. Check

- Open the JPEG: spelling, years on the seal, nothing in the outer 85 px.
- Run `npm run dev` and find the card on Card backs, under All and its years.

## 6. Put it live

Commit, get it onto `main` and push, then on the shop PC:

```powershell
npm run deploy -- --only counter,quotation
```

`counter` is the Counter website; `quotation` is the Shiv Counter app on the shop
PC. The print server reads the designs from this folder, so the shop PC must be
on `main` with the new card pulled.

## 7. Print one first

Print one card from Card backs before a batch. On the shop PC the print server can
print a design before it is live, from this folder:
`POST http://127.0.0.1:3333/print-card-backs` with `{"files":["a.jpg","b.jpg"]}`
(slot 1, slot 2; `null` for an empty slot). Dark colours can come out
different on PVC. If it is wrong, go back to step 4.

## One layout for every card (19 Dec 2026)

No frame, logo big at the top, seal at 128% at the bottom left, GUARANTEE spelt
right. `scripts/make-card-backs.mjs` draws all of them that way from the first
cards (git commit 3277405); give it a folder to get drafts. The `make-*-back.mjs`
scripts still draw the old framed look: a new card needs the new layout too.

## Watch out

`scripts/export-card-backs.ps1` deletes every JPEG in `public/card-backs` and
rebuilds only the designs in `card-backs/out`. After running it, run each
`scripts/make-*-back.mjs` again or those cards are gone.
