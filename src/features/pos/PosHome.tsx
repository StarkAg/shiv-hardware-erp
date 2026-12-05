import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { LogOut, Maximize, ReceiptIndianRupee } from 'lucide-react'
import { enterFullScreen, posByToggle, setPosMode } from '../../lib/posApp'
import { ClaimsBadge } from '../guarantee/GuaranteeClaims'
import { ALL_ROWS, NAV, type NavItem } from '../../components/counterNav'

/**
 * The Android app's first screen: every Counter page as a big tile, like the
 * keys of a counter machine. One tap opens a page; the Home bar at its foot
 * (CounterLayout) comes back here.
 *
 * In the Signs look (DESIGN.md): the three jobs done for a waiting customer —
 * a quotation, a guarantee card, a slip — are blue, because blue is "do this".
 * The rest are quiet white keys in their groups, ruled in black.
 *
 * Turned on by the POS toggle (lib/posApp) rather than the Android app, the
 * header also has Full screen, while the screen is not filled, and Exit POS.
 * On a wide screen the tiles keep to the middle and run four and six across.
 */

const MAKE = ['/quote-options', '/guarantee/card', '/slip']
const makeTiles = MAKE.map((to) => ALL_ROWS.find((item) => item.to === to)!).filter(Boolean)

// Claims (and their badge) read the cloud, so the badge only mounts when it is configured.
const convexReady = Boolean(import.meta.env.VITE_CONVEX_URL)

function Badge({ item }: { item: NavItem }) {
  return 'badge' in item && item.badge && convexReady ? <ClaimsBadge /> : null
}

/** Whether the page fills the screen, kept up to date. */
function useFullScreen() {
  const [full, setFull] = useState(() => Boolean(document.fullscreenElement))
  useEffect(() => {
    const seen = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', seen)
    return () => document.removeEventListener('fullscreenchange', seen)
  }, [])
  return full
}

const KEY = 'flex min-h-14 items-center gap-2 border-2 border-stone-900 bg-white px-3 font-[family-name:var(--sign)] text-lg font-bold uppercase text-stone-900 active:translate-y-0.5'

// The header's keys: 44px on a phone, the full key on a wide screen.
const HEAD_KEY = `${KEY} max-sm:min-h-11 max-sm:gap-1.5 max-sm:px-2.5 max-sm:text-base`

export function PosHome() {
  const full = useFullScreen()
  const canFill = typeof document !== 'undefined' && Boolean(document.documentElement.requestFullscreen)
  return (
    <div className="mobile-panel-screen flex flex-col overflow-y-auto bg-white">
      {/* Slim on a phone (owner, 5 Dec 2026): the name and Counter on one line,
          a small Exit POS; the wide screen keeps the big sign. */}
      <header className="flex items-center justify-between gap-2 border-b-4 border-stone-900 px-3 py-1.5 sm:gap-3 sm:px-4 sm:pb-3 sm:pt-4">
        <div className="flex min-w-0 items-baseline gap-2 overflow-hidden sm:block">
          <p className="whitespace-nowrap font-[family-name:var(--sign)] text-xl font-extrabold uppercase leading-none tracking-wide text-stone-900 sm:text-3xl">
            Shiv Hardware
          </p>
          <p className="whitespace-nowrap font-[family-name:var(--sign)] text-sm font-bold uppercase leading-none tracking-[0.18em] text-muted max-[359px]:hidden sm:mt-1 sm:text-lg">
            Counter
          </p>
        </div>
        {posByToggle && (
          <div className="flex shrink-0 gap-2">
            {canFill && !full && (
              <button type="button" onClick={enterFullScreen} style={{ touchAction: 'manipulation' }} className={HEAD_KEY} aria-label="Full screen">
                <Maximize size={20} strokeWidth={2.4} />
                <span className="hidden sm:inline">Full screen</span>
              </button>
            )}
            <button type="button" onClick={() => setPosMode(false)} style={{ touchAction: 'manipulation' }} className={HEAD_KEY}>
              <LogOut size={20} strokeWidth={2.4} />
              Exit POS
            </button>
          </div>
        )}
      </header>

      <div className="mx-auto w-full max-w-6xl">
      <div className="grid grid-cols-3 gap-2 p-3 md:gap-3">
        {/* The sale bill: the PC's own bill form, saving to the same books (counter.tsx). */}
        <Link
          to="/bills?new=sale"
          style={{ touchAction: 'manipulation' }}
          className="col-span-3 flex min-h-[7rem] md:min-h-[9rem] items-center justify-center gap-4 bg-shiv-green text-white active:translate-y-0.5"
        >
          <ReceiptIndianRupee size={48} strokeWidth={2.4} />
          <span className="font-[family-name:var(--sign)] text-4xl font-extrabold uppercase leading-none tracking-wide">Bill</span>
        </Link>
        {makeTiles.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            style={{ touchAction: 'manipulation' }}
            className="flex aspect-square flex-col items-center justify-center gap-2 bg-shiv-green md:aspect-auto md:min-h-[11rem] text-white active:translate-y-0.5"
          >
            <item.icon size={40} strokeWidth={2.4} />
            <span className="font-[family-name:var(--sign)] text-xl font-extrabold uppercase leading-none tracking-wide">{item.label}</span>
          </Link>
        ))}
      </div>

      {NAV.map((area) => {
        const rest = area.items.filter((item) => !MAKE.includes(item.to))
        if (!rest.length) return null
        return (
          <section key={area.label} className="px-3 pb-3">
            <h2 className="border-b-2 border-stone-900 pb-1 text-sm font-bold uppercase tracking-[0.14em] text-muted">
              {area.label}
            </h2>
            <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-6">
              {rest.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  style={{ touchAction: 'manipulation', boxShadow: 'inset 0 -4px 0 #c9cfd5' }}
                  className="relative flex min-h-[5.5rem] items-center gap-3 border-2 border-stone-900 bg-white px-3 text-stone-900 active:translate-y-0.5"
                >
                  <item.icon size={28} strokeWidth={2.4} className="shrink-0" />
                  <span className="flex-1 font-[family-name:var(--sign)] text-xl font-bold uppercase leading-tight">{item.label}</span>
                  <Badge item={item} />
                </Link>
              ))}
            </div>
          </section>
        )
      })}
      </div>
    </div>
  )
}
