// tools/test/commit.test.mjs · G1b 写面（commit）的契约测试（含负控）
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { baseRepo, headSha, runCli, scriptPath, sh, writeFile, writeManifest } from './helpers.mjs';

const STAGE = scriptPath('stage.mjs');
const COMMIT = scriptPath('commit.mjs');
const VERIFY = scriptPath('verify.mjs');

const FIELDS = {
  '--card': 'G1a',
  '--batch': 'G1a.3',
  '--type': 'feat',
  '--scope': 'commit',
  '--summary': '测试提交',
  '--gate': 'tests=1',
};

function stageFiles(repo, paths) {
  const manifest = writeManifest(repo, paths);
  const r = runCli(STAGE, ['--cwd', repo, '--manifest', manifest, '--json']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  return JSON.parse(r.stdout).tree;
}

function runCommit(repo, tree, extra = [], fields = {}) {
  const args = ['--cwd', repo, '--expect-tree', tree, '--json'];
  const merged = { ...FIELDS, ...fields };
  for (const [key, value] of Object.entries(merged)) args.push(key, value);
  return runCli(COMMIT, [...args, ...extra]);
}

test('提交合规批次：HEAD 前进、消息逐字、verify 判绿', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  writeFile(repo, 'b.txt', 'new\n');
  const tree = stageFiles(repo, ['a.txt', 'b.txt']);

  const r = runCommit(repo, tree);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.code, 'OK');
  assert.equal(out.tree, tree);
  assert.equal(out.receipt['Roadbook-Anchor'].length, 40);

  const message = sh(repo, ['log', '-1', '--format=%B']);
  assert.match(message, /^G1a\.3 feat\(commit\): 测试提交\n/);
  assert.match(message, /Roadbook-Scope-Sha: [0-9a-f]{12}/);
  assert.equal(sh(repo, ['status', '--porcelain']), '');

  const verify = runCli(VERIFY, ['--cwd', repo, '--json']);
  assert.equal(verify.status, 0, verify.stdout);
});

test('正文逐字进消息，trailer 在正文之后', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  const tree = stageFiles(repo, ['a.txt']);
  const bodyFile = path.join(repo, '.git', 'body.txt');
  fs.writeFileSync(bodyFile, '正文第一行\n\n正文第二段\n');

  const r = runCommit(repo, tree, ['--body-file', bodyFile]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const message = sh(repo, ['log', '-1', '--format=%B']);
  assert.match(message, /正文第一行\n\n正文第二段\n\nRoadbook-Card: /);
});

test('幂等：同一批同一树再提交一次 = NOOP，HEAD 不动', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  const tree = stageFiles(repo, ['a.txt']);
  assert.equal(runCommit(repo, tree).status, 0);
  const head = headSha(repo);

  const again = runCommit(repo, tree);
  assert.equal(again.status, 0);
  assert.equal(JSON.parse(again.stdout).code, 'NOOP');
  assert.equal(headSha(repo), head);
});

test('负控：同批不同树判 CONFLICT', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  const tree = stageFiles(repo, ['a.txt']);
  assert.equal(runCommit(repo, tree).status, 0);

  writeFile(repo, 'a.txt', 'three\n');
  const tree2 = stageFiles(repo, ['a.txt']);
  const r = runCommit(repo, tree2);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).code, 'CONFLICT');
});

test('负控：暂存后又改了索引 → STAGED_CHANGED，不提交', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  const tree = stageFiles(repo, ['a.txt']);
  writeFile(repo, 'c.txt', 'new\n');
  sh(repo, ['add', '--', 'c.txt']);
  const head = headSha(repo);

  const r = runCommit(repo, tree);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).code, 'STAGED_CHANGED');
  assert.equal(headSha(repo), head);
});

test('负控：索引没有改动 → NO_CHANGES', () => {
  const repo = baseRepo();
  const headTree = sh(repo, ['rev-parse', 'HEAD^{tree}']).trim();
  const r = runCommit(repo, headTree);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).code, 'NO_CHANGES');
});

test('负控：hook 拒绝 → COMMIT_REJECTED，索引保留现场', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  const tree = stageFiles(repo, ['a.txt']);
  fs.writeFileSync(path.join(repo, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\nexit 1\n');
  const head = headSha(repo);

  const r = runCommit(repo, tree);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).code, 'COMMIT_REJECTED');
  assert.equal(headSha(repo), head);
  assert.equal(sh(repo, ['diff', '--cached', '--name-only']).trim(), 'a.txt');
});

test('负控：字段含换行 → MESSAGE_INVALID', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  const tree = stageFiles(repo, ['a.txt']);
  const r = runCommit(repo, tree, [], { '--summary': '第一行\n第二行' });
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).code, 'MESSAGE_INVALID');
});

test('负控：非法 type → MESSAGE_INVALID', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  const tree = stageFiles(repo, ['a.txt']);
  const r = runCommit(repo, tree, [], { '--type': 'nope' });
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).code, 'MESSAGE_INVALID');
});
