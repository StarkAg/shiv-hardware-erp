/**
 * A bill as one picture: its pages cut out and joined, the way Bill Shoot
 * shows a bill (owner's ask, 4 Dec 2026). The work is done by stack.worker.js,
 * one bill at a time; each finished picture is kept on the phone (Cache API)
 * under its photos' ids, so a bill is cut once, not on every visit.
 *
 * billcrop.js is a copy of billshoot-web/src/billcrop.js: change that one and
 * copy it here, so the two apps always cut alike.
 */
const CACHE = 'gallery-stacks-v2' // v2: cut again after the crop fix of 4 Dec 2026
const keyOf = (bill) => `https://gallery.stack/${bill.pages.map((p) => p.storageId).join('+')}.jpg`

const done = new Map()    // key -> Promise<{ url, blob }>
const ready = new Map()   // key -> { url, blob }, once finished: shown at once, no wait
let worker = null
let seq = 0
const waiting = new Map() // id -> { resolve, reject }

function work(urls) {
  if (!worker) {
    worker = new Worker(new URL('./stack.worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.id)
      waiting.delete(data.id)
      if (data.error) w?.reject(new Error(data.error))
      else w?.resolve(data.blob)
    }
  }
  const id = ++seq
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker.postMessage({ id, urls })
  })
}

/** The bill's joined picture: { url, blob }. */
export function stackOf(bill) {
  const key = keyOf(bill)
  if (!done.has(key)) {
    const p = (async () => {
      const cache = 'caches' in self ? await caches.open(CACHE).catch(() => null) : null
      const hit = await cache?.match(key)
      let blob = hit ? await hit.blob() : null
      if (!blob) {
        blob = await work(bill.pages.map((pg) => pg.url))
        cache?.put(key, new Response(blob, { headers: { 'Content-Type': 'image/jpeg' } })).catch(() => {})
      }
      const s = { url: URL.createObjectURL(blob), blob }
      ready.set(key, s)
      for (const fn of listeners) fn()
      return s
    })()
    // A failure is not kept, so the next look tries again.
    p.catch(() => done.delete(key))
    done.set(key, p)
  }
  return done.get(key)
}

const listeners = new Set()
/** Calls fn each time a bill's joined picture is ready; returns the undo. */
export function onReady(fn) { listeners.add(fn); return () => listeners.delete(fn) }

/** The joined picture's url if it is already made, else null. */
export const stackNow = (bill) => ready.get(keyOf(bill))?.url ?? null

/**
 * Joins every bill ahead, one after another, as soon as the list is in, so a
 * bill opens already joined instead of showing "processing" (owner's ask,
 * 4 Dec 2026). One at a time, so a bill opened meanwhile waits for one job at
 * most. A later call takes over from an earlier one.
 */
let run = 0
export async function prepare(bills) {
  const me = ++run
  for (const b of bills) {
    if (me !== run) return
    if (b.isPaper || !b.pages?.length) continue
    await stackOf(b).catch(() => {})
  }
}
