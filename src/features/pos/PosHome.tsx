import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, LogOut, Maximize, ReceiptIndianRupee, Vibrate } from 'lucide-react'
import { enterFullScreen, posByToggle, setPosMode } from '../../lib/posApp'
import { BUZZ_LEVELS, buzzLevel, canChooseBuzz, setBuzzLevel, tryBuzz, type BuzzLevel } from '../../lib/haptics'
import { ClaimsBadge } from '../guarantee/GuaranteeClaims'
import { ALL_ROWS, NAV, type NavItem } from '../../components/counterNav'

/**
 * The Android app's first screen: every Counter page as a big tile, like the
 * keys of a counter machine. One tap opens a page; the Home bar at its foot
 * (CounterLayout) comes back here.
 *
 * In the Signs look (DESIGN.md): the three jobs done for a waiting customer —
 * a quotation, a guarantee card, a slip, a pad bill — are blue, because blue is "do this".
 * The rest are quiet white keys in their groups, ruled in black.
 *
 * Turned on by the POS toggle (lib/posApp) rather than the Android app, the
 * header also has Full screen, while the screen is not filled, and Exit POS.
 * On a wide screen the tiles keep to the middle and run four and six across.
 *
 * On the shop's tablet held upright (html.pos-tablet, lib/posApp) the page is
 * laid out for its tall screen: the full sign at the top, the Bill key and the
 * three blue keys a size up, and the rest three across with bigger lettering,
 * not a phone's two-across stretched over 8 inches.
 */

const MAKE = ['/quote-options', '/guarantee/card', '/slip', '/pad']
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

/** Full screen (while the screen is not filled) and Exit POS, when POS came from the toggle. */
function PosHeaderKeys({ full }: { full: boolean }) {
  const canFill = typeof document !== 'undefined' && Boolean(document.documentElement.requestFullscreen)
  return (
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
  )
}

export function PosHome() {
  const full = useFullScreen()
  const tablet = typeof document !== 'undefined' && document.documentElement.classList.contains('pos-tablet')
  return (
    <div className="mobile-panel-screen flex flex-col overflow-y-auto bg-white">
      {/* Slim on a phone (owner, 5 Dec 2026): the name and Counter on one line,
          a small Exit POS; the wide screen keeps the big sign. */}
      {tablet ? (
        <header className="flex items-center justify-between gap-3 border-b-4 border-stone-900 px-5 pb-4 pt-5">
          <div className="min-w-0">
            <p className="whitespace-nowrap font-[family-name:var(--sign)] text-4xl font-extrabold uppercase leading-none tracking-wide text-stone-900">
              Shiv Hardware
            </p>
            <p className="mt-1.5 whitespace-nowrap font-[family-name:var(--sign)] text-xl font-bold uppercase leading-none tracking-[0.18em] text-muted">
              Counter
            </p>
          </div>
          {posByToggle && <PosHeaderKeys full={full} />}
        </header>
      ) : (
      <header className="flex items-center justify-between gap-2 border-b-4 border-stone-900 px-3 py-1.5 sm:gap-3 sm:px-4 sm:pb-3 sm:pt-4">
        <div className="flex min-w-0 items-baseline gap-2 overflow-hidden sm:block">
          <p className="whitespace-nowrap font-[family-name:var(--sign)] text-xl font-extrabold uppercase leading-none tracking-wide text-stone-900 sm:text-3xl">
            Shiv Hardware
          </p>
          <p className="whitespace-nowrap font-[family-name:var(--sign)] text-sm font-bold uppercase leading-none tracking-[0.18em] text-muted max-[359px]:hidden sm:mt-1 sm:text-lg">
            Counter
          </p>
        </div>
        {posByToggle && <PosHeaderKeys full={full} />}
      </header>
      )}

      <div className="mx-auto w-full max-w-6xl">
      {/* Four keys under the Bill: two across on a phone, one row of four from a small tablet up. */}
      <div className={`grid grid-cols-2 gap-2 sm:grid-cols-4 md:gap-3 ${tablet ? 'gap-3 p-4' : 'p-3'}`}>
        {/* The sale bills: a new one, the half made and the made (PosBills). The form is the PC's own, saving to the same books (counter.tsx). */}
        <Link
          to="/bill-list"
          style={{ touchAction: 'manipulation' }}
          data-haptic="confirm"
          className={`col-span-full flex items-center justify-center gap-4 bg-shiv-green text-white active:translate-y-0.5 ${tablet ? 'min-h-[9.5rem]' : 'min-h-[7rem] md:min-h-[9rem]'}`}
        >
          <ReceiptIndianRupee size={tablet ? 64 : 48} strokeWidth={2.4} />
          <span className={`font-[family-name:var(--sign)] font-extrabold uppercase leading-none tracking-wide ${tablet ? 'text-6xl' : 'text-4xl'}`}>Bills</span>
        </Link>
        {makeTiles.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            style={{ touchAction: 'manipulation' }}
            className={`flex flex-col items-center justify-center bg-shiv-green text-white active:translate-y-0.5 ${tablet ? 'min-h-[11rem] gap-3' : 'min-h-[7.5rem] gap-2 md:min-h-[11rem]'}`}
          >
            <item.icon size={tablet ? 56 : 40} strokeWidth={2.4} />
            <span className={`font-[family-name:var(--sign)] font-extrabold uppercase leading-none tracking-wide ${tablet ? 'text-2xl' : 'text-xl'}`}>{item.label}</span>
          </Link>
        ))}
      </div>

      {NAV.map((area) => {
        const rest = area.items.filter((item) => !MAKE.includes(item.to))
        if (!rest.length) return null
        return (
          <section key={area.label} className={tablet ? 'px-4 pb-4' : 'px-3 pb-3'}>
            <h2 className={`border-b-2 border-stone-900 pb-1 font-bold uppercase tracking-[0.14em] text-muted ${tablet ? 'text-base' : 'text-sm'}`}>
              {area.label}
            </h2>
            <div className={`mt-2 grid gap-2 ${tablet ? 'grid-cols-3 gap-3' : 'grid-cols-2 md:grid-cols-4 xl:grid-cols-6'}`}>
              {rest.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  style={{ touchAction: 'manipulation', boxShadow: 'inset 0 -4px 0 #c9cfd5' }}
                  className={`relative flex border-2 border-stone-900 bg-white text-stone-900 active:translate-y-0.5 ${tablet ? 'min-h-[7rem] flex-col items-start justify-between gap-2 p-3' : 'min-h-[5.5rem] items-center gap-3 px-3'}`}
                >
                  <item.icon size={tablet ? 34 : 28} strokeWidth={2.4} className="shrink-0" />
                  <span className={`font-[family-name:var(--sign)] font-bold uppercase leading-tight ${tablet ? 'text-[1.35rem]' : 'flex-1 text-xl'}`}>{item.label}</span>
                  {tablet ? <span className="absolute right-2 top-2"><Badge item={item} /></span> : <Badge item={item} />}
                </Link>
              ))}
            </div>
          </section>
        )
      })}
      {canChooseBuzz() && <VibrationKeys tablet={tablet} />}
      </div>
    </div>
  )
}

/**
 * How hard the keys buzz, on this device (lib/haptics). A tap on a key buzzes
 * it, so it is chosen by feel; the one chosen is green. Only in the Android
 * app 1.7 and up, which can buzz for a chosen length.
 */
function VibrationKeys({ tablet }: { tablet: boolean }) {
  const [level, setLevel] = useState<BuzzLevel>(buzzLevel)
  const choose = (next: BuzzLevel) => {
    setBuzzLevel(next)
    setLevel(next)
    tryBuzz(next)
  }
  return (
    <section className={tablet ? 'px-4 pb-6' : 'px-3 pb-4'}>
      <h2 className={`flex items-center gap-2 border-b-2 border-stone-900 pb-1 font-bold uppercase tracking-[0.14em] text-muted ${tablet ? 'text-base' : 'text-sm'}`}>
        <Vibrate size={18} strokeWidth={2.4} />
        Vibration
      </h2>
      <div className="mt-2 grid grid-cols-4 gap-2">
        {BUZZ_LEVELS.map((l) => {
          const on = l.id === level
          return (
            <button
              key={l.id}
              type="button"
              data-haptic="off"
              aria-pressed={on}
              onClick={() => choose(l.id)}
              style={{ touchAction: 'manipulation', ...(on ? { background: 'var(--safe)', borderColor: 'var(--safe)', color: '#fff' } : {}) }}
              className={`flex items-center justify-center gap-1.5 border-2 border-stone-900 bg-white px-2 font-[family-name:var(--sign)] font-bold uppercase text-stone-900 active:translate-y-0.5 ${tablet ? 'min-h-[4.5rem] text-xl' : 'min-h-14 text-base'}`}
            >
              {on && <Check size={tablet ? 22 : 18} strokeWidth={3} />}
              {l.label}
            </button>
          )
        })}
      </div>
    </section>
  )
}
