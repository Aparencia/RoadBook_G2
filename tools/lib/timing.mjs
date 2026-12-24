// tools/lib/timing.mjs · R-011 分段计时账本：严格解析、只追加记录、四类时间派生
import fs from 'node:fs';
import path from 'node:path';

export const LEDGER_REL = 'docs/timing/ledger.jsonl';
export const LEDGER_PATH = path.join(...LEDGER_REL.split('/'));
export const CARD_RE = /^R-\d{3}$/;
export const PHASE_RE = /^[a-z][a-z0-9-]{0,31}$/;
export const ID_RE = /^[A-Za-z0-9._-]{1,80}$/;
export const KINDS = Object.freeze(['agent_active', 'human_wait', 'tool_gate']);
export const KIND_FIELDS = Object.freeze({
  agent_active: 'agentActiveMs',
  human_wait: 'humanWaitMs',
  tool_gate: 'toolGateMs',
});
const FIELDS = ['wallMs', 'agentActiveMs', 'humanWaitMs', 'toolGateMs'];
const TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

function fail(code, message, extra = {}) {
  return { ok: false, code, message, ...extra };
}

export function normalizeKind(value) {
  const aliases = {
    agent_active: 'agent_active',
    'agent-active': 'agent_active',
    human_wait: 'human_wait',
    'human-wait': 'human_wait',
    tool_gate: 'tool_gate',
    'tool-gate': 'tool_gate',
  };
  return aliases[value] ?? null;
}

export function normalizeTimestamp(value) {
  if (typeof value !== 'string' || !TS_RE.test(value)) {
    return { ok: false, message: `时间必须是带时区的 ISO 8601：${String(value ?? '')}` };
  }
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return { ok: false, message: `时间不可解析：${value}` };
  return { ok: true, iso: new Date(ms).toISOString(), ms };
}

function validateText(value, field, max) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function corrupt(line, message) {
  return fail('LEDGER_CORRUPT', `第 ${line} 行：${message}`, { line });
}

/**
 * 解析并语义校验整个账本；任何一行错误都返回 LEDGER_CORRUPT（带 line），不跳过。
 * 返回的 records 是规范化后的记录（时间为 UTC ISO 毫秒；字段顺序固定）。
 */
export function parseLedgerText(text) {
  if (typeof text !== 'string') return fail('LEDGER_CORRUPT', '账本不是文本');
  if (text === '') return { ok: true, records: [] };
  if (!text.endsWith('\n')) return fail('LEDGER_CORRUPT', `账本末尾缺少换行（截断或手改）`);
  const lines = text.slice(0, -1).split('\n');
  const records = [];
  const ids = new Map();
  const open = new Map();
  for (let i = 0; i < lines.length; i += 1) {
    const line = i + 1;
    const rawLine = lines[i];
    if (rawLine.trim() === '') return corrupt(line, '空行');
    let raw;
    try {
      raw = JSON.parse(rawLine);
    } catch {
      return corrupt(line, '不是合法 JSON');
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return corrupt(line, '记录不是对象');
    if (typeof raw.id !== 'string' || !ID_RE.test(raw.id)) return corrupt(line, 'id 不合法');
    if (ids.has(raw.id)) return corrupt(line, `id 重复：${raw.id}`);
    if (!CARD_RE.test(String(raw.card ?? ''))) return corrupt(line, 'card 不合法');
    if (!PHASE_RE.test(String(raw.phase ?? ''))) return corrupt(line, 'phase 不合法');
    let record;
    if (raw.type === 'phase_start') {
      const at = normalizeTimestamp(raw.at);
      if (!at.ok) return corrupt(line, at.message);
      if (open.has(raw.card)) return corrupt(line, `${raw.card} 已有未闭合阶段 ${open.get(raw.card).phase}`);
      record = { type: 'phase_start', id: raw.id, card: raw.card, phase: raw.phase, at: at.iso };
      open.set(raw.card, { id: raw.id, phase: raw.phase, atMs: at.ms });
    } else if (raw.type === 'phase_end') {
      const at = normalizeTimestamp(raw.at);
      if (!at.ok) return corrupt(line, at.message);
      if (typeof raw.closes !== 'string' || !ID_RE.test(raw.closes)) return corrupt(line, 'closes 不合法');
      const started = open.get(raw.card);
      if (!started || started.phase !== raw.phase || started.id !== raw.closes) {
        return corrupt(line, `phase_end 未闭合该卡当前打开的阶段（closes=${raw.closes}）`);
      }
      if (at.ms < started.atMs) return corrupt(line, 'phase_end 早于 phase_start');
      record = { type: 'phase_end', id: raw.id, card: raw.card, phase: raw.phase, at: at.iso, closes: raw.closes };
      open.delete(raw.card);
    } else if (raw.type === 'interval') {
      const kind = normalizeKind(raw.kind);
      if (!kind || raw.kind !== kind) return corrupt(line, `kind 不合法：${String(raw.kind ?? '')}`);
      const start = normalizeTimestamp(raw.start);
      const end = normalizeTimestamp(raw.end);
      if (!start.ok) return corrupt(line, start.message);
      if (!end.ok) return corrupt(line, end.message);
      if (end.ms < start.ms) return corrupt(line, 'interval 的 end 早于 start');
      const source = raw.source === undefined ? 'cli' : raw.source;
      if (!validateText(source, 'source', 80)) return corrupt(line, 'source 不合法');
      record = { type: 'interval', id: raw.id, card: raw.card, phase: raw.phase, kind, start: start.iso, end: end.iso, source };
      if (raw.label !== undefined) {
        if (!validateText(raw.label, 'label', 120)) return corrupt(line, 'label 不合法');
        record.label = raw.label;
      }
      if (raw.exitCode !== undefined) {
        if (raw.exitCode !== null && !Number.isInteger(raw.exitCode)) return corrupt(line, 'exitCode 不合法');
        record.exitCode = raw.exitCode;
      }
    } else {
      return corrupt(line, `未知 type：${String(raw.type ?? '')}`);
    }
    ids.set(raw.id, line);
    records.push(record);
  }
  return { ok: true, records };
}

export function readLedger(root) {
  const file = path.join(root, LEDGER_PATH);
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err?.code === 'ENOENT') return { ok: true, exists: false, raw: '', records: [], file };
    return fail('LEDGER_READ_FAILED', `读不到账本：${err.message}`);
  }
  const parsed = parseLedgerText(raw);
  if (!parsed.ok) return parsed;
  return { ok: true, exists: true, raw, records: parsed.records, file };
}

export function appendRecord(root, record) {
  try {
    fs.mkdirSync(path.dirname(path.join(root, LEDGER_PATH)), { recursive: true });
    fs.appendFileSync(path.join(root, LEDGER_PATH), `${JSON.stringify(record)}\n`, 'utf8');
    return { ok: true };
  } catch (err) {
    return fail('LEDGER_WRITE_FAILED', `写账本失败：${err.message}`);
  }
}

export function openPhaseFor(records, card) {
  let open = null;
  for (const record of records) {
    if (record.card !== card) continue;
    if (record.type === 'phase_start') open = { id: record.id, phase: record.phase, at: record.at, atMs: Date.parse(record.at) };
    else if (record.type === 'phase_end') open = null;
  }
  return open;
}

function mergeIntervals(intervals) {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [];
  for (const [start, end] of sorted) {
    if (out.length === 0 || start > out[out.length - 1][1]) out.push([start, end]);
    else if (end > out[out.length - 1][1]) out[out.length - 1][1] = end;
  }
  return out;
}

function unionMs(intervals) {
  return mergeIntervals(intervals).reduce((total, [start, end]) => total + (end - start), 0);
}

function clippedUnionMs(intervals, windows) {
  const clipped = [];
  for (const [start, end] of mergeIntervals(intervals)) {
    for (const [wStart, wEnd] of windows) {
      const lo = Math.max(start, wStart);
      const hi = Math.min(end, wEnd);
      if (hi > lo) clipped.push([lo, hi]);
    }
  }
  return unionMs(clipped);
}

/** 按 card 派生所有阶段的四类时间；缺来源为 null 并列入 unknown。 */
export function buildReport(records, card) {
  const phaseSet = new Set();
  const byId = new Map();
  for (const record of records) {
    if (record.type !== 'interval' && record.type !== 'phase_start' && record.type !== 'phase_end') continue;
    byId.set(record.id, record);
    if (record.card === card) phaseSet.add(record.phase);
  }
  const open = openPhaseFor(records, card);
  const phases = [...phaseSet].sort();
  return {
    ok: true,
    card,
    ledger: LEDGER_REL,
    phases: phases.map((phase) => {
      const windows = records
        .filter((record) => record.card === card && record.phase === phase && record.type === 'phase_end')
        .map((record) => [Date.parse(byId.get(record.closes).at), Date.parse(record.at)]);
      const mergedWindows = mergeIntervals(windows);
      const result = { phase };
      if (mergedWindows.length === 0) {
        for (const field of FIELDS) result[field] = null;
      } else {
        result.wallMs = unionMs(mergedWindows);
        for (const kind of KINDS) {
          const intervals = records
            .filter((record) => record.card === card && record.phase === phase && record.type === 'interval' && record.kind === kind)
            .map((record) => [Date.parse(record.start), Date.parse(record.end)]);
          result[KIND_FIELDS[kind]] = intervals.length === 0 ? null : clippedUnionMs(intervals, mergedWindows);
        }
      }
      result.unknown = FIELDS.filter((field) => result[field] === null);
      result.open = Boolean(open && open.phase === phase);
      result.openSince = result.open ? open.at : null;
      return result;
    }),
  };
}

export function newId() {
  return `t-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 10)}`;
}
