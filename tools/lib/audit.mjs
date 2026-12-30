// 私有批次记录可校验一致性，不能证明来源。手工 gate 原文也兼容旧的四行格式。
import { digest } from './batch.mjs';

export function batchReceipt(scope, checks, receipts) {
  const counts = scope === 'docs' ? 'documents=' + checks.documents + ';tests=none'
    : 'tests=' + checks.passed + '/' + checks.total;
  return 'batch=' + scope + ';' + counts + ';receipts=' + receipts.okCount + '/' + receipts.total;
}

export function gateText(name, short, checks, receipts, cards) {
  return [
    'gate · ' + name + ' @ ' + short,
    '[绿] tests ' + checks.passed + '/' + checks.total,
    '[绿] receipts ' + receipts.okCount + '/' + receipts.total,
    '[绿] cards ' + cards.matched + '/' + cards.total,
    'gate = 0', '',
  ].join('\n');
}

const positive = n => Number.isSafeInteger(n) && n > 0;
function validBatch(record, scope, gate) {
  const { checksum, ...data } = record;
  const { checks: c, receipts: r, cards } = data;
  if (checksum !== digest(data) || data.scope !== scope || data.receipt !== gate ||
      c?.ok !== true || r?.ok !== true || !positive(r.total) || r.total !== r.okCount ||
      r.red !== 0 || r.warn !== 0) return false;
  if (scope === 'docs') return positive(c.documents) && batchReceipt(scope, c, r) === gate;
  if (c.exit !== 0 || c.failed !== 0 || !positive(c.passed) || !positive(c.total) || c.passed > c.total) return false;
  if (batchReceipt(scope, c, r) !== gate) return false;
  if (scope !== 'full') return ['doctor', 'diagram'].includes(scope);
  return typeof data.name === 'string' && typeof data.short === 'string' &&
    cards?.ok === true && Number.isSafeInteger(cards.total) && cards.total >= 0 &&
    cards.matched === cards.total && cards.missing?.length === 0 &&
    (cards.invalid === undefined || (Array.isArray(cards.invalid) && cards.invalid.length === 0)) &&
    data.output === gateText(data.name, data.short, c, r, cards);
}

// null 表示格式不支持，空数组表示完全一致。post 必须传入从树差异重算的 scope。
export function differences(record, parent, tree, gate, scope) {
  if (!parent || !tree || !record?.parent || !record.tree || !Number.isInteger(record.exit)) return null;
  const diff = [];
  if (record.parent !== parent) diff.push('parent');
  if (record.tree !== tree) diff.push('tree');
  if (scope || record.scope !== undefined) {
    if (!validBatch(record, scope ?? 'full', gate) || record.exit !== 0) diff.push('batch');
    if (scope && scope !== 'full') return diff;
  }
  if (typeof record.output !== 'string') return null;
  const output = /^gate · .+ @ ([a-f0-9]{7,40})\r?\n\[绿\] tests (\d+\/\d+)\r?\n\[绿\] receipts (\d+\/\d+)\r?\n(?:\[绿\] cards (\d+)\/(\d+)\r?\n)?gate = 0\r?\n?$/.exec(record.output);
  if (!output || !/^(?:gate=0|batch=full);tests=\d+\/\d+;receipts=\d+\/\d+$/.test(gate)) return null;
  const [passed, total] = output[2].split('/').map(Number);
  const [ok, count] = output[3].split('/').map(Number);
  if (!parent.startsWith(output[1]) && !diff.includes('parent')) diff.push('parent');
  const expected = gate.split(';')[0] + ';tests=' + output[2] + ';receipts=' + output[3];
  if (record.exit !== 0 || expected !== gate || !positive(passed) || !positive(total) || passed > total ||
      !positive(ok) || ok !== count || output[4] !== output[5]) diff.push('gate');
  return diff;
}
