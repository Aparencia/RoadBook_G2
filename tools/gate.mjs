#!/usr/bin/env node
// tools/gate.mjs · 2G 唯一的"完成"入口：tests + 全历史回执 + 需求卡对账（兼容历史 G 系列，异常卡判红）
// 判据见 AGENTS.md §1 与 PROCESS.md 第 3 段。只读，不写盘、不碰索引。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { repoRoot, resolveCommit, shortSha } from './lib/git.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VERIFY = path.join(HERE, 'verify.mjs');
const TEST_DIR = path.join(HERE, 'test');

const USAGE = `用法：
  node tools/gate.mjs [--cwd <dir>] [--json] [--skip-tests] [--test-dir <dir>]

判据：
  1. node --test tools/test/ 退出 0，且实际执行数（passed）> 0、失败数 = 0
  2. 全部提交回执五字段自洽（含根提交的固定历史共用批号表），黄也判红
  3. R-三位数字须在工作树 STATE.md 中有完整 token（两侧不紧邻 ASCII 字母数字）。
     G 加数字及可选的单个小写字母为历史兼容卡，其余卡号判红。

测试来源：tool-default 为工具自身的 tools/test/；explicit 为 --test-dir 指定的路径（相对目标仓库根或绝对路径）。
--skip-tests 标为 skipped，仍查回执和卡号，仅供内部排查；发布读数不得使用。
退出码：0 绿；1 红；2 环境或用法错误。`;

class UsageError extends Error {}

function parseArgs(argv) {
  const out = { cwd: null, json: false, skipTests: false, testDir: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') out.json = true;
    else if (arg === '--skip-tests') out.skipTests = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--cwd' || arg === '--test-dir') {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${arg} 缺值`);
      out[arg === '--cwd' ? 'cwd' : 'testDir'] = value;
    } else throw new UsageError(`未知参数：${arg}`);
  }
  return out;
}

function count(text, re) {
  const m = re.exec(text);
  return m ? Number(m[1]) : null;
}

function tailLines(text, n) {
  return text.replace(/\s+$/, '').split(/\r?\n/).slice(-n).join('\n');
}

export function runTests(root, testDir) {
  // 父进程在 node --test 里时，NODE_TEST_CONTEXT 会让子 runner 直接跳过；剥掉它。
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  const r = spawnSync(process.execPath, ['--test', ...[testDir].flat()], {
    cwd: root,
    env,
    encoding: 'utf8',
    timeout: 600_000,
    windowsHide: true,
  });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  const passed = count(out, /^\u2139 pass (\d+)$/m);
  const failed = count(out, /^\u2139 fail (\d+)$/m);
  const skipped = count(out, /^\u2139 skipped (\d+)$/m);
  const total = count(out, /^\u2139 tests (\d+)$/m);

  let code = null;
  if (r.status !== 0) code = 'TESTS_FAILED';
  else if (total === null || passed === null || failed === null) code = 'TESTS_UNPARSED';
  else if (total === 0) code = 'TESTS_EMPTY';
  else if (passed === 0) code = 'TESTS_ALL_SKIPPED';
  else if (failed !== 0) code = 'TESTS_FAILED';
  const ok = code === null;

  return {
    ok,
    skipped: false,
    code,
    exit: r.status,
    passed,
    failed,
    skippedCount: skipped,
    total,
    tail: ok ? '' : tailLines(out, 25),
  };
}

function verifyRun(root, args) {
  const r = spawnSync(process.execPath, [VERIFY, '--json', '--cwd', root, ...args], {
    encoding: 'utf8',
    timeout: 120_000,
    windowsHide: true,
  });
  const line = (r.stdout ?? '').trim().split(/\r?\n/).filter(Boolean).pop();
  let payload = null;
  try {
    payload = JSON.parse(line);
  } catch {
    payload = null;
  }
  return { exit: r.status, payload, stderr: (r.stderr ?? '').trim() };
}

export function runReceipts(root, head, cards = new Set()) {
  // 根提交和所有后继必须共用同一张批号表，固定到本次检查的提交。
  const { payload, stderr, exit } = verifyRun(root, ['--history', head]);
  const summary = payload?.summary;
  if (!summary?.total || !Array.isArray(payload.commits) || payload.commits.length !== summary.total ||
      exit !== (summary.red ? 1 : 0)) {
    const fatal = payload?.code ?? 'VERIFY_FAILED';
    const detail = payload?.message ?? (stderr || 'verify 输出异常');
    const problems = [{ sha: head.slice(0, 7), level: 'red', code: fatal, detail }];
    return { ok: false, fatal, okCount: 0, warn: 0, red: 1, total: 0, problems };
  }

  const problems = [];
  for (const c of payload.commits) {
    const card = c.receipt?.['Roadbook-Card'];
    if (typeof card === 'string' && card.length) cards.add(card);
    for (const p of c.problems ?? []) {
      if (p.level === 'red' || p.level === 'warn') {
        problems.push({ sha: c.short, level: p.level, code: p.code, detail: p.detail });
      }
    }
  }
  const { ok: okCount, warn, red, total } = summary;
  return { ok: red === 0 && warn === 0, fatal: null, okCount, warn, red, total, problems };
}

export function checkCards(root, cards) {
  let state = '';
  try { state = fs.readFileSync(path.join(root, 'STATE.md'), 'utf8'); }
  catch (err) { if (err.code !== 'ENOENT') throw err; }
  const tokens = new Set(state.match(/(?<![A-Za-z0-9])R-\d{3}(?![A-Za-z0-9])/g));
  const missing = [], invalid = [], legacy = [];
  let total = 0;
  for (const card of [...cards].sort()) {
    if (/^R-\d{3}$/.test(card)) {
      total++;
      if (!tokens.has(card)) missing.push(card);
    } else if (/^G\d+[a-z]?$/.test(card)) legacy.push(card);
    else invalid.push(card);
  }
  return { ok: !missing.length && !invalid.length, total, matched: total - missing.length, missing, invalid, legacy };
}

function finish(opts, payload, lines, code) {
  if (opts.json) process.stdout.write(JSON.stringify(payload) + '\n');
  else process.stdout.write(lines.join('\n') + '\n');
  process.exitCode = code;
}

export function main(argv) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    process.stderr.write(`${err.message}\n\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }
  if (opts.help) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }

  const major = Number.parseInt(process.versions.node.split('.')[0], 10);
  if (!(major >= 22)) {
    finish(
      opts,
      { ok: false, code: 'NODE_TOO_OLD', message: `node ${process.versions.node} 低于 22` },
      [`[红] NODE_TOO_OLD：node ${process.versions.node} 低于 22`],
      2,
    );
    return;
  }

  const cwd = opts.cwd ? path.resolve(opts.cwd) : process.cwd();
  let root;
  try {
    root = repoRoot(cwd, { diagnose: true });
  } catch (err) {
    finish(opts, { ok: false, code: err.code ?? 'GIT_ERROR', message: err.message }, [`[红] ${err.code ?? 'GIT_ERROR'}：${err.message}`], 2);
    return;
  }
  if (!root) {
    finish(opts, { ok: false, code: 'NOT_A_REPO', message: `${cwd} 不在 git 工作树里` }, [`[红] NOT_A_REPO：${cwd} 不在 git 工作树里`], 2);
    return;
  }
  const head = resolveCommit(root, 'HEAD');
  if (!head) {
    finish(opts, { ok: false, code: 'NO_COMMITS', message: `${root} 还没有提交` }, [`[红] NO_COMMITS：${root} 还没有提交`], 2);
    return;
  }

  const testDir = opts.testDir ? path.resolve(root, opts.testDir) : TEST_DIR;
  const tests = opts.skipTests
    ? { ok: true, skipped: true, code: null, exit: null, passed: null, failed: null, skippedCount: null, total: null, tail: '' }
    : runTests(root, testDir);
  const ids = new Set();
  const receipts = runReceipts(root, head, ids);
  const cards = checkCards(root, ids);
  const checksOk = tests.ok && receipts.ok && cards.ok;

  tests.source = tests.skipped ? 'skipped' : opts.testDir ? 'explicit' : 'tool-default';
  tests.path = tests.skipped ? null : testDir;
  // 维持五行门禁格式和行末提交号，供 A1 与回执审计读取。
  const origin = tests.skipped ? 'skipped' : tests.source + ' ' + testDir.replace(/[\r\n]/g, ' ');
  const lines = [`gate · ${path.basename(root)} [tests: ${origin}] @ ${shortSha(root, head) ?? head.slice(0, 7)}`];
  if (tests.skipped) lines.push('[跳过] tests（--skip-tests）');
  else {
    const counts = tests.passed !== null && tests.total !== null ? `${tests.passed}/${tests.total}` : `exit ${tests.exit}`;
    lines.push(`[${tests.ok ? '绿' : '红'}] tests ${counts}${tests.ok ? '' : `（${tests.code}）`}`);
  }
  lines.push(
    `[${receipts.ok ? '绿' : '红'}] receipts ${receipts.okCount}/${receipts.total}` +
      `${receipts.warn ? `，黄 ${receipts.warn}` : ''}${receipts.red ? `，红 ${receipts.red}` : ''}`,
  );
  const issues = [];
  if (cards.missing.length) issues.push('STATE.md 缺少 ' + cards.missing.join(', '));
  if (cards.invalid.length) issues.push('非法卡号 ' + cards.invalid.join(', '));
  lines.push(`[${cards.ok ? '绿' : '红'}] cards ${cards.matched}/${cards.total}` +
    (cards.ok ? '' : '，' + issues.join('；')));
  for (const p of receipts.problems.slice(0, 20)) {
    lines.push(`      ${p.level === 'warn' ? '黄' : '红'} ${p.code} ${p.sha ?? ''}：${p.detail}`);
  }
  if (tests.tail) {
    lines.push('      tests 输出末 25 行：');
    for (const line of tests.tail.split(/\r?\n/)) lines.push(`      ${line}`);
  }
  const observedHead = resolveCommit(root, 'HEAD');
  const changed = observedHead !== head;
  const ok = checksOk && !changed;
  if (changed) lines.push(`[红] HEAD_CHANGED 核查 ${head}，结束时 ${observedHead ?? '无法解析'}，请重跑`);
  lines.push(`gate = ${ok ? 0 : 1}`);

  finish(
    opts,
    { ok, code: ok ? 0 : 1, cwd: root, head, tests, receipts, cards,
      ...(changed ? { error: 'HEAD_CHANGED', observedHead } : {}) },
    lines,
    ok ? 0 : 1,
  );
}

const invokedDirectly = process.argv[1] ? path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) : false;
if (invokedDirectly) main(process.argv.slice(2));
