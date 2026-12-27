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
export function lockRootFor(root) {
  const canonical = fs.realpathSync.native(root);
  const key = crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 32);
  return path.join(os.tmpdir(), `roadbook-2g-timing-${key}.queue`);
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

function readRegister(dir, name) {
  try {
    const reg = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    if (!reg || typeof reg.token !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(reg.token)) return null;
    if (!Number.isInteger(reg.pid) || reg.pid <= 0) return null;
    if (!name.endsWith(`.${reg.token}`)) return null;
    return reg;
  } catch {
    return null;
  }
}

function registerNames(dir, prefix) {
  try {
    return fs.readdirSync(dir).filter((name) => name.startsWith(prefix));
  } catch (err) {
    if (err?.code === 'ENOENT') return [];
    throw err;
  }
}

function unlinkQuietly(file) {
  try {
    fs.unlinkSync(file);
    return true;
  } catch (err) {
    if (err?.code === 'ENOENT') return false;
    throw err;
  }
}

function removeDirQuietly(dir) {
  try {
    fs.rmdirSync(dir);
  } catch {
    // 只有在目录已不存在或仍有其他参与者的登记文件时失败；两种情况都无需处理。
  }
}

/**
 * 在系统临时目录中原子发布一份不可变登记文件：先写唯一候选，再改名到唯一最终名。
 * 其他进程要么看不到它，要么读到完整 JSON。目录被并发清理时（ENOENT）在本进程时限内重试。
 */
function publishRegister(lockRoot, name, data, token, startedAt, timeoutMs, pollMs) {
  const tmp = path.join(lockRoot, `.tmp-${name}`);
  const finalPath = path.join(lockRoot, name);
  for (;;) {
    try {
      fs.mkdirSync(lockRoot, { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(data), { encoding: 'utf8', flag: 'wx' });
      try {
        fs.renameSync(tmp, finalPath);
        return { ok: true };
      } catch (err) {
        try { fs.unlinkSync(tmp); } catch { /* 唯一候选文件 */ }
        if (err?.code === 'ENOENT' && Date.now() - startedAt < timeoutMs) {
          Atomics.wait(lockSleep, 0, 0, pollMs);
          continue;
        }
        return { ok: false, message: err?.message ?? String(err) };
      }
    } catch (err) {
      try { fs.unlinkSync(tmp); } catch { /* 唯一候选文件 */ }
      if (err?.code === 'ENOENT' && Date.now() - startedAt < timeoutMs) {
        Atomics.wait(lockSleep, 0, 0, pollMs);
        continue;
      }
      return { ok: false, message: err?.message ?? String(err) };
    }
  }
}

/** 扫描活票据的最大编号；已退出进程的登记文件可按唯一名安全清除。 */
function maxAliveTicket(lockRoot) {
  // 写完候选文件但尚未 rename 时退出：只认本队列完整、唯一且已无主的登记。
  for (const name of registerNames(lockRoot, '.tmp-')) {
    const match = /^\.tmp-(choosing|ticket)\.([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/.exec(name);
    if (!match) continue;
    try {
      const file = path.join(lockRoot, name);
      if (!fs.lstatSync(file).isFile()) continue;
      const reg = readRegister(lockRoot, name);
      if (!reg || reg.token !== match[2] || reg.pid > 2147483647) continue;
      if (match[1] === 'ticket' && !(Number.isSafeInteger(reg.number) && reg.number > 0)) continue;
      if (pidIsAlive(reg.pid) === false) unlinkQuietly(file);
    } catch { /* 并发回收或不可判定时保留 */ }
  }
  let max = 0;
  for (const name of registerNames(lockRoot, 'ticket.')) {
    const reg = readRegister(lockRoot, name);
    if (!reg) continue;
    const alive = pidIsAlive(reg.pid);
    if (alive === false) {
      try { unlinkQuietly(path.join(lockRoot, name)); } catch { /* 迟到清理失败不影响互斥 */ }
      continue;
    }
    if (!Number.isInteger(reg.number) || reg.number < 1) {
      // 无法判读编号的存活登记保守当作存在，可能让我们取更大编号；不会越过它进入。
      max += 1;
      continue;
    }
    if (reg.number > max) max = reg.number;
  }
  return max;
}

/** 标准 Lamport bakery 的等待条件：有 alive 的 choosing，或 (number, token) 更小。 */
function queueBlocks(lockRoot, selfName, selfToken, selfNumber) {
  for (const name of registerNames(lockRoot, 'choosing.')) {
    if (name === selfName) continue;
    const reg = readRegister(lockRoot, name);
    if (!reg) continue;
    const alive = pidIsAlive(reg.pid);
    if (alive === false) {
      try { unlinkQuietly(path.join(lockRoot, name)); } catch { /* 同上 */ }
      continue;
    }
    return true;
  }
  for (const name of registerNames(lockRoot, 'ticket.')) {
    if (name === selfName) continue;
    const reg = readRegister(lockRoot, name);
    if (!reg) continue;
    const alive = pidIsAlive(reg.pid);
    if (alive === false) {
      try { unlinkQuietly(path.join(lockRoot, name)); } catch { /* 同上 */ }
      continue;
    }
    if (!Number.isInteger(reg.number) || reg.number < 1) return true;
    if (reg.number < selfNumber || (reg.number === selfNumber && reg.token < selfToken)) return true;
  }
  return false;
}

/**
 * 跨进程互斥（仅本机同临时目录）：Lamport bakery，无固定“锁槽”可被替换或按路径误删。
 * 每个参与者只创建/删除自己随机 token 命名的 choosing 与 ticket 登记文件，发布均为原子改名；
 * 只在所有存活 choosing 消失且没有更小 (number, token) 的存活票据时才进入临界区。
 * 已退出进程（仅明确 ESRCH）的登记被忽略并可按唯一名清理；存活或判不了的进程始终被尊重，
 * 所以迟到者只重新扫描，不会把别人持有的锁搬走，也不会因自己挂起超时被夺锁。
 */
export function acquireLedgerLock(root, options = {}) {
  const {
    timeoutMs = LOCK_TIMEOUT_MS,
    pollMs = LOCK_POLL_MS,
  } = options;
  let lockRoot;
  try {
    lockRoot = lockRootFor(root);
  } catch (err) {
    return fail('LEDGER_LOCK_FAILED', `无法定位账本写锁：${err.message}`);
  }
  const token = crypto.randomUUID();
  const pid = process.pid;
  const choosingName = `choosing.${token}`;
  const ticketName = `ticket.${token}`;
  const choosingPath = path.join(lockRoot, choosingName);
  const ticketPath = path.join(lockRoot, ticketName);
  const startedAt = Date.now();
  let choosingPublished = false;
  let ticketPublished = false;
  const cleanupMine = () => {
    if (ticketPublished) {
      try { unlinkQuietly(ticketPath); } catch { /* 唯一票据，尽力清理 */ }
      ticketPublished = false;
    }
    if (choosingPublished) {
      try { unlinkQuietly(choosingPath); } catch { /* 唯一选择标记，尽力清理 */ }
      choosingPublished = false;
    }
    removeDirQuietly(lockRoot);
  };
  let choosingPublishedResult = publishRegister(lockRoot, choosingName, { token, pid }, token, startedAt, timeoutMs, pollMs);
  if (!choosingPublishedResult.ok) return fail('LEDGER_LOCK_FAILED', `无法发布 choosing 登记：${choosingPublishedResult.message}`);
  choosingPublished = true;
  try {
    const number = maxAliveTicket(lockRoot) + 1;
    const ticketResult = publishRegister(lockRoot, ticketName, { token, pid, number }, token, startedAt, timeoutMs, pollMs);
    if (!ticketResult.ok) {
      cleanupMine();
      return fail('LEDGER_LOCK_FAILED', `无法发布 ticket 登记：${ticketResult.message}`);
    }
    ticketPublished = true;
    try {
      unlinkQuietly(choosingPath);
      choosingPublished = false;
    } catch (err) {
      cleanupMine();
      return fail('LEDGER_LOCK_FAILED', `无法清除 choosing 登记：${err.message}`);
    }
    for (;;) {
      let blocked;
      try {
        blocked = queueBlocks(lockRoot, ticketName, token, number);
      } catch (err) {
        cleanupMine();
        return fail('LEDGER_LOCK_FAILED', `无法读取写锁登记：${err.message}`);
      }
      if (!blocked) {
        let released = false;
        return {
          ok: true,
          lockRoot,
          token,
          pid,
          release() {
            if (released) return { ok: true };
            released = true;
            let lost = false;
            try {
              const reg = readRegister(lockRoot, ticketName);
              if (!reg || reg.token !== token) lost = true;
              else unlinkQuietly(ticketPath);
            } catch (err) {
              return fail('LEDGER_UNLOCK_FAILED', `释放账本写锁失败：${err.message}`);
            }
            removeDirQuietly(lockRoot);
            return lost ? { ok: true, lost: true } : { ok: true };
          },
        };
      }
      if (Date.now() - startedAt >= timeoutMs) {
        cleanupMine();
        return fail('LEDGER_LOCKED', `账本正被其他进程写入，等待 ${timeoutMs}ms 后仍未取得锁`);
      }
      Atomics.wait(lockSleep, 0, 0, pollMs);
    }
  } catch (err) {
    cleanupMine();
    return fail('LEDGER_LOCK_FAILED', `无法读取写锁登记：${err.message}`);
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
