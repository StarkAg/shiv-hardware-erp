import React from 'react';
import { api } from '../../../../convex/_generated/api';
import { useLive } from '../lib/cache';
import { rupees, phoneDisplay, phoneHref } from '../lib/format';
import { AskedMark } from './Parties';
import { TableSkeleton } from './Skeleton';

/**
 * Customer dues: who to ask for money (owner, 11 Dec 2026, "make a new
 * customer dues list"). Only what the bills in the panel add up to: an
 * opening balance is old paper-ledger history, left for later, so it is taken
 * off. Biggest first; each row has the phone to tap and the Ask mark.
 */
const day = (ms) => (ms ? new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' }) : '—');

export default function Dues({ onOpen }) {
  const data = useLive(api.reports.receivables, {}, 'receivables');
  const [show, setShow] = React.useState('all');
  const [q, setQ] = React.useState('');

  if (data === undefined) return <TableSkeleton cols={5} rows={8} wide={1} />;

  const owing = (data?.rows ?? [])
    .map((r) => {
      const opening = (r.opening ?? 0) * (r.openingSide === 'Cr' ? -1 : 1);
      return { ...r, due: Math.round(((r.signedClosing ?? 0) - opening) * 100) / 100 };
    })
    .filter((r) => r.due > 0.5)
    .sort((a, b) => b.due - a.due);

  const needle = q.trim().toLowerCase();
  const rows = owing.filter((r) => {
    if (show === 'ask' && r.ledger.askedAt) return false;
    if (show === 'asked' && !r.ledger.askedAt) return false;
    if (!needle) return true;
    const l = r.ledger;
    return [l.name, l.place, l.phone].some((f) => String(f ?? '').toLowerCase().includes(needle));
  });
  const total = owing.reduce((s, r) => s + r.due, 0);
  const asked = owing.filter((r) => r.ledger.askedAt);
  const askedTotal = asked.reduce((s, r) => s + r.due, 0);

  return (
    <>
      <div className="summary">
        <div className="card total">
          <div className="card-name">Customers owe</div>
          <div className="card-amt">{rupees(total)}</div>
          <div className="card-meta">{owing.length} customers, bills in the panel only</div>
        </div>
        <div className="card">
          <div className="card-name">Asked</div>
          <div className="card-amt">{rupees(askedTotal)}</div>
          <div className="card-meta">{asked.length} customers</div>
        </div>
        <div className="card">
          <div className="card-name">Still to ask</div>
          <div className="card-amt">{rupees(total - askedTotal)}</div>
          <div className="card-meta">{owing.length - asked.length} customers</div>
        </div>
      </div>

      <div className="toolbar">
        <div className="count">{rows.length} of {owing.length}</div>
        <input
          className="partysearch"
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, place or phone"
          aria-label="Search dues"
        />
        <div className="tagfilter">
          {[['all', 'All'], ['ask', 'Still to ask'], ['asked', 'Asked']].map(([id, label]) => (
            <button key={id} className={`btn ghost${show === id ? ' on' : ''}`} onClick={() => setShow(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="empty">{owing.length ? 'Nobody matches that.' : 'No customer owes anything.'}</div>
      ) : (
        <div className="table-wrap">
          <div className="scroller">
            <table className="ledger">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Phone</th>
                  <th>Last entry</th>
                  <th className="num">Owes</th>
                  <th>Asked</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.ledger._id} className="clickable" onClick={() => onOpen(r.ledger._id)}>
                    <td className="particulars" data-label="Customer">
                      <div className="party">{r.ledger.name}</div>
                      {r.ledger.place && <div className="ref">{r.ledger.place}</div>}
                    </td>
                    <td data-label="Phone">
                      {r.ledger.phone ? (
                        <a className="ref phone" href={phoneHref(r.ledger.phone)} onClick={(e) => e.stopPropagation()}>
                          {phoneDisplay(r.ledger.phone)}
                        </a>
                      ) : '—'}
                    </td>
                    <td data-label="Last entry">{day(r.lastDate)}</td>
                    <td className="num bal" data-label="Owes">{rupees(r.due)}</td>
                    <td data-label="Asked" className="duesask"><AskedMark ledger={r.ledger} /></td>
                  </tr>
                ))}
                <tr className="opening">
                  <td data-label="">Total</td>
                  <td /><td />
                  <td className="num bal" data-label="Owes">{rupees(rows.reduce((s, r) => s + r.due, 0))}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
