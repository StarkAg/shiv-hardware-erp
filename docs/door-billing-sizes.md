# Readymade door billing sizes

A readymade door is not priced on the size typed in. Each side rounds UP to the
next standard size, the same as the old Excel ReadyMade sheet
(`INDEX/MATCH(..., -1)` on the size lists):

- Height: next of 72, 75, 78, 81, 84, 87, 90
- Width: next of 24, 26, 28 ... 76, 78, 80 (every 2", owner 16 Dec 2026)
- Over the biggest size: billed at the biggest (Excel showed `#N/A` there)
- Sqft = billed height x billed width / 144, shown to 2 decimals
- Cost = rate x sqft (all decimals) x qty, rounded to the rupee

Example: 84 6/8" x 36 7/8" bills as 87" x 38" = 22.96 sqft. Before 87 and 90
were added (16 Dec 2026) the biggest height was 84, so it billed as 84" x 38" =
22.17 sqft, which is why that quotation showed 22.17 and not 21.70.

## Changing the sizes

Rates screen, Readymade Door, "Standard sizes (inches)": type the sizes with
commas and Save. They are kept on C1 (`BrandSet.sizeSteps`) and synced with the
rates, so every counter prices on them; the other sets show C1's sizes. An empty
list bills that side at the exact size. Until C1 has its own lists, the defaults
in `src/lib/pricing.ts` (`DEFAULT_SIZE_STEPS`) apply.

Only the panel's quotation and bill pricing reads these. The workshop pad
(`workshop-web/src/pad/forms.js`, flush doors) and `order-read.mjs` (boards)
have their own fixed lists.
