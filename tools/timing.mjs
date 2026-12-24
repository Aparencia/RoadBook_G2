#!/usr/bin/env node
// tools/timing.mjs · R-011 分段计时账本入口：start / stop / log / exec / report
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { assertGit, repoRoot } from './lib/git.mjs';
import {
  CARD_RE,
  ID_RE,
  LEDGER_REL,
  PHASE_RE,
  acquireLedgerLock,
  appendRecord,
  buildReport,
  newId,
  normalizeKind,
  normalizeTimestamp,
  openPhaseFor,
  readLedger,
} from './lib/timing.mjs';

const USAGE = `用法：
  node tools/timing.mjs start --card R-xxx --phase <slug> [--at <ISO8601>] [--json] [--cwd <dir>]
  node tools/timing.mjs stop  --card R-xxx --phase <slug> [--at <ISO8601>] [--json] [--cwd <dir>]
  node tools/timing.mjs log   --card R-xxx --phase <slug> --kind agent_active|human_wait|tool_gate \\
                              --start <ISO8601> --end <ISO8601> [--id <id>] [--label <text>] [--source <text>] [--json] [--cwd <dir>]
  node tools/timing.mjs exec  --card R-xxx --phase <slug> [--label <text>] [--json] [--cwd <dir>] -- <command> [args...]
  node tools/timing.mjs report --card R-xxx [--json] [--cwd <dir>]

账本固定为 docs/timing/ledger.jsonl，只追加、不重写、不提交、不碰 git 索引/分支。
四类时间：wallMs（已闭合阶段窗口并集）、agentActiveMs、humanWaitMs、toolGateMs；
缺来源为 null 并列入 unknown，不补零；三类区间先各自并集再与墙钟窗口求交。
时间必须带时区（Z 或 ±HH:MM）。退出码：0 成功（含幂等 NOOP）；1 业务/账本错误；2 用法/环境；
exec 保留子进程退出码（信号或启动失败映射为 2；落账失败为 1）。`;

class UsageError extends Error {}

const VALUE_FLAGS = new Set(['--card', '--phase', '--at', '--start', '--end', '--kind', '--id', '--label', '--source', '--cwd']);
const CONTROL_FLAGS = new Set(['--json', '--help', '-h']);

function parseArgs(argv) {
  const sep = argv.indexOf('--');
  const head = sep >= 0 ? argv.slice(0, sep) : argv;
  const child = sep >= 0 ? argv.slice(sep + 1) : [];
  const out = {
    command: null,
    card: null,
    phase: null,
    at: null,
    start: null,
    end: null,
    kind: null,
    id: null,
    label: null,
    source: null,
    cwd: null,
    json: false,
    help: false,
  };
  for (let i = 0; i < head.length; i += 1) {
    const arg = head[i];
    if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--json') out.json = true;
    else if (arg.startsWith('--') && arg.includes('=') && VALUE_FLAGS.has(arg.slice(0, arg.indexOf('=')))) {
      const eq = arg.indexOf('=');
      out[arg.slice(2, eq)] = arg.slice(eq + 1);
    } else if (VALUE_FLAGS.has(arg)) {
      const value = head[i + 1];
      if (value === undefined || value.startsWith('--') || CONTROL_FLAGS.has(value)) {
        throw new UsageError(`${arg} 缺值`);
      }
      out[arg.slice(2)] = value;
      i += 1;
    } else if (!arg.startsWith('-') && out.command === null) out.command = arg;
    else throw new UsageError(`未知参数：${arg}`);
  }
  return { opts: out, child, hadSep: sep >= 0 };
}

function usageFailure(message, json, showUsage = true) {
  if (json) {
    process.stdout.write(JSON.stringify({ ok: false, code: 'USAGE_INVALID', message }) + '\n');
  } else {
    process.stderr.write(`${message}\n${showUsage ? `\n${USAGE}\n` : ''}`);
  }
  process.exitCode = 2;
}

function fail(code, message, exit, json) {
  if (json) process.stdout.write(JSON.stringify({ ok: false, code, message }) + '\n');
  else process.stderr.write(`[红] ${code}：${message}\n`);
  process.exitCode = exit;
}

function validateCommon(opts, allowed) {
  for (const key of ['card', 'phase', 'at', 'start', 'end', 'kind', 'id', 'label', 'source']) {
    if (!allowed.has(key) && opts[key] !== null) return `${key} 不接受于 ${opts.command}`;
  }
  return null;
}

function cardError(value) {
  return CARD_RE.test(String(value ?? '')) ? null : `需求号应形如 R-011：${String(value ?? '')}`;
}

function phaseError(value) {
  return PHASE_RE.test(String(value ?? '')) ? null : `阶段名应形如小写 slug（^[a-z][a-z0-9-]{0,31}$）：${String(value ?? '')}`;
}

function parseOptionalAt(value, fallbackNow = true) {
  if (value === null) {
    if (!fallbackNow) return { ok: false, code: 'TIMESTAMP_INVALID', message: '缺时间' };
    const ms = Date.now();
    return { ok: true, iso: new Date(ms).toISOString(), ms };
  }
  const parsed = normalizeTimestamp(value);
  if (!parsed.ok) return { ok: false, code: 'TIMESTAMP_INVALID', message: parsed.message };
  return parsed;
}

function withLedgerLock(opts, root, action) {
  const lock = acquireLedgerLock(root);
  if (!lock.ok) {
    fail(lock.code, lock.message, 1, opts.json);
    return;
  }
  try {
    action();
  } finally {
    const released = lock.release();
    if (!released.ok) process.stderr.write(`[红] ${released.code}：${released.message}\n`);
  }
}

function validateLabelOrSource(opts) {
  if (opts.label !== null && (typeof opts.label !== 'string' || opts.label.trim() === '' || opts.label.length > 120)) {
    return { code: 'LABEL_INVALID', message: 'label 必须是非空字符串且不超过 120 字符' };
  }
  if (opts.source !== null && (typeof opts.source !== 'string' || opts.source.trim() === '' || opts.source.length > 80)) {
    return { code: 'SOURCE_INVALID', message: 'source 必须是非空字符串且不超过 80 字符' };
  }
  return null;
}

function printRecord(opts, action, record, code = 'OK') {
  if (opts.json) {
    process.stdout.write(JSON.stringify({ ok: true, code, record }) + '\n');
    return;
  }
  const label = code === 'NOOP' ? `${action} · 无需追加（同 id 同内容）` : `timing ${action}`;
  process.stdout.write(`${label} · ${record.card} · ${record.phase} · ${record.type}${record.at ? ` · ${record.at}` : ` · ${record.kind}`}\n`);
}

function reportText(data) {
  const lines = [`timing report · ${data.card} · ${data.ledger}`];
  if (data.phases.length === 0) {
    lines.push('（无阶段记录）');
    return lines;
  }
  const show = (value) => (value === null ? '未知' : String(value));
  for (const phase of data.phases) {
    lines.push(
      `${phase.phase}  wallMs=${show(phase.wallMs)} agentActiveMs=${show(phase.agentActiveMs)} ` +
        `humanWaitMs=${show(phase.humanWaitMs)} toolGateMs=${show(phase.toolGateMs)} open=${phase.open}` +
        (phase.openSince ? ` openSince=${phase.openSince}` : ''),
    );
  }
  return lines;
}

function runExec(opts, child, root) {
  if (child.length === 0) {
    fail('EXEC_COMMAND_REQUIRED', 'exec 需要 -- <command> [args...]', 2, opts.json);
    return;
  }
  const bad = cardError(opts.card) ?? phaseError(opts.phase) ?? (validateLabelOrSource(opts)?.message ?? null);
  if (bad) {
    fail('USAGE_INVALID', bad, 2, opts.json);
    return;
  }
  const ledger = readLedger(root);
  if (!ledger.ok) {
    fail(ledger.code, ledger.message, 1, opts.json);
    return;
  }
  const startedAt = new Date();
  const startedMs = startedAt.getTime();
  const result = spawnSync(child[0], child.slice(1), { cwd: root, stdio: 'inherit' });
  const endedAt = new Date();
  let endedMs = endedAt.getTime();
  if (endedMs < startedMs) endedMs = startedMs;
  const lock = acquireLedgerLock(root);
  if (!lock.ok) {
    fail(lock.code, lock.message, 1, opts.json);
    return;
  }
  try {
    const ledger = readLedger(root);
    if (!ledger.ok) {
      fail(ledger.code, ledger.message, 1, opts.json);
      return;
    }
    const record = {
      type: 'interval',
      id: newId(ledger.records),
      card: opts.card,
      phase: opts.phase,
      kind: 'tool_gate',
      start: startedAt.toISOString(),
      end: new Date(endedMs).toISOString(),
      source: 'timing:exec',
    };
    if (opts.label !== null) record.label = opts.label;
    record.exitCode = Number.isInteger(result.status) ? result.status : null;
    const appended = appendRecord(root, record);
    if (!appended.ok) {
      fail(appended.code, appended.message, 1, opts.json);
      return;
    }
    if (opts.json) process.stdout.write(JSON.stringify({ ok: true, code: 'OK', record }) + '\n');
  } finally {
    const released = lock.release();
    if (!released.ok) process.stderr.write(`[红] ${released.code}：${released.message}\n`);
  }
  if (result.error) {
    process.stderr.write(`[红] EXEC_SPAWN_FAILED：${result.error.message}\n`);
    process.exitCode = 2;
  } else if (typeof result.status === 'number') {
    process.exitCode = result.status;
  } else {
    process.stderr.write(`[红] EXEC_SIGNAL：${result.signal ?? 'unknown'}\n`);
    process.exitCode = 2;
  }
}

export function main(argv) {
  const sepIndex = argv.indexOf('--');
  const jsonHint = argv.slice(0, sepIndex >= 0 ? sepIndex : argv.length).includes('--json');
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    usageFailure(err.message, jsonHint);
    return;
  }
  const { opts, child, hadSep } = parsed;
  if (opts.help) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  if (!opts.command) {
    usageFailure('缺子命令', opts.json);
    return;
  }
  const allowedByCommand = {
    start: new Set(['card', 'phase', 'at']),
    stop: new Set(['card', 'phase', 'at']),
    log: new Set(['card', 'phase', 'kind', 'start', 'end', 'id', 'label', 'source']),
    exec: new Set(['card', 'phase', 'label']),
    report: new Set(['card']),
  };
  const allowed = allowedByCommand[opts.command];
  if (!allowed) {
    usageFailure(`未知子命令：${opts.command}`, opts.json);
    return;
  }
  const shapeError = validateCommon(opts, allowed);
  if (shapeError) {
    fail('USAGE_INVALID', shapeError, 2, opts.json);
    return;
  }
  if (opts.command === 'exec' ? !hadSep : hadSep) {
    fail('USAGE_INVALID', opts.command === 'exec' ? 'exec 需要 -- 后接命令' : '只有 exec 使用 -- 后接命令', 2, opts.json);
    return;
  }
  if (opts.command === 'exec' && opts.source !== null) {
    fail('USAGE_INVALID', 'exec 不接受 --source（固定 timing:exec）', 2, opts.json);
    return;
  }

  if (opts.cwd !== null && opts.cwd.trim() === '') {
    fail('USAGE_INVALID', '--cwd 需要非空目录', 2, opts.json);
    return;
  }
  const cwd = opts.cwd !== null ? path.resolve(opts.cwd) : process.cwd();
  let root;
  try {
    assertGit(cwd);
    root = repoRoot(cwd);
  } catch (err) {
    fail(err.code ?? 'GIT_ERROR', err.message, 2, opts.json);
    return;
  }
  if (!root) {
    fail('NOT_A_REPO', `${cwd} 不在 git 工作树里`, 2, opts.json);
    return;
  }

  if (opts.command === 'exec') {
    runExec(opts, child, root);
    return;
  }

  const cardIssue = cardError(opts.card);
  if (cardIssue) {
    fail('CARD_INVALID', cardIssue, 2, opts.json);
    return;
  }
  if (opts.command === 'report') {
    const ledger = readLedger(root);
    if (!ledger.ok) {
      fail(ledger.code, ledger.message, 1, opts.json);
      return;
    }
    const data = buildReport(ledger.records, opts.card);
    if (opts.json) process.stdout.write(JSON.stringify(data) + '\n');
    else process.stdout.write(`${reportText(data).join('\n')}\n`);
    return;
  }

  const phaseIssue = phaseError(opts.phase);
  if (phaseIssue) {
    fail('PHASE_INVALID', phaseIssue, 2, opts.json);
    return;
  }
  const textIssue = validateLabelOrSource(opts);
  if (textIssue) {
    fail(textIssue.code, textIssue.message, 2, opts.json);
    return;
  }

  if (opts.command === 'start') {
    const at = parseOptionalAt(opts.at);
    if (!at.ok) {
      fail(at.code, at.message, 2, opts.json);
      return;
    }
    withLedgerLock(opts, root, () => {
      const ledger = readLedger(root);
      if (!ledger.ok) {
        fail(ledger.code, ledger.message, 1, opts.json);
        return;
      }
      const open = openPhaseFor(ledger.records, opts.card);
      if (open) {
        fail('PHASE_ALREADY_OPEN', `${opts.card} 已有未闭合阶段 ${open.phase}（${open.at}）`, 1, opts.json);
        return;
      }
      const record = { type: 'phase_start', id: newId(ledger.records), card: opts.card, phase: opts.phase, at: at.iso };
      const appended = appendRecord(root, record);
      if (!appended.ok) {
        fail(appended.code, appended.message, 1, opts.json);
        return;
      }
      printRecord(opts, 'start', record);
    });
    return;
  }

  if (opts.command === 'stop') {
    const at = parseOptionalAt(opts.at);
    if (!at.ok) {
      fail(at.code, at.message, 2, opts.json);
      return;
    }
    withLedgerLock(opts, root, () => {
      const ledger = readLedger(root);
      if (!ledger.ok) {
        fail(ledger.code, ledger.message, 1, opts.json);
        return;
      }
      const open = openPhaseFor(ledger.records, opts.card);
      if (!open) {
        fail('NO_OPEN_PHASE', `${opts.card} 没有打开的阶段`, 1, opts.json);
        return;
      }
      if (open.phase !== opts.phase) {
        fail('PHASE_NOT_OPEN', `${opts.card} 当前打开的是 ${open.phase}，不是 ${opts.phase}`, 1, opts.json);
        return;
      }
      if (at.ms < open.atMs) {
        fail('TIME_ORDER_INVALID', `结束时间早于开始时间：${at.iso} < ${open.at}`, 1, opts.json);
        return;
      }
      const record = { type: 'phase_end', id: newId(ledger.records), card: opts.card, phase: opts.phase, at: at.iso, closes: open.id };
      const appended = appendRecord(root, record);
      if (!appended.ok) {
        fail(appended.code, appended.message, 1, opts.json);
        return;
      }
      printRecord(opts, 'stop', record);
    });
    return;
  }

  // log
  const kind = normalizeKind(opts.kind);
  if (!opts.kind || !kind) {
    fail('KIND_INVALID', `kind 只能是 agent_active / human_wait / tool_gate：${String(opts.kind ?? '')}`, 2, opts.json);
    return;
  }
  const start = parseOptionalAt(opts.start, false);
  if (!start.ok) {
    fail(start.code, start.message, 2, opts.json);
    return;
  }
  const end = parseOptionalAt(opts.end, false);
  if (!end.ok) {
    fail(end.code, end.message, 2, opts.json);
    return;
  }
  if (opts.id !== null && !ID_RE.test(opts.id)) {
    fail('ID_INVALID', `id 允许 ^[A-Za-z0-9._-]{1,80}$：${opts.id}`, 2, opts.json);
    return;
  }
  if (end.ms < start.ms) {
    fail('TIME_ORDER_INVALID', `区间结束早于开始：${end.iso} < ${start.iso}`, 1, opts.json);
    return;
  }
  withLedgerLock(opts, root, () => {
    const ledger = readLedger(root);
    if (!ledger.ok) {
      fail(ledger.code, ledger.message, 1, opts.json);
      return;
    }
    const id = opts.id ?? newId(ledger.records);
    const record = {
      type: 'interval',
      id,
      card: opts.card,
      phase: opts.phase,
      kind,
      start: start.iso,
      end: end.iso,
      source: opts.source ?? 'cli',
    };
    if (opts.label !== null) record.label = opts.label;
    const existing = ledger.records.find((entry) => entry.id === id);
    if (existing) {
      if (JSON.stringify(existing) === JSON.stringify(record)) {
        printRecord(opts, 'log', existing, 'NOOP');
        return;
      }
      fail('ID_CONFLICT', `id 已存在且内容不同：${id}`, 1, opts.json);
      return;
    }
    const appended = appendRecord(root, record);
    if (!appended.ok) {
      fail(appended.code, appended.message, 1, opts.json);
      return;
    }
    printRecord(opts, 'log', record);
  });
}

if (import.meta.main) main(process.argv.slice(2));
