import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Copy, Minus, Plus, Save, Trash2 } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { MAX_SETS, useStore } from '../../lib/store'
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  type Brand,
  type BrandSet,
  type CoverageType,
  type GuaranteeYears,
  type ProductCategory,
  type SizeSteps,
} from '../../lib/types'
import { cleanSteps, SIZE_STEP_CATEGORIES, sizeStepsOf } from '../../lib/pricing'
import { Button, Card, Page, PageHeader } from '../../components/ui'
import { toast } from '../../components/Toast'
import Confirm from '../ledger/components/Confirm'
import { defaultRatesUnlocked, lockDefaultRates, unlockDefaultRates } from '../../lib/defaultRates'

const GUARANTEE_OPTIONS: GuaranteeYears[] = [0, 1, 3, 5, 7, 8, 10, 15, 20, 21, 25, 30]
const COVERAGE_OPTIONS: CoverageType[] = ['guarantee', 'warranty']
const uid = () => Math.random().toString(36).slice(2, 10)

function coverageLabel(coverage: CoverageType | undefined) {
  return coverage === 'warranty' ? 'Wty' : 'Gty'
}

function tintedRowStyle(brand: Pick<Brand, 'accentColor'>) {
  return brand.accentColor ? { backgroundColor: brand.accentColor } : undefined
}

// Brand-based categories only (aluminium is calculated, not brand-listed).
const BRAND_CATEGORIES = CATEGORY_ORDER.filter(
  (c) =>
    c === 'readymade-door' ||
    c === 'flush-door' ||
    c === 'plywood-6' ||
    c === 'block-board-12' ||
    c === 'block-board-19',
)

const codeSets = (sets: BrandSet[]): BrandSet[] => sets.map((s, i) => ({ ...s, name: `C${i + 1}` }))

function clone(set: BrandSet, name: string): BrandSet {
  return { id: uid(), name, brands: set.brands.map((b) => ({ ...b, id: uid() })) }
}

/**
 * `basePath` exists because this page is also mounted inside Inventory's rates
 * tab. Without it the open-category link would jump the user out of Inventory.
 */
export function RateManager({ basePath = '/rates' }: { basePath?: string } = {}) {
  const { sets, setSets, saveCatalogNow } = useStore()
  // Edits are held in a local draft until "Save" is pressed.
  const [draft, setDraft] = useState<BrandSet[]>(() => codeSets(structuredClone(sets)))
  const [activeIdx, setActiveIdx] = useState(0)
  const [deletingSet, setDeletingSet] = useState<number | null>(null)
  const navigate = useNavigate()
  const routeParams = useParams<{ category?: string; openId?: string }>()
  const openCat = (routeParams.category ?? routeParams.openId ?? 'readymade-door') as ProductCategory
  const setOpenCat = (cat: ProductCategory) =>
    navigate(cat ? `${basePath}/${cat}` : basePath)

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(sets), [draft, sets])
  const active = draft[activeIdx] ?? draft[0]

  const [unlocking, setUnlocking] = useState(false)
  const [, bump] = useState(0)
  useEffect(() => lockDefaultRates, [])
  const onLockedDefault = activeIdx === 0 && !defaultRatesUnlocked()

  // Rate edits stay in the draft until Save is pressed: no autosave (owner,
  // 14 Dec 2026). The default set (C1) is protected: editing it needs the shop
  // code first (lib/defaultRates).
  function patchActive(mut: (s: BrandSet) => BrandSet) {
    if (onLockedDefault) {
      setUnlocking(true)
      return
    }
    setDraft(draft.map((s, i) => (i === activeIdx ? mut(s) : s)))
  }
  const updateBrand = (id: string, patch: Partial<Brand>) =>
    patchActive((s) => ({ ...s, brands: s.brands.map((b) => (b.id === id ? { ...b, ...patch } : b)) }))
  const removeBrand = (id: string) =>
    patchActive((s) => ({ ...s, brands: s.brands.filter((b) => b.id !== id) }))
  const addBrand = (category: ProductCategory) =>
    patchActive((s) => ({
      ...s,
      brands: [...s.brands, { id: uid(), category, name: 'New Brand', rate: 0, guaranteeYears: 0 }],
    }))

  // Standard sizes live on C1 only (the Rates screen edits them there).
  const updateSizeSteps = (cat: ProductCategory, steps: SizeSteps) =>
    patchActive((s) => ({ ...s, sizeSteps: { ...s.sizeSteps, [cat]: steps } }))

  function addSet() {
    if (draft.length >= MAX_SETS) return
    const name = `C${draft.length + 1}`
    setDraft((d) => [...d, clone(d[activeIdx] ?? d[0], name)])
    setActiveIdx(draft.length)
  }
  function removeSet(idx: number) {
    if (draft.length <= 1) return
    setDeletingSet(idx)
  }

  function dropSet(idx: number) {
    setDraft((d) => codeSets(d.filter((_, i) => i !== idx)))
    setActiveIdx((i) => Math.max(0, i >= idx ? i - 1 : i))
  }

  function save() {
    // Size lists are kept smallest first, without repeats, as pricing reads them.
    const clean = draft.map((s) =>
      s.sizeSteps
        ? {
            ...s,
            sizeSteps: Object.fromEntries(
              Object.entries(s.sizeSteps).map(([cat, t]) => [cat, { heights: cleanSteps(t?.heights), widths: cleanSteps(t?.widths) }]),
            ),
          }
        : s,
    )
    setDraft(clean)
    setSets(codeSets(structuredClone(clean)))
    // Straight to Convex, and Save says whether it got there.
    toast('Saving price sets to the cloud')
    void saveCatalogNow().then((why) => {
      if (why) toast(`Price sets saved on this device only — not in the cloud yet\n${why}`, 'error')
      else toast('Price sets saved to the cloud')
    })
  }
  function reset() {
    setDraft(codeSets(structuredClone(sets)))
    setActiveIdx(0)
  }

  return (
    <div>
      <PageHeader
        title="Rate Manager"
        subtitle="₹ per sqft"
        actions={
          <>
            {dirty && (
              <Button variant="ghost" onClick={reset}>
                Discard
              </Button>
            )}
            <Button onClick={save} disabled={!dirty} className="flex items-center gap-1.5">
              <Save size={16} /> Save{dirty ? ' *' : ''}
            </Button>
          </>
        }
      />

      {deletingSet !== null && (
        <Confirm
          title={`Delete ${draft[deletingSet]?.name}?`}
          confirmLabel="Delete"
          danger
          ask={deletingSet === 0 && !defaultRatesUnlocked() ? { label: 'Code', secret: true } : undefined}
          onConfirm={(typed) => {
            if (deletingSet === 0 && !defaultRatesUnlocked()) unlockDefaultRates(typed)
            dropSet(deletingSet)
            lockDefaultRates()
          }}
          onClose={() => setDeletingSet(null)}
        />
      )}
      {unlocking && (
        <Confirm
          title={`Unlock ${active?.name} for editing`}
          body="C1 is the default rate set. Without the code, edits are saved as a new set instead."
          confirmLabel="Unlock"
          ask={{ label: 'Code', secret: true }}
          onConfirm={(typed) => {
            unlockDefaultRates(typed)
            bump((n) => n + 1)
          }}
          onClose={() => setUnlocking(false)}
        />
      )}
      <Page>
        {/* Set tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {draft.map((s, i) => (
            <button
              key={s.id}
              onClick={() => setActiveIdx(i)}
              className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
                i === activeIdx
                  ? 'border-shiv-green bg-shiv-green text-stone-950 shadow-sm'
                  : 'border-stone-300 bg-white/80 text-stone-600 hover:border-shiv-green hover:bg-white'
              }`}
            >
              {s.name}
            </button>
          ))}
          {draft.length < MAX_SETS && (
          <button
            onClick={addSet}
            title="Add a set (copy of current)"
            className="flex items-center gap-1 rounded-lg border border-dashed border-stone-400 px-3 py-2 text-sm font-medium text-muted hover:border-shiv-green hover:bg-white"
          >
            <Plus size={16} /> Add Set
          </button>
          )}
        </div>

        {/* Active set toolbar */}
        <Card className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm font-semibold text-stone-700 dark:text-stone-200">
            Active set: <span className="text-shiv-green">{active?.name ?? 'C1'}</span>
          </div>
          {/* Two equal keys a row on a phone; Delete set on its own row under three. */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {onLockedDefault && (
              <Button variant="outline" onClick={() => setUnlocking(true)}>
                Unlock {active?.name} (code)
              </Button>
            )}
            <Button variant="outline" onClick={addSet} disabled={draft.length >= MAX_SETS} className="flex items-center justify-center gap-1.5">
              <Copy size={15} /> Duplicate
            </Button>
            <Button
              variant="ghost"
              onClick={() => removeSet(activeIdx)}
              disabled={draft.length <= 1}
              className={`flex items-center justify-center gap-1.5 text-danger ${onLockedDefault ? 'col-span-2' : ''}`}
            >
              <Trash2 size={15} /> Delete set
            </Button>
          </div>
        </Card>

        {/* Per-category brand editor */}
        {BRAND_CATEGORIES.map((cat) => {
          const list = active?.brands.filter((b) => b.category === cat) ?? []
          const isOpen = openCat === cat
          return (
            <Card key={cat} className="overflow-hidden">
              <button
                className="flex w-full items-center justify-between bg-stone-50 px-4 py-3 text-left font-semibold dark:bg-white/5"
                onClick={() => setOpenCat(isOpen ? ('' as ProductCategory) : cat)}
              >
                <span>
                  {CATEGORY_LABELS[cat]} <span className="text-sm text-muted">({list.length})</span>
                </span>
                {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
              {isOpen && (
                <div className="p-2 md:p-4">
                  <table className="w-full table-fixed text-[11px] leading-tight md:text-sm">
                    <colgroup>
                      <col className="w-[56%]" />
                      <col className="w-[18%]" />
                      <col className="w-[18%]" />
                      <col className="w-[8%]" />
                    </colgroup>
                    <thead className="text-left text-[11px] uppercase text-muted md:text-xs">
                      <tr>
                        <th className="px-1 py-0.5 md:px-2 md:py-1">Brand</th>
                        <th className="px-0.5 py-0.5 text-right md:px-2 md:py-1">
                          <span className="md:hidden">Rate</span>
                          <span className="hidden md:inline">Rate ₹/sqft</span>
                        </th>
                        <th className="px-0.5 py-0.5 text-center md:px-2 md:py-1">
                          <span className="md:hidden">G/W</span>
                          <span className="hidden md:inline">Gty/Wty</span>
                        </th>
                        <th className="px-0.5 py-0.5 md:py-1"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((b) => (
                        <tr key={b.id} className="border-t border-line dark:border-white/10" style={tintedRowStyle(b)}>
                          <td className="px-1 py-0.5 md:px-2 md:py-1">
                            <input
                              className="h-11 w-full min-w-0 rounded border border-line px-1 text-[10px] leading-none dark:border-white/15 dark:bg-stone-950 dark:text-stone-100 md:h-auto md:px-2 md:py-1 md:text-sm"
                              value={b.name}
                              onChange={(e) => updateBrand(b.id, { name: e.target.value })}
                            />
                          </td>
                          <td className="px-0.5 py-0.5 md:px-2 md:py-1">
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              className="h-11 w-full min-w-0 rounded border border-line px-0.5 text-right text-[10px] leading-none dark:border-white/15 dark:bg-stone-950 dark:text-stone-100 md:h-auto md:px-2 md:py-1 md:text-sm"
                              value={b.rate}
                              onChange={(e) => updateBrand(b.id, { rate: Number(e.target.value.replace(/\D/g, '')) })}
                            />
                          </td>
                          <td className="px-0.5 py-0.5 md:px-2 md:py-1">
                            <div className="grid grid-cols-2 gap-1">
                              <div className="relative">
                                <div className="flex h-11 w-full min-w-0 items-center justify-center rounded border border-stone-300 bg-stone-50 px-0.5 text-center text-xs font-medium leading-none text-stone-800 dark:border-white/15 dark:bg-stone-950 dark:text-stone-100 md:h-auto md:px-2 md:py-2 md:text-xs">
                                  {coverageLabel(b.coverage)}
                                </div>
                                <select
                                  aria-label="Coverage"
                                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                                  value={b.coverage ?? 'guarantee'}
                                  onChange={(e) => updateBrand(b.id, { coverage: e.target.value as CoverageType })}
                                >
                                  {COVERAGE_OPTIONS.map((coverage) => (
                                    <option key={coverage} value={coverage}>
                                      {coverageLabel(coverage)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="relative">
                                <div className="flex h-11 w-full min-w-0 items-center justify-center rounded border border-stone-300 bg-stone-50 px-0.5 text-center text-xs font-medium leading-none text-stone-800 dark:border-white/15 dark:bg-stone-950 dark:text-stone-100 md:h-auto md:px-2 md:py-2 md:text-xs">
                                  {b.guaranteeYears === 0 ? '-' : `${b.guaranteeYears}y`}
                                </div>
                                <select
                                  aria-label="Guarantee"
                                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                                  value={b.guaranteeYears}
                                  onChange={(e) =>
                                    updateBrand(b.id, { guaranteeYears: Number(e.target.value) as GuaranteeYears })
                                  }
                                >
                                  {GUARANTEE_OPTIONS.map((g) => (
                                    <option key={g} value={g}>
                                      {g === 0 ? '-' : `${g}y`}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </td>
                          <td className="px-0.5 py-0.5 text-right md:py-1">
                            <button
                              className="inline-flex h-11 w-9 items-center justify-center rounded text-danger hover:bg-red-50 dark:hover:bg-red-950/30 md:h-auto md:w-auto md:p-1"
                              onClick={() => removeBrand(b.id)}
                              title="Remove brand"
                            >
                              <Minus size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <Button variant="outline" className="mt-3 flex items-center gap-1.5 px-3 py-1.5 text-xs md:px-4 md:py-2 md:text-sm" onClick={() => addBrand(cat)}>
                    <Plus size={16} /> Add brand
                  </Button>
                  {SIZE_STEP_CATEGORIES.includes(cat) && (
                    <SizeStepsEditor
                      steps={sizeStepsOf(draft, cat)}
                      editable={activeIdx === 0}
                      onChange={(steps) => updateSizeSteps(cat, steps)}
                    />
                  )}
                </div>
              )}
            </Card>
          )
        })}
      </Page>
    </div>
  )
}

const parseSteps = (text: string) =>
  text
    .split(/[^0-9.]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)

const sameSteps = (a: number[], b: number[]) => a.join(',') === b.join(',')

/** One side's list of standard sizes, typed as "72, 75, 78". The typed text is
 *  kept while editing so a half-typed number is not reordered under the cursor. */
function StepsInput({ label, steps, disabled, onChange }: { label: string; steps: number[]; disabled: boolean; onChange: (steps: number[]) => void }) {
  const [text, setText] = useState(() => steps.join(', '))
  // Discard, Save or a cloud update changed the list: show it.
  useEffect(() => {
    if (!sameSteps(cleanSteps(parseSteps(text)), steps)) setText(steps.join(', '))
  }, [steps, text])
  return (
    <label className="block">
      <span className="text-[11px] font-semibold uppercase text-muted md:text-xs">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        disabled={disabled}
        className="mt-1 h-11 w-full rounded border border-line px-2 text-sm tabular-nums disabled:bg-stone-50 disabled:text-muted dark:border-white/15 dark:bg-stone-950 dark:text-stone-100"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          onChange(parseSteps(e.target.value))
        }}
      />
    </label>
  )
}

/**
 * The standard sizes a door rounds UP to before it is priced (owner, 16 Dec 2026).
 * A size over the biggest is billed at the biggest; an empty list bills that side
 * at the exact size. Kept on C1; the other sets show C1's sizes.
 */
function SizeStepsEditor({ steps, editable, onChange }: { steps: SizeSteps | undefined; editable: boolean; onChange: (steps: SizeSteps) => void }) {
  const heights = steps?.heights ?? []
  const widths = steps?.widths ?? []
  return (
    <div className="mt-4 border-t border-line pt-3 dark:border-white/10">
      <div className="text-sm font-semibold">Standard sizes (inches)</div>
      <p className="mt-0.5 text-xs text-muted">
        {editable
          ? 'A size is billed at the next standard size at or above it; over the biggest, at the biggest. Separate sizes with commas.'
          : 'Standard sizes are set on C1 and used by every set.'}
      </p>
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        <StepsInput label="Height" steps={heights} disabled={!editable} onChange={(h) => onChange({ heights: h, widths })} />
        <StepsInput label="Width" steps={widths} disabled={!editable} onChange={(w) => onChange({ heights, widths: w })} />
      </div>
    </div>
  )
}
