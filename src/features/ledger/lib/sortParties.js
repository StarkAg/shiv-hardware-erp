/**
 * The party lists sorted by a column heading (owner, 11 Dec 2026: "Customers
 * Opening Sold Received Closing give sort icons").
 *
 * A first tap sorts names A to Z and figures biggest first; a tap on the
 * column already sorted turns it round. Opening and Closing sort by their signed figure, Dr above 0, so the
 * customers who owe most come first and an advance (Cr) sits at the bottom.
 */
const signed = (amount, side) => (side === 'Dr' ? 1 : -1) * (Number(amount) || 0);

export function sortValue(row, key) {
  if (key === 'name') return String(row.ledger?.name ?? '').toLowerCase();
  if (key === 'opening') return signed(row.opening, row.openingSide);
  if (key === 'closing') return row.signedClosing ?? signed(row.closing, row.closingSide);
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

export function sortParties(rows, sort) {
  if (!sort) return rows;
  const way = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    const by = typeof x === 'string' ? x.localeCompare(y) : x - y;
    return way * by || String(a.ledger?.name ?? '').localeCompare(String(b.ledger?.name ?? ''));
  });
}
