# 16-17 Dec 2026: door sizes and the Size Rates sheet

Session on the shop PC. Each owner message, then what Claude did.

- **Round-up rule in a door quotation (84 6/8 x 36 7/8 showed 22.17 sqft).**
  The size rounds up to the next standard door size (heights 72-84 in 3s,
  widths 24-48 in 2s; over the biggest is billed at the biggest); sqft = H x W / 144,
  cost = rate x sqft x qty, rounded. Written up in `docs/door-billing-sizes.md`.
- **Make the standard sizes editable from Rates; add 84, 87, 90 and widths too.**
  Sizes are now edited on C1's readymade-door card on the Rates screen; heights
  go to 90, widths to 52 (later to 80 in 2s). Merged to main, deployed.
- **Update the desktop app too / deploy it.** Counter website and Shiv Counter
  screens deployed.
- **Size Rates: show guarantee and rate under each brand, remove the yellow band;
  same for one brand.** Each brand gets a column headed by name, rate, guarantee.
- **Yellow background: not behind the labels, yes behind the sizes.** Yellow behind
  the brand heads and the Height x Width cells only.
- **A Save button, and save after print, into Quote History.** Done.
- **Thickness per row where possible (Signature boards), doors stay 30mm.**
  Each board row can pick its thickness, priced at that thickness's rate.
- **All fonts on the printed sheet one size.** Everything 15pt; brand names get
  two lines.
- **Title "Quatation".** The green title reads "Quotation" (standard spelling).
- **Thickness as a row, then as its own column before Height, written in full.**
  Thickness is the first column of every size row.
- **Make the head text middle.** Brand name, rate and guarantee are centred
  top to bottom in the yellow.
- **No space before mm.** Doors print 30mm, like 12mm and 19mm.
- **Yellow runs past the right side.** The yellow and lines now have exact widths,
  so they end at the last brand column. Committed, pushed, deployed (c7ccd60).
- **Deploy to app.** The Panel app takes its screens from the panel website, so
  no new installer was needed. Deployed the print server (it prints the sheet)
  and the panel website. The panel build had been failing on Vercel since 16 Dec:
  the guarantee screen imports `print-server/card-html.mjs`, which `.vercelignore`
  kept out. Let that one file through; the panel deployed and the live site has
  the new sheet, so the Panel app on the counter PCs gets it within a minute.
- **"Any Brand / Size Rates" rename as Door/Plywood Quotation.** The picker's group
  heading reads Door/Plywood, the tile, Quote History and bills read Door/Plywood
  Quotation (the code id stays size-rates). Deployed to the panel, Counter and
  Shiv Counter (10e430c).
- **Install the context-mode plugin (third-party) and run its command.** Not
  installed by Claude: it is outside code that would run inside every session, and
  the restart and command after it can only be done by the owner. The two install
  commands were given back to run in a terminal.
- **"Quotation button show bit above".** Read as the picker tile: the Door/Plywood
  group moves from last (under WPC) to first, just under Most Quoted. Deployed to
  the panel, Counter and Shiv Counter (13ce3d9).
- **Photo of Sanjay Kumar Jee, Gopi Nagar's slips 65, 66, 70: "this bill in que".**
  Not in the queue (it is empty): already posted as sale BILL-1469 on 16/12,
  18,876 less 876 (759 Sunmica diff, 2 and 115 let off) = 18,000; 16,000 cash
  paid 16/12. The last 2,000 was posted as still owed and is a question on the
  Review screen; this photo has 17/12 written under it, which may mean it was paid
  that day. Asked the owner before posting a receipt.
- **"See it's written 2000 paid" / "why didn't you post 2000 paid?"** Posted receipt
  1470, 17/12, 2,000 cash, on the slip-70 photo (1670, brought back from the trash).
- **"Make a way to directly add pics from here."** New `npm run queue -- add <files>`
  (docs/queue-add-from-pc.md). The WhatsApp photo went in as 1694 and onto
  receipt 1470.
- **SAL-0911 (Vinod Kumar, Patratu): "auto cut the attached pages or join when
  needed"; "6th is not sale, it's a quotation"; "keep the most relevant image, not
  duplicates or subsets".** The 6 photos were slips 50, 51, 52, 54, 88 and the
  SGC/CCP price sheet. The sheet came off the sale (bills:removeImage, back to the
  queue as 1695) and was posted as quotation Q-26, 13/12, 10,920 (CCP; SGC 11,256
  in the note). The rule is now in docs/post-all.md: attach only a voucher's own
  pages, one clear shot each, no second shots or subsets.
