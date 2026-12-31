import { buildReport } from './timing.mjs';

// Integer millisecond offsets from the same monotonic origin. These synthetic
// dates exist only to feed buildReport, never as absolute ledger timestamps.
export function summarize(windows, runs) {
  const card = 'R-028';
  const base = { card, phase: 'probe' };
  const iso = ms => new Date(ms).toISOString();
  const records = windows.flatMap(([a, b], i) => [
    { ...base, type: 'phase_start', id: 's' + i, at: iso(a) },
    { ...base, type: 'phase_end', id: 'e' + i, closes: 's' + i, at: iso(b) },
  ]);
  for (const [i, [start, end]] of runs.entries()) {
    records.push({ ...base, type: 'interval', id: 't' + i, kind: 'tool_gate',
      start: iso(start), end: iso(end) });
  }
  const [summary] = buildReport(records, card).phases;
  if (!summary) return null;
  const inWindowZero = runs.some(([a, b]) =>
    a === b && windows.some(([lo, hi]) => lo <= a && a <= hi));
  let toolBasis = 'measured';
  if (summary.toolGateMs === null) toolBasis = 'unknown';
  else if (summary.toolGateMs === 0) toolBasis = inWindowZero ? 'zero' : 'outside';
  return { ...summary, toolBasis };
}
