// tools/test/stage.test.mjs · G1b 写面（stage）的契约测试（含负控）
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRepo, runCli, scriptPath, sh, writeFile, writeManifest } from './helpers.mjs';

const STAGE = scriptPath('stage.mjs');
const tempIndex = (repo) => path.join(repo, '.git', 'index.receipt.dry');

function runStage(repo, args) {
  return runCli(STAGE, ['--cwd', repo, ...args]);
}

function baseRepo(files = ['a.txt']) {
  const repo = makeRepo();
  for (const file of files) writeFile(repo, file, 'one\n');
  sh(repo, ['add', '--', ...files]);
  sh(repo, ['commit', '-qm', 'base']);
  return repo;
}

test('暂存合规清单：索引就绪、树可复算、临时索引不残留', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  writeFile(repo, 'b.txt', 'new\n');
  const manifest = writeManifest(repo, ['a.txt', 'b.txt']);

  const r = runStage(repo, ['--manifest', manifest, '--json']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.code, 'OK');
  assert.equal(out.changes.length, 2);
  assert.equal(out.tree, sh(repo, ['write-tree']).trim());
  assert.equal(out.blobs['a.txt'].blob.length, 40);

  const status = sh(repo, ['status', '--porcelain']);
  assert.match(status, /^M {2}a\.txt$/m);
  assert.match(status, /^A {2}b\.txt$/m);
  assert.equal(fs.existsSync(tempIndex(repo)), false);
});

test('预演：真实索引零改动，树与正式暂存一致', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  const manifest = writeManifest(repo, ['a.txt']);
  const before = sh(repo, ['status', '--porcelain']);

  const dry = runStage(repo, ['--manifest', manifest, '--dry-run', '--json']);
  assert.equal(dry.status, 0, dry.stdout + dry.stderr);
  const dryOut = JSON.parse(dry.stdout);
  assert.equal(dryOut.code, 'DRY_RUN');
  assert.equal(sh(repo, ['status', '--porcelain']), before);
  assert.equal(fs.existsSync(tempIndex(repo)), false);

  const real = runStage(repo, ['--manifest', manifest, '--json']);
  assert.equal(real.status, 0, real.stdout + real.stderr);
  assert.equal(JSON.parse(real.stdout).tree, dryOut.tree);
});

test('负控：空清单判红', () => {
  const repo = baseRepo();
  const manifest = writeManifest(repo, []);
  const r = runStage(repo, ['--manifest', manifest, '--json']);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).code, 'EMPTY_MANIFEST');
});

test('负控：路径不存在判红，索引保持干净', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  const manifest = writeManifest(repo, ['a.txt', 'nope.txt']);
  const r = runStage(repo, ['--manifest', manifest, '--json']);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).code, 'PATH_NOT_FOUND');
  assert.equal(sh(repo, ['diff', '--cached', '--name-only']).trim(), '');
});

test('负控：目录项判红', () => {
  const repo = baseRepo();
  writeFile(repo, 'dir/x.txt', 'x\n');
  const manifest = writeManifest(repo, ['dir']);
  const r = runStage(repo, ['--manifest', manifest, '--json']);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).code, 'DIR_NOT_SUPPORTED');
});

test('负控：绝对路径判红', () => {
  const repo = baseRepo();
  const manifest = writeManifest(repo, ['/etc/passwd']);
  const r = runStage(repo, ['--manifest', manifest, '--json']);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).code, 'ABSOLUTE_PATH');
});

test('负控：被 .gitignore 排除的文件判红', () => {
  const repo = baseRepo();
  writeFile(repo, '.gitignore', 'ignored.log\n');
  writeFile(repo, 'ignored.log', 'x\n');
  const manifest = writeManifest(repo, ['ignored.log']);
  const r = runStage(repo, ['--manifest', manifest, '--json']);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).code, 'IGNORED_PATH');
});

test('负控：索引已有暂存时拒绝，且原暂存不动', () => {
  const repo = baseRepo();
  writeFile(repo, 'a.txt', 'two\n');
  sh(repo, ['add', '--', 'a.txt']);
  writeFile(repo, 'b.txt', 'new\n');
  const manifest = writeManifest(repo, ['b.txt']);
  const r = runStage(repo, ['--manifest', manifest, '--json']);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).code, 'INDEX_DIRTY');
  assert.equal(sh(repo, ['diff', '--cached', '--name-only']).trim(), 'a.txt');
});

test('负控：声明了没有改动的文件，判红并整体回滚', () => {
  const repo = baseRepo(['a.txt', 'base.txt']);
  writeFile(repo, 'a.txt', 'two\n');
  writeFile(repo, 'c.txt', 'new\n');
  const manifest = writeManifest(repo, ['a.txt', 'base.txt', 'c.txt']);
  const r = runStage(repo, ['--manifest', manifest, '--json']);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).code, 'STAGE_MISMATCH');
  assert.equal(sh(repo, ['diff', '--cached', '--name-only']).trim(), '');
  assert.equal(fs.existsSync(tempIndex(repo)), false);
});
