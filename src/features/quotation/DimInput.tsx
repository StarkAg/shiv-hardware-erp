import type { KeyboardEvent } from 'react'
import type { Dimension } from '../../lib/types'

/** The unit in a size box: a small tag in the top corner on a phone, beside the figures from md up. */
const TAG = 'pointer-events-none absolute right-1.5 top-1 text-[11px] font-bold leading-none text-muted md:right-3 md:top-1/2 md:-translate-y-1/2 md:text-sm'

/** A size box: whole feet for a board, inches and soot for everything else. */
export function DimInput({
  label,
  hideLabel = false,
  dim,
  onChange,
  onKeyDown,
  feet = false,
  className = '',
}: {
  label: string
  /** The label is still read out; used on every row after a list's first. */
  hideLabel?: boolean
  dim: Dimension
  onChange: (d: Dimension) => void
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void
  feet?: boolean
  className?: string
}) {
  return (
    <div className={className}>
      {!hideLabel && <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-muted">{label}</label>}
      {/* Boards are sized in whole feet (no soot); doors/aluminium use inches + n/8.
          On a phone "in", "ft" and "/8" sit small in the box's top corner, so the
          figures have the whole box: beside them, on an iPhone, a third figure
          went under "in" and the soot under "/8" (owner, 29 Nov 2026). */}
      <div className={feet ? 'grid grid-cols-1' : 'grid grid-cols-[minmax(0,1fr)_4rem] gap-1.5 md:grid-cols-[minmax(0,1fr)_5rem] md:gap-2'}>
        <label className="relative block">
          <input
            type="number"
            min={0}
            inputMode="numeric"
            data-size-entry
            data-pos-next={feet ? 'ft' : 'in'}
            aria-label={label}
            className="h-10 w-full rounded-lg border-2 border-stone-300 bg-stone-50 px-2 text-lg font-semibold text-stone-950 outline-none focus:border-shiv-green focus:ring-2 focus:ring-shiv-green/20 dark:border-white/15 dark:bg-stone-950 dark:text-stone-100 md:h-11 md:px-3 md:pr-9"
            placeholder="0"
            value={dim.inches || ''}
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={onKeyDown}
            onChange={(e) => onChange({ inches: Number(e.target.value), soot: feet ? 0 : dim.soot })}
          />
          <span className={TAG}>{feet ? 'ft' : 'in'}</span>
        </label>
        {!feet && (
          <label className="relative block">
            <input
              type="number"
              min={0}
              max={7}
              inputMode="numeric"
              data-size-entry
              data-pos-next="1"
              aria-label={`${label} soot`}
              className="h-10 w-full rounded-lg border-2 border-stone-300 bg-stone-50 px-2 text-lg font-semibold text-stone-950 outline-none focus:border-shiv-green focus:ring-2 focus:ring-shiv-green/20 dark:border-white/15 dark:bg-stone-950 dark:text-stone-100 md:h-11 md:px-3 md:pr-7"
              placeholder="0"
              value={dim.soot || ''}
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={onKeyDown}
              onChange={(e) => onChange({ ...dim, soot: Math.min(7, Math.max(0, Number(e.target.value))) })}
            />
            <span className={TAG}>/8</span>
          </label>
        )}
      </div>
    </div>
  )
}
