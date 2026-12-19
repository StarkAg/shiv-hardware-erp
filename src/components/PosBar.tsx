import { useLocation } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { screenName, usePosBack } from '../lib/posBack'

/**
 * The strip at the top of every POS screen but the tiles: Back, always in the
 * same corner, and the screen's name. It stands outside the part that scrolls.
 * A screen may put a key of its own at the right end (#pos-bar-right).
 */
export function PosBar() {
  const { pathname } = useLocation()
  const back = usePosBack()
  if (pathname === '/pos') return null
  return (
    <header className="pos-bar no-print flex flex-none items-stretch border-b-4 border-stone-900 bg-white pt-[env(safe-area-inset-top,0px)]">
      <button
        type="button"
        onClick={back}
        style={{ touchAction: 'manipulation' }}
        className="flex items-center justify-center gap-2 border-r-2 border-stone-900 px-4 font-[family-name:var(--sign)] text-2xl font-extrabold uppercase tracking-wide text-stone-900 active:bg-stone-100 sm:w-44"
      >
        <ArrowLeft size={28} strokeWidth={2.6} />
        Back
      </button>
      <p className="flex min-w-0 flex-1 items-center truncate px-4 font-[family-name:var(--sign)] text-2xl font-extrabold uppercase leading-none tracking-wide text-stone-900">
        {screenName(pathname)}
      </p>
      <div id="pos-bar-right" className="flex shrink-0 items-stretch" />
    </header>
  )
}
