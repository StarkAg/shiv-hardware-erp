import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy, ExternalLink, Loader2, MessageCircle, Share2, X } from 'lucide-react'
import type { GuaranteeDocument } from '../../lib/types'
import { backForCard, backMemoryKey, cardYears, copyMessage, type CardBack } from '../../lib/cardCopy'
import { cardMobiles } from '../../lib/cardMobiles'
import { elementToJpeg, shareFiles } from '../../lib/shareImage'
import { guaranteeOnlineUrl, isWhatsAppNotConnectedError, sendWhatsAppDocument } from '../../lib/printServer'
import { shopApi, shopWhatsApp } from '../../lib/shopWhatsApp'
import { enqueueGuaranteeSync } from '../../lib/offlineSync'
import { GuaranteeCardFace } from '../print/GuaranteeCard'
import { toast } from '../../components/Toast'
import BACKS from './cardBacks.json'

const ALL = BACKS as CardBack[]
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The side with the customer's details and the QR, as it prints. */
const frontPicture = (doc: GuaranteeDocument) =>
  elementToJpeg(
    <div className="print-doc relative h-[86mm] w-[54mm] overflow-hidden bg-white font-print text-black">
      <GuaranteeCardFace document={doc} />
    </div>,
    // About 1200 dots across: the 5 pt lines stay sharp when the customer zooms in.
    { scale: 6, quality: 0.92, waitFor: 'img' },
  )

/** The design side. The file has a 3 mm bleed round the 54 x 86 mm card; it is cut off here as it is in the printer. */
async function backPicture(back: CardBack): Promise<Blob> {
  const img = new Image()
  img.src = `./card-backs/${back.file}`
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 1224
  canvas.height = Math.round((1224 * 86) / 54)
  const { naturalWidth: w, naturalHeight: h } = img
  canvas.getContext('2d')!.drawImage(img, (w * 3) / 60, (h * 3) / 92, (w * 54) / 60, (h * 86) / 92, 0, 0, canvas.width, canvas.height)
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('The back could not be drawn.'))), 'image/jpeg', 0.9))
}

/**
 * True once the customer's link opens the card. A card saved a moment ago may
 * still be on its way to the cloud, and a link that says "Card not found" is
 * worse than no link, so it is asked for before anything is sent.
 */
async function linkOpens(doc: GuaranteeDocument): Promise<boolean> {
  const ask = () => Promise.race([
    shopWhatsApp((c) => c.query(shopApi.documents.getGuaranteeByNumber, { number: doc.number, token: doc.token })).then(Boolean),
    wait(6000).then(() => false),
  ])
  if (await ask()) return true
  enqueueGuaranteeSync(doc)
  for (let n = 0; n < 3; n++) {
    await wait(1500)
    if (await ask()) return true
  }
  return false
}

/** A picture's address for an <img>, let go when the picture changes. */
function usePictureUrl(blob: Blob | null) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!blob) { setUrl(''); return }
    const made = URL.createObjectURL(blob)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [blob])
  return url
}

/**
 * A guarantee card sent to the customer: its front and its back as pictures,
 * with the link that shows the card is genuine. What is on the screen is what
 * goes. It goes from the Shop WhatsApp to the number shown; Share gives the
 * same pictures to this phone's own apps.
 */
export function SendCardCopy({ doc, brand = '', onClose }: {
  doc: GuaranteeDocument
  /** The brand the card was priced under, when its lines hold design numbers. */
  brand?: string
  onClose: () => void
}) {
  const memory = backMemoryKey(doc, brand)
  const [back, setBack] = useState<CardBack | null | undefined>(() => {
    let was: string | null = null
    try { was = localStorage.getItem(memory) } catch { /* no storage: matched by name */ }
    return was === 'none' ? null : ALL.find((b) => b.file === was) ?? backForCard(doc, ALL, brand)
  })
  const numbers = useMemo(() => cardMobiles(doc.customer).map((m) => m.replace(/\D/g, '').slice(-10)), [doc])
  const [mobile, setMobile] = useState(numbers[0] ?? '')
  const [front, setFront] = useState<Blob | null>(null)
  const [backShot, setBackShot] = useState<Blob | null>(null)
  const [allBacks, setAllBacks] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  /** What has reached the chat: pressing Send again after a failure sends only the rest. */
  const [sent, setSent] = useState<{ front?: boolean; back?: string }>({})
  const closing = useRef(onClose)
  closing.current = onClose

  const years = cardYears(doc)
  const link = doc.token ? guaranteeOnlineUrl(doc.number, doc.token) : ''
  const text = copyMessage(doc, link)
  const frontUrl = usePictureUrl(front)
  const backUrl = usePictureUrl(backShot)
  const designs = useMemo(
    () => (allBacks ? ALL : ALL.filter((b) => b.years === years || b.years == null || b.file === back?.file)),
    [allBacks, years, back],
  )

  useEffect(() => {
    let live = true
    frontPicture(doc).then((b) => live && setFront(b), (e) => live && setError(`The front could not be drawn: ${e instanceof Error ? e.message : e}`))
    return () => { live = false }
  }, [doc])
  useEffect(() => {
    setBackShot(null)
    if (!back) return
    let live = true
    backPicture(back).then((b) => live && setBackShot(b), () => live && setError('The back design could not be loaded.'))
    return () => { live = false }
  }, [back])
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') closing.current() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const choose = (next: CardBack | null) => {
    setBack(next)
    setError('')
    try { localStorage.setItem(memory, next?.file ?? 'none') } catch { /* asked again next time */ }
  }

  /** Another number has had nothing yet, so both pictures go to it. */
  const sendTo = (next: string) => { setMobile(next); setSent({}); setError('') }

  const ready = !!front && back !== undefined && (back === null || !!backShot)
  const done = !!sent.front && (back === null || (!!back && sent.back === back.file))
  const names = { front: `${doc.number}-front.jpg`, back: `${doc.number}-back.jpg` }

  async function send() {
    if (busy || done || !ready || !front) return
    setError('')
    try {
      if (link && !sent.front) {
        setBusy('Checking link')
        if (!(await linkOpens(doc))) throw new Error('The verify link does not open yet: this card has not reached the cloud. Check the internet, then press Send again.')
      }
      setBusy('Sending')
      if (!sent.front) {
        await sendWhatsAppDocument(mobile, front, names.front, text)
        setSent((s) => ({ ...s, front: true }))
      }
      if (back && backShot && sent.back !== back.file) {
        await sendWhatsAppDocument(mobile, backShot, names.back)
        setSent((s) => ({ ...s, back: back.file }))
      }
      toast(`${doc.number} sent to ${mobile}`)
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err)
      setError(isWhatsAppNotConnectedError(err) ? 'The Shop WhatsApp is not linked. Link it again, or use Share.' : why)
    } finally {
      setBusy('')
    }
  }

  async function share() {
    if (!ready || !front) return
    const files = [new File([front], names.front, { type: 'image/jpeg' }), ...(backShot ? [new File([backShot], names.back, { type: 'image/jpeg' })] : [])]
    const how = await shareFiles(files, text)
    if (how === 'saved') toast('Pictures saved on this device')
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      toast('Link copied')
    } catch {
      toast('Could not copy the link', 'error')
    }
  }

  return createPortal(
    <div className="scc" role="dialog" aria-modal="true" aria-label={`Send ${doc.number}`}>
      <div className="scc-panel">
        <header className="scc-head">
          <h2>Send card <span>{doc.number}</span></h2>
          <button type="button" className="scc-x" onClick={onClose} aria-label="Close"><X size={26} /></button>
        </header>

        <div className="scc-body">
          <div className="scc-sides">
            <figure>
              <figcaption>Front</figcaption>
              <div className="scc-card">{frontUrl ? <img src={frontUrl} alt="Front of the card, as it will be sent" /> : <Loader2 className="animate-spin" />}</div>
            </figure>
            <figure>
              <figcaption>Back</figcaption>
              <div className="scc-card">
                {backUrl ? <img src={backUrl} alt={`Back of the card: ${back?.name}`} />
                  : back ? <Loader2 className="animate-spin" />
                  : <span>{back === null ? 'No back' : 'Pick the back design'}</span>}
              </div>
            </figure>
          </div>

          <div className="scc-side">
            <section>
              <h3>Back design{years ? ` · ${years} years` : ''}</h3>
              <div className="scc-backs" role="group" aria-label="Back design">
                {designs.map((b) => (
                  <button key={b.file} type="button" aria-pressed={back?.file === b.file} disabled={!!busy} onClick={() => choose(b)}>
                    <img src={`./card-backs/${b.thumb}`} alt="" draggable={false} />
                    <span>{b.name}</span>
                  </button>
                ))}
              </div>
              <div className="scc-row">
                <button type="button" className="scc-key" disabled={!!busy} onClick={() => setAllBacks((v) => !v)}>{allBacks ? `${years} year designs` : 'All designs'}</button>
                <button type="button" className="scc-key" aria-pressed={back === null} disabled={!!busy} onClick={() => choose(null)}>No back</button>
              </div>
            </section>

            <section>
              <h3>Verify link</h3>
              {link ? (
                <>
                  <p className="scc-link">{link}</p>
                  <div className="scc-row">
                    <button type="button" className="scc-key" onClick={() => void copyLink()}><Copy size={18} /> Copy link</button>
                    <button type="button" className="scc-key" onClick={() => window.open(link, '_blank', 'noopener')}><ExternalLink size={18} /> Open</button>
                  </div>
                </>
              ) : <p className="scc-note">This old card has no verify link. The pictures go without it.</p>}
            </section>

            <label className="scc-to">
              <h3>WhatsApp number{doc.customer?.name ? ` · ${doc.customer.name}` : ''}</h3>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                placeholder="10-digit mobile"
                value={mobile}
                disabled={!!busy}
                onChange={(e) => sendTo(e.target.value.replace(/\D/g, '').slice(0, 10))}
              />
            </label>
            {numbers.length > 1 && (
              <div className="scc-row scc-numbers" role="group" aria-label="Numbers on the card">
                {numbers.map((n) => <button key={n} type="button" className="scc-key" aria-pressed={mobile === n} disabled={!!busy} onClick={() => { if (n !== mobile) sendTo(n) }}>{n}</button>)}
              </div>
            )}
          </div>
        </div>

        {error && <p className="scc-error" role="alert">{sent.front && !done ? `The front and the link have gone. The back has not: ${error}` : error}</p>}
        <footer className="scc-foot">
          <button type="button" className="scc-key" onClick={() => void share()} disabled={!ready || !!busy}><Share2 size={20} /> Share</button>
          {done
            ? <button type="button" className="scc-key scc-done" onClick={onClose}><Check size={22} /> Sent. Close</button>
            : (
              <button type="button" className="scc-key scc-send" onClick={() => void send()} disabled={!ready || !!busy || mobile.length !== 10}>
                {busy ? <Loader2 size={22} className="animate-spin" /> : <MessageCircle size={22} />} {busy || `${sent.front ? 'Send back to' : 'Send to'} ${mobile || 'number'}`}
              </button>
            )}
        </footer>
      </div>
    </div>,
    document.body,
  )
}
