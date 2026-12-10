// tools/test/receipt.test.mjs · 统一入口的分发测试（stage → commit → verify → show 一条链）
import test from 'node:test';
import assert from 'node:assert/strict';
import { baseRepo, runCli, scriptPath, sh, writeFile, writeManifest } from './helpers.mjs';

const RECEIPT = scriptPath('receipt.mjs');

function runReceipt(args) {
  return runCli(RECEIPT, args);
}

test('一条链：stage → commit → verify 全走统一入口', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  writeFile(repo, 'b.txt', 'new\n');
  const manifest = writeManifest(repo, ['a.txt', 'b.txt']);

  const staged = runReceipt(['stage', '--cwd', repo, '--manifest', manifest, '--json']);
  assert.equal(staged.status, 0, staged.stdout + staged.stderr);
  const tree = JSON.parse(staged.stdout).tree;

  const committed = runReceipt([
    'commit', '--cwd', repo, '--json', '--expect-tree', tree,
    '--card', 'G1a', '--batch', 'G1a.4', '--type', 'feat', '--scope', 'receipt',
    '--summary', '统一入口', '--gate', 'tests=1',
  ]);
  assert.equal(committed.status, 0, committed.stdout + committed.stderr);
  assert.equal(JSON.parse(committed.stdout).code, 'OK');

  const verified = runReceipt(['verify', '--cwd', repo, '--json']);
  assert.equal(verified.status, 0, verified.stdout);
  assert.equal(JSON.parse(verified.stdout).ok, true);
});

test('show：读回五个字段与标题', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  const manifest = writeManifest(repo, ['a.txt']);
  const staged = JSON.parse(runReceipt(['stage', '--cwd', repo, '--manifest', manifest, '--json']).stdout);
  const commit = runReceipt([
    'commit', '--cwd', repo, '--json', '--expect-tree', staged.tree,
    '--card', 'G1a', '--batch', 'G1a.4', '--type', 'feat', '--scope', 'receipt',
    '--summary', '统一入口', '--gate', 'tests=1',
  ]);
  assert.equal(commit.status, 0, commit.stdout + commit.stderr);

  const shown = runReceipt(['show', '--cwd', repo, '--json']);
  assert.equal(shown.status, 0, shown.stdout + shown.stderr);
  const out = JSON.parse(shown.stdout);
  assert.equal(out.receipt['Roadbook-Batch'], 'G1a.4');
  assert.equal(out.files, 1);
  assert.match(out.subject, /^G1a\.4 feat\(receipt\): 统一入口$/);

  const human = runReceipt(['show', '--cwd', repo]);
  assert.equal(human.status, 0);
  assert.match(human.stdout, /Roadbook-Scope-Sha: [0-9a-f]{12}/);
});

test('帮助与用法', () => {
  assert.equal(runReceipt(['--help']).status, 0);
  assert.equal(runReceipt([]).status, 2);
  assert.equal(runReceipt(['stage', '--help']).status, 0);
});

test('未知子命令退出 2', () => {
  const r = runReceipt(['nope']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /未知子命令/);
});

test('子命令失败时退出码原样透传', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  const manifest = writeManifest(repo, ['a.txt', 'nope.txt']);
  const r = runReceipt(['stage', '--cwd', repo, '--manifest', manifest, '--json']);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).code, 'PATH_NOT_FOUND');
});

test('索引状态由子命令共享：commit 看到的是 stage 留下的索引', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  const manifest = writeManifest(repo, ['a.txt']);
  const staged = JSON.parse(runReceipt(['stage', '--cwd', repo, '--manifest', manifest, '--json']).stdout);
  assert.equal(sh(repo, ['diff', '--cached', '--name-only']).trim(), 'a.txt');
  const committed = runReceipt([
    'commit', '--cwd', repo, '--json', '--expect-tree', staged.tree,
    '--card', 'G1a', '--batch', 'G1a.9', '--type', 'feat', '--scope', 'receipt',
    '--summary', '同进程外的索引', '--gate', 'tests=1',
  ]);
  assert.equal(committed.status, 0, committed.stdout + committed.stderr);
});
