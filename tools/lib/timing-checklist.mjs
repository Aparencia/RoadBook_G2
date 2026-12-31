// R-039 checks the consistency of R-037 summaries, not the original measurements.
import { CARD_RE, normalizeTimestamp } from './timing.mjs';

const ms = n => Number.isSafeInteger(n) && n >= 0;
const pair = values => Array.isArray(values) && values.length === 2;
const text = value => typeof value === 'string' && value.trim().length > 0;

function readSource(source) {
  const { card, head, ledgerSha256, commands } = source ?? {};
  if (typeof card !== 'string' || !CARD_RE.test(card) ||
      typeof head !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head) ||
      typeof ledgerSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(ledgerSha256) ||
      !pair(commands) || commands[0] !== 'node tools/timing.mjs report --card ' + card + ' --json' ||
      commands[1] !== 'node tools/timing-baseline.mjs --card ' + card + ' --repeat 2') return null;
  return { card, head, ledgerSha256, commands };
}

function validSample(sample) {
  if (!text(sample?.start) || !text(sample.end)) return false;
  const start = normalizeTimestamp(sample.start);
  const end = normalizeTimestamp(sample.end);
  return start.ok && end.ok && start.iso === sample.start && end.iso === sample.end && start.ms <= end.ms;
}

function readEvidence({ source, facts, impact }) {
  const { attempts, matches, elapsedMs, wallMs, toolGateMs } = facts ?? {};
  // UTC timestamps identify the runs. Durations come from a separate monotonic clock.
  if (!pair(source.samples) || !source.samples.every(validSample) ||
      attempts !== 2 || matches !== 2 || !pair(elapsedMs) || !elapsedMs.every(ms) ||
      !ms(wallMs) || toolGateMs !== elapsedMs[0] + elapsedMs[1] || wallMs < toolGateMs ||
      impact?.repeatMs !== elapsedMs[1] || impact.savingsMs !== null) return null;
  return {
    samples: source.samples.map(({ start, end }) => ({ start, end })),
    facts: { attempts, matches, elapsedMs, wallMs, toolGateMs },
  };
}

export function checklist(rows) {
  const groups = new Map();
  const rejected = [];
  for (const [index, row] of rows.entries()) {
    if (row === undefined) continue; // blank line
    const line = index + 1;
    const c = row?.candidate;
    if (c === null) {
      const reason = typeof row.reason === 'string' && /^[A-Z][A-Z_]{0,63}$/.test(row.reason)
        ? row.reason : 'NO_CANDIDATE';
      rejected.push({ line, reason });
      continue;
    }
    const source = readSource(c?.source);
    if (!source) {
      rejected.push({ line, reason: 'INVALID_SOURCE' });
      continue;
    }
    const evidence = readEvidence(c);
    if (!evidence || !text(c.next) || !text(c.verify) || !text(c.impact.limit)) {
      rejected.push({ line, reason: 'INVALID_EVIDENCE' });
      continue;
    }
    // The projections above fix field order and exclude untrusted annotations.
    const key = JSON.stringify(source);
    if (!groups.has(key)) groups.set(key, { source, observations: new Map() });
    groups.get(key).observations.set(JSON.stringify(evidence), evidence);
  }

  const items = Array.from(groups.values(), ({ source, observations }) => ({
    source, evidence: [...observations.values()], savingsMs: null,
    next: '核对再次查询前账本是否变化，以及第二次结果是否影响下一步。收益未知。',
    verify: '固定 HEAD 与账本摘要，依次复跑两条命令。核对退出码均为 0、两次结果与原报告一致，分别记录耗时。来源变化时另取样本。',
  }));
  return items.length ? { items, rejected } : { items, rejected, reason: 'NO_VALID_CANDIDATE' };
}
