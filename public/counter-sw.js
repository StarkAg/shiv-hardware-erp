// The counter, installed on a phone, opens at once and keeps working on a bad
// signal: pages come from the network when it answers and from the last copy
// when it does not; the build's hashed files are kept once fetched, since a
// new build brings new names. Nothing here holds quotations — those live in
// the app and the shop's database.
// v2 (5 Dec 2026): v1 kept /counter/ (the icon and the install manifest)
// cache-first under names that never change, so a phone kept the old icon and
// name after they were changed. Bumping the name clears v1.
const CACHE = 'shiv-counter-v2'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key)
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname === '/counter-sw.js') return
  // The APK page (/apk/) is its own page: kept out, or a visit there would be
  // kept as the Counter's offline copy of '/'.
  if (url.pathname.startsWith('/apk')) return

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE)
      try {
        const response = await fetch(request, { cache: 'no-store' })
        if (response.ok) await cache.put('/', response.clone())
        return response
      } catch {
        return (await cache.match('/')) ?? Response.error()
      }
    })())
    return
  }

  // The icon and the install manifest keep their names when they change, so
  // the network first, and the last copy only without a signal.
  if (url.pathname.startsWith('/counter/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE)
      try {
        const response = await fetch(request, { cache: 'no-store' })
        if (response.ok) await cache.put(request, response.clone())
        return response
      } catch {
        return (await cache.match(request)) ?? Response.error()
      }
    })())
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE)
      const hit = await cache.match(request)
      if (hit) return hit
      const response = await fetch(request)
      if (response.ok) await cache.put(request, response.clone())
      return response
    })())
  }
})
