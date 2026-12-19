import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowRight, ChevronDown, Delete } from 'lucide-react'
import { enterFlowAdvance } from '../lib/enterFlow'
import { haptic } from '../lib/haptics'
import { figureAllowed, fullAfter } from '../lib/padRules'

/**
 * The Android app's number pad, in place of the phone's keyboard for every
 * number box (sizes, quantities, rates, mobile numbers) — big keys like a
 * counter machine's. Mounted only in the app (counter.tsx, lib/posApp).
 *
 *   - The first key after a box is entered replaces what is in it, as on a
 *     till; Back deletes one figure.
 *   - Next walks on, the same as Enter on the PC (lib/enterFlow): past the
 *     last box it lands on the screen's Print button.
 *   - Done puts the pad away.
 *   - Delete in an empty size box goes back to the size box before it.
 *   - A key acts as the finger lands, not as it lifts, so fast typing with two
 *     fingers loses nothing (owner, 19 Dec 2026, for the touch POS).
 *   - On a wide screen (the touch POS) it stands at the right with the page
 *     beside it; across the foot it hid the prices.
 *
 * A box opts out with data-pos-pad="off". The phone's keyboard is kept away
 * from every number box as soon as it is on the screen (silence()). A box with
 * data-pos-next moves on by itself once it has its figures (fullAfter), as the
 * quotation's size boxes do.
 */

type NumberBox = HTMLInputElement

/** The box's own type, from before silence() made it a text box. */
const typeOf = (el: HTMLInputElement) => (el.dataset.posType ?? el.type ?? 'text').toLowerCase()

function isNumberBox(el: EventTarget | null): el is NumberBox {
  if (!(el instanceof HTMLInputElement) || el.readOnly || el.disabled) return false
  if (el.closest('[data-pos-pad="off"]')) return false
  const type = typeOf(el)
  const mode = (el.dataset.posMode ?? el.getAttribute('inputmode') ?? '').toLowerCase()
  return type === 'number' || type === 'tel' || mode === 'numeric' || mode === 'decimal' || mode === 'tel'
}

/** Whether a decimal point belongs in this box: a rate or a thickness, not a count or a phone number. */
function takesDot(el: NumberBox) {
  const mode = (el.dataset.posMode ?? '').toLowerCase()
  const type = typeOf(el)
  if (mode === 'numeric' || mode === 'tel') return false
  if (type === 'tel') return false
  if (type === 'number') return !/^\d+$/.test(el.step || '') || el.step === 'any'
  return mode === 'decimal'
}

/**
 * Keeps the phone's keyboard shut for the box, remembering what it asked for.
 * inputmode="none" alone is not enough: Android's web view ignores it on a
 * number box and opened its own number keyboard over the pad (Tony, 19 Nov
 * 2026). So a number or phone box becomes a plain text box, which honours it.
 * React leaves the type alone after that (it only writes it when the screen
 * asks for a different one), and nothing in the Counter reads a box's number
 * value, only its text.
 */
function silence(el: NumberBox) {
  if (el.dataset.posMode === undefined) el.dataset.posMode = el.getAttribute('inputmode') ?? ''
  if (el.dataset.posType === undefined) el.dataset.posType = el.type
  if (el.type === 'number' || el.type === 'tel') el.type = 'text'
  if (el.getAttribute('inputmode') !== 'none') el.setAttribute('inputmode', 'none')
}

/** Every number box on the screen, silenced before it can be touched. */
function silenceAll() {
  document.querySelectorAll<HTMLInputElement>('input').forEach((el) => { if (isNumberBox(el)) silence(el) })
}

/** Writes past React's value tracker, so the form's onChange sees it as typed. */
function setValue(el: NumberBox, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

function labelOf(el: NumberBox) {
  const own = el.getAttribute('aria-label') || el.placeholder
  if (own) return own
  const byFor = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent : null
  return (byFor || el.closest('label')?.textContent || '').trim()
}

/** The box's nearest ancestor that scrolls up and down, or the page's own. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let at = el.parentElement; at; at = at.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(at).overflowY) && at.scrollHeight > at.clientHeight) return at
  }
  return document.scrollingElement as HTMLElement | null
}

/**
 * Scrolls the box into the space above the pad, a third of the way down it,
 * when any of it is out of that space. Asked again once the room under the
 * page is in, since a box near the foot can only go up once there is room.
 */
function bringAbovePad(box: HTMLElement, scroller: HTMLElement | null, pad: HTMLElement | null) {
  const place = (smooth: boolean) => {
    if (!scroller || !box.isConnected) return
    const page = scroller === document.scrollingElement
    const area = page ? null : scroller.getBoundingClientRect()
    const top = Math.max(0, area?.top ?? 0)
    // What can be seen ends at the pad, or sooner where the area itself ends.
    const bottom = Math.min(pad?.getBoundingClientRect().top ?? window.innerHeight, area?.bottom ?? Infinity)
    const at = box.getBoundingClientRect()
    const margin = 12
    if (at.top >= top + margin && at.bottom <= bottom - margin) return
    const want = top + Math.max(margin, (bottom - top - at.height) / 3)
    scroller.scrollBy({ top: at.top - want, behavior: smooth ? 'smooth' : 'auto' })
  }
  place(false)
  window.requestAnimationFrame(() => place(true))
}

/** A screen wide enough for the pad to stand beside the page. */
const WIDE = '(min-width: 1280px) and (min-height: 560px) and (orientation: landscape)'

/** Beside the page only for a box on the page itself: a dialog is centred on the whole screen and would run under it. */
const canStandBeside = (el: NumberBox) => Boolean(el.closest('main')) && !el.closest('[role="dialog"], [aria-modal="true"], .fixed')

type Key = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | 'back'

export function PosNumberPad() {
  const [box, setBox] = useState<NumberBox | null>(null)
  const [shown, setShown] = useState('')
  // What is being typed, kept here: a number box drops "12." as not a number,
  // so the point would vanish before the next figure.
  const typed = useRef('')
  const fresh = useRef(true)
  const pad = useRef<HTMLDivElement>(null)
  // When the pad itself moved on (Next, or a box full): a moment in which a
  // lost focus does not close it. On an iPhone, focus moved from code can
  // leave nothing focused for a moment, and the pad closed after the inches
  // (owner, 4 Dec 2026).
  const movedAt = useRef(0)
  // When a key of the pad was touched. Safari on an iPhone takes the focus
  // off the box at a tap on a key, whatever the key's pointerdown says, and
  // the pad closed after the first figure (owner, 5 Dec 2026). A focus lost
  // that way is given back to the same box and the pad stays.
  const padAt = useRef(0)
  // The box in hand, for the listeners set up once.
  const boxNow = useRef<NumberBox | null>(null)
  boxNow.current = box
  // While the pad itself writes: the box's input event is then not a keyboard's.
  const writing = useRef(false)
  // Fingers (or the mouse) down now, and when the last one lifted.
  const down = useRef(new Set<number>())
  const upAt = useRef(0)
  const closing = useRef(0)
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches)
  useEffect(() => {
    const query = window.matchMedia(WIDE)
    const change = () => setWide(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])

  /**
   * Puts the pad away once the finger is up and its click has landed. The page
   * moves when the pad goes: closed at once, a tap on C2 or Print with the pad
   * open found its button gone from under it, and a key that closes the pad
   * would pass its click to whatever was behind.
   */
  const closeSoon = () => {
    window.clearTimeout(closing.current)
    const started = Date.now()
    const go = () => {
      // A press held for long, or one whose lift never came, is not waited on for ever.
      const held = down.current.size > 0 && Date.now() - started < 1500
      if (held || Date.now() - upAt.current < 60) { closing.current = window.setTimeout(go, 30); return }
      if (isNumberBox(document.activeElement)) return
      down.current.clear()
      setBox(null)
    }
    go()
  }

  useEffect(() => {
    // Touch comes before focus: shut the keyboard out before it opens.
    const touch = (event: PointerEvent) => {
      down.current.add(event.pointerId)
      // A touch off the pad means the person is leaving it: the focus lost now is
      // meant, however lately the pad was typed on or moved on by itself.
      if (!pad.current?.contains(event.target as Node)) { movedAt.current = 0; padAt.current = 0 }
      if (isNumberBox(event.target)) silence(event.target)
    }
    const lift = (event: PointerEvent) => { down.current.delete(event.pointerId); upAt.current = Date.now() }
    // Typed on a real keyboard with the pad open: the pad goes on from there.
    const keyed = (event: Event) => {
      if (writing.current || event.target !== boxNow.current || !boxNow.current) return
      typed.current = boxNow.current.value
      fresh.current = false
      setShown(typed.current)
    }
    const enter = (event: FocusEvent) => {
      if (!isNumberBox(event.target)) return
      const el = event.target
      silence(el)
      // The same box given its focus back after a pad tap: keep what is being typed.
      if (el === boxNow.current) return
      typed.current = el.value
      fresh.current = true
      setShown(el.value)
      setBox(el)
    }
    const leave = () => {
      if (Date.now() - movedAt.current < 600) return
      // Focus moves after focusout; look once it has landed.
      window.setTimeout(() => {
        if (isNumberBox(document.activeElement)) return
        const held = boxNow.current
        if (held?.isConnected && Date.now() - padAt.current < 800) {
          held.focus({ preventScroll: true })
          return
        }
        if (held) closeSoon()
      }, 0)
    }
    // A new page takes the box away without always saying so.
    const away = () => { window.clearTimeout(closing.current); setBox(null) }
    // Each box as it appears, so the keyboard never gets the first touch.
    let queued = 0
    const watch = new MutationObserver(() => {
      if (!queued) queued = window.requestAnimationFrame(() => {
        queued = 0
        silenceAll()
        // A box taken off the screen does not say so: the pad, and its room, go with it.
        if (boxNow.current && !boxNow.current.isConnected) setBox(null)
      })
    })
    silenceAll()
    watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['type', 'inputmode'] })
    document.addEventListener('pointerdown', touch, true)
    document.addEventListener('pointerup', lift, true)
    document.addEventListener('pointercancel', lift, true)
    document.addEventListener('input', keyed)
    document.addEventListener('focusin', enter)
    document.addEventListener('focusout', leave)
    window.addEventListener('hashchange', away)
    return () => {
      watch.disconnect()
      if (queued) window.cancelAnimationFrame(queued)
      document.removeEventListener('pointerdown', touch, true)
      document.removeEventListener('pointerup', lift, true)
      document.removeEventListener('pointercancel', lift, true)
      document.removeEventListener('input', keyed)
      window.clearTimeout(closing.current)
      document.removeEventListener('focusin', enter)
      document.removeEventListener('focusout', leave)
      window.removeEventListener('hashchange', away)
    }
  }, [])

  // Room under the page for the pad, and the box in hand brought into view above it.
  //
  // It used to be scrollIntoView({ block: 'center' }), which centres the box in
  // the whole scrolling area, the part under the pad included. On an iPhone,
  // with the notch's strip at the top and the home bar's under the pad, the
  // centre fell under the pad and the box being typed in could not be seen
  // (owner, 29 Nov 2026). So the box is put a third of the way down the space
  // between the top of its scrolling area and the top of the pad. A screen that
  // scrolls inside a box of its own (the guarantee card) gets the room under
  // its last box there, as <main> gets it from counter-signs.css.
  const beside = wide && !!box && canStandBeside(box)
  useLayoutEffect(() => {
    const root = document.documentElement
    if (!box || !box.isConnected) { root.classList.remove('pos-pad-open', 'pos-pad-side'); return }
    root.classList.toggle('pos-pad-side', beside)
    if (beside) {
      root.classList.remove('pos-pad-open')
      root.style.setProperty('--pos-pad-w', `${pad.current?.offsetWidth ?? 0}px`)
      bringAbovePad(box, scrollerOf(box), null)
      return
    }
    const padH = pad.current?.offsetHeight ?? 0
    root.style.setProperty('--pos-pad-h', `${padH}px`)
    root.classList.add('pos-pad-open')
    const scroller = scrollerOf(box)
    // Most inner areas end where <main> does, which the room above has already
    // lifted clear of the pad; only one that still runs under it needs its own.
    const padTop = pad.current?.getBoundingClientRect().top ?? window.innerHeight
    const inner = scroller && scroller.tagName !== 'MAIN' && scroller !== document.scrollingElement &&
      scroller.getBoundingClientRect().bottom > padTop + 1 ? scroller : null
    if (inner) inner.style.paddingBottom = `${padH}px`
    bringAbovePad(box, scroller, pad.current)
    return () => { if (inner) inner.style.paddingBottom = '' }
  }, [box, beside])

  if (!box || !box.isConnected) return null

  /** On to the next box, the pad going with it even if the phone drops the focus. */
  const moveOn = (from: NumberBox, dir: 1 | -1 = 1) => {
    movedAt.current = Date.now()
    const next = enterFlowAdvance(from, dir)
    if (next && isNumberBox(next)) {
      silence(next)
      typed.current = next.value
      // Gone back to put a figure right: Delete takes the last one, a figure starts again.
      fresh.current = true
      setShown(next.value)
      setBox(next)
    } else {
      // Past the last box (the Print button): the pad goes.
      movedAt.current = 0
      padAt.current = 0
      if (document.activeElement === from) from.blur()
      closeSoon()
    }
  }

  const write = (next: string) => {
    if (box.maxLength > 0 && next.replace('.', '').length > box.maxLength) return
    typed.current = next
    writing.current = true
    try { setValue(box, next.endsWith('.') ? next.slice(0, -1) : next) } finally { writing.current = false }
    // The form may refuse or tidy it (a limit, a format): follow what it kept.
    const kept = box.value
    if (kept !== (next.endsWith('.') ? next.slice(0, -1) : next)) typed.current = kept
    setShown(typed.current)
  }

  const press = (key: Key) => {
    const start = fresh.current ? '' : typed.current
    if (key === 'back') {
      if (!typed.current && box.dataset.posNext) {
        const boxes = [...document.querySelectorAll<HTMLInputElement>('input[data-pos-next]')].filter((el) => el.offsetParent)
        if (boxes.indexOf(box) > 0) moveOn(box, -1)
        return
      }
      fresh.current = false
      write(typed.current.slice(0, -1))
      return
    }
    fresh.current = false
    if (key === '.') {
      if (!takesDot(box) || start.includes('.')) { haptic('reject'); return }
      write(`${start || '0'}.`)
      return
    }
    if (!figureAllowed(box.dataset.posNext, box.max, key)) { haptic('reject'); return }
    const next = start === '0' ? key : start + key
    write(next)
    // A size box shows 0 as empty, so a 0 soot is judged by the key, not by the box.
    if (fullAfter(box.dataset.posNext, typed.current || next)) moveOn(box)
  }

  // A key must not take the focus from the box, or the pad would close.
  const keep = (event: ReactPointerEvent | ReactMouseEvent) => {
    padAt.current = Date.now()
    event.preventDefault()
  }
  const dot = takesDot(box)
  // Only keys that do something (owner, 19 Dec 2026): the soot has 0 to 7, the 7
  // wide in the place of the 8 and 9, and the 0 wide where there is no point. The
  // rest stay where they were, so the fingers do not have to look for them.
  const soot = !figureAllowed(box.dataset.posNext, box.max, '8')
  const label = labelOf(box)

  // Three shapes, every key buzzing as the finger lands (lib/haptics, data-haptic):
  //   beside  a wide screen (the touch POS): a column at the right, three across;
  //   four    the shop's tablet held upright (html.pos-tablet, lib/posApp), and any
  //           other screen wider than a phone: a counter machine's four across, with
  //           Back and Done beside the figures and a tall Next, so the pad is lower;
  //   phone   three across.
  const tablet = document.documentElement.classList.contains('pos-tablet')
  const four = !beside && (tablet || window.innerWidth >= 700)
  const large = beside || tablet
  const KEY_LOOK = { boxShadow: 'inset 0 -4px 0 #c9cfd5' }
  const keyHeight = beside ? 'h-[min(6rem,13dvh)]' : tablet ? 'min-h-[4.6rem]' : 'min-h-[3.6rem]'
  /** Acts as the finger lands; a click with no press behind it (a screen reader) still counts. */
  const onPress = (act: () => void) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.button === 0 && !event.currentTarget.disabled) act()
    },
    onClick: (event: ReactMouseEvent) => { if (event.detail === 0) act() },
  })
  const figure = (key: Key, extra = '') => {
    return (
      <button
        key={key}
        type="button"
        tabIndex={-1}
        data-haptic="key"
        {...onPress(() => press(key))}
        aria-label={key === 'back' ? 'Delete one figure' : key}
        style={KEY_LOOK}
        className={`flex ${keyHeight} items-center justify-center bg-stone-100 font-[family-name:var(--sign)] ${large ? 'text-[2.6rem]' : 'text-3xl'} font-extrabold text-stone-900 active:translate-y-0.5 active:bg-stone-200 ${extra}`}
      >
        {key === 'back' ? <Delete size={large ? 38 : 30} strokeWidth={2.4} /> : key}
      </button>
    )
  }
  const done = (extra = '') => (
    <button
      key="done"
      type="button"
      tabIndex={-1}
      data-haptic="key"
      onClick={() => { padAt.current = 0; setBox(null); box.blur() }}
      style={KEY_LOOK}
      className={`flex ${keyHeight} items-center justify-center gap-1 bg-stone-100 font-[family-name:var(--sign)] ${tablet ? 'text-2xl' : 'text-xl'} font-bold uppercase text-stone-900 active:translate-y-0.5 active:bg-stone-200 ${extra}`}
    >
      <ChevronDown size={tablet ? 30 : 24} strokeWidth={2.6} /> Done
    </button>
  )
  const next = (extra = '') => (
    <button
      key="next"
      type="button"
      tabIndex={-1}
      data-haptic="confirm"
      {...onPress(() => moveOn(box))}
      className={`flex ${keyHeight} items-center justify-center gap-2 bg-shiv-green font-[family-name:var(--sign)] ${large ? 'text-3xl' : 'text-2xl'} font-extrabold uppercase text-white active:translate-y-0.5 ${extra}`}
    >
      Next <ArrowRight size={large ? 34 : 28} strokeWidth={2.6} />
    </button>
  )

  return (
    <div
      ref={pad}
      // Before the key's own press, which may be what closes the pad.
      onPointerDownCapture={keep}
      onMouseDown={keep}
      onContextMenu={(event) => event.preventDefault()}
      className={`no-print fixed bottom-0 z-[60] border-stone-900 bg-white pb-[env(safe-area-inset-bottom)] ${
        beside ? 'right-0 top-0 flex w-[19rem] flex-col justify-end border-l-4 min-[1536px]:w-[24rem]' : 'inset-x-0 border-t-4'
      }`}
      style={{ touchAction: 'none' }}
    >
      <div className={`flex items-baseline justify-between gap-3 ${four ? 'mx-auto w-full max-w-[52rem]' : ''} ${large ? 'px-4 pt-3' : 'px-3 pt-2'}`}>
        <span className={`truncate font-bold uppercase tracking-[0.14em] text-muted ${tablet ? 'text-base' : 'text-sm'}`}>{label}</span>
        <span className={`font-[family-name:var(--sign)] font-extrabold tabular-nums text-stone-900 ${large ? 'text-5xl' : 'text-3xl'}`}>{shown || '\u00a0'}</span>
      </div>
      {four ? (
        // 7 8 9 Back / 4 5 6 Done / 1 2 3 Next / . 0 0 Next (soot: 7 7 7 Back, 0 0 0 Next)
        <div className="mx-auto grid max-w-[52rem] grid-cols-4 gap-2 p-3">
          {soot ? figure('7', 'col-span-3') : <>{figure('7')}{figure('8')}{figure('9')}</>}{figure('back')}
          {figure('4')}{figure('5')}{figure('6')}{done()}
          {figure('1')}{figure('2')}{figure('3')}{next('row-span-2')}
          {dot && figure('.')}{figure('0', dot ? 'col-span-2' : 'col-span-3')}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1.5 p-2">
          {soot ? figure('7', 'col-span-3') : <>{figure('7')}{figure('8')}{figure('9')}</>}
          {figure('4')}{figure('5')}{figure('6')}
          {figure('1')}{figure('2')}{figure('3')}
          {dot && figure('.')}{figure('0', dot ? '' : 'col-span-2')}{figure('back')}
          {done()}
          {next('col-span-2')}
        </div>
      )}
    </div>
  )
}
