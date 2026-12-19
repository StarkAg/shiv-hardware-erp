# 18 Dec 2026: Jayshiva 5-year card

Session on the shop PC. Each owner message, then what Claude did.

- **Make a 5yr card for Jayshiva board; see the Shiv Counter app and update fast.**
  New card back "Jayshiva 5Yrs" on the Card backs screen, made from the Grace
  5Yrs back (same border and 5-year seal) with JAYSHIVA BOARD in slate Arial
  Black, as no Jayshiva logo was on the PC. Made by
  `scripts/make-jayshiva-back.mjs`. On branch `feat/jayshiva-5yr-card`; not yet
  merged or deployed, waiting for the owner's word.
- **Write Jayshiva simple, use a creative background, not this white one.**
  Redrawn: "Jayshiva" in plain white lettering (BOARD dropped) on deep teal with
  gold tree rings; the same 5-year seal, cut out of the Grace card. Still on the
  branch, not merged or deployed.
- **Make a new card invent flow .md.** Written: `docs/new-card-flow.md`.
- **Not this type, it's bad; the earlier was good; "Jayshiva door".** Drew the two
  earlier cards (A cream, B teal rings) with the name "Jayshiva Door", and asked
  which one. The card in the branch is still the teal "Jayshiva" until then.
- **(Photo of the cream JAYSHIVA BOARD card) Use this and write Jayshiva Door.**
  The cream card is back, reading JAYSHIVA DOOR, listed as "Jayshiva Door 5Yrs".
  Still on the branch, not merged or deployed.
- **Send the print for both slots.** Sent once to the Epson through the print
  server, the same card in slot 1 and slot 2.
- **Yes, merge and update the live app.** Merged to main (9e73a3a) and deployed the
  Counter website and the Shiv Counter screens (no installer). Checked: both have
  "Jayshiva Door 5Yrs" and the same card file as the repo.
- **Is the Shiv panel using Convex, is it costing money?** Yes, it runs on Convex, but
  it is a small part of the bill; GradeX, on the same Convex team, uses far more.
  Nothing changed in the app. Figures and how to check: `docs/convex-cost.md`.
- **Look into GradeX and reduce the cost; then "stop that service, no need".** The "ha"
  WhatsApp auto-reply (`haBot:tick` in GradeX) ran about 56 seconds of every minute and
  was nearly all of GradeX's action compute. Turned off with its own switch (appSettings
  `ha_bot` = "off"), no deploy. Looking into GradeX's photo downloads was stopped by
  the owner.
- **Cache the GradeX photos; cache in the device too.** Correction: GradeX's Home page
  only draws its 2nd Stock pictures; the real downloads are on the 2nd Stock page
  (101 live listings, about 29 MB if a visitor scrolls them all). Built in the
  GradeX repo: photos kept by Cloudflare for a week and by the device for a year.
  Tested locally with a real photo and video; the 12 GradeX tests that fail also
  fail without this change. Not released yet at the time of writing.
- **Release of the GradeX cache allowed (19 Dec).** The release ran but stopped at the
  commit: Git has no author name set in the GradeX folder on the shop PC. Nothing was
  pushed and the live site is unchanged. The change is staged there as 3.4.1488.
- **Do push (19 Dec).** Pushed to GradeX's main as 3.4.1488 (03d5da9a); every deploy
  check passed. Checked live: the 2nd Stock page shows its photos, all asked for through
  gradex.bond and none from Convex; two photos came back as Cloudflare cache hits,
  identical to Convex's copies. On a second visit 18 of 21 photos came from the device.
- **See by code.** The live service worker has the photo rule (300 photos, 60 days) and
  all 301 files it installs download fine (21 MB). It was still installing in the test
  browser, so that second store was read in the code, not seen filling.
