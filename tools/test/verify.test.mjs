// tools/test/verify.test.mjs · G1a 只读面的契约测试（含负控）
// 跑法：node --test tools/test/
import { spawnSync } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { scopeSha } from '../lib/receipts.mjs';

const VERIFY = fileURLToPath(new URL('../verify.mjs', import.meta.url));

function sh(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

function makeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-verify-'));
  sh(dir, ['init', '-q', '.']);
  sh(dir, ['config', 'user.email', 'test@example.invalid']);
  sh(dir, ['config', 'user.name', 'test']);
  sh(dir, ['config', 'core.autocrlf', 'false']);
  return dir;
}

function writeFile(repo, rel, content = 'x\n') {
  const abs = path.join(repo, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
}

function headSha(repo) {
  const r = spawnSync('git', ['rev-parse', '--verify', '--quiet', 'HEAD'], { cwd: repo, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

/** 造一笔带 trailer 的提交；omit 可删字段，anchor/scope 可篡改 */
function makeCommit(repo, files, opts = {}) {
  const {
    card = 'G1a',
    batch = 'G1a.1',
    anchor = headSha(repo) ?? 'root',
    scope = scopeSha(files),
    omit = [],
    plain = false,
    subject = `${batch} chore(test): 测试提交`,
  } = opts;

  for (const file of files) writeFile(repo, file);
  sh(repo, ['add', '--', ...files]);

  const lines = [subject];
  if (!plain) {
    lines.push('');
    const pairs = [
      ['Roadbook-Card', card],
      ['Roadbook-Batch', batch],
      ['Roadbook-Anchor', anchor],
      ['Roadbook-Scope-Sha', scope],
      ['Roadbook-Gate', 'check=0'],
    ].filter(([key]) => !omit.includes(key));
    for (const [key, value] of pairs) lines.push(`${key}: ${value}`);
  }

  const msgFile = path.join(repo, '.git', `msg-${Date.now()}-${Math.random().toString(16).slice(2)}.txt`);
  fs.writeFileSync(msgFile, lines.join('\n') + '\n');
  sh(repo, ['commit', '-q', '-F', msgFile, '--cleanup=verbatim']);
  return headSha(repo);
}

function runVerify(repo, extra = []) {
  return spawnSync(process.execPath, [VERIFY, '--cwd', repo, ...extra], { encoding: 'utf8' });
}

test('Scope-Sha 对顺序不敏感、对路径集合敏感', () => {
  assert.equal(scopeSha(['b.txt', 'a.txt']), scopeSha(['a.txt', 'b.txt']));
  assert.notEqual(scopeSha(['a.txt']), scopeSha(['a.txt', 'b.txt']));
  assert.equal(scopeSha(['./a.txt', 'b.txt']), scopeSha(['a.txt', 'b.txt']));
});

test('合规提交：全绿、退出 0', () => {
  const repo = makeRepo();
  makeCommit(repo, ['src/a.ts', 'docs/b.md']);
  const r = runVerify(repo, ['--json']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, true);
  assert.equal(out.summary.red, 0);
  assert.equal(out.commits[0].problems.length, 0);
});

test('中文与空格路径：能解析、不误判', () => {
  const repo = makeRepo();
  makeCommit(repo, ['文档/空 格.txt']);
  const r = runVerify(repo, ['--json']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(JSON.parse(r.stdout).commits[0].level, 'ok');
});

test('负控：手改 Anchor 判红', () => {
  const repo = makeRepo();
  makeCommit(repo, ['a.txt'], { anchor: 'deadbeefdeadbeef' });
  const r = runVerify(repo, ['--json']);
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.ok(out.commits[0].problems.some((p) => p.code === 'ANCHOR_MISMATCH'), r.stdout);
});

test('负控：缺一行 trailer 判红', () => {
  const repo = makeRepo();
  makeCommit(repo, ['a.txt'], { omit: ['Roadbook-Gate'] });
  const r = runVerify(repo, ['--json']);
  assert.equal(r.status, 1);
  assert.ok(JSON.parse(r.stdout).commits[0].problems.some((p) => p.code === 'MISSING_TRAILER'));
});

test('负控：Scope-Sha 不符判红', () => {
  const repo = makeRepo();
  makeCommit(repo, ['a.txt'], { scope: 'deadbeefdead' });
  const r = runVerify(repo, ['--json']);
  assert.equal(r.status, 1);
  assert.ok(JSON.parse(r.stdout).commits[0].problems.some((p) => p.code === 'SCOPE_MISMATCH'));
});

test('负控：无 trailer 的提交判红', () => {
  const repo = makeRepo();
  makeCommit(repo, ['a.txt'], { plain: true });
  const r = runVerify(repo, ['--json']);
  assert.equal(r.status, 1);
  const problems = JSON.parse(r.stdout).commits[0].problems;
  assert.equal(problems.filter((p) => p.code === 'MISSING_TRAILER').length, 5);
});

test('负控：重复批次（cherry-pick 形状）判红', () => {
  const repo = makeRepo();
  makeCommit(repo, ['a.txt'], { batch: 'G2.9' });
  makeCommit(repo, ['b.txt'], { batch: 'G2.1' });
  makeCommit(repo, ['c.txt'], { batch: 'G2.1' });
  const r = runVerify(repo, ['--json', '--range', 'HEAD~2..HEAD']);
  assert.equal(r.status, 1);
  assert.ok(JSON.parse(r.stdout).commits.some((c) => c.problems.some((p) => p.code === 'DUPLICATE_BATCH')));
});

test('环境：非 git 目录退出 2', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-norepo-'));
  const r = runVerify(dir, ['--json']);
  assert.equal(r.status, 2);
  assert.equal(JSON.parse(r.stdout).code, 'NOT_A_REPO');
});
