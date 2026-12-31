import { isDeepStrictEqual } from 'node:util';
import { CARD_RE, PHASE_RE, normalizeTimestamp } from './timing.mjs';

const ms = n => Number.isSafeInteger(n) && n >= 0;
const absent = reason => ({ candidate: null, reason });

function validRun(run, report) {
  if (typeof run?.start !== 'string' || typeof run.end !== 'string') return false;
  const start = normalizeTimestamp(run.start);
  const end = normalizeTimestamp(run.end);
  // Wall timestamps describe the sample, not its monotonic elapsed time.
  return run.exitCode === 0 && run.signal === null && run.error === null &&
    ms(run.elapsedMs) && start.ok && end.ok && start.ms <= end.ms &&
    isDeepStrictEqual(run.result, report);
}

// 只取自有数据属性。快照中的两个值要同时用于前后核对与下游清单。
function readSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return null;
  const head = Object.getOwnPropertyDescriptor(snapshot, 'head')?.value;
  const ledgerSha256 = Object.getOwnPropertyDescriptor(snapshot, 'ledgerSha256')?.value;
  if (typeof head !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head) ||
      typeof ledgerSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(ledgerSha256)) return null;
  return { head, ledgerSha256 };
}

export function recommend({ card, before, after, report, baseline }) {
  const source = readSnapshot(before);
  if (!source || !isDeepStrictEqual(source, readSnapshot(after)) || !isDeepStrictEqual(before, after)) {
    return absent('SOURCE_MISSING_OR_CHANGED');
  }
  if (typeof card !== 'string' || !CARD_RE.test(card) || report?.ok !== true || report.card !== card ||
      !Array.isArray(report.phases) || !report.phases.length) return absent('NO_REPORT');
  for (const item of report.phases) {
    if (typeof item?.phase !== 'string' || !PHASE_RE.test(item.phase)) return absent('NO_REPORT');
  }
  const runs = baseline?.runs;
  if (baseline?.ok !== true || baseline.card !== card || baseline.attempts !== 2 ||
      !Array.isArray(runs) || runs.length !== 2 || !runs.every(r => validRun(r, report))) {
    return absent('INCONSISTENT_RUNS');
  }
  // The fixed baseline runs sequentially on one monotonic clock.
  const elapsedMs = runs.map(r => r.elapsedMs);
  const total = elapsedMs[0] + elapsedMs[1];
  const summary = baseline.summary;
  if (!ms(summary?.wallMs) || summary.wallMs < total || summary.toolGateMs !== total ||
      summary.toolBasis !== (total === 0 ? 'zero' : 'measured')) return absent('INVALID_TIMING');

  return { candidate: {
    source: { ...source, card, commands: [
      'node tools/timing.mjs report --card ' + card + ' --json',
      'node tools/timing-baseline.mjs --card ' + card + ' --repeat 2',
    ], samples: runs.map(({ start, end }) => ({ start, end })) },
    facts: { attempts: runs.length, matches: runs.length, elapsedMs, wallMs: summary.wallMs, toolGateMs: total },
    impact: { repeatMs: elapsedMs[1], savingsMs: null,
      limit: '仅测得本次重复查询耗时。样本不足，缺少独立对照，不能判断是否提速或该次读取是否可省。' },
    next: '在下次同类任务中核对再次查询前账本是否变化，以及第二次结果是否影响下一步。',
    verify: '固定 HEAD 和账本，复跑来源中的两条命令。对照退出码和原报告，分别记录两次耗时。来源变化时另取样本。',
  } };
}
