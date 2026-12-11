/**
 * The owner's due slip (11 Dec 2026, a Peacock pad page for SP Enterprises):
 * the bills still open, one a line as "24111 : 31-10-26", and their total
 * underlined. Bills are cleared bill by bill, so the open bills are the entries
 * since the running balance last came to 0 (as the ledger's hidden settled
 * lines, lib/recent.js). Money taken in that stretch is a line of its own,
 * with a minus. With no 0 in the account, the opening balance is the first line.
 *
 * `rows` are the ledger's posted rows, oldest first: { date, side, amount,
 * balance } with balance signed, Dr above 0. Returns null when nothing is owed
 * either way.
 */
const signed = (r) => (r.side === 'Dr' ? 1 : -1) * (Number(r.amount) || 0);
const zero = (n) => Math.abs(n) < 0.005;

export const slipDate = (ms) => {
  const d = new Date(ms);
  const two = (n) => String(n).padStart(2, '0');
  return `${two(d.getDate())}-${two(d.getMonth() + 1)}-${two(d.getFullYear() % 100)}`;
};

export function dueSlip(rows = []) {
  if (!rows.length) return null;
  const total = Number(rows.at(-1).balance) || 0;
  if (zero(total)) return null;
  let start = 0;
  for (let i = rows.length - 1; i >= 0; i--) if (zero(Number(rows[i].balance) || 0)) { start = i + 1; break; }
  // Shown the way the slip reads: what is owed counts up, whichever side that is.
  const way = total > 0 ? 1 : -1;
  const lines = [];
  if (start === 0) {
    const opening = (Number(rows[0].balance) || 0) - signed(rows[0]);
    if (!zero(opening)) lines.push({ amount: way * opening, date: null, opening: true });
  }
  for (const r of rows.slice(start)) lines.push({ amount: way * signed(r), date: r.date, refNo: r.refNo ?? '' });
  return { lines, total: Math.abs(total), side: total > 0 ? 'Dr' : 'Cr' };
}

/** The slip as text, for WhatsApp: the party, a line a bill, the total. */
export function dueSlipText(name, slip) {
  const n = (x) => Math.round(Math.abs(x) * 100) / 100;
  const fig = (x) => n(x).toLocaleString('en-IN');
  return [
    name,
    ...slip.lines.map((l) => `${l.amount < 0 ? '- ' : ''}${fig(l.amount)} : ${l.opening ? 'old balance' : slipDate(l.date)}`),
    `Total ${fig(slip.total)}`,
  ].join('\n');
}
