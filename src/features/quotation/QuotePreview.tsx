import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Eye, X } from 'lucide-react'
import { Button } from '../../components/ui'
import { inPosApp } from '../../lib/posApp'
import { OwnBack } from '../../lib/posBack'
import type { Quotation } from '../../lib/types'
import { QuotationPrint } from '../print/QuotationPrint'

const A4_W = 794
const A4_H = 1123

/**
 * The POS's Preview key, after Print on every quotation: the page as it prints
 * opens from it, instead of standing beside the boxes (owner, 19 Dec 2026:
 * "hide it in a button"). With no page to show yet it is greyed, in its place.
 */
export function QuotePreviewKey({ quote }: { quote?: Quotation }) {
  const [open, setOpen] = useState(false)
  if (!inPosApp) return null
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} disabled={!quote} className="flex flex-[1_0_100%] items-center justify-center gap-1.5 md:flex-none">
        <Eye size={16} /> Preview
      </Button>
      {open && quote && <><OwnBack then={() => setOpen(false)} /><BigPreview quote={quote} onClose={() => setOpen(false)} /></>}
    </>
  )
}

/**
 * The page as it prints, over the whole screen: as wide as the window allows
 * (up to half again its printed size), scrolling down the page. Close, Escape
 * or a tap beside the page puts it away.
 */
export function BigPreview({ quote, onClose }: { quote: Quotation; onClose: () => void }) {
  const fit = () => {
    const wide = Math.min(1.5, Math.max(0.3, (window.innerWidth - 48) / A4_W))
    // At the POS this is the only look at the page: its written part, the top
    // two thirds, shows at once on a low screen too.
    return inPosApp ? Math.min(wide, (window.innerHeight - 90) / (A4_H * 0.65)) : wide
  }
  const [scale, setScale] = useState(fit)
  useEffect(() => {
    const resize = () => setScale(fit())
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('resize', resize)
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('resize', resize); window.removeEventListener('keydown', key) }
  }, [onClose])

  return createPortal(
    <div className="no-print fixed inset-0 z-[80] flex flex-col bg-stone-950/85" role="dialog" aria-modal="true" aria-label="Print preview, enlarged">
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-3 text-white">
        <span className="text-sm font-bold uppercase tracking-wide">Print Preview</span>
        <button
          type="button"
          onClick={onClose}
          autoFocus
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-white px-4 text-sm font-semibold text-stone-900 shadow active:translate-y-px"
        >
          <X className="h-4 w-4" aria-hidden />
          Close
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-6" onClick={onClose}>
        <div
          className="mx-auto overflow-hidden bg-white shadow-2xl"
          style={{ width: Math.round(A4_W * scale), height: Math.round(A4_H * scale) }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ width: A4_W, height: A4_H, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
            <QuotationPrint quote={quote} />
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
