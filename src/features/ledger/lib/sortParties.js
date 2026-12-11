/**
 * The party lists sorted by a column heading (owner, 11 Dec 2026: "Customers
 * Opening Sold Received Closing give sort icons").
 *
 * A first tap sorts names A to Z and figures biggest first; a tap on the
 * column already sorted turns it round.
 *
 * Opening and Closing are shown and sorted as one signed figure, a minus in
 * place of Dr and Cr (owner, 11 Dec 2026: "use - now not cr/dr"): what the
 * party normally owes counts up (a customer's Dr, a supplier's Cr), the other
 * way is shown with a minus. A row of All Parties says which it is by `kind`.
 */

/** The side that counts up for this row: a supplier's Cr, anyone else's `plus`. */
export const plusOf = (row, plus = 'Dr') => (row?.kind === 'Supplier' ? 'Cr' : row?.kind === 'Customer' ? 'Dr' : plus);

/** An amount on `side` as one signed figure, plus on the `plus` side. Never -0. */
export function signedFigure(amount, side, plus = 'Dr') {
  const n = Number(amount) || 0;
  if (Math.abs(n) < 0.005) return 0;
  return side === plus ? n : -n;
}

export function sortValue(row, key, plus = 'Dr') {
  if (key === 'name') return String(row.ledger?.name ?? '').toLowerCase();
  if (key === 'opening') return signedFigure(row.opening, row.openingSide, plusOf(row, plus));
  if (key === 'closing') return signedFigure(row.closing, row.closingSide, plusOf(row, plus));
  return Number(row[key]) || 0;
}

/**
 * The next sort after tapping `key`. `shown` is the list's own order, when it
 * is already sorted by a column (Customers come biggest Closing first): it is
 * marked on that heading, so a first tap there turns it round rather than
 * sorting it the way it already is, which looked like nothing happening.
 */
export function nextSort(sort, key, shown = null) {
  const now = sort ?? shown;
  if (now && now.key === key) return { key, dir: now.dir === 'asc' ? 'desc' : 'asc' };
  return { key, dir: key === 'name' ? 'asc' : 'desc' };
}

export function sortParties(rows, sort, plus = 'Dr') {
  if (!sort) return rows;
  const way = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key, plus);
    const y = sortValue(b, sort.key, plus);
    const by = typeof x === 'string' ? x.localeCompare(y) : x - y;
    return way * by || String(a.ledger?.name ?? '').localeCompare(String(b.ledger?.name ?? ''));
  });
}
