/**
 * The party lists sorted by a column heading (owner, 11 Dec 2026: "Customers
 * Opening Sold Received Closing give sort icons").
 *
 * A first tap sorts names A to Z and figures biggest first; a tap on the
 * column already sorted turns it round.
 *
 * Opening and Closing sort by the figure as it is printed, Dr or Cr alike, so
 * smallest first starts at 0.00 (owner, 11 Dec 2026: "why not showing 0", when
 * Closing up put the biggest Cr first because a credit counted below zero).
 */

export function sortValue(row, key) {
  if (key === 'name') return String(row.ledger?.name ?? '').toLowerCase();
  if (key === 'opening') return Math.abs(Number(row.opening) || 0);
  if (key === 'closing') return Math.abs(Number(row.closing) || 0);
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
