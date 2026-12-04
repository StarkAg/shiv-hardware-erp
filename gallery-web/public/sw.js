// Bill Photos service worker.
//
// Bill photos are kept on the phone: a photo's address in Convex storage never
// changes, and what is behind it never changes either, so once a photo has
// come down it is served from the phone from then on, opening at once and
// costing no data. The owner asked for it (4 Dec 2026). The newest PHOTO_MAX
// photos are kept; the oldest go first, so the cache cannot fill the phone.
//
// The app itself is network-first, so a deploy is picked up at once, with the
// last copy as a fallback when there is no signal.
const SHELL = 'gallery-shell-v1'
const PHOTOS = 'gallery-photos-v1'
const PHOTO_MAX = 500

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // gallery-stacks-v2 is the joined bill pictures (src/stack.js), kept too; v1 goes.
    const keep = new Set([SHELL, PHOTOS, 'gallery-stacks-v2'])
    for (const k of await caches.keys()) if (!keep.has(k)) await caches.delete(k)
    await self.clients.claim()
  })())
})

const isPhoto = (url) => url.pathname.startsWith('/api/storage/')

async function trim(cache) {
  const keys = await cache.keys()
  // keys() lists in the order they were put in: the oldest first.
  for (let i = 0; i < keys.length - PHOTO_MAX; i++) await cache.delete(keys[i])
}

async function photo(request) {
  const cache = await caches.open(PHOTOS)
  const hit = await cache.match(request.url)
  if (hit) return hit
  // A plain request (no cookies, CORS where the store allows it) so the copy can be kept.
  const res = await fetch(request.url, { mode: 'cors', credentials: 'omit' }).catch(() => fetch(request))
  if (res.ok && res.type !== 'opaque') {
    await cache.put(request.url, res.clone())
    trim(cache)
  }
  return res
}

async function shell(request) {
  const cache = await caches.open(SHELL)
  try {
    const res = await fetch(request)
    if (res.ok && new URL(request.url).origin === self.location.origin) cache.put(request, res.clone())
    return res
  } catch {
    const hit = await cache.match(request)
    return hit ?? new Response('Offline. Please reconnect and try again.', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (isPhoto(url)) event.respondWith(photo(request))
  else if (url.origin === self.location.origin) event.respondWith(shell(request))
})
