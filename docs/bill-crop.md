# How a bill photo is cut, and how a customer's pages go out

One file, `billshoot-web/src/billcrop.js`, cuts every photo of a paper bill.
Billshoot uses it in the phone (its worker, `finder.worker.js`), and the
WhatsApp bill service (`whatsapp-bills/bill-stack.mjs`) runs the same file in
its Chromium page. A bill shot in Billshoot and one sent by Tony are cut alike.
`npm run deploy` copies the file into the whatsapp-bills upload (the `stage`
list in `scripts/deploy.mjs`). After changing it, deploy both:
`npm run deploy -- --only billshoot` and `npm run deploy -- --only whatsapp-bills`.

## The owner's rule (4 Dec 2026)

The rule was learnt from the owner's own hand crops of 10 bill photos, made on
a teaching page. What the owner asked for:

- The edge of the paper shows on every side, every time. Nothing of the paper
  is cut off.
- Not cropped tight: a thin band of the counter shows around the paper.
- A torn page has no extra flap or empty space above it.
- The pages of one customer sit one under another, touching, with no white
  line between them.

## How the cut works

No AI. It is plain pixel rules over the photo, about 100 ms a photo.

1. The writing is found: blue or red pen, and black ink with paper on both sides.
2. The paper colour is read inside the writing, and the counter colour from
   the photo's outer ring. When the page fills the photo and the two are
   close, a slate counter colour is assumed.
3. From the writing outward, along 150 rows and columns, the paper is followed
   to its edge. Gaps up to 1.5% are stepped over. A bluish counter is not paper.
4. A flap that sticks out past the rest of an edge (4% top and bottom, 2.5% at
   the sides) is left out.
5. A margin of 2.5% of the page width is added on every side.
6. The writing is never cut: the crop always covers all of it plus 1%. Only
   marks on the paper (or within 2% of it) count here: a blue keyboard light
   on the counter once pulled the cut up to the photo's top, so the bill came
   out whole (4 Dec 2026).
7. Edge check: a cut line that still runs through paper (more than 20% of it)
   is moved outward until it does not.
8. A leaning page is turned level, if its left and right edges agree on the lean.

Against the owner's 10 hand crops it comes out about 1.4% wider on average,
always on the outside, because of the margin. When no writing is found,
`cropBill` returns nothing and the photo goes whole.

## One picture per customer (whatsapp-bills)

**No cut on WhatsApp (owner, 11 Dec 2026: "not crop a single bill").** The cut
above took the right edge and the foot off slip 33 (Soni Singh, BILL-1384), so
the WhatsApp service no longer cuts any photo: every page goes whole, as it was
shot (`crop: false` in `whatsapp-bills/server.mjs`). Billshoot and Gallery
still use the cut in the phone.

- All of a customer's due bills are sent together as ONE picture: every page
  whole, one under another (`stackPages`, 1080 px wide).
- A bill typed in the panel (no photo) is drawn and added as it is, not cut.
- The greeting goes once, only to a number new to Tony, never once per bill.
- Each bill's caption goes once after the picture (the same caption is not repeated).
- A quotation always goes alone, never stacked with bills.
- PDFs go as documents after the picture.
- If the picture cannot be made, the pages go one by one as before.
- A new customer's first bill of one or two items is not sent (the owner, 4 Dec 2026),
  whether it was asked for by hand or not. New means nothing earlier in the books for
  that account, no opening balance, and the account made at most 10 days before the sale's
  date (bills are often typed days later); a walk-in (W/B) is new while their number has never been sent a
  bill. Only a one-page photo can be that small: the service asks Claude Code to count
  its items (`countBillItems` in `whatsapp-bills/slip-check.mjs`, signed in by
  CLAUDE_CODE_OAUTH_TOKEN, as the slip check is) and records the bill as skipped, "new
  customer, 1 item: not sent". If Claude cannot count, the bill reader in Convex
  (`ai.itemRows`, MeshAPI) is asked; if that fails too, the bill goes as usual.
  Why not Convex alone: MeshAPI ran out of balance on 4 Dec 2026, and a Claude login
  token (`claude setup-token`, sk-ant-oat01-...) is refused by the Claude API itself
  (a bare "rate_limit_error"); it works only through Claude Code.

Billshoot builds its own picture the same way (`pipeline.js`, at the widest
page's width, two columns past six pages). Its **Preview** button at the top
shows the finished picture before Send.
