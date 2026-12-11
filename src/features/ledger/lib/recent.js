/**
 * The lines of an account worth looking at.
 *
 * Bills are cleared bill by bill, so everything up to the last time the running
 * balance came to 0 is settled and goes hidden (owner, 11 Dec 2026: "its like
 * bill by bill we clear so send the entries to hidden until the running reaches
 * 0"). What is left is the open chain since then. A long open chain still shows
 * only its latest `keep` lines, so the newest are not a long scroll down; hiding
 * a few of those is no help, so that fold needs at least `slack` to go.
 *
 * Anything still waiting (a bill to price, a delivery with no bill, a bill on
 * its way to the books) stays in view however old it is.
 */
const stillWaiting = (item) =>
  item.kind === 'pending' || item.kind === 'posting' || (item.kind === 'received' && item.g.open);

const atZero = (item) => item.kind === 'entry' && Math.abs(Number(item.r?.balance) || 0) < 0.005;

export function recentLines(stream, keep = 30, slack = 10) {
  let settledCut = 0;
  for (let i = stream.length - 1; i >= 0; i--) if (atZero(stream[i])) { settledCut = i + 1; break; }
  const recentCut = stream.length - keep;
  const cut = recentCut - settledCut >= slack ? recentCut : settledCut;
  const older = stream.slice(0, cut).filter((item) => !stillWaiting(item));
  if (!older.length) return { shown: stream, older: [], before: null, settled: false };
  const hidden = new Set(older);
  const entries = older.filter((item) => item.kind === 'entry');
  return {
    shown: stream.filter((item) => !hidden.has(item)),
    older,
    before: entries.at(-1)?.r ?? null,
    // Everything hidden is settled: the hidden part ends where the balance was 0.
    settled: cut === settledCut,
  };
}
