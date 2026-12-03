/**
 * An account's bills into one WhatsApp chat, each page a JPG, oldest bill
 * first, ten seconds apart ("Send bills" on the party page, lib beside
 * SendBillsDialog). They go from the Shop number, as WhatsApp PDF does.
 *
 * A bill goes as its photos; one typed in the panel with no photo goes as the
 * bill drawn as it prints. Every picture is made before the first is sent, so
 * a photo that will not open stops it with nothing half sent.
 */
import { isPdfAttachment } from '../../../lib/attachments';
import { billFor } from './billFor';

export const GAP_MS = 10_000;

/** Long side of a picture sent, in pixels: handwriting still reads, and it uploads quickly. */
const MAX_SIDE = 2400;

/** Money papers: sent only when "Receipts too" is ticked. */
const MONEY = new Set(['Receipt', 'Payment', 'Refund', 'Advance', 'Contra', 'Journal', 'Discount', 'Expense']);

/** A 10-digit Indian mobile out of what was typed, or '' when it is not one. */
export function mobileOf(raw) {
  let digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : '';
}

/**
 * What goes, in the order it goes: one entry a voucher, by date, each photo
 * once. `data` is reports.ledger's answer. Deliveries and quotations are not
 * bills and are left out.
 */
export function billsToSend(data, bills, { receipts = false } = {}) {
  const lines = [...(data?.rows ?? []), ...(data?.pending ?? [])].sort((a, b) => a.date - b.date);
  const vouchers = new Set();
  const photos = new Set();
  const out = [];
  for (const line of lines) {
    const id = String(line.voucherId ?? line._id);
    // The money taken with a sale is a second line of the same voucher.
    if (vouchers.has(id)) continue;
    vouchers.add(id);
    if (!receipts && MONEY.has(line.vchType)) continue;
    const shots = (line.attachmentUrls ?? []).filter((a) => {
      const key = a.storageId ?? a.url;
      if (!a.url || (!receipts && a.kind === 'receipt') || photos.has(key)) return false;
      photos.add(key);
      return true;
    });
    const hadPhotos = (line.attachmentUrls ?? []).some((a) => a.url && (receipts || a.kind !== 'receipt'));
    const bill = hadPhotos ? null : billFor(bills, line);
    if (!shots.length && !bill) continue;
    out.push({ id, label: line.vchLabel, date: line.date, shots, bill });
  }
  return out;
}

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

const toJpeg = (canvas) =>
  new Promise((done, fail) =>
    canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('could not make the JPG'))), 'image/jpeg', 0.9)
  );

async function photoJpeg(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('its photo could not be fetched');
  const blob = await res.blob();
  const picture = await createImageBitmap(blob);
  const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
  if (scale === 1 && blob.type === 'image/jpeg') { picture.close(); return blob; }
  const canvas = canvasOf(Math.round(picture.width * scale), Math.round(picture.height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return toJpeg(canvas);
}

/** A bill kept as a PDF: a JPG for each of its pages. */
async function pdfJpegs(url) {
  const { pdfjs } = await import('../../../lib/pdfjs');
  const task = pdfjs.getDocument(url);
  try {
    const doc = await task.promise;
    const out = [];
    for (let n = 1; n <= doc.numPages; n += 1) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 2000 / Math.max(base.width, base.height) });
      const canvas = canvasOf(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvasContext: canvas.getContext('2d'), viewport, background: '#ffffff' }).promise;
      out.push(await toJpeg(canvas));
    }
    return out;
  } finally {
    void task.destroy().catch(() => {});
  }
}

/**
 * A typed bill drawn as it prints, a JPG a page. In a frame of its own, as
 * VoucherBillPreview shows it, so the panel's styles do not reach it.
 */
async function typedJpegs(bill) {
  const [{ buildBillHtml }, { toJpeg: draw }] = await Promise.all([
    import('../../../lib/billHtml'),
    import('html-to-image'),
  ]);
  const frame = document.createElement('iframe');
  Object.assign(frame.style, { position: 'fixed', left: '-10000px', top: '0', width: '559px', height: '794px', border: '0' });
  const loaded = new Promise((done) => { frame.onload = done; });
  frame.srcdoc = buildBillHtml(bill);
  document.body.appendChild(frame);
  try {
    await loaded;
    const doc = frame.contentDocument;
    await doc.fonts?.ready;
    await Promise.all([...doc.images].map((img) => img.decode().catch(() => undefined)));
    const out = [];
    for (const page of [...doc.body.children]) {
      const url = await draw(page, { quality: 0.92, pixelRatio: 2, backgroundColor: '#ffffff' });
      out.push(await (await fetch(url)).blob());
    }
    if (!out.length) throw new Error('the bill could not be drawn');
    return out;
  } finally {
    frame.remove();
  }
}

/** Every bill's pages as JPGs, in order. */
async function pagesOf(entries, onDone, stopped) {
  const pages = [];
  for (const [i, entry] of entries.entries()) {
    if (stopped()) return pages;
    try {
      const blobs = entry.bill ? await typedJpegs(entry.bill) : [];
      for (const shot of entry.shots) {
        if (isPdfAttachment(shot)) blobs.push(...await pdfJpegs(shot.url));
        else blobs.push(await photoJpeg(shot.url));
      }
      blobs.forEach((blob, n) => pages.push({
        blob,
        label: entry.label,
        name: `${entry.label}${blobs.length > 1 ? `-${n + 1}` : ''}.jpg`,
      }));
    } catch (err) {
      throw new Error(`${entry.label}: ${err?.message ?? err}`);
    }
    onDone(i + 1);
  }
  return pages;
}

/**
 * A wait that keeps its time with the panel in the background: a hidden tab's
 * own timers are held back to one a minute, a worker's are not.
 */
function pause(ms, signal) {
  return new Promise((resolve) => {
    let worker = null;
    let timer = 0;
    const done = () => {
      clearTimeout(timer);
      worker?.terminate();
      signal.removeEventListener('abort', done);
      resolve();
    };
    if (signal.aborted) return done();
    signal.addEventListener('abort', done);
    try {
      const src = URL.createObjectURL(new Blob([`setTimeout(() => postMessage(0), ${ms})`]));
      worker = new Worker(src);
      URL.revokeObjectURL(src);
      worker.onmessage = done;
      worker.onerror = () => { timer = setTimeout(done, ms); };
    } catch {
      timer = setTimeout(done, ms);
    }
    return undefined;
  });
}

/* ── the one sending going on ────────────────────────────────────────────── */
// Kept here rather than in the page, so it goes on while other screens of the
// panel are looked at, and the account's page shows it again when reopened.
// `state`: null at rest, else { ledgerId, party, to, phase, done, of, label, error }
// with phase 'preparing' | 'sending' | 'stopped' | 'failed' | 'sent'.
let state = null;
let pages = [];
let control = null;
const listeners = new Set();
const set = (next) => { state = next; listeners.forEach((fn) => fn()); };

export const sendBillsJob = {
  subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  get: () => state,
};

export const isRunning = (job) => job?.phase === 'preparing' || job?.phase === 'sending';

const warnLeaving = (e) => { e.preventDefault(); e.returnValue = ''; };

async function run(work) {
  control = new AbortController();
  window.addEventListener('beforeunload', warnLeaving);
  try {
    await work(control.signal);
  } catch (err) {
    set({ ...state, phase: 'failed', error: String(err?.message ?? err) });
  } finally {
    window.removeEventListener('beforeunload', warnLeaving);
  }
}

async function sendFrom(start, send, signal) {
  for (let i = start; i < pages.length; i += 1) {
    if (signal.aborted) return set({ ...state, phase: 'stopped' });
    set({ ...state, phase: 'sending', done: i, of: pages.length, label: pages[i].label, error: '' });
    await send(state.to, pages[i].blob, pages[i].name);
    set({ ...state, done: i + 1 });
    if (i + 1 < pages.length) await pause(GAP_MS, signal);
  }
  pages = [];
  return set({ ...state, phase: 'sent' });
}

/** `send(mobile, blob, fileName)` puts one picture in the chat. */
export function startSending({ ledgerId, party, to, entries, send }) {
  if (isRunning(state)) throw new Error(`Bills of ${state.party} are still being sent.`);
  pages = [];
  set({ ledgerId, party, to, phase: 'preparing', done: 0, of: entries.length, label: '', error: '' });
  return run(async (signal) => {
    pages = await pagesOf(entries, (done) => set({ ...state, done }), () => signal.aborted);
    // Stopped while the pictures were being made: nothing went, nothing to continue.
    if (signal.aborted) { pages = []; return set({ ...state, phase: 'stopped', done: 0, of: 0 }); }
    return sendFrom(0, send, signal);
  });
}

/** From the picture it stopped at. A send that failed may still have gone: look at the chat first. */
export function continueSending(send) {
  if (isRunning(state) || !pages.length) return undefined;
  const from = state.done;
  set({ ...state, phase: 'sending', error: '' });
  return run((signal) => sendFrom(from, send, signal));
}

export const canContinue = (job) => (job?.phase === 'failed' || job?.phase === 'stopped') && pages.length > 0 && job.done < pages.length;

export function stopSending() { control?.abort(); }

/** Put away a sending that is over. */
export function clearSending() {
  if (isRunning(state)) return;
  pages = [];
  set(null);
}
