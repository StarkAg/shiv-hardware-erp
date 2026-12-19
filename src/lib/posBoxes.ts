/** What the two pads of the touch look (PosNumberPad, PosLetterKeys) share about the boxes they write in. */

export type NumberBox = HTMLInputElement
export type TextBox = HTMLInputElement | HTMLTextAreaElement

/** The box's own type, from before silence() made it a text box. */
const typeOf = (el: HTMLInputElement) => (el.dataset.posType ?? el.type ?? 'text').toLowerCase()

export function isNumberBox(el: EventTarget | null): el is NumberBox {
  if (!(el instanceof HTMLInputElement) || el.readOnly || el.disabled) return false
  if (el.closest('[data-pos-pad="off"]')) return false
  const type = typeOf(el)
  const mode = (el.dataset.posMode ?? el.getAttribute('inputmode') ?? '').toLowerCase()
  return type === 'number' || type === 'tel' || mode === 'numeric' || mode === 'decimal' || mode === 'tel'
}

/** A box the letter keyboard (PosLetterKeys) writes in: a name, an item, a search, a note. */
export function isLetterBox(el: EventTarget | null): el is TextBox {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return false
  if (el.readOnly || el.disabled || el.closest('[data-pos-pad="off"]')) return false
  if (el instanceof HTMLTextAreaElement) return true
  return !isNumberBox(el) && ['text', 'search', 'password', 'email', 'url'].includes(typeOf(el))
}

/** Whether a decimal point belongs in this box: a rate or a thickness, not a count or a phone number. */
export function takesDot(el: NumberBox) {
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
export function silence(el: TextBox) {
  if (el.dataset.posMode === undefined) el.dataset.posMode = el.getAttribute('inputmode') ?? ''
  if (el.dataset.posType === undefined) el.dataset.posType = el.type
  if (el instanceof HTMLInputElement && (el.type === 'number' || el.type === 'tel')) el.type = 'text'
  if (el.getAttribute('inputmode') !== 'none') el.setAttribute('inputmode', 'none')
}

/** Every number box on the screen, silenced before it can be touched. */
export function silenceAll() {
  document.querySelectorAll<HTMLInputElement>('input').forEach((el) => { if (isNumberBox(el)) silence(el) })
}

/** Writes past React's value tracker, so the form's onChange sees it as typed. */
export function setValue(el: TextBox, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

export function labelOf(el: TextBox) {
  const own = el.getAttribute('aria-label') || el.placeholder
  if (own) return own
  const byFor = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent : null
  return (byFor || el.closest('label')?.textContent || '').trim()
}

/** The box's nearest ancestor that scrolls up and down, or the page's own. */
export function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let at = el.parentElement; at; at = at.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(at).overflowY) && at.scrollHeight > at.clientHeight) return at
  }
  return document.scrollingElement as HTMLElement | null
}

/**
 * Scrolls the box into the space above the pad, a third of the way down it,
 * when any of it is out of that space. Asked again once the room under the
 * page is in, since a box near the foot can only go up once there is room.
 * `under` is room kept below the box as well, for the list that opens there.
 * A foot that stays in view above the keys (the bill's Save) takes its room too.
 */
export function bringAbovePad(box: HTMLElement, scroller: HTMLElement | null, pad: HTMLElement | null, under = 0) {
  const place = (smooth: boolean) => {
    if (!scroller || !box.isConnected) return
    const page = scroller === document.scrollingElement
    const area = page ? null : scroller.getBoundingClientRect()
    const top = Math.max(0, area?.top ?? 0)
    // What can be seen ends at the pad, or sooner where the area itself ends.
    const bottom = Math.min(pad?.getBoundingClientRect().top ?? window.innerHeight, area?.bottom ?? Infinity)
    const at = box.getBoundingClientRect()
    const margin = 12
    const foot = scroller.querySelector<HTMLElement>('.pos-bill-foot')
    if (foot && !foot.contains(box) && getComputedStyle(foot).position === 'sticky') under = Math.max(under, foot.offsetHeight)
    if (at.top >= top + margin && at.bottom + under <= bottom - margin) return
    const want = top + Math.max(margin, Math.min((bottom - top - at.height) / 3, bottom - top - at.height - under - margin))
    scroller.scrollBy({ top: at.top - want, behavior: smooth ? 'smooth' : 'auto' })
  }
  place(false)
  window.requestAnimationFrame(() => place(true))
}
