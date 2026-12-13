// tools/test/docs.test.mjs · docs doctor 的夹具与只读断言
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { makeRepo, runCli, scriptPath, sh, writeFile } from './helpers.mjs';

const DOCS = scriptPath('docs.mjs');

function commitFiles(repo, files, message = 'fixture', date = null) {
  const paths = Object.keys(files);
  for (const [rel, content] of Object.entries(files)) writeFile(repo, rel, content);
  sh(repo, ['add', '--', ...paths]);
  const env = { ...process.env };
  if (date) {
    env.GIT_AUTHOR_DATE = date;
    env.GIT_COMMITTER_DATE = date;
  }
  const r = spawnSync('git', ['commit', '-q', '-m', message], { cwd: repo, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

test('doctor：七槽位齐，四行输出与 JSON 一致', () => {
  const repo = makeRepo();
  commitFiles(repo, {
    'AGENTS.md': '# rules\n',
    'STATE.md': '# state\n',
    'docs/registry/schema.json': '{}\n',
    'docs/decisions/d.md': '# d\n',
    'docs/lessons/l.md': '# l\n',
    'docs/specs/R-001.md': '# spec\n',
    'CHANGELOG.md': '# change\n',
  });

  const human = runCli(DOCS, ['doctor', '--cwd', repo]);
  assert.equal(human.status, 0, human.stderr);
  const lines = human.stdout.trim().split(/\r?\n/);
  assert.equal(lines.length, 4);
  assert.match(lines[0], /^slots:\s+7\/7 covered/);
  assert.match(lines[1], /^triggers:/);
  assert.match(lines[2], /^ledger:\s+0 exceptions, 0 dangling/);
  assert.match(lines[3], /^process:\s+1 unintegrated/);

  const json = runCli(DOCS, ['doctor', '--cwd', repo, '--json']);
  assert.equal(json.status, 0, json.stderr);
  const payload = JSON.parse(json.stdout);
  assert.equal(payload.slots.covered, 7);
  assert.deepEqual(payload.slots.missing, []);
  assert.equal(payload.process.unintegrated, 1);
});

test('doctor：缺槽位与 unmatched 计入', () => {
  const repo = makeRepo();
  commitFiles(repo, {
    'AGENTS.md': '# rules\n',
    'STATE.md': '# state\n',
    'CHANGELOG.md': '# change\n',
    'README.md': '# readme\n',
  });
  const r = runCli(DOCS, ['doctor', '--cwd', repo, '--json']);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.slots.covered, 3);
  assert.deepEqual(payload.slots.missing, ['fact', 'judgment', 'lesson', 'process']);
  assert.deepEqual(payload.slots.unmatched, ['README.md']);
});

test('doctor：process 积压按 git 提交日期算最旧', () => {
  const repo = makeRepo();
  const old = new Date(Date.now() - 45 * 86_400_000).toISOString();
  commitFiles(
    repo,
    {
      'AGENTS.md': '# rules\n',
      'STATE.md': '# state\n',
      'CHANGELOG.md': '# change\n',
      'docs/specs/old.md': '# old\n',
    },
    'old spec',
    old,
  );
  const r = runCli(DOCS, ['doctor', '--cwd', repo, '--json']);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.process.unintegrated, 1);
  assert.ok(payload.process.oldestDays >= 44, JSON.stringify(payload.process));
});

test('doctor：台账悬挂只算非 retired 的不存在路径', () => {
  const repo = makeRepo();
  commitFiles(repo, {
    'AGENTS.md': '# rules\n',
    'STATE.md': '# state\n',
    'CHANGELOG.md': '# change\n',
    'docs/registry/docs.ledger.jsonl':
      '{"path":"AGENTS.md","state":"active"}\n' +
      '{"path":"docs/missing.md","state":"planned"}\n' +
      '{"path":"gone.md","state":"retired"}\n',
  });
  const r = runCli(DOCS, ['doctor', '--cwd', repo, '--json']);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.ledger.exceptions, 3);
  assert.equal(payload.ledger.dangling, 1);
});

test('doctor：只读，跑完工作树不变', () => {
  const repo = makeRepo();
  commitFiles(repo, { 'AGENTS.md': '# rules\n', 'STATE.md': '# state\n', 'CHANGELOG.md': '# change\n' });
  const before = sh(repo, ['status', '--porcelain']);
  const r = runCli(DOCS, ['doctor', '--cwd', repo]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(sh(repo, ['status', '--porcelain']), before);
});
