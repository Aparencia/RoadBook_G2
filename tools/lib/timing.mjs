// tools/lib/timing.mjs · R-011 分段计时账本：严格解析、只追加记录、四类时间派生
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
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
const TS_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/;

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
  const match = typeof value === 'string' ? TS_RE.exec(value) : null;
  if (!match) {
    return { ok: false, message: `时间必须是带时区的 ISO 8601：${String(value ?? '')}` };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const maxDay = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const offsetHour = Number(match[10] ?? 0);
  const offsetMinute = Number(match[11] ?? 0);
  if (
    month < 1 || month > 12 || day < 1 || day > maxDay[month - 1] ||
    hour > 23 || minute > 59 || second > 59 ||
    offsetHour > 23 || offsetMinute > 59
  ) {
    return { ok: false, message: `时间包含不存在的日历日期或时刻：${value}` };
  }
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return { ok: false, message: `时间不可解析：${value}` };
  const normalized = new Date(ms);
  const yearUtc = normalized.getUTCFullYear();
  if (yearUtc < 0 || yearUtc > 9999) {
    return { ok: false, message: `时间规范化后超出账本四位年范围（0000–9999）：${value}` };
  }
  return { ok: true, iso: normalized.toISOString(), ms };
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
  if (!text.endsWith('\n')) {
    return corrupt(text.split('\n').length, '账本末尾缺少换行（截断或手改）');
  }
  const lines = text.slice(0, -1).split('\n');
  const records = [];
  const ids = new Map();
  const open = new Map();
  for (let i = 0; i < lines.length; i += 1) {
    const line = i + 1;
    const rawLine = lines[i];
    if (rawLine.includes('\r')) return corrupt(line, '包含 CR 字符；账本必须是 LF 行尾');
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

/** 原始字节严格按 UTF-8 解码，并按 LF 逐行校验；损坏时给出准确行号。 */
function decodeLedgerBytes(buf) {
  if (buf.length === 0) return { ok: true, text: '' };
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const lines = [];
  let lineStart = 0;
  let line = 1;
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] !== 0x0a) continue;
    const segment = buf.subarray(lineStart, i);
    let decoded;
    try {
      decoded = decoder.decode(segment);
    } catch {
      return corrupt(line, '不是合法 UTF-8');
    }
    if (decoded.includes('\r')) return corrupt(line, '包含 CR 字符；账本必须是 LF 行尾');
    lines.push(decoded);
    lineStart = i + 1;
    line += 1;
  }
  if (lineStart < buf.length) {
    const trailing = buf.subarray(lineStart);
    try {
      decoder.decode(trailing);
    } catch {
      return corrupt(line, '不是合法 UTF-8');
    }
    if (trailing.includes(0x0d)) return corrupt(line, '包含 CR 字符；账本必须是 LF 行尾');
    return corrupt(line, '账本末尾缺少换行（截断或手改）');
  }
  return { ok: true, text: `${lines.join('\n')}\n` };
}

export function readLedger(root) {
  const file = path.join(root, LEDGER_PATH);
  let buf;
  try {
    buf = fs.readFileSync(file);
  } catch (err) {
    if (err?.code === 'ENOENT') return { ok: true, exists: false, raw: '', records: [], file };
    return fail('LEDGER_READ_FAILED', `读不到账本：${err.message}`);
  }
  const decoded = decodeLedgerBytes(buf);
  if (!decoded.ok) return decoded;
  const raw = decoded.text;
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

const LOCK_TIMEOUT_MS = 35_000;
const LOCK_POLL_MS = 15;
const lockSleep = new Int32Array(new SharedArrayBuffer(4));

/** 写锁放在系统临时目录，不写仓库内其他文件；键为规范化的仓库绝对路径。 */
export function lockPathFor(root) {
  const canonical = fs.realpathSync.native(root);
  const key = crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 32);
  return path.join(os.tmpdir(), `roadbook-2g-timing-${key}.lock`);
}

function readLockOwner(lockPath) {
  try {
    const owner = JSON.parse(fs.readFileSync(path.join(lockPath, 'owner'), 'utf8'));
    if (!owner || typeof owner.token !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(owner.token)) return null;
    if (!Number.isInteger(owner.pid) || owner.pid <= 0) return null;
    return owner;
  } catch {
    return null;
  }
}

/** true=存活，false=已不存在（ESRCH），null=判不了（保守当作仍存活）。 */
function pidIsAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    if (err?.code === 'ESRCH') return false;
    return null;
  }
}

/**
 * 跨进程互斥（仅本机）：先在唯一候选目录内完整写好 owner（随机 token + pid），
 * 再原子改名为固定锁目录。只有持有者进程已不存在（ESRCH）才允许回收；
 * 存活或判不了的进程永不因等待/挂起时长被夺锁。回收时把旧锁原子改名为
 * 以旧 token 命名的永久墓碑（.dead-<token>）：同一代的迟到回收者无法用同名
 * 墓碑搬走新锁，新锁使用新 token/新墓碑，故检查与改名之间不存在按路径误删。
 */
export function acquireLedgerLock(root, options = {}) {
  const {
    timeoutMs = LOCK_TIMEOUT_MS,
    pollMs = LOCK_POLL_MS,
  } = options;
  let lockPath;
  try {
    lockPath = lockPathFor(root);
  } catch (err) {
    return fail('LEDGER_LOCK_FAILED', `无法定位账本写锁：${err.message}`);
  }
  const token = crypto.randomUUID();
  const ownerText = JSON.stringify({ version: 2, token, pid: process.pid });
  const candidatePath = `${lockPath}.candidate-${token}`;
  const startedAt = Date.now();
  let lastPublishError = null;
  for (;;) {
    try {
      fs.mkdirSync(candidatePath);
      fs.writeFileSync(path.join(candidatePath, 'owner'), ownerText, { encoding: 'utf8', flag: 'wx' });
    } catch (err) {
      try { fs.rmSync(candidatePath, { recursive: true, force: true }); } catch { /* 唯一候选目录，不影响其他持有者 */ }
      return fail('LEDGER_LOCK_FAILED', `无法创建账本写锁：${err.message}`);
    }
    try {
      fs.renameSync(candidatePath, lockPath);
      let released = false;
      return {
        ok: true,
        lockPath,
        token,
        pid: process.pid,
        release() {
          if (released) return { ok: true };
          released = true;
          const releasePath = `${lockPath}.release-${token}`;
          try {
            fs.renameSync(lockPath, releasePath);
          } catch (err) {
            if (err?.code === 'ENOENT') return { ok: true, lost: true };
            return fail('LEDGER_UNLOCK_FAILED', `释放账本写锁失败：${err.message}`);
          }
          try {
            const moved = fs.readFileSync(path.join(releasePath, 'owner'), 'utf8');
            if (moved !== ownerText) {
              try { fs.renameSync(releasePath, lockPath); } catch { /* 仅可能出现在外部篡改锁目录时 */ }
              return { ok: true, lost: true };
            }
            fs.rmSync(releasePath, { recursive: true, force: true });
            return { ok: true };
          } catch (err) {
            return fail('LEDGER_UNLOCK_FAILED', `释放账本写锁失败：${err.message}`);
          }
        },
      };
    } catch (err) {
      try { fs.rmSync(candidatePath, { recursive: true, force: true }); } catch { /* 同上 */ }
      // rename 失败通常表示固定锁路径已有持有者；后者可能在检查前刚好释放，故回到循环重试而不是判死。
      lastPublishError = err;
    }

    const existing = readLockOwner(lockPath);
    if (existing && pidIsAlive(existing.pid) === false) {
      const sentinel = `${lockPath}.dead-${existing.token}`;
      try {
        fs.renameSync(lockPath, sentinel);
        continue;
      } catch (err) {
        if (err?.code === 'ENOENT' || fs.existsSync(sentinel)) continue;
      }
    }
    if (Date.now() - startedAt >= timeoutMs) {
      if (lastPublishError && !readLockOwner(lockPath)) {
        return fail('LEDGER_LOCK_FAILED', `无法发布账本写锁：${lastPublishError.message}`);
      }
      return fail('LEDGER_LOCKED', `账本正被其他进程写入，等待 ${timeoutMs}ms 后仍未取得锁`);
    }
    Atomics.wait(lockSleep, 0, 0, pollMs);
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

export function newId(records = []) {
  const existing = records instanceof Set ? records : new Set(records.map((record) => record.id));
  for (;;) {
    const id = `t-${crypto.randomUUID()}`;
    if (!existing.has(id)) return id;
  }
}
