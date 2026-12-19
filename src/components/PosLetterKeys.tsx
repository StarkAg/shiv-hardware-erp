import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowBigUp, ArrowRight, ChevronDown, Delete } from 'lucide-react'
import { enterFlowAdvance } from '../lib/enterFlow'
import { bringAbovePad, isLetterBox, labelOf, scrollerOf, setValue, silence, type TextBox } from '../lib/posBoxes'

/**
 * Letters for the touch POS, which has no keyboard (owner, 19 Dec 2026: "how
 * are you planning to write the name, no keyboard would be there"). It comes up
 * across the foot for every box that takes words (a name, an item, a search, a
 * note), as PosNumberPad does for figures, and the two change places as the
 * boxes are walked.
 *
 *   - A phone's keyboard, in its order and its shape, because that is the one
 *     every hand knows (owner, 19 Dec 2026: "make it phone like qwerty",
 *     "width also phone like as habit is there"): ten keys a row, A half a key
 *     in, Shift left of Z, Delete right of M. Not stretched across the screen.
 *   - One layout, always: the figures are the top row, and the marks an item
 *     name needs (12 X 8", 3/4, 5-6) stand beside it, so no key changes.
 *   - Next is the PC's Enter: it takes the name lit up in the list, files a new
 *     item, goes on to the next box. In a note it starts a new line.
 *   - Letters go in small and the form raises the first ones itself
 *     (lib/properInputs); Shift is for a code.
 *   - A key acts as the finger lands. Delete held down goes on deleting.
 *   - Typing on a real keyboard puts it away; touching the box brings it back.
 *
 * A list whose search box has the cursor from the start stays in full view
 * until the box is touched.
 *
 * A box opts out with data-pos-pad="off". Mounted by counter.tsx where
 * lib/posApp says so (posLetterKeys): a phone or tablet keeps its own keyboard.
 */

const FIGURES = [...'1234567890']
const TOP = [...'qwertyuiop']
const MIDDLE = [...'asdfghjkl']
const BOTTOM = [...'zxcvbnm']
const MARKS = [...'"/-&()+%:@']
const NAMES: Record<string, string> = {
  '-': 'Dash', '"': 'Inch mark', '/': 'Slash', ',': 'Comma', '.': 'Full stop', '(': 'Open bracket', ')': 'Close bracket',
  '&': 'And', '+': 'Plus', '%': 'Per cent', ':': 'Colon', '@': 'At', ' ': 'Space',
}
const KEY_LOOK = { boxShadow: 'inset 0 -4px 0 #c9cfd5' }
/** Room kept under a one-line box for the list of names that opens there. */
const LIST_ROOM = 260

export function PosLetterKeys() {
  const [box, setBox] = useState<TextBox | null>(null)
  const [shown, setShown] = useState('')
  const [caps, setCaps] = useState(false)
  const keys = useRef<HTMLDivElement>(null)
  const boxNow = useRef<TextBox | null>(null)
  boxNow.current = box
  // When one of these keys was last touched: a focus lost just then is given back.
  const keyAt = useRef(0)
  const down = useRef(new Set<number>())
  const upAt = useRef(0)
  const closing = useRef(0)
  const repeat = useRef(0)

  const stopRepeat = () => { window.clearTimeout(repeat.current); repeat.current = 0 }

  /** Away once the finger is up and its click has landed, as the number pad goes (PosNumberPad). */
  const closeSoon = () => {
    window.clearTimeout(closing.current)
    const started = Date.now()
    const go = () => {
      const held = down.current.size > 0 && Date.now() - started < 1500
      if (held || Date.now() - upAt.current < 60) { closing.current = window.setTimeout(go, 30); return }
      if (isLetterBox(document.activeElement)) return
      down.current.clear()
      setBox(null)
    }
    go()
  }

  useEffect(() => {
    const open = (el: TextBox) => {
      window.clearTimeout(closing.current)
      silence(el)
      setShown(el.value)
      setCaps(false)
      setBox(el)
    }
    let touched: EventTarget | null = null
    const touch = (event: PointerEvent) => {
      touched = event.target
      down.current.add(event.pointerId)
      if (!keys.current?.contains(event.target as Node)) keyAt.current = 0
      // Before the focus, so the machine's own keyboard stays shut.
      if (isLetterBox(event.target)) silence(event.target)
    }
    // A box already in hand, its keys put away: a touch brings them back. On the
    // click, not the press: the keys move the page, and the press has to land first.
    const again = (event: MouseEvent) => {
      if (isLetterBox(event.target) && event.target === document.activeElement && !boxNow.current) open(event.target)
    }
    const lift = (event: PointerEvent) => { down.current.delete(event.pointerId); upAt.current = Date.now(); stopRepeat() }
    const typed = (event: Event) => { if (event.target === boxNow.current && boxNow.current) setShown(boxNow.current.value) }
    const enter = (event: FocusEvent) => {
      if (!isLetterBox(event.target) || event.target === boxNow.current) return
      // A list that opens with the cursor in its search box is there to be
      // looked at: the keys wait for a touch on the box.
      if (event.target !== touched && /search/i.test(`${event.target.type} ${labelOf(event.target)}`)) { silence(event.target); return }
      open(event.target)
    }
    const leave = () => {
      window.setTimeout(() => {
        if (isLetterBox(document.activeElement)) return
        const held = boxNow.current
        if (!held) return
        const nowhere = !document.activeElement || document.activeElement === document.body
        if (nowhere && held.isConnected && Date.now() - keyAt.current < 800) { held.focus({ preventScroll: true }); return }
        closeSoon()
      }, 0)
    }
    const realKey = (event: KeyboardEvent) => {
      if (event.isTrusted && event.key.length === 1 && boxNow.current && event.target === boxNow.current) setBox(null)
    }
    const away = () => { window.clearTimeout(closing.current); setBox(null) }
    // A box taken off the screen (Next on an empty line of a bill) takes the keys
    // with it, but only once the finger is up: gone at once, the same tap landed
    // on Home behind them.
    const watch = new MutationObserver(() => { if (boxNow.current && !boxNow.current.isConnected) closeSoon() })
    watch.observe(document.body, { childList: true, subtree: true })
    document.addEventListener('pointerdown', touch, true)
    document.addEventListener('pointerup', lift, true)
    document.addEventListener('pointercancel', lift, true)
    document.addEventListener('click', again)
    document.addEventListener('input', typed)
    document.addEventListener('keydown', realKey, true)
    document.addEventListener('focusin', enter)
    document.addEventListener('focusout', leave)
    window.addEventListener('hashchange', away)
    // A screen that put the cursor in its first box before this was listening.
    if (isLetterBox(document.activeElement)) enter({ target: document.activeElement } as unknown as FocusEvent)
    return () => {
      watch.disconnect()
      window.clearTimeout(closing.current)
      stopRepeat()
      document.removeEventListener('pointerdown', touch, true)
      document.removeEventListener('pointerup', lift, true)
      document.removeEventListener('pointercancel', lift, true)
      document.removeEventListener('click', again)
      document.removeEventListener('input', typed)
      document.removeEventListener('keydown', realKey, true)
      document.removeEventListener('focusin', enter)
      document.removeEventListener('focusout', leave)
      window.removeEventListener('hashchange', away)
    }
  }, [])

  // Room at the foot for the keys, and the box, with its list, above them.
  useLayoutEffect(() => {
    const root = document.documentElement
    if (!box || !box.isConnected) { root.classList.remove('pos-keys-open'); return }
    const height = keys.current?.offsetHeight ?? 0
    const top = window.innerHeight - height
    // The page ends above the Home bar, which the keys cover too: only what
    // they take of the page itself is made up.
    const pageEnd = document.querySelector('main')?.getBoundingClientRect().bottom ?? window.innerHeight
    const taken = pageEnd > top && pageEnd < window.innerHeight ? pageEnd - top : height
    root.style.setProperty('--pos-keys-h', `${height}px`)
    root.style.setProperty('--pos-keys-room', `${taken}px`)
    root.classList.add('pos-keys-open')
    // A dialog's backdrop: what it centres goes into the space above the keys.
    let cover: HTMLElement | null = null
    for (let at: HTMLElement | null = box.parentElement; at; at = at.parentElement) {
      if (getComputedStyle(at).position === 'fixed' && at.getBoundingClientRect().bottom > top) { cover = at; break }
    }
    const coverWas = cover?.style.paddingBottom ?? ''
    if (cover) cover.style.paddingBottom = `${height}px`
    const scroller = scrollerOf(box)
    const inner = !cover && scroller && scroller.tagName !== 'MAIN' && scroller !== document.scrollingElement &&
      scroller.getBoundingClientRect().bottom > top + 1 ? scroller : null
    const innerWas = inner?.style.paddingBottom ?? ''
    if (inner) inner.style.paddingBottom = `${height}px`
    bringAbovePad(box, scroller, keys.current, box instanceof HTMLTextAreaElement ? 0 : LIST_ROOM)
    return () => {
      if (cover) cover.style.paddingBottom = coverWas
      if (inner) inner.style.paddingBottom = innerWas
    }
  }, [box])

  if (!box) return null

  /** Writes at the caret, over whatever is selected, as a keyboard does. */
  const write = (text: string, deleting = false) => {
    const value = box.value
    let from = value.length
    let to = value.length
    // An e-mail box will not say where its caret is: the end, then.
    try { from = box.selectionStart ?? from; to = box.selectionEnd ?? to } catch { /* the end */ }
    if (deleting && from === to) from = Math.max(0, from - 1)
    const next = value.slice(0, from) + text + value.slice(to)
    if (next === value) return
    if (box.maxLength > 0 && next.length > box.maxLength) return
    setValue(box, next)
    // At the end the form may have tidied it longer (8x4 to 8 X 4): stay at the end.
    const back = value.length - to
    const caret = () => { const at = Math.max(0, box.value.length - back); try { box.setSelectionRange(at, at) } catch { /* no caret */ } }
    caret()
    queueMicrotask(caret)
  }

  const erase = () => {
    stopRepeat()
    write('', true)
    const again = () => { write('', true); repeat.current = window.setTimeout(again, 70) }
    repeat.current = window.setTimeout(again, 450)
  }

  const note = box instanceof HTMLTextAreaElement
  const next = () => {
    if (note) { write('\n'); return }
    keyAt.current = 0
    const listOpen = box.getAttribute('aria-expanded') === 'true'
    const unclaimed = box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    // Inside a form Enter sends it, which a key sent from code does not do.
    if (unclaimed && box.form) { box.form.requestSubmit(); return }
    // A name taken from the list: on to the next box, where the PC waits for a second Enter.
    if (listOpen) window.setTimeout(() => { if (document.activeElement === box) enterFlowAdvance(box) }, 0)
  }

  const keep = (event: ReactPointerEvent | ReactMouseEvent) => { keyAt.current = Date.now(); event.preventDefault() }
  const onPress = (act: () => void) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => { if (event.button === 0) act() },
    onClick: (event: ReactMouseEvent) => { if (event.detail === 0) { act(); stopRepeat() } },
  })
  const base = 'flex h-[clamp(3.25rem,8.2dvh,5rem)] min-w-0 items-center justify-center font-[family-name:var(--sign)] font-extrabold active:translate-y-0.5'
  const plain = `${base} bg-stone-100 text-stone-900 active:bg-stone-200`

  const letter = (key: string, extra = '') => (
    <button key={key} type="button" tabIndex={-1} data-haptic="key" data-letter={key} aria-label={NAMES[key] ?? key.toUpperCase()} style={KEY_LOOK} className={`${plain} col-span-2 text-3xl ${extra}`} {...onPress(() => write(caps ? key.toUpperCase() : key))}>
      {key.toUpperCase()}
    </button>
  )

  return (
    <div
      ref={keys}
      role="group"
      aria-label="Letter keys"
      onPointerDownCapture={keep}
      onMouseDown={keep}
      onContextMenu={(event) => event.preventDefault()}
      className="no-print fixed inset-x-0 bottom-0 z-[60] border-t-4 border-stone-900 bg-white pb-[env(safe-area-inset-bottom)]"
      style={{ touchAction: 'none' }}
    >
      <div className="mx-auto w-[min(100%,118dvh)] px-2 pb-2">
        <div className="flex h-8 items-center gap-3 px-1">
          <span className="shrink-0 text-sm font-bold uppercase tracking-[0.14em] text-muted">{labelOf(box).slice(0, 40)}</span>
          <span className="truncate text-xl font-bold text-stone-900">{box.type === 'password' ? '' : shown}</span>
        </div>
        <div className="flex gap-4">
          {/* Half keys across: 20 to a row. */}
          <div className="grid min-w-0 flex-[10] grid-cols-[repeat(20,minmax(0,1fr))] gap-1.5">
            {FIGURES.map((key) => letter(key))}
            {TOP.map((key) => letter(key))}
            {MIDDLE.map((key) => letter(key, key === 'a' ? 'col-start-2' : ''))}
            <button type="button" tabIndex={-1} data-haptic="key" aria-label="Shift" aria-pressed={caps} style={caps ? undefined : KEY_LOOK} className={`col-span-3 col-start-1 ${caps ? `${base} bg-stone-900 text-white` : plain}`} {...onPress(() => setCaps((on) => !on))}>
              <ArrowBigUp size={32} strokeWidth={2.4} />
            </button>
            {BOTTOM.map((key) => letter(key))}
            <button type="button" tabIndex={-1} data-haptic="key" aria-label="Delete one letter" style={KEY_LOOK} className={`${plain} col-span-3`} {...onPress(erase)}>
              <Delete size={32} strokeWidth={2.4} />
            </button>
            <button type="button" tabIndex={-1} data-haptic="key" style={KEY_LOOK} className={`${plain} col-span-4 gap-1 text-xl uppercase`} onClick={() => { keyAt.current = 0; setBox(null); box.blur() }}>
              <ChevronDown size={26} strokeWidth={2.6} /> Done
            </button>
            {letter(',')}
            <button type="button" tabIndex={-1} data-haptic="key" data-letter=" " aria-label="Space" style={KEY_LOOK} className={`${plain} col-span-7 text-xl uppercase`} {...onPress(() => write(' '))}>Space</button>
            {letter('.')}
            <button type="button" tabIndex={-1} data-haptic="confirm" className={`${base} col-span-5 gap-1.5 bg-shiv-green text-2xl uppercase text-white`} {...onPress(next)}>
              {note ? 'Enter' : 'Next'} <ArrowRight size={28} strokeWidth={2.6} />
            </button>
          </div>
          <div className="grid min-w-0 flex-[2] grid-cols-4 gap-1.5">{MARKS.map((key) => letter(key))}</div>
        </div>
      </div>
    </div>
  )
}
