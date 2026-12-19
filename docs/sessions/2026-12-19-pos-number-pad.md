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
