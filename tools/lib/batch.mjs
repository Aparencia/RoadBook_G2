// 批次验证策略。白名单外一律全量。这里只判断本地证据的一致性，不能证明其来源。
import { createHash } from 'node:crypto';

const full = { scope: 'full', suites: [], reusable: false };
const documents = /^(?:README|IDEAS|STATE|docs\/(?:specs|reviews)\/R-\d{3,})\.md$/;

export function classify(changes) {
  const only = pattern => changes.every(c => pattern.test(c.path));
  if (!changes.length || changes.some(c => !['A', 'M'].includes(c.status))) return full;
  if (only(documents)) return { scope: 'docs', suites: [], reusable: true };
  if (only(/^tools\/docs\.mjs$/)) {
    return { scope: 'doctor', suites: ['docs', 'tool-reads'], reusable: true };
  }
  if (only(/^tools\/(?:diagram|lib\/diagrams)\.mjs$/)) {
    // diagram 和 flow-diagrams 都读当前工作树，提交后重跑整组。
    return { scope: 'diagram', suites: ['diagram', 'flow-diagrams', 'tool-reads'], reusable: false };
  }
  return full;
}

export function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function seal(data) {
  return { ...data, checksum: digest(data) };
}

export function accepts(record, binding, receipt, now = Date.now()) {
  if (!record || typeof record !== 'object') return false;
  const { checksum, ...data } = record;
  if (checksum !== digest(data) || digest(binding) !== digest(data.binding ?? null)) return false;
  if (!receipt || receipt !== data.receipt || !Number.isSafeInteger(data.time) ||
      data.time > now || now - data.time > 3600000) return false;
  const c = data.checks;
  if (c?.ok !== true) return false;
  if (binding.plan.scope === 'docs') {
    return c.documents === binding.changes.length && c.documents > 0;
  }
  return c.exit === 0 && c.failed === 0 && Number.isSafeInteger(c.passed) && c.passed > 0 &&
    Number.isSafeInteger(c.total) && c.total >= c.passed;
}
