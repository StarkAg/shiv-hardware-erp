# APK page: the Android apps to download

https://shivhardware-counter.vercel.app/apk/ (also on the panel site, same path).
Asked for by the owner on 5 Dec 2026. Source: `public/apk/index.html`, a plain
page in the Signs look, shipped with the Counter (`npm run deploy -- --only counter`).

Each button is `https://github.com/<releases repo>/releases/latest/download/<file>`,
which always gives the newest release, so releasing a new version needs no change
to the page. The version line is read from the GitHub API when the page opens.

| App | Releases repo | File |
|---|---|---|
| Counter | StarkAg/shiv-counter-releases | Shiv_Counter.apk |
| Company Order | StarkAg/shiv-order-releases | Shiv_Order.apk |

Not on it: New Customer (`shiv-intro/`) and its counter app (`shiv-intro-counter/`)
are only built by GitHub Actions, never published to a public releases repo.
To add an app: publish it with `scripts/release-android.mjs` (add it to APPS there),
then add it to APPS in the page.

The Counter's service worker (`public/counter-sw.js`) leaves `/apk` alone, or a
visit to the page would be kept as the Counter's offline copy.
