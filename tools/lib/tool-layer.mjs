// tools/lib/tool-layer.mjs · R-012 v1 工具契约、只读适配、隐藏请求账与六个严格幂等写动作
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  absoluteGitDir,
  assertGit,
  changedPaths,
  git,
  messageOf,
  parentsOf,
  parseTrailers,
  repoRoot,
  resolveCommit,
  revList,
  shortSha,
} from './git.mjs';
import {
  ID_RE,
  LEDGER_PATH,
  acquireLedgerLock,
  normalizeKind,
  normalizeTimestamp,
  openPhaseFor,
  readLedger,
} from './timing.mjs';
import {
  applyStage,
  checkStage,
  orderedChanges,
  stagedChanges,
  indexIsClean,
  parseManifest,
  planStage,
  stagedBlobs,
  validatePaths,
} from './stage.mjs';
import { buildMessage, buildSubject, commitBatch, validateFields } from './commit.mjs';
import {
  ARCHIVE_BRANCH,
  ARCHIVE_REF,
  exportArchive,
  findArchiveLocator,
  listArchive,
  verifyIndex,
  verifyRecordTree,
} from './archive.mjs';
import { RECEIPT_KEYS, scopeSha } from './receipts.mjs';

const CONTRACT_FILE = fileURLToPath(new URL('../contracts/roadbook.v1.json', import.meta.url));
const CONTRACT = JSON.parse(fs.readFileSync(CONTRACT_FILE, 'utf8'));
const ACTIONS = new Map(CONTRACT.actions.map((action) => [action.name, action]));
const REQUEST_ID_RE = new RegExp(CONTRACT.requestIdPattern);

export class ToolError extends Error {
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'ToolError';
    this.code = code;
    this.details = options.details;
    this.exitCode = options.exitCode ?? 1;
  }
}

export function getContract() {
  return CONTRACT;
}

function crashPoint(name) {
  if (process.env.ROADBOOK_TEST_CRASH_AT === name) {
    process.kill(process.pid, 'SIGKILL');
  }
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function stableId(requestId) {
  return `api-${sha256(requestId).slice(0, 32)}`;
}

function typeMatches(type, value) {
  if (type === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);
  if (type === 'array') return Array.isArray(value);
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'null') return value === null;
  return typeof value === type;
}

/** 只实现契约用到的 JSON Schema 子集；未知关键字不进契约。 */
function validateSchema(schema, value, at = '$') {
  const errors = [];
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((type) => typeMatches(type, value))) {
      errors.push(`${at}: 应为 ${types.join('|')}`);
      return errors;
    }
  }
  if (schema.enum && !schema.enum.some((item) => item === value)) errors.push(`${at}: 不在允许值内`);
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${at}: 过短`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${at}: 过长`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${at}: 不符合格式`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${at}: 元素过少`);
    if (schema.items) value.forEach((item, index) => errors.push(...validateSchema(schema.items, item, `${at}[${index}]`)));
  }
  if (typeMatches('object', value)) {
    const props = schema.properties ?? {};
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(value, key)) errors.push(`${at}.${key}: 必填`);
    }
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(props, key)) errors.push(...validateSchema(props[key], item, `${at}.${key}`));
      else if (schema.additionalProperties === false) errors.push(`${at}.${key}: 不允许的字段`);
    }
  }
  return errors;
}

function fail(code, message, options = {}) {
  return { ok: false, code, message, ...(options.details === undefined ? {} : { details: options.details }) };
}

function ok(data) {
  return { ok: true, data };
}

// ---------------------------------------------------------------------------
// 只读动作：复用已发布 CLI 的 --json，包装为 v1 信封；不写真实仓库。
// ---------------------------------------------------------------------------

function gitEnv() {
  return process.versions.electron ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env;
}

function readInvocation(action, params) {
  switch (action) {
    case 'gate.check': {
      const args = ['--json'];
      if (params.skipTests === true) args.push('--skip-tests');
      if (params.testDir !== undefined) args.push('--test-dir', params.testDir);
      return { script: 'gate.mjs', args, withCwd: true };
    }
    case 'docs.doctor': return { script: 'docs.mjs', args: ['doctor', '--json'], withCwd: true };
    case 'flow.get': return { script: 'flow.mjs', args: ['--card', params.card, '--json'], withCwd: true };
    case 'trace.get': {
      if (params.cycle !== undefined && params.all === true) throw new ToolError('INVALID_REQUEST', 'cycle 与 all 不能同时使用', { exitCode: 2 });
      const args = ['--json'];
      if (params.all === true) args.push('--all');
      else if (params.cycle !== undefined) args.push('--cycle', params.cycle);
      return { script: 'trace.mjs', args, withCwd: true };
    }
    case 'diagram.get': {
      if (params.phase !== undefined && params.stage !== undefined) throw new ToolError('INVALID_REQUEST', 'phase 与 stage 不能同时使用', { exitCode: 2 });
      const args = ['--json'];
      if (params.phase !== undefined) args.push('--phase', params.phase);
      else if (params.stage !== undefined) args.push('--stage', params.stage);
      return { script: 'diagram.mjs', args, withCwd: false };
    }
    case 'release.check': {
      const args = ['check', '--tag', params.tag, '--reviewed-head', params.reviewedHead, '--json'];
      if (params.bundle !== undefined) args.push('--bundle', params.bundle);
      return { script: 'release.mjs', args, withCwd: true };
    }
    case 'receipt.verify': {
      if (params.range !== undefined && params.rev !== undefined) throw new ToolError('INVALID_REQUEST', 'range 与 rev 不能同时使用', { exitCode: 2 });
      const args = ['verify'];
      if (params.range !== undefined) args.push('--range', params.range);
      else args.push('--rev', params.rev ?? 'HEAD');
      args.push('--json');
      return { script: 'receipt.mjs', args, withCwd: true };
    }
    case 'receipt.show': return { script: 'receipt.mjs', args: ['show', '--rev', params.rev ?? 'HEAD', '--json'], withCwd: true };
    case 'receipt.stagePreview':
      return { script: 'receipt.mjs', args: ['stage', '--manifest', '-', '--dry-run', '--json'], withCwd: true, input: params.manifest };
    case 'archive.list': return { script: 'archive.mjs', args: ['list', '--json'], withCwd: true };
    case 'archive.show': {
      const args = ['show', '--card', params.card, '--json'];
      if (params.file !== undefined) args.push('--file', params.file);
      return { script: 'archive.mjs', args, withCwd: true };
    }
    case 'archive.verify': {
      const hasTag = params.tag !== undefined;
      const all = params.all === true;
      if (hasTag === all) throw new ToolError('INVALID_REQUEST', 'tag 与 all=true 必须且只能给一个', { exitCode: 2 });
      return { script: 'archive.mjs', args: ['verify', ...(all ? ['--all'] : ['--tag', params.tag]), '--json'], withCwd: true };
    }
    case 'timing.report': return { script: 'timing.mjs', args: ['report', '--card', params.card, '--json'], withCwd: true };
    default: throw new ToolError('UNKNOWN_ACTION', `未知动作：${action}`, { exitCode: 2 });
  }
}

function executeRead(root, action, params) {
  const spec = readInvocation(action, params);
  const script = fileURLToPath(new URL(`../${spec.script}`, import.meta.url));
  const args = [script, ...spec.args, ...(spec.withCwd ? ['--cwd', root] : [])];
  const proc = spawnSync(process.execPath, args, {
    cwd: root,
    encoding: 'utf8',
    input: spec.input,
    env: gitEnv(),
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });
  let parsed = null;
  try {
    const text = (proc.stdout ?? '').trim();
    if (text) parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  if (proc.status === 0 && parsed && parsed.ok === true) return ok(parsed);
  const exitCode = proc.status === 2 ? 2 : 1;
  if (parsed && parsed.ok === false) {
    const code = typeof parsed.code === 'string' ? parsed.code : (typeof parsed.fatal === 'string' ? parsed.fatal : 'TOOL_FAILED');
    const message = parsed.message ?? parsed.detail ?? parsed.code ?? `${action} 失败`;
    throw new ToolError(code, String(message), { exitCode, details: parsed });
  }
  const diagnostic = (proc.stderr || proc.stdout || proc.error?.message || `${action} 无输出`).trim().slice(0, 1000);
  throw new ToolError(proc.status === 2 ? 'TOOL_USAGE_ERROR' : 'TOOL_FAILED', diagnostic, { exitCode, details: { exit: proc.status } });
}

// ---------------------------------------------------------------------------
// 隐藏请求账：.git/roadbook-2g/requests/<sha256(requestId)>.json
// ---------------------------------------------------------------------------

function journalDir(root) {
  const gitDir = absoluteGitDir(root);
  if (!gitDir) throw new ToolError('NOT_A_REPO', '找不到 Git 目录', { exitCode: 2 });
  return path.join(gitDir, 'roadbook-2g', 'requests');
}

// Serialize target selection in the caller's git-dir, before touching the
// selected repository. Release before acquiring the destination lock.
function bindTarget(caller, root, requestId, timeoutMs) {
  const directory = path.join(journalDir(caller), '..', 'bindings');
  const key = sha256(requestId);
  const file = path.join(directory, key);
  const target = sha256(journalDir(root));
  if (!fs.existsSync(file)) {
    const lock = acquireLedgerLock(caller, { timeoutMs });
    if (!lock.ok) throw new ToolError(lock.code === 'LEDGER_LOCKED' ? 'IDEMPOTENCY_IN_PROGRESS' : 'STATE_LOCK_FAILED', lock.message);
    try {
      if (!fs.existsSync(file)) writeJsonAtomic(file, { key, target });
    } finally {
      lock.release();
    }
  }
  let saved;
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* fail closed */ }
  if (saved?.key !== key || !/^[a-f0-9]{64}$/.test(saved.target)) {
    throw new ToolError('STATE_CORRUPT', '请求与目标仓库的绑定损坏');
  }
  if (saved.target !== target) throw new ToolError('IDEMPOTENCY_CONFLICT', '请求已绑定其他目标仓库');
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomUUID()}`;
  const fd = fs.openSync(tmp, 'wx', 0o600);
  try {
    fs.writeFileSync(fd, `${JSON.stringify(value)}\n`, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

function readJournalRecord(root, requestId) {
  const file = path.join(journalDir(root), `${sha256(requestId)}.json`);
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err?.code === 'ENOENT') return null;
    throw new ToolError('STATE_CORRUPT', `读不到幂等记录：${err.message}`);
  }
  let record;
  try {
    const { checksum, ...payload } = JSON.parse(raw);
    if (checksum !== sha256(JSON.stringify(payload)) || payload.repository !== sha256(journalDir(root))) {
      throw new Error('内容校验失败或目标仓库已变');
    }
    record = payload;
    if (!record || record.version !== 1 || record.requestId !== requestId) throw new Error('身份不符');
    if (!['prepared', 'done'].includes(record.state) || typeof record.action !== 'string' || typeof record.fingerprint !== 'string') throw new Error('字段不合法');
    if (!record.intent || typeof record.intent !== 'object') throw new Error('缺 intent');
    if (record.state === 'done' && (!record.response || typeof record.response !== 'object')) throw new Error('缺 response');
  } catch (err) {
    throw new ToolError('STATE_CORRUPT', `幂等记录损坏：${err.message}`);
  }
  return record;
}

function saveRecord(file, record) {
  writeJsonAtomic(file, { ...record, checksum: sha256(JSON.stringify(record)) });
}

function formatRequestError(err) {
  if (err instanceof ToolError) return { code: err.code, message: err.message, details: err.details, exitCode: err.exitCode };
  return { code: 'INTERNAL_ERROR', message: String(err?.message ?? err), details: undefined, exitCode: 1 };
}

function errorEnvelope(action, requestId, err) {
  const info = formatRequestError(err);
  const envelope = { contractVersion: 1, ok: false };
  if (typeof action === 'string') envelope.action = action;
  if (typeof requestId === 'string') envelope.requestId = requestId;
  envelope.error = { code: info.code, message: info.message };
  if (info.details !== undefined) envelope.error.details = info.details;
  return { envelope, exitCode: info.exitCode };
}

// ---------------------------------------------------------------------------
// 写动作 A：计时 start / stop / log（锁内原子发布整本新文件，保留旧前缀字节）
// ---------------------------------------------------------------------------

function atIso(value) {
  if (value === undefined) return new Date(Date.now()).toISOString();
  const parsed = normalizeTimestamp(value);
  if (!parsed.ok) throw new ToolError('TIMESTAMP_INVALID', parsed.message, { exitCode: 2 });
  return parsed.iso;
}

function ledgerTool(root) {
  const ledger = readLedger(root);
  if (!ledger.ok) throw new ToolError(ledger.code, ledger.message, { details: ledger });
  return ledger;
}

function timingSpillDir(root) {
  const gitDir = absoluteGitDir(root);
  if (!gitDir) throw new ToolError('NOT_A_REPO', '找不到 Git 目录', { exitCode: 2 });
  return path.join(gitDir, 'roadbook-2g', 'tmp');
}

// Runs under the repository write lock before a timing write. The spill directory is
// private to this layer inside the actual git-dir, so name-only cleanup cannot touch
// user files in the worktree.
function cleanStaleTimingTemps(root) {
  try {
    const spillDir = timingSpillDir(root);
    for (const name of fs.readdirSync(spillDir)) {
      if (/^ledger-[a-f0-9]{24}\.tmp$/.test(name)) fs.rmSync(path.join(spillDir, name), { force: true });
    }
  } catch { /* no spill directory yet */ }
}

function atomicAppendLedger(root, raw, record, tempKey) {
  const target = path.join(root, LEDGER_PATH);
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true });
  const spillDir = timingSpillDir(root);
  fs.mkdirSync(spillDir, { recursive: true });
  const tmp = path.join(spillDir, `ledger-${tempKey}.tmp`);
  fs.rmSync(tmp, { force: true });
  const fd = fs.openSync(tmp, 'wx', 0o600);
  try {
    fs.writeFileSync(fd, `${raw}${JSON.stringify(record)}\n`, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  crashPoint('timing-before-ledger-rename');
  try {
    fs.renameSync(tmp, target);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

function timingPrepare(root, action, params, requestId) {
  const ledger = ledgerTool(root);
  const card = params.card;
  const phase = params.phase;
  if (action === 'timing.start') {
    const at = atIso(params.at);
    const open = openPhaseFor(ledger.records, card);
    if (open) throw new ToolError('PHASE_ALREADY_OPEN', `${card} 已有未闭合阶段 ${open.phase}（${open.at}）`);
    const record = { type: 'phase_start', id: stableId(requestId), card, phase, at };
    return { record, tempKey: sha256(requestId).slice(0, 24) };
  }
  if (action === 'timing.stop') {
    const at = atIso(params.at);
    const parsed = normalizeTimestamp(at);
    const open = openPhaseFor(ledger.records, card);
    if (!open) throw new ToolError('NO_OPEN_PHASE', `${card} 没有打开的阶段`);
    if (open.phase !== phase) throw new ToolError('PHASE_NOT_OPEN', `${card} 当前打开的是 ${open.phase}，不是 ${phase}`);
    if (parsed.ms < open.atMs) throw new ToolError('TIME_ORDER_INVALID', `结束时间早于开始时间：${at} < ${open.at}`);
    const record = { type: 'phase_end', id: stableId(requestId), card, phase, at, closes: open.id };
    return { record, tempKey: sha256(requestId).slice(0, 24) };
  }
  const kind = normalizeKind(params.kind);
  if (!kind) throw new ToolError('KIND_INVALID', `kind 不合法：${String(params.kind ?? '')}`, { exitCode: 2 });
  const start = normalizeTimestamp(params.start);
  const end = normalizeTimestamp(params.end);
  if (!start.ok || !end.ok) throw new ToolError('TIMESTAMP_INVALID', !start.ok ? start.message : end.message, { exitCode: 2 });
  if (end.ms < start.ms) throw new ToolError('TIME_ORDER_INVALID', `区间结束早于开始：${end.iso} < ${start.iso}`);
  if (params.id !== undefined && !ID_RE.test(params.id)) throw new ToolError('ID_INVALID', `id 不合法：${params.id}`, { exitCode: 2 });
  if (params.label !== undefined && (typeof params.label !== 'string' || params.label.trim() === '' || params.label.length > 120)) {
    throw new ToolError('LABEL_INVALID', 'label 必须非空且不超过 120 字符', { exitCode: 2 });
  }
  if (params.source !== undefined && (typeof params.source !== 'string' || params.source.trim() === '' || params.source.length > 80)) {
    throw new ToolError('SOURCE_INVALID', 'source 必须非空且不超过 80 字符', { exitCode: 2 });
  }
  const id = params.id ?? stableId(requestId);
  const record = {
    type: 'interval', id, card, phase, kind,
    start: start.iso, end: end.iso, source: params.source ?? 'cli',
  };
  if (params.label !== undefined) record.label = params.label;
  let preexisting = false;
  const existing = ledger.records.find((entry) => entry.id === id);
  if (existing) {
    if (JSON.stringify(existing) !== JSON.stringify(record)) throw new ToolError('ID_CONFLICT', `id 已存在且内容不同：${id}`);
    preexisting = true;
  }
  return { record, preexisting, tempKey: sha256(requestId).slice(0, 24) };
}

function timingExecute(root, action, intent) {
  cleanStaleTimingTemps(root);
  const ledger = ledgerTool(root);
  const existing = ledger.records.find((entry) => entry.id === intent.record.id);
  if (existing) {
    if (JSON.stringify(existing) !== JSON.stringify(intent.record)) return fail('ID_CONFLICT', `id 已存在且内容不同：${intent.record.id}`);
    const code = action === 'timing.log' && intent.preexisting === true ? 'NOOP' : 'OK';
    return ok({ code, record: existing });
  }
  try {
    atomicAppendLedger(root, ledger.raw, intent.record, intent.tempKey);
  } catch (err) {
    return fail('LEDGER_WRITE_FAILED', `写账本失败：${err?.message ?? String(err)}`);
  }
  return ok({ code: 'OK', record: intent.record });
}

function timingRecover(root, action, intent) {
  let ledger;
  try {
    ledger = ledgerTool(root);
  } catch (err) {
    return { status: 'conflict', message: err.message };
  }
  const existing = ledger.records.find((entry) => entry.id === intent.record.id);
  if (existing) {
    if (JSON.stringify(existing) !== JSON.stringify(intent.record)) return { status: 'conflict', message: '同名计时记录内容不同' };
    const code = action === 'timing.log' && intent.preexisting === true ? 'NOOP' : 'OK';
    return { status: 'applied', data: { code, record: existing } };
  }
  if (intent.preexisting === true) return { status: 'conflict', message: '原先已存在的业务 id 记录消失' };
  if (action === 'timing.start' && openPhaseFor(ledger.records, intent.record.card)) {
    return { status: 'conflict', message: '该卡已被其他请求打开' };
  }
  if (action === 'timing.stop') {
    const open = openPhaseFor(ledger.records, intent.record.card);
    if (!open || open.id !== intent.record.closes || open.phase !== intent.record.phase) {
      return { status: 'conflict', message: '待关闭的阶段已变化，不能用旧意图再关闭一次' };
    }
  }
  return { status: 'retry' };
}

// ---------------------------------------------------------------------------
// 写动作 B：receipt.stage（同一期望树反复应用是幂等的；索引由 Git 原子维护）
// ---------------------------------------------------------------------------

function stagePrepare(root, params) {
  const { paths, problems } = parseManifest(params.manifest);
  if (problems.length > 0) throw new ToolError(problems[0].code, '清单不合规', { details: { problems } });
  const checked = validatePaths(root, paths);
  if (!checked.ok) throw new ToolError(checked.problems[0].code, '清单里有不可提交的路径', { details: { problems: checked.problems } });
  const head = resolveCommit(root, 'HEAD');
  if (!indexIsClean(root, head)) throw new ToolError('INDEX_DIRTY', '索引里已有暂存内容，回滚无法证明正确');
  const plan = planStage(root, paths, head);
  if (!plan.ok) throw new ToolError(plan.code, plan.detail ?? '预演失败');
  const gitVersion = assertGit(root);
  return { paths, head, expectTree: plan.tree, previewChanges: plan.changes, gitText: gitVersion.text };
}

function stageData(intent, applied) {
  return {
    code: 'OK', phase: 'stage', dryRun: false, git: intent.gitText,
    tree: applied.tree, changes: applied.changes, blobs: Object.fromEntries(applied.blobs),
  };
}

function stageExecute(root, intent) {
  const head = resolveCommit(root, 'HEAD');
  if (head !== intent.head) return fail('STAGED_CHANGED', 'HEAD 在预演与暂存之间发生变化');
  const applied = applyStage(root, intent.paths, intent.head, intent.expectTree);
  if (!applied.ok) return fail(applied.code, applied.detail ?? '暂存失败', { details: applied });
  return ok(stageData(intent, applied));
}

function verifyPreview(intent, changes) {
  if (canonicalJson(changes) !== canonicalJson(orderedChanges(intent.previewChanges))) {
    throw new ToolError('STATE_CORRUPT', '暂存预演变更与目标树不符');
  }
}

function stageRecover(root, intent) {
  if (resolveCommit(root, 'HEAD') !== intent.head) return { status: 'conflict', message: '基线 HEAD 已变化' };
  const currentTree = git(['write-tree'], { cwd: root }).out.trim();
  if (currentTree === intent.expectTree) {
    const changes = stagedChanges(root, intent.head);
    if (!changes) return { status: 'conflict', message: '读不到索引变更' };
    verifyPreview(intent, changes);
    const checked = checkStage(intent.paths, changes, currentTree, intent.expectTree);
    if (!checked.ok) return { status: 'failed', result: fail(checked.code, checked.detail, { details: checked }) };
    return { status: 'applied', data: stageData(intent, { ...checked, blobs: stagedBlobs(root, intent.paths) }) };
  }
  if (!indexIsClean(root, intent.head)) return { status: 'conflict', message: '索引已被其他操作改动' };
  const plan = planStage(root, intent.paths, intent.head);
  if (!plan.ok || plan.tree !== intent.expectTree) return { status: 'conflict', message: '工作树与原先清单不符' };
  verifyPreview(intent, plan.changes);
  return { status: 'retry' };
}

// ---------------------------------------------------------------------------
// 写动作 C：receipt.commit（恢复靠 Git 历史中的原作者 Card+Batch+Anchor+树）
// ---------------------------------------------------------------------------

function commitPrepare(root, params) {
  const fields = {
    card: params.card, batch: params.batch, type: params.type, scope: params.scope,
    summary: params.summary, gate: params.gate, body: params.body ?? '',
  };
  const problems = validateFields(fields);
  if (problems.length > 0) throw new ToolError('MESSAGE_INVALID', '字段不合规', { details: { problems } });
  const gitVersion = assertGit(root);
  const branch = git(['symbolic-ref', '-q', 'HEAD'], { cwd: root }).out.trim();
  return { fields, branch, expectTree: params.expectTree, baseHead: resolveCommit(root, 'HEAD'), gitText: gitVersion.text };
}

function commitData(intent, result) {
  const data = {
    code: result.code, phase: 'commit', git: intent.gitText, commit: result.commit,
    short: result.short, tree: result.tree, detail: result.message ?? null,
  };
  if (result.receipt) data.receipt = result.receipt;
  if (result.changes) data.changes = orderedChanges(result.changes);
  return data;
}

function commitExecute(root, intent) {
  const result = commitBatch(root, intent.fields, intent.expectTree);
  if (result.code === 'COMMIT_REJECTED') crashPoint('commit-before-ref');
  if (result.code === 'POST_COMMIT_MISMATCH') {
    throw new ToolError('RECOVERY_CONFLICT', '提交回读不一致，保留原始意图', { details: result });
  }
  if (!result.ok) return fail(result.code, result.detail ?? '提交失败', { details: { problems: result.problems ?? [] } });
  return ok(commitData(intent, result));
}

function commitRecover(root, intent) {
  const head = resolveCommit(root, 'HEAD');
  if (git(['symbolic-ref', '-q', 'HEAD'], { cwd: root }).out.trim() !== intent.branch) {
    return { status: 'conflict', message: '分支已切换' };
  }
  if (head === intent.baseHead) {
    if (git(['write-tree'], { cwd: root }).out.trim() !== intent.expectTree) {
      return { status: 'conflict', message: '待提交的索引已变化' };
    }
    return { status: 'retry' };
  }
  if (!head) return { status: 'conflict', message: 'HEAD 丢失' };
  if (intent.baseHead) {
    const anc = git(['merge-base', '--is-ancestor', intent.baseHead, head], { cwd: root });
    if (anc.code !== 0) return { status: 'conflict', message: '当前 HEAD 不继承提交前基线' };
  }
  const range = intent.baseHead ? `${intent.baseHead}..${head}` : 'HEAD';
  const commits = revList(root, range) ?? [];
  const wantedSubject = buildSubject(intent.fields);
  const anchor = intent.baseHead ?? 'root';
  for (const sha of commits) {
    let message;
    try { message = messageOf(root, sha); } catch { continue; }
    const trailers = {};
    for (const pair of parseTrailers(root, message)) trailers[pair.key] = pair.value;
    if (trailers['Roadbook-Card'] !== intent.fields.card || trailers['Roadbook-Batch'] !== intent.fields.batch) continue;
    if (trailers['Roadbook-Anchor'] !== anchor || trailers['Roadbook-Gate'] !== intent.fields.gate) continue;
    if ((message.split('\n')[0] ?? '').trim() !== wantedSubject) continue;
    const tree = git(['rev-parse', `${sha}^{tree}`], { cwd: root }).out.trim();
    if (tree !== intent.expectTree) continue;
    const changes = changedPaths(root, sha);
    if (trailers['Roadbook-Scope-Sha'] !== scopeSha(changes.map((entry) => entry.path))) continue;
    const receipt = {};
    for (const key of RECEIPT_KEYS) receipt[key] = trailers[key];
    if (message.trimEnd() !== buildMessage(intent.fields, receipt).trimEnd()) continue;
    const parents = parentsOf(root, sha);
    if (!parents || parents.length !== (intent.baseHead ? 1 : 0) || (parents[0] ?? null) !== intent.baseHead) continue;
    return {
      status: 'applied',
      data: commitData(intent, {
        code: 'OK', commit: sha, short: shortSha(root, sha), tree, receipt, changes,
      }),
    };
  }
  return { status: 'conflict', message: 'HEAD 已前进但找不到本请求对应的回执提交' };
}

// ---------------------------------------------------------------------------
// 写动作 D：archive.export（update-ref 条件推进；重试同内容本就是 NOOP）
// ---------------------------------------------------------------------------

function validOwner(owner) {
  return typeof owner === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(owner);
}

function archivePrepare(root, params) {
  const sources = params.sources.map(source => {
    const sha = resolveCommit(root, source);
    if (!sha) throw new ToolError('ARCHIVE_SOURCE_UNRESOLVED', '源提交不可解析：' + source);
    return sha;
  });
  return { card: params.card, version: params.version, sources, owner: crypto.randomUUID(), oldTip: resolveCommit(root, ARCHIVE_REF) ?? null };
}

function archiveData(result) {
  return {
    code: result.code, card: result.card, version: result.version, docsCommit: result.docsCommit,
    branch: result.branch ?? ARCHIVE_BRANCH, parent: result.parent ?? null, manifest: result.manifest,
  };
}

function archiveExecute(root, intent) {
  const result = exportArchive(root, { card: intent.card, version: intent.version, sources: intent.sources },
    intent.owner && 'roadbook-export ' + intent.owner);
  if (!result.ok) return fail(result.code ?? 'ARCHIVE_FAILED', result.message ?? '归档操作失败', { details: result });
  return ok(archiveData(result));
}

function archiveTreeFiles(root, rev) {
  const listing = git(['ls-tree', '-r', '-z', rev], { cwd: root });
  if (listing.code !== 0) return null;
  const files = new Map();
  for (const entry of listing.out.split('\0')) {
    if (!entry) continue;
    const tab = entry.indexOf('\t');
    if (tab < 0) return null;
    files.set(entry.slice(tab + 1), entry.slice(0, tab));
  }
  return files;
}

// True only when every commit after fromTip is a normal archive append: one new card
// directory, a consistent index, and every pre-existing archive file left byte-identical.
function archiveOnlyAppended(root, fromTip, toTip) {
  const commits = revList(root, fromTip ? `${fromTip}..${toTip}` : toTip);
  if (!commits || (fromTip && commits.length === 0)) return false;
  let parent = fromTip;
  for (const sha of commits) {
    const parents = parentsOf(root, sha);
    if (!parents || parents.length !== (parent ? 1 : 0) || (parent && parents[0] !== parent)) return false;
    const subject = git(['log', '-1', '--format=%s', sha], { cwd: root });
    const match = subject.code === 0 ? /^archive\((R-\d{3})\): (v\d+\.\d+\.\d+)$/.exec(subject.out.trim()) : null;
    if (!match) return false;
    const [, card, version] = match;
    const before = parent ? archiveTreeFiles(root, parent) : new Map();
    const after = archiveTreeFiles(root, sha);
    if (!after || !after.has('index.json')) return false;
    for (const [file, signature] of before) {
      if (file === 'index.json') continue;
      if (after.get(file) !== signature) return false;
    }
    if (before.has(`${card}/manifest.json`) || !after.has(`${card}/manifest.json`)) return false;
    for (const file of after.keys()) {
      if (before.has(file) || file === 'index.json') continue;
      if (!file.startsWith(`${card}/`)) return false;
    }
    const manifests = [];
    for (const file of after.keys()) {
      const cardMatch = /^(R-\d{3})\/manifest\.json$/.exec(file);
      if (!cardMatch) continue;
      const text = git(['show', `${sha}:${file}`], { cwd: root });
      if (text.code !== 0) return false;
      let manifest;
      try { manifest = JSON.parse(text.out); } catch { return false; }
      if (!manifest || manifest.card !== cardMatch[1] || manifest.format !== 1) return false;
      manifests.push(manifest);
    }
    if (!verifyIndex(root, sha, manifests).ok) return false;
    const added = manifests.find(item => item.card === card);
    if (!added || added.version !== version) return false;
    if (!verifyRecordTree(root, sha, card, added).ok) return false;
    parent = sha;
  }
  if (parent !== toTip) return false;
  const state = listArchive(root);
  return Boolean(state.ok && state.tip === toTip);
}

// executeWrite persists a replacement intent before attempting the append.
function archiveRetry(intent, oldTip) {
  if (intent.owner && oldTip === intent.oldTip) return { status: 'retry' };
  return { status: 'retry', intent: { ...intent, oldTip, owner: intent.owner ?? crypto.randomUUID() } };
}

function archiveRecover(root, intent) {
  const current = resolveCommit(root, ARCHIVE_REF);
  if (current === intent.oldTip) return archiveRetry(intent, current);
  if (!current) return { status: 'conflict', message: '归档分支被移除' };
  let appended = false;
  try { appended = archiveOnlyAppended(root, intent.oldTip, current); } catch { appended = false; }
  if (!appended) {
    return { status: 'conflict', message: '归档分支发生了非追加变化' };
  }
  const state = listArchive(root);
  if (!state.ok) return { status: 'conflict', message: state.message ?? '归档状态损坏' };
  const locator = findArchiveLocator(root, intent.card, intent.version);
  if (!locator) {
    if (state.records.some(record => record.card === intent.card)) {
      return { status: 'conflict', message: '归档已有该需求的不同版本或内容' };
    }
    // This intent had no effect; peers only appended to the archive. Keep the
    // intent and advance its baseline so execution can append once on the new tip.
    return archiveRetry(intent, current);
  }
  const result = exportArchive(root, { card: intent.card, version: intent.version, sources: intent.sources });
  if (!result.ok || result.code !== 'NOOP' || result.docsCommit !== current) {
    return { status: 'conflict', message: '归档与意图不一致' };
  }
  const noop = { status: 'applied', data: archiveData(result) };
  // A target already present at prepare time cannot be this request's append.
  if (intent.oldTip && git(['merge-base', '--is-ancestor', locator.docsCommit, intent.oldTip], { cwd: root }).code === 0) {
    return noop;
  }
  const unknown = { status: 'conflict', message: '无法确认归档追加归属' };
  if (!intent.owner) return unknown;
  const log = git(['reflog', 'show', '--format=%H%x09%gs', ARCHIVE_REF], { cwd: root });
  const updates = log.out.split('\n').filter(line => line.startsWith(locator.docsCommit + '\t'));
  if (log.code !== 0 || updates.length !== 1) return unknown;
  const message = updates[0].slice(locator.docsCommit.length + 1);
  // Direct exportArchive uses update-ref without a message.
  if (message === '') return noop;
  const owner = /^roadbook-export (.+)$/.exec(message)?.[1];
  if (!validOwner(owner)) return unknown;
  if (owner !== intent.owner) return noop;
  const parents = parentsOf(root, locator.docsCommit);
  if (!parents || parents.length > 1) return unknown;
  return { status: 'applied', data: archiveData({ ...result, code: 'CREATED', docsCommit: locator.docsCommit, parent: parents[0] ?? null }) };
}

const WRITE_HANDLERS = {
  'timing.start': { prepare: (root, params, id) => timingPrepare(root, 'timing.start', params, id), execute: (root, _params, intent) => timingExecute(root, 'timing.start', intent), recover: (root, _params, intent) => timingRecover(root, 'timing.start', intent) },
  'timing.stop': { prepare: (root, params, id) => timingPrepare(root, 'timing.stop', params, id), execute: (root, _params, intent) => timingExecute(root, 'timing.stop', intent), recover: (root, _params, intent) => timingRecover(root, 'timing.stop', intent) },
  'timing.log': { prepare: (root, params, id) => timingPrepare(root, 'timing.log', params, id), execute: (root, _params, intent) => timingExecute(root, 'timing.log', intent), recover: (root, _params, intent) => timingRecover(root, 'timing.log', intent) },
  'receipt.stage': { prepare: stagePrepare, execute: (root, _params, intent) => stageExecute(root, intent), recover: (root, _params, intent) => stageRecover(root, intent) },
  'receipt.commit': { prepare: commitPrepare, execute: (root, _params, intent) => commitExecute(root, intent), recover: (root, _params, intent) => commitRecover(root, intent) },
  'archive.export': { prepare: archivePrepare, execute: (root, _params, intent) => archiveExecute(root, intent), recover: (root, _params, intent) => archiveRecover(root, intent) },
};

// Re-validate durable intent before replay or recovery, even for a valid checksum.
function validIntent({ action, intent, requestId, state, response }, params) {
  const oid = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
  const baseline = value => value === null || oid(value);
  const same = (a, b) => canonicalJson(a) === canonicalJson(b);
  if (action === 'archive.export') {
    return intent.card === params.card && intent.version === params.version && baseline(intent.oldTip)
      && Array.isArray(intent.sources) && intent.sources.length === params.sources.length
      && intent.sources.every((sha, i) => oid(sha) && (!oid(params.sources[i]) || params.sources[i] === sha))
      && (intent.owner === undefined || validOwner(intent.owner));
  }
  if (action === 'receipt.stage') {
    const tree = intent.expectTree;
    return typeof tree === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(tree)
      && (intent.head === null || (typeof intent.head === 'string' && intent.head.length === tree.length && /^[0-9a-f]+$/.test(intent.head)))
      && typeof intent.gitText === 'string'
      && same(intent.paths, parseManifest(params.manifest).paths) && Array.isArray(intent.previewChanges)
      && intent.previewChanges.every(c => typeof c?.status === 'string' && intent.paths.includes(c.path))
      && (state !== 'done' || (response.tree === tree && Array.isArray(response.changes)
        && response.changes.every(c => typeof c?.path === 'string')
        && same(orderedChanges(response.changes), orderedChanges(intent.previewChanges))));
  }
  if (action === 'receipt.commit') {
    const { expectTree, ...fields } = params;
    return intent.expectTree === expectTree && baseline(intent.baseHead) && typeof intent.branch === 'string'
      && typeof intent.gitText === 'string' && same(intent.fields, { body: '', ...fields });
  }
  const r = intent.record;
  if (!r || r.card !== params.card || r.phase !== params.phase || r.id !== (params.id ?? stableId(requestId))
      || intent.tempKey !== sha256(requestId).slice(0, 24)) return false;
  if (action === 'timing.log') {
    const expected = { type: 'interval', id: r.id, card: params.card, phase: params.phase,
      kind: normalizeKind(params.kind), start: normalizeTimestamp(params.start).iso,
      end: normalizeTimestamp(params.end).iso, source: params.source ?? 'cli' };
    if (params.label !== undefined) expected.label = params.label;
    return typeof intent.preexisting === 'boolean' && same(r, expected);
  }
  const at = normalizeTimestamp(params.at ?? r.at);
  if (!at.ok || r.at !== at.iso) return false;
  const expected = { id: r.id, card: params.card, phase: params.phase, at: at.iso };
  if (action === 'timing.start') return same(r, { ...expected, type: 'phase_start' });
  return typeof r.closes === 'string' && ID_RE.test(r.closes)
    && same(r, { ...expected, type: 'phase_end', closes: r.closes });
}

function executeWrite(root, action, params, requestId, timeoutMs) {
  const handler = WRITE_HANDLERS[action];
  if (!handler) throw new ToolError('UNKNOWN_ACTION', `动作没有写处理器：${action}`, { exitCode: 2 });
  const lock = acquireLedgerLock(root, { timeoutMs });
  if (!lock.ok) {
    if (lock.code === 'LEDGER_LOCKED') throw new ToolError('IDEMPOTENCY_IN_PROGRESS', '同一仓库已有写事务在进行，等待超时', { details: { cause: lock.code } });
    throw new ToolError('STATE_LOCK_FAILED', lock.message ?? '无法取得写事务锁');
  }
  try {
    const dir = journalDir(root);
    fs.mkdirSync(dir, { recursive: true });
    const fingerprint = sha256(canonicalJson({ action, params }));
    const file = path.join(dir, `${sha256(requestId)}.json`);
    let record = readJournalRecord(root, requestId);
    let recovered = false;
    let intent;
    let failure;
    if (record) {
      if (record.action !== action || record.fingerprint !== fingerprint) {
        throw new ToolError('IDEMPOTENCY_CONFLICT', `requestId 已用于不同请求：${requestId}`);
      }
      if (!validIntent(record, params)) throw new ToolError('STATE_CORRUPT', '幂等记录的意图与请求不符');
      if (record.state === 'done') {
        const data = record.response;
        if (action === 'receipt.stage' || (action === 'receipt.commit' && Array.isArray(data.changes))) {
          data.changes = orderedChanges(data.changes);
        }
        return { data, replayed: true };
      }
      const decision = handler.recover(root, params, record.intent);
      if (decision.status === 'applied') {
        const done = { ...record, state: 'done', response: decision.data };
        saveRecord(file, done);
        return { data: decision.data, replayed: true };
      }
      if (decision.status === 'conflict') {
        throw new ToolError('RECOVERY_CONFLICT', decision.message ?? '恢复所需事实与意图冲突', { details: { action, requestId } });
      }
      if (decision.status === 'failed') failure = decision.result;
      recovered = true;
      intent = decision.intent ?? record.intent;
      if (decision.intent) {
        record = { ...record, intent };
        saveRecord(file, record);
      }
    } else {
      intent = handler.prepare(root, params, requestId);
      record = { version: 1, repository: sha256(dir), requestId, action, fingerprint, state: 'prepared', intent };
      saveRecord(file, record);
      crashPoint('after-prepare');
    }
    const result = failure ?? handler.execute(root, params, intent);
    if (!result.ok) {
      try { fs.unlinkSync(file); } catch { /* 已无记录 */ }
      throw new ToolError(result.code, result.message, { details: result.details });
    }
    crashPoint('after-effect');
    saveRecord(file, { ...record, state: 'done', intent, response: result.data });
    crashPoint('after-done');
    return { data: result.data, replayed: recovered };
  } finally {
    lock.release();
  }
}

/**
 * 调用一个 v1 请求。返回 { envelope, exitCode }；不直接写 stdout，便于 CLI 与 DSH 工具共用。
 */
export function invokeRoadbook(request, options = {}) {
  const { cwd = process.cwd(), allowWrites = false } = options;
  let actionName = request && typeof request === 'object' && !Array.isArray(request) ? request.action : undefined;
  let requestId = request && typeof request === 'object' && !Array.isArray(request) ? request.requestId : undefined;
  try {
    if (!request || typeof request !== 'object' || Array.isArray(request)) throw new ToolError('INVALID_REQUEST', '请求必须是 JSON 对象', { exitCode: 2 });
    const requestProblems = [];
    for (const key of Object.keys(request)) if (!['contractVersion', 'action', 'params', 'requestId'].includes(key)) requestProblems.push(`$.${key}: 不允许的字段`);
    if (request.contractVersion !== 1) throw new ToolError('UNSUPPORTED_CONTRACT_VERSION', `只支持 contractVersion=1：${String(request.contractVersion)}`, { exitCode: 2 });
    if (typeof request.action !== 'string' || request.action === '') {
      throw new ToolError('INVALID_REQUEST', 'action 必须是非空字符串', { details: requestProblems.length ? { problems: requestProblems } : undefined, exitCode: 2 });
    }
    const action = ACTIONS.get(request.action);
    if (!action) throw new ToolError('UNKNOWN_ACTION', `未知动作：${request.action}`, { exitCode: 2 });
    const params = request.params;
    const paramProblems = validateSchema(action.paramsSchema, params, '$.params');
    if (requestProblems.length || paramProblems.length) throw new ToolError('INVALID_REQUEST', '请求不符合 v1 契约', { details: { problems: [...requestProblems, ...paramProblems] }, exitCode: 2 });
    if (request.requestId !== undefined && (typeof request.requestId !== 'string' || !REQUEST_ID_RE.test(request.requestId))) {
      throw new ToolError('INVALID_REQUEST_ID', 'requestId 必须匹配 ^[A-Za-z0-9._:-]{1,128}$', { exitCode: 1 });
    }
    if (action.kind === 'write') {
      if (!allowWrites) throw new ToolError('WRITES_DISABLED', '写动作未开启：CLI 需 --enable-writes，DSH 工具包需 allowWrites:true', { exitCode: 1 });
      if (request.requestId === undefined) throw new ToolError('REQUEST_ID_REQUIRED', '写动作必须提供 requestId', { exitCode: 1 });
    }
    let root;
    try {
      assertGit(cwd);
      root = repoRoot(cwd);
    } catch (err) {
      throw new ToolError('NOT_ROADBOOK_REPO', `不在 git 工作树：${cwd}（${err.message}）`, { exitCode: 2 });
    }
    if (!root) throw new ToolError('NOT_ROADBOOK_REPO', `不在 git 工作树：${cwd}`, { exitCode: 2 });
    const checked = data => {
      const problems = validateSchema(action.resultSchema, data, '$.data');
      if (problems.length) throw new ToolError('RESULT_INVALID', '结果与契约不符', { details: { problems } });
      return data;
    };
    if (action.kind === 'read') {
      const result = executeRead(root, action.name, params);
      return { envelope: { contractVersion: 1, ok: true, action: action.name, requestId: request.requestId ?? null, replayed: false, data: checked(result.data) }, exitCode: 0 };
    }
    const caller = options.callerCwd ? repoRoot(options.callerCwd) : null;
    bindTarget(caller ?? root, root, requestId, options.lockTimeoutMs);
    const wrote = executeWrite(root, action.name, params, requestId, options.lockTimeoutMs);
    return {
      envelope: { contractVersion: 1, ok: true, action: action.name, requestId: request.requestId, replayed: wrote.replayed, data: checked(wrote.data) },
      exitCode: 0,
    };
  } catch (err) {
    return errorEnvelope(actionName, requestId, err);
  }
}

export function describeToolLayer() {
  return CONTRACT;
}
