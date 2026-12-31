// tools/test/verify.test.mjs · G1a 只读面的契约测试（含负控）
// 跑法：node --test tools/test/
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { headSha, makeRepo, runCli, scriptPath, sh, writeFile } from './helpers.mjs';
import { readCommits } from '../lib/git.mjs';
import { scopeSha } from '../lib/receipts.mjs';

const VERIFY = scriptPath('verify.mjs');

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
  return runCli(VERIFY, ['--cwd', repo, ...extra]);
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

test('批量历史沿用逐笔结果，元数据与路径各读取一次', t => {
  const repo = makeRepo();
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const ids = [
    makeCommit(repo, ['中文 路径.txt', 'a.txt']),
    makeCommit(repo, ['b.txt'], { batch: 'G1a.2', scope: '000000000000' }),
    makeCommit(repo, ['c.txt'], { batch: 'G1a.3', omit: ['Roadbook-Gate'] }),
    makeCommit(repo, ['d.txt'], { batch: 'G1a.4', anchor: 'deadbeef' }),
  ];
  const single = ids.map(id => JSON.parse(runVerify(repo, ['--rev', id, '--json']).stdout).commits[0]);
  const trace = path.join(repo, '.git', 'verify-trace.json');
  const r = spawnSync(process.execPath, [VERIFY, '--cwd', repo, '--history', 'HEAD', '--json'], {
    encoding: 'utf8', env: { ...process.env, GIT_TRACE2_EVENT: trace },
  });
  assert.equal(r.status, 1, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).commits, single);
  const starts = fs.readFileSync(trace, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line))
    .filter(e => e.event === 'start');
  for (const command of ['log', 'diff-tree']) {
    assert.equal(starts.filter(e => e.argv[1] === command).length, 1, command);
  }
});

test('批量读取保留空提交、像提交号的路径以及删除记录', t => {
  const repo = makeRepo();
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const first = makeCommit(repo, ['start']);
  sh(repo, ['commit', '--allow-empty', '-qm', 'empty']);
  const empty = headSha(repo);
  const add = makeCommit(repo, [first], { batch: 'G1a.3' });
  sh(repo, ['rm', '-q', '--', first]);
  sh(repo, ['commit', '-qm', 'delete']);
  const ids = [first, empty, add, headSha(repo)];
  const together = [...readCommits(repo, ids)];
  assert.deepEqual(together, ids.flatMap(id => [...readCommits(repo, [id])]));
  assert.deepEqual(together[1].changed, []);
  assert.deepEqual(together[3].changed, [{ status: 'D', path: first }]);
});

test('history 固定到指定提交，保留 rev 单提交语义，拒绝混用范围', () => {
  const repo = makeRepo();
  const first = makeCommit(repo, ['a.txt']);
  const second = makeCommit(repo, ['b.txt'], { batch: 'G1a.2' });
  makeCommit(repo, ['c.txt'], { batch: 'G1a.2' });
  const history = runVerify(repo, ['--json', '--history', second]);
  assert.equal(history.status, 0, history.stderr);
  assert.deepEqual(JSON.parse(history.stdout).commits.map(c => c.sha), [first, second]);
  const single = runVerify(repo, ['--json', '--rev', second]);
  assert.deepEqual(JSON.parse(single.stdout).commits.map(c => c.sha), [second]);
  for (const args of [['--range', 'HEAD~1..HEAD'], ['--rev', first]]) {
    assert.equal(runVerify(repo, ['--history', second, ...args]).status, 2);
  }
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
