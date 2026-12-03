import React, { useState } from 'react';
import { sendWhatsAppDocument } from '../../../lib/printServer';
import { phoneDisplay } from '../lib/format';
import {
  GAP_MS, billsToSend, canContinue, clearSending, continueSending, isRunning, mobileOf, startSending, stopSending,
} from '../lib/sendBills';

const about = (seconds) => (seconds < 60 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} min`);

/**
 * "Send bills": asks for a WhatsApp number and sends it the photos of this
 * account's bills as JPGs, oldest first, ten seconds apart. Open while one is going, it shows
 * how far it has got instead.
 */
export default function SendBillsDialog({ ledgerId, data, job, onClose }) {
  const account = data?.account;
  const [number, setNumber] = useState('');
  const [receipts, setReceipts] = useState(false);
  const [error, setError] = useState('');
  const entries = billsToSend(data, { receipts });
  const pictures = entries.reduce((n, e) => n + e.shots.length, 0);
  const own = mobileOf(account?.phone);

  const submit = (e) => {
    e.preventDefault();
    const to = mobileOf(number);
    if (!to) return setError('Enter a 10-digit mobile number');
    return void startSending({ ledgerId, party: account?.name ?? '', to, entries, send: sendWhatsAppDocument });
  };

  // Only what is going on, or how it ended. Closing a finished one clears it.
  if (job) {
    const running = isRunning(job);
    const close = () => { if (!running) clearSending(); onClose(); };
    return (
      <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && close()}>
        <div className="modal narrow sendto" role="dialog" aria-label="Sending bills">
          <h2>
            {job.phase === 'preparing' ? 'Getting the bills ready'
              : job.phase === 'sending' ? 'Sending bills'
              : job.phase === 'sent' ? 'Bills sent'
              : job.phase === 'stopped' ? 'Stopped' : 'Not all sent'}
          </h2>
          <p className="note" aria-live="polite">
            {job.party} to {phoneDisplay(job.to)}.{' '}
            {job.phase === 'preparing' ? `${job.done} of ${job.of} bills ready.`
              : job.phase === 'sent' ? `All ${job.of} pictures sent.`
              : job.phase === 'sending' ? `${job.done} of ${job.of} pictures sent, ${GAP_MS / 1000} seconds apart.`
              : `${job.phase === 'failed' && !canContinue(job) ? 0 : job.done} pictures sent.`}
          </p>
          {running && <progress className="sendbills-bar" value={job.done} max={job.of || 1} />}
          {running && <p className="note">Keep the panel open. You can use its other screens.</p>}
          {job.phase === 'failed' && (
            <p className="error" role="alert">
              {canContinue(job) ? `${job.label} not sent: ` : ''}{String(job.error).replace(/[.\s]*$/, '')}.
              {canContinue(job) ? ' Look at the chat before continuing: it may still have gone.' : ''}
            </p>
          )}
          <div className="sendto-choices">
            {running && <button type="button" className="btn danger" onClick={stopSending}>Stop</button>}
            {canContinue(job) && (
              <button type="button" className="btn" onClick={() => void continueSending(sendWhatsAppDocument)}>
                Continue from picture {job.done + 1}
              </button>
            )}
            <button type="button" className="btn ghost" onClick={close}>{running ? 'Hide' : 'Close'}</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal narrow sendto" onSubmit={submit} aria-label="Send the bills to">
        <h2>Send bills</h2>
        <p className="note">
          {entries.length
            ? `${entries.length} ${entries.length === 1 ? 'bill' : 'bills'} of ${account?.name}, ${pictures} ${pictures === 1 ? 'photo' : 'photos'} as JPG, oldest first, ${GAP_MS / 1000} seconds apart. About ${about(Math.max(5, pictures * (GAP_MS / 1000 + 3) - GAP_MS / 1000))}.`
            : `${account?.name} has no bill photos to send.`}
        </p>
        <label>
          WhatsApp number
          <input
            type="text"
            inputMode="tel"
            autoComplete="off"
            value={number}
            onChange={(e) => { setNumber(e.target.value); setError(''); }}
            placeholder="10-digit mobile"
            autoFocus
          />
        </label>
        {own && mobileOf(number) !== own && (
          <button type="button" className="btn ghost small" onClick={() => { setNumber(phoneDisplay(own)); setError(''); }}>
            Use {phoneDisplay(own)}
          </button>
        )}
        <label className="check">
          <input type="checkbox" checked={receipts} onChange={(e) => setReceipts(e.target.checked)} />
          Receipts too
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={!entries.length}>Send</button>
        </div>
      </form>
    </div>
  );
}
