#!/usr/bin/env node
// tools/gate.mjs · 2G 唯一的"完成"入口：tests + 全历史回执
// 判据见 AGENTS.md §1 与 PROCESS.md 第 3 段。只读，不写盘、不碰索引。
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { git, repoRoot, resolveCommit, shortSha } from './lib/git.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VERIFY = path.join(HERE, 'verify.mjs');
const TEST_DIR = path.join(HERE, 'test');

const USAGE = `用法：
  node tools/gate.mjs [--cwd <dir>] [--json] [--skip-tests]

判据：
  1. node --test tools/test/ 退出 0
  2. 全部提交回执合规（根提交单独校验 + 根之后的区间）

退出码：0 绿；1 红；2 环境或用法错误。`;

class UsageError extends Error {}

function parseArgs(argv) {
  const out = { cwd: null, json: false, skipTests: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') out.json = true;
    else if (arg === '--skip-tests') out.skipTests = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--cwd') {
      const value = argv[++i];
      if (value === undefined) throw new UsageError('--cwd 缺值');
      out.cwd = value;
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

function runTests(root) {
  const r = spawnSync(process.execPath, ['--test', TEST_DIR], {
    cwd: root,
    encoding: 'utf8',
    timeout: 600_000,
    windowsHide: true,
  });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  const ok = r.status === 0;
  return {
    ok,
    skipped: false,
    exit: r.status,
    passed: count(out, /^\u2139 pass (\d+)$/m),
    failed: count(out, /^\u2139 fail (\d+)$/m),
    total: count(out, /^\u2139 tests (\d+)$/m),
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

function runReceipts(root, head) {
  const roots = git(['rev-list', '--max-parents=0', 'HEAD'], { cwd: root })
    .out.trim()
    .split(/\r?\n/)
    .filter(Boolean);
  if (roots.length === 0) {
    return { ok: false, fatal: 'NO_ROOT_COMMIT', okCount: 0, warn: 0, red: 1, total: 0, problems: [] };
  }

  const calls = [];
  for (const sha of roots) calls.push({ args: ['--rev', sha], label: `root ${sha.slice(0, 7)}` });
  if (head !== roots[0]) calls.push({ args: ['--range', `${roots[0]}..HEAD`], label: `range ${roots[0].slice(0, 7)}..HEAD` });

  let okCount = 0;
  let warn = 0;
  let red = 0;
  let total = 0;
  let fatal = null;
  const problems = [];

  for (const call of calls) {
    const r = verifyRun(root, call.args);
    if (!r.payload || !r.payload.summary) {
      fatal = fatal ?? r.payload?.code ?? 'VERIFY_FAILED';
      red += 1;
      problems.push({ sha: call.label, code: fatal, detail: r.payload?.message ?? r.stderr ?? 'verify 无输出' });
      continue;
    }
    okCount += r.payload.summary.ok;
    warn += r.payload.summary.warn;
    red += r.payload.summary.red;
    total += r.payload.summary.total;
    for (const c of r.payload.commits ?? []) {
      for (const p of c.problems ?? []) {
        if (p.level === 'red') problems.push({ sha: c.short, code: p.code, detail: p.detail });
      }
    }
  }

  return { ok: !fatal && red === 0, fatal, okCount, warn, red, total, problems };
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

  const cwd = opts.cwd ? path.resolve(opts.cwd) : process.cwd();
  let root;
  try {
    root = repoRoot(cwd);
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

  const tests = opts.skipTests
    ? { ok: true, skipped: true, exit: null, passed: null, failed: null, total: null, tail: '' }
    : runTests(root);
  const receipts = runReceipts(root, head);
  const ok = tests.ok && receipts.ok;

  const lines = [`gate · ${path.basename(root)} @ ${shortSha(root, 'HEAD')}`];
  if (tests.skipped) lines.push('[跳过] tests（--skip-tests）');
  else {
    const counts = tests.passed !== null && tests.total !== null ? `${tests.passed}/${tests.total}` : `exit ${tests.exit}`;
    lines.push(`[${tests.ok ? '绿' : '红'}] tests ${counts}${tests.ok ? '' : `（exit ${tests.exit}）`}`);
  }
  lines.push(
    `[${receipts.ok ? '绿' : '红'}] receipts ${receipts.okCount}/${receipts.total}` +
      `${receipts.warn ? `，黄 ${receipts.warn}` : ''}${receipts.red ? `，红 ${receipts.red}` : ''}`,
  );
  for (const p of receipts.problems.slice(0, 20)) lines.push(`      红 ${p.code} ${p.sha ?? ''}：${p.detail}`);
  if (tests.tail) {
    lines.push('      tests 输出末 25 行：');
    for (const line of tests.tail.split(/\r?\n/)) lines.push(`      ${line}`);
  }
  lines.push(`gate = ${ok ? 0 : 1}`);

  finish(
    opts,
    { ok, code: ok ? 0 : 1, cwd: root, head, tests, receipts },
    lines,
    ok ? 0 : 1,
  );
}

if (import.meta.main) main(process.argv.slice(2));
