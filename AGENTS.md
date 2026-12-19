# Working in this repo

This repo is worked on from two computers (a Mac and the shop PC), often by AI
sessions on both at once. Every 5 minutes, each computer copies its uncommitted and
unpushed work to the private repo StarkAg/wip-backups (see `scripts/autosave.mjs`, a
copy of the tool there).

- Start of work: `npm run sync`. It pulls `main` and lists anything the other
  computer has not committed.
- Deploy Convex only with `npm run deploy:convex`, never a bare `npx convex deploy`.
  A Convex deploy replaces the whole function set, so deploying from a tree that
  lacks the other computer's files deletes those functions in production. The
  script refuses while anything is uncommitted, unpushed or behind here, or
  while the other computer has uncommitted work.
- A push to `main` redeploys the panel website again: the owner turned it back
  on in `vercel.json` (14 Dec 2026). It was off for a while because it spent
  Vercel's 100 deployments a day. Everything else goes live with `npm run deploy`
  (it sends only the parts that changed; `-- --only panel` for the panel alone).
- The guarantee card is rendered by TWO separate apps that share one design: the
  gcvf QR link here (`qr-redirect/`, deployed with `npm run deploy -- --only qr`)
  and the Shiv Hardware shop site (separate repo StarkAg/shivhardware,
  `app/Gaurantee/[number]/page.jsx`, which auto-deploys on push). Any change to the
  guarantee card must be shipped to BOTH, or one link shows the old card: push for
  the shop site (its deploy is automatic) AND `npm run deploy -- --only qr` here.
- No emojis anywhere in the project: not in any app's screens, printed bills,
  generated HTML, WhatsApp text or log lines. Use an icon: lucide-react in the
  panel (`src/`), the app's own inline SVG icons in cash-web, sort-web
  and the other small apps, and an inline `<svg>` in HTML strings. Symbols such as
  ✓ ✕ ★ ☀ ⚠ count as emojis. `npm run check:emoji` lists any that slip in; run
  it before committing UI work.
  One exception, asked for by the owner: `whatsapp-bills/server.mjs` greets a
  number it has not sent a bill to before with a smile and folded hands, then
  the visiting card, as the shop does by hand; and sends the same back to a
  customer's first "hi" (`docs/whatsapp-hi-card.md`). They are written as code points.
  A second, also asked for by the owner: `whatsapp-reminders/server.mjs` puts
  celebration emojis in the birthday reminder, written as code points too.
- Commit and push each finished piece of work. To take one file the other computer
  has: `git checkout refs/wip-others/<computer> -- <file>` (after `npm run sync`).
- One look for every app: the "Signs" design language in `DESIGN.md` (white, black print,
  blue = do this, green = done, yellow = wait, red = delete; Barlow lettering; one action
  at the foot of the screen). New screens follow it; an app still in the older parchment
  and brass look is brought over whole, not mixed. `workshop-web/` is the working copy.
- Every app's icon, a new app's included from day one: a blue square with one white
  sign, drawn in `design/icons/icons.mjs` and written by `scripts/make-app-icons.mjs`
  ("App icons" in `DESIGN.md`).
- Shiv Counter's POS mode will run on a touch POS machine (owner, 19 Dec 2026): every Counter
  screen must be fast, easy and robust there. Big keys, few taps, no hover or keyboard needed,
  no double print on a double tap. Where things stand: `context.md`.
  Small changes that save a tap there (the keypad up by itself) are made
  without asking, then reported (owner, 19 Dec 2026: "you can make such changes yourself").
  Once tested they also go live without asking ("Yes, always"), the Counter website and app
  only: `npm run deploy -- --only counter,quotation --yes`. Bigger changes are still asked.
  Keys and buttons keep their places from screen to screen: the hand works by habit. If the
  owner asks for something that breaks that, say so before changing it (owner, 19 Dec 2026).
- Planned, not built: one-tap printing from a phone straight to the Epson over the
  shop Wi-Fi, with the PC off (a Capacitor counter app sending IPP). What was found
  and the plan: `docs/one-tap-phone-print.md`.
- Which WhatsApp number sends what: `docs/whatsapp-numbers.md`.
- A voucher-queue bill held for the owner's word gets its question on the Scan app's
  Review screen (`npm run queue -- ask`); the owner answers there and the answers are
  read with `npm run queue -- asks`. The review link is https://shivhardware-voucher.vercel.app
  (Review key): `docs/queue-review.md`. There is no AI reading of the queue any more.
- What each app is called, and why the PIN screen names were kept: `docs/app-names.md`.
- The page to download the Android apps (shivhardware-counter.vercel.app/apk/): `docs/apk-page.md`.
- When the owner says "post all": post every bill in the voucher queue into the books,
  carefully, one at a time, looking at each photo first, as `docs/post-all.md` lays out.
- Any job that runs longer than about a minute or goes through many items (posting bills,
  backups, imports, deploys): always open a live progress page for it in the browser pane as
  it starts, without being asked. How: `docs/live-progress.md` (`scripts/live-progress.mjs`).
- When a confusion gets solved, write the answer into a `.md` in `docs/` and commit
  it, without being asked.
- Every session keeps a log of its chat in `docs/sessions/YYYY-MM-DD-<topic>.md`:
  each owner message and what Claude did and answered. Update it, commit it and push
  it after every reply, without being asked (owner, 16 Dec 2026: "save all chats in
  this session, in a .md and git push", "do always", "keep it uptodate"). The repo is
  public: leave out phone numbers, ID numbers, bank details and keys.
