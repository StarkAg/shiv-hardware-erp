/**
 * The party lists sorted by a column heading (owner, 11 Dec 2026: "Customers
 * Opening Sold Received Closing give sort icons").
 *
 * A first tap sorts names A to Z and figures biggest first, a second tap turns
 * it round, a third goes back to the list's own order (what still needs doing
 * first). Opening and Closing sort by their signed figure, Dr above 0, so the
 * customers who owe most come first and an advance (Cr) sits at the bottom.
 */
const signed = (amount, side) => (side === 'Dr' ? 1 : -1) * (Number(amount) || 0);

export function sortValue(row, key) {
  if (key === 'name') return String(row.ledger?.name ?? '').toLowerCase();
  if (key === 'opening') return signed(row.opening, row.openingSide);
  if (key === 'closing') return row.signedClosing ?? signed(row.closing, row.closingSide);
  return Number(row[key]) || 0;
}

/** The next sort after tapping `key`: { key, dir } or null for the list's own order. */
export function nextSort(sort, key) {
  const first = key === 'name' ? 'asc' : 'desc';
  if (!sort || sort.key !== key) return { key, dir: first };
  if (sort.dir === first) return { key, dir: first === 'asc' ? 'desc' : 'asc' };
  return null;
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
