import React from 'react';
import { useMutation } from 'convex/react';
import { api } from '../../../../convex/_generated/api';
import { useLive } from '../lib/cache';
import { rupees, phoneDisplay, phoneHref } from '../lib/format';
import { TAGS } from '../lib/tags';
import TagDots from './TagDots';
import FitName from './FitName';

/** Squared up: nothing owed either way, and no bill waiting for a price. */
const isSettled = (r) =>
  Math.abs(r.signedClosing ?? r.closing ?? 0) < 0.005 && !(r.pendingCount > 0);

/**
 * An account that is not finished with: money still on it either way, or a
 * bill filed without a price — an amount nobody knows yet is no more settled
 * than an amount nobody has paid.
 */
const Unsettled = () => (
  <AlertTriangle className="alertmark" size={15} aria-label="Not settled" role="img" />
);
import { CardsSkeleton, TableSkeleton } from './Skeleton';
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, Check } from 'lucide-react'
import { nextSort, plusOf, signedFigure, sortParties } from '../lib/sortParties';

/**
 * Which column each list is sorted by, kept while an account is open so Back
 * returns to the list as it was left. Keyed by the list's name.
 */
const sortHeld = new Map();

/** A column heading that sorts the list, with an icon saying how it is sorted now. */
function SortTh({ label, col, sort, onSort, num = false }) {
  const on = sort?.key === col;
  const Icon = !on ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th className={num ? 'num' : undefined} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={`sorth${on ? ' on' : ''}`} onClick={() => onSort(col)} title={`Sort by ${label.toLowerCase()}`}>
        {label}
        <Icon size={13} aria-hidden="true" />
      </button>
    </th>
  );
}

const shortDay = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/**
 * Asked for payment: a customer who owes is marked when the shop has asked
 * them, with the day (owner, 11 Dec 2026). Tap Ask to mark; tap the green
 * mark to take it off. The row underneath does not open.
 */
export function AskedMark({ ledger }) {
  const setAsked = useMutation(api.masters.setAsked);
  const [busy, setBusy] = React.useState(false);
  const asked = ledger.askedAt;
  const flip = async (e) => {
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try { await setAsked({ id: ledger._id, asked: !asked }); } finally { setBusy(false); }
  };
  return asked ? (
    <button className="chip-asked" onClick={flip} disabled={busy} title="Asked for payment. Tap to take the mark off.">
      <Check size={12} aria-hidden="true" /> Asked {shortDay(asked)}
    </button>
  ) : (
    <button className="btn-ask" onClick={flip} disabled={busy} title="Mark as asked for payment today">
      Ask
    </button>
  );
}

/**
 * One side of the party ledgers. Suppliers and customers are the same report
 * read in opposite directions, so they are the same screen: only which side of
 * the account counts as movement in, and what the total is called, differ.
 */
export default function Parties({ fnRef, cacheKey, ...rest }) {
  const data = useLive(fnRef, {}, cacheKey);
  return <PartiesView data={data} {...rest} />;
}

/**
 * The party list itself, handed its rows. All Parties builds its rows from
 * both reports and shows them here, so the two sides and the combined list are
 * one screen with one set of habits — search, colours, print.
 */
export function PartiesView({
  data,
  totalLabel,
  nameLabel,
  movement,
  onOpen,
  onPrint,
  // Owing a supplier is the normal state of a trade account, not something to
  // flag — so the mark is only worth showing where a balance means someone
  // has not paid the shop. A function decides row by row, for a mixed list.
  showUnsettled = true,
  // Summary cards to show instead of the total and movement cards.
  cards,
  // Customers only: an Ask / Asked mark on every account that owes the shop.
  askable = false,
  // The column the list already comes sorted by, marked on its heading until
  // another sort is picked.
  ownSort = null,
  // The side that counts up, shown without a sign: a customer's Dr, a
  // supplier's Cr. The other side is shown with a minus, in place of Dr / Cr.
  plusSide = 'Dr',
}) {
  // Which colours the list is narrowed to. Nothing picked shows everyone.
  const [onlyTags, setOnlyTags] = React.useState([]);
  // Thirty-seven accounts is already too many to run an eye down, and the shop
  // knows the name it is looking for. Matches the place and the phone too: a
  // customer is as often remembered as "the one from Chainpur".
  const [q, setQ] = React.useState('');
  const [sort, setSortState] = React.useState(() => sortHeld.get(nameLabel) ?? null);
  const onSort = (col) => {
    const next = nextSort(sort, col, ownSort);
    sortHeld.set(nameLabel, next);
    setSortState(next);
  };

  // Only ever true on a device that has not held these figures before.
  if (data === undefined) {
    return (
      <>
        <CardsSkeleton count={3} />
        <TableSkeleton cols={5} rows={6} wide={1} />
      </>
    );
  }

  const all = data?.rows ?? [];
  const needle = q.trim().toLowerCase();
  const rows = sortParties(all.filter((r) => {
    if (onlyTags.length && !(r.ledger.tags ?? []).some((t) => onlyTags.includes(t))) return false;
    if (!needle) return true;
    const l = r.ledger;
    return [l.name, l.place, l.phone, l.gstin, r.kind]
      .some((field) => String(field ?? '').toLowerCase().includes(needle));
  }), sort, plusSide);
  const marked = sort ?? ownSort;
  // Only offer colours that are actually in use, so the row is never a
  // palette of seven where six find nothing.
  const inUse = TAGS.filter((t) => all.some((r) => (r.ledger.tags ?? []).includes(t.id)));
  const totals = data?.totals ?? {
    debits: 0, credits: 0, closing: 0, closingSide: 'Cr', pendingCount: 0,
  };

  return (
    <>
      <div className="summary">
        {cards ? (
          cards.map((card, i) => (
            <div className={`card${i === 0 ? ' total' : ''}`} key={card.name}>
              <div className="card-name">{card.name}</div>
              <div className="card-amt">{card.amount}</div>
              <div className="card-meta">{card.meta}</div>
            </div>
          ))
        ) : (
          <>
            <div className="card total">
              <div className="card-name">{totalLabel}</div>
              <div className="card-amt">{rupees(totals.closing)}</div>
              <div className="card-meta">{rows.length} ledgers</div>
            </div>
            {movement.map((col) => (
              <div className="card" key={col.label}>
                <div className="card-name">{col.label}</div>
                <div className="card-amt">{rupees(totals[col.key])}</div>
                <div className="card-meta">to date</div>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="toolbar">
        <div className="count">
          {rows.length} {nameLabel.toLowerCase()}
          {(onlyTags.length > 0 || needle) && ` of ${all.length}`}
        </div>

        <input
          className="partysearch"
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Search ${nameLabel.toLowerCase()}, place or phone`}
          aria-label={`Search ${nameLabel.toLowerCase()}`}
          // Esc clears rather than closing the screen behind it.
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || !q) return;
            e.preventDefault();
            e.stopPropagation();
            setQ('');
          }}
        />
        {inUse.length > 0 && (
          <div className="tagfilter">
            {inUse.map((t) => (
              <button
                key={t.id}
                className={`tagswatch small t-${t.id}${onlyTags.includes(t.id) ? ' on' : ''}`}
                title={`Only ${t.name}`}
                onClick={() =>
                  setOnlyTags((held) =>
                    held.includes(t.id) ? held.filter((x) => x !== t.id) : [...held, t.id]
                  )
                }
              />
            ))}
            {onlyTags.length > 0 && (
              <button className="link" onClick={() => setOnlyTags([])}>all</button>
            )}
          </div>
        )}
        <button className="btn ghost" onClick={onPrint}>Print</button>
      </div>

      {rows.length === 0 ? (
        <div className="empty">
          {needle || onlyTags.length
            ? `No ${nameLabel.toLowerCase()} match that.`
            : `No ${nameLabel.toLowerCase()} yet.`}
        </div>
      ) : (
        <div className="table-wrap">
          <div className="scroller">
            <table className="ledger">
              <thead>
                <tr>
                  <SortTh label={nameLabel} col="name" sort={marked} onSort={onSort} />
                  <SortTh label="Opening" col="opening" sort={marked} onSort={onSort} num />
                  {movement.map((col) => (
                    <SortTh key={col.label} label={col.label} col={col.key} sort={marked} onSort={onSort} num />
                  ))}
                  <SortTh label="Closing" col="closing" sort={marked} onSort={onSort} num />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.ledger._id}
                    className={`clickable${isSettled(r) ? ' settled' : ''}`}
                    onClick={() => onOpen(r.ledger._id)}
                  >
                    <td className="particulars" data-label={nameLabel}>
                      {/* Name over place, with the chip sitting against the
                          middle of both rather than hanging off the last line. */}
                      <div className="partycell">
                        <div>
                          <div className="party party-fit">
                            <FitName>{r.ledger.name}</FitName>
                            <TagDots tags={r.ledger.tags} />
                          </div>
                          {/* Most parties have a place; the rest at least have
                              a number, which beats a dash. Tapping it calls
                              rather than opening the ledger underneath. */}
                          {r.ledger.place ? (
                            <div className="ref">{r.kind && `${r.kind} · `}{r.ledger.place}</div>
                          ) : r.ledger.phone ? (
                            <div className="ref">
                              {r.kind && `${r.kind} · `}
                              <a
                                className="ref phone"
                                href={phoneHref(r.ledger.phone)}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {phoneDisplay(r.ledger.phone)}
                              </a>
                            </div>
                          ) : (
                            <div className="ref">{r.kind ?? '—'}</div>
                          )}
                        </div>
                        {r.pendingCount > 0 && (
                          <span className="chip-unpriced">{r.pendingCount} unpriced</span>
                        )}
                        {askable && (r.ledger.askedAt || (r.signedClosing ?? 0) > 0.5) && (
                          <AskedMark ledger={r.ledger} />
                        )}
                      </div>
                    </td>
                    <td className="num" data-label="Opening">
                      {rupees(signedFigure(r.opening, r.openingSide, plusOf(r, plusSide)))}
                    </td>
                    {movement.map((col) => (
                      <td className="num" data-label={col.label} key={col.label}>
                        {rupees(r[col.key])}
                      </td>
                    ))}
                    <td className="num bal" data-label="Closing">
                      {(typeof showUnsettled === 'function' ? showUnsettled(r) : showUnsettled) &&
                        (r.closing > 0.005 || r.pendingCount > 0) && (
                        <Unsettled />
                      )}
                      {rupees(signedFigure(r.closing, r.closingSide, plusOf(r, plusSide)))}
                    </td>
                  </tr>
                ))}
                <tr className="opening">
                  <td data-label="">Total</td>
                  <td className="num" data-label="Opening" />
                  {movement.map((col) => (
                    <td className="num" data-label={col.label} key={col.label}>
                      {rupees(totals[col.key])}
                    </td>
                  ))}
                  <td className="num bal" data-label="Closing">
                    {rupees(signedFigure(totals.closing, totals.closingSide, plusSide))}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

    </>
  );
}
