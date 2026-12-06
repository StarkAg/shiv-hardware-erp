/**
 * Picks up a new version of the app by itself.
 *
 * A phone keeps this page open for days, and there is no service worker to
 * swap it, so a change deployed in the morning was not on the phone until the
 * app was closed by hand (owner, 6 Dec 2026, asking twice for the search to
 * clear after a tick, a change that was already live). Now, when the app comes
 * back to the screen and every two minutes, it asks the site which build is
 * current and reloads onto it.
 *
 * Never while somebody is in the middle of something: not on Shoot (a photo
 * may be on its way up), not with a sheet open, not with something typed in a
 * box. Anything saved but not yet sent waits in the outbox in localStorage
 * (local.js), so a reload loses nothing.
 */
const running = () =>
  document.querySelector('script[type="module"][src*="/assets/index-"]')?.getAttribute('src') ?? null

async function current() {
  try {
    const page = await (await fetch('/', { cache: 'no-store' })).text()
    return page.match(/\/assets\/index-[\w-]+\.js/)?.[0] ?? null
  } catch {
    return null
  }
}

const busy = () => {
  if (document.querySelector('.app-shoot, .full')) return true
  const el = document.activeElement
  return (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.value.trim() !== ''
}

export function keepCurrent() {
  const have = running()
  if (import.meta.env.DEV || !have) return
  let checking = false
  const check = async () => {
    if (checking || document.hidden) return
    checking = true
    try {
      const live = await current()
      if (live && live !== have && !busy()) location.reload()
    } finally {
      checking = false
    }
  }
  document.addEventListener('visibilitychange', () => void check())
  setInterval(() => void check(), 2 * 60_000)
}
