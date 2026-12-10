import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLedgerTheme } from '../useLedgerTheme';
// The counter app uses these dialogs without ever mounting the ledger page.
import '../ledger.css';

/**
 * Asks before doing something that cannot be shrugged off. With `requireText`
 * it asks for that word to be typed out first — putting a voucher back into
 * the books should take a deliberate act, not a stray click.
 *
 * `ask` is for the other kind: a code only the shop knows, which the server
 * checks. That used `window.prompt`, which cannot mask what is typed and
 * cannot be styled — the shop's code went on screen in a system dialog for
 * anyone at the counter to read. What is typed here is handed to `onConfirm`.
 */
export default function Confirm({
  title,
  body,
  confirmLabel = 'Confirm',
  danger = false,
  requireText,
  requireLabel,
  ask,
  toggle,
  choices,
  wide = false,
  onConfirm,
  onClose,
}: {
  title: string
  body?: React.ReactNode
  confirmLabel?: string
  danger?: boolean
  /** Word the operator must type out before the button works. */
  requireText?: string
  requireLabel?: string
  /** A code the server checks. What is typed reaches `onConfirm`. */
  ask?: { label: string; secret?: boolean; value?: string }
  /** A tick box; whether it is ticked reaches `onConfirm` as the second argument. */
  toggle?: { label: string }
  /** One of these, the first picked to begin with; it reaches `onConfirm` as the third argument. */
  choices?: { label: string; options: readonly string[] }
  /** Room for a picture in the body, such as the bill a number is checked against. */
  wide?: boolean
  onConfirm: (typed: string, ticked: boolean, choice: string) => void | Promise<void>
  onClose: () => void
}) {
  // Opened from the quotation and rate screens too, which are not inside the
  // ledger's styling scope, so the dialog brings the scope with it.
  const dark = useLedgerTheme();
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');
  const [secret, setSecret] = useState(ask?.value ?? '');
  const [ticked, setTicked] = useState(false);
  const [choice, setChoice] = useState(choices?.options[0] ?? '');
  const [error, setError] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const submitting = useRef(false);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLElement>('input, button')?.focus();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);

  const close = () => { if (!submitting.current) onClose(); };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
    if (event.key !== 'Tab') return;
    const controls = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('input:not(:disabled), button:not(:disabled)') ?? []);
    const first = controls[0], last = controls[controls.length - 1];
    if (!first) { event.preventDefault(); return; }
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  const matches =
    (!requireText || typed.trim().toLowerCase() === requireText.trim().toLowerCase()) &&
    (!ask || secret.trim() !== '');

  const go = async () => {
    if (!matches || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      await onConfirm(secret, ticked, choice);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      submitting.current = false;
      setBusy(false);
    }
  };

  return createPortal(
    <div className={`ledger-root portal${dark ? ' dark' : ''}`} data-enter="off">
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={dialogRef} className={`modal ${wide ? 'wide-ask' : 'narrow'}`} role="dialog" aria-modal="true" aria-label={title} aria-busy={busy} onKeyDown={onKeyDown}>
        <h2>{title}</h2>
        {body && <div className="hint">{body}</div>}

        {requireText && (
          <label>
            {requireLabel ?? 'Type the name to confirm'}
            <input
              value={typed}
              disabled={busy}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && go()}
              placeholder={requireText}
              autoFocus
              autoComplete="off"
              spellCheck="false"
            />
          </label>
        )}

        {ask && (
          <label>
            {ask.label}
            <input
              type={ask.secret ? 'password' : 'text'}
              value={secret}
              disabled={busy}
              onChange={(e) => setSecret(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && go()}
              autoFocus={!requireText}
              autoComplete="off"
              spellCheck="false"
            />
          </label>
        )}

        {toggle && (
          <label className="check">
            <input type="checkbox" checked={ticked} disabled={busy} onChange={(e) => setTicked(e.target.checked)} />
            {toggle.label}
          </label>
        )}

        {choices && (
          <div className="chips" role="group" aria-label={choices.label}>
            {choices.options.map((o) => (
              <button key={o} type="button" className={`chip${choice === o ? ' on' : ''}`} aria-pressed={choice === o} disabled={busy} onClick={() => setChoice(o)}>{o}</button>
            ))}
          </div>
        )}

        {error && <p className="error" role="alert">{error}</p>}

        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={close} disabled={busy}>Cancel</button>
          <button
            type="button"
            className={`btn${danger ? ' danger' : ''}`}
            onClick={go}
            disabled={busy || !matches}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
    </div>,
    document.body,
  );
}
