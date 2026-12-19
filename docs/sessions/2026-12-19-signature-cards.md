# 19 Dec 2026: Signature cards

Session on the shop PC. Each owner message, then what Claude did.

- **Make a signature 20yrs card fast.** Misread as a greeting card; not part of
  this project and removed.
- **No, see Shiv ERP.** Found that the card back "Signature 20Yrs" (Gold Club) was
  already on the Card backs screen. Asked whether to print it or make one without
  GOLD CLUB. Pointed out that the seal spells GUARANTEE as "GAURANTEE".
- **See all Signatures, make same, as the brand is the same, just different variant
  and years.** The three are Signature 7, Signature Gold 10 and Signature Gold Club
  20. The 20 already matched the 10 apart from a slightly thicker frame; the 7 had a
  white logo and copper frame. Drafted the 7 and 10 in the 20's gold look with
  `scripts/make-signature-backs.mjs`. On branch `feat/signature-cards-match`; the
  live card images are not changed, waiting for the owner's word.
- **No frame, and no difference of Gold and Club; only the logo.** Redrawn: all three
  (7, 10, 20) are the black card with the gold SRT Signature logo and the years seal,
  with no frame and no GOLD / GOLD CLUB line. Still drafts: the live card images are
  not changed, waiting for the owner's word.
- **Slot 1 + 2; Milton Super Black 5Yrs, remove this.** Sent the Signature 20 (logo
  lower, small seal, before the changes below) once to the Epson, the same card in both
  slots. Milton Super Black 5Yrs taken off the Card backs list and its images deleted.
- **Remove frames from all.** `scripts/remove-card-frames.mjs` takes the frame off
  every card back; on the wood cards the grain carries on.
- **Logo to the top, no gap, warranty stamp bigger; don't print, just show; then make
  the lettering and stamp sizes look good.** Signature 7, 10 and 20: logo at the top at
  118%, seal at 128%, both on the same left margin. Nothing more printed.
- State: the scripts and the Milton removal are on branch `feat/signature-cards-match`.
  The new card images are drafts only, not in `public/card-backs`, and nothing is
  deployed, waiting for the owner's word.
- **Fix the stamp spelling first; also do the same as Signature to all cards; (photo of
  a first try) it's not even looking.** Swapping the two old letters looked uneven, so
  the word is wiped and lettered afresh as GUARANTEE on 18 seals (Gealan's says WARRANTY
  and was right). All 19 cards now have the Signature layout: no frame, logo big at the
  top, bigger seal. One script does it all: `scripts/make-card-backs.mjs` (it replaces
  make-signature-backs.mjs). Still drafts, shown to the owner; nothing printed or live.
- **(Photo of DDoor 10Yrs) Can it be improved?** DDOOR logo now the full width and
  sharpened, on the 7 and 10 year cards. The 10-year seal's rough outline replaced with
  the clean one, on DDoor, Signature and Provo. Still drafts, nothing printed or live.
- **Ok, show me all.** Sent one picture of all 19 new cards, trimmed as they will be cut.
- **Ok, live in app; see and do in the print server as well.** The 19 new cards are in
  `public/card-backs`, which the shop PC's print server prints from. The six seal
  pictures it puts on quotations and A4 guarantee sheets (`public/assets/seals`) now say
  GUARANTEE too (`scripts/fix-seal-images.mjs`). Merged to main; Counter website and
  Shiv Counter app deployed.
  Checked after the deploy: all 38 card files and 6 seals on the Counter and Panel
  websites match the repo, the installed Shiv Counter app has the new screens, and
  Milton Super Black is gone from all three. Not changed: the seals on the online
  guarantee page (`qr-redirect` and the shop site), which have their own copies.
- **Keep in mind that POS mode will run on a touch POS; Shiv Counter should be fast, easy
  and robust.** Written into `AGENTS.md` as a standing rule. Looked at POS mode and the
  Card backs screen in the code; nothing changed in the app.
- **Save all context to context.md.** Written: `context.md`.
