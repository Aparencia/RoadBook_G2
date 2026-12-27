#!/usr/bin/env node
// 仅限建设中间批。没有 --skip-tests、手选范围或外仓入口。
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { absoluteGitDir, git, gitBuffer, messageOf, parseTrailers, repoRoot } from './lib/git.mjs';
import { accepts, classify, digest, seal } from './lib/batch.mjs';
import { runReceipts, runTests } from './gate.mjs';

const started = performance.now();
const elapsed = since => Math.round(performance.now() - since);
const root = fileURLToPath(new URL('../', import.meta.url));
const phase = process.argv[2];
const pre = phase === 'pre';
const usage = '在本仓库运行 node tools/batch.mjs pre（暂存后）或 post（提交后）。交付仍跑 node tools/gate.mjs。';

function stop(code, detail) {
  throw Object.assign(new Error(detail ?? code), { code });
}

function read(...args) {
  const r = git(args, { cwd: root });
  if (r.code !== 0) stop('GIT_ERROR', r.err.trim() || args[0]);
  return r.out;
}

function snapshot() {
  const status = read('status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all',
    '--ignore-submodules=none').split('\0').filter(Boolean);
  if (status.some(line => !pre || line[1] !== ' ' || line[0] === 'U')) stop('DIRTY');
  const [head, ...parents] = read('rev-list', '-1', '--parents', 'HEAD').trim().split(' ');
  const tree = read('write-tree').trim();
  if (!pre && tree !== read('rev-parse', head + '^{tree}').trim()) stop('DIRTY');
  const branch = read('rev-parse', '--symbolic-full-name', 'HEAD').trim();
  return { head, parents, tree, branch };
}

// 对比两个固定树。只把普通文件的新增或内容改动交给白名单。
function changesBetween(base, tree) {
  if (!base) return [];
  const rows = read('diff-tree', '-r', '--no-commit-id', '--raw', '--no-renames', '-z',
    '--ignore-submodules=none', base, tree).split('\0');
  const changes = [];
  for (let i = 0; i + 1 < rows.length; i += 2) {
    const [from, to, , , status] = rows[i].split(' ');
    const regular = to === '100644' && (from === ':100644' || from === ':000000');
    changes.push({ path: rows[i + 1], status: regular ? status : 'other' });
  }
  return changes;
}

function checkDocuments({ changes, base, tree }) {
  const diff = git(['diff', '--check', base, tree], { cwd: root });
  const problems = diff.code === 0 ? [] : [diff.out.trim() || diff.err.trim() || 'DIFF_CHECK'];
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  for (const change of changes) {
    const r = gitBuffer(['cat-file', 'blob', tree + ':' + change.path], { cwd: root });
    let text;
    try { text = utf8.decode(r.out); } catch { text = ''; }
    if (r.code !== 0 || !text.trim() || text.includes('\0') || /^(?:<<<<<<<|=======|>>>>>>>)(?: |$)/m.test(text)) {
      problems.push(change.path + '：文档为空、编码错误或含冲突标记');
    }
  }
  return { ok: !problems.length, documents: changes.length, problems };
}

function execute(scope, binding) {
  if (scope === 'docs') return checkDocuments(binding);
  const dir = path.join(root, 'tools/test');
  return runTests(root, scope === 'full' ? dir :
    binding.plan.suites.map(name => path.join(dir, name + '.test.mjs')));
}

function readCache(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function publish(file, record) {
  const tmp = file + '.' + randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(record), { flag: 'wx', mode: 0o600 });
  try { fs.renameSync(tmp, file); } finally { fs.rmSync(tmp, { force: true }); }
}

function verify() {
  if (process.argv.length !== 3 || (!pre && phase !== 'post')) stop('USAGE', usage);
  if (Number(process.versions.node.split('.')[0]) < 22) stop('NODE_TOO_OLD');
  const cwd = repoRoot(process.cwd());
  const dir = absoluteGitDir(root);
  if (!cwd || !dir || fs.realpathSync(cwd) !== fs.realpathSync(root)) stop('WRONG_REPO', usage);
  const file = path.join(dir, 'roadbook-batch-v1.json');
  if (pre) fs.rmSync(file, { force: true });
  const before = snapshot();
  const { head, tree, branch, parents } = before;
  const base = pre ? head : parents.length === 1 ? parents[0] : null;
  const changes = changesBetween(base, tree);
  if (pre && !changes.length) stop('EMPTY_STAGE');
  const plan = classify(changes);
  const environment = digest([process.execPath, process.versions, process.platform, process.arch,
    Object.entries(process.env).sort(), read('--version'), read('config', '--list', '-z')]);
  const binding = { root, dir, branch, base, tree, environment, changes, plan };
  let scope = plan.scope;
  let reused = false;
  let record;
  if (!pre && scope !== 'full') {
    record = readCache(file);
    const gates = parseTrailers(root, messageOf(root, head)).filter(t => t.key === 'Roadbook-Gate');
    if (gates.length !== 1 || !accepts(record, binding, gates[0].value)) scope = 'full';
    else reused = plan.reusable;
  }

  const checkStart = performance.now();
  const checks = reused ? record.checks : execute(scope, binding);
  const checksMs = elapsed(checkStart);
  const receiptStart = performance.now();
  const receipts = runReceipts(root, head);
  const receiptsMs = elapsed(receiptStart);
  if (digest(before) !== digest(snapshot())) stop('SNAPSHOT_CHANGED');
  const ok = checks.ok && receipts.ok && receipts.total > 0;
  const counts = scope === 'docs' ? 'documents=' + checks.documents + ';tests=none'
    : 'tests=' + checks.passed + '/' + checks.total;
  const receipt = ok && pre ? 'batch=' + scope + ';' + counts +
    ';receipts=' + receipts.okCount + '/' + receipts.total : null;
  if (receipt && scope !== 'full') publish(file, seal({ binding, checks, receipt, time: Date.now() }));
  return { ok, phase, head, base, tree, scope, planned: plan.scope, files: changes.map(c => c.path),
    suites: scope === 'full' ? ['tools/test'] : plan.suites, executed: !reused, reused, checks,
    receipts, receipt, checksMs, receiptsMs, totalMs: elapsed(started) };
}

if (phase === '--help') console.log(usage);
else {
  try {
    const report = verify();
    console.log(JSON.stringify(report));
    process.exitCode = report.ok ? 0 : 1;
  } catch (error) {
    console.log(JSON.stringify({ ok: false, code: error.code ?? 'ERROR', message: error.message }));
    process.exitCode = 2;
  }
}
