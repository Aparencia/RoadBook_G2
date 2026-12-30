import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { baseRepo, runCli, scriptPath, sh, writeFile } from './helpers.mjs';

const ledger = 'docs/registry/deletions.jsonl';

function snapshot(root) {
  const files = {};
  for (const file of fs.readdirSync(root, { recursive: true })) {
    const abs = path.join(root, file);
    files[file] = fs.statSync(abs).isDirectory() ? null : fs.readFileSync(abs, 'hex');
  }
  return files;
}

test('deletions 只读分组，按目标可达版本选择基线，重命名按删除处理', t => {
  const allowed = ['docs/handoffs/R-123.md', 'docs/reviews/R-123-a.1_b.md',
    'docs/reviews/R-123.md', 'docs/specs/R-123.md'];
  const other = ['docs/reviews/R-123-.md', 'docs/specs/R-1234.md', '旧 路径'];
  const root = baseRepo([...allowed, ...other]);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  function check(status, ...args) {
    const before = snapshot(root);
    const result = runCli(scriptPath('deletions.mjs'), ['--cwd', root, '--json', ...args]);
    assert.deepEqual(snapshot(root), before);
    assert.equal(result.status, status, result.stderr || result.stdout);
    return JSON.parse(result.stdout);
  }
  assert.equal(check(2).code, 'NO_VERSION_TAG');
  sh(root, ['tag', 'v1.9.0']);
  sh(root, ['tag', 'v1.10.0']);
  sh(root, ['rm', '-q', '--', ...allowed, ...other.slice(0, 2)]);
  sh(root, ['mv', other[2], 'new']);
  sh(root, ['commit', '-qm', 'remove']);
  sh(root, ['tag', 'v2.0.0-rc']);
  const red = check(1, 'check');
  assert.equal(red.from, 'v1.10.0');
  assert.deepEqual(red.all, [...allowed, ...other].sort());
  assert.deepEqual(red.allowed, allowed);
  assert.deepEqual(red.unregistered, other);
  assert.deepEqual(red.registered, []);
  const rows = other.map(path => JSON.stringify({ path, reason: '迁移', card: 'R-018' }));
  writeFile(root, ledger, rows.join('\n'));
  const green = check(0, '--from', 'HEAD^', '--to', 'HEAD');
  assert.deepEqual(green.registered, other);
  assert.deepEqual(green.unregistered, []);
  sh(root, ['tag', 'v3.0.0']);
  assert.equal(check(0, '--to', 'HEAD^').from, 'v1.10.0');
  writeFile(root, ledger, '{');
  assert.equal(check(1).code, 'BAD_JSON');
  const before = snapshot(root);
  writeFile(root, ledger, '');
  assert.notDeepEqual(snapshot(root), before);
  assert.deepEqual(check(1, '--from', 'HEAD^').unregistered, other);
});

test('deletions 坏行逐项拒绝', async () => {
  const { parseLedger } = await import('../deletions.mjs');
  const row = { path: 'a', reason: '迁移', card: 'R-018' };
  const line = JSON.stringify(row);
  for (const [text, code] of [
    ['{', 'BAD_JSON'], ['{}', 'BAD_FIELDS'], [line + '\n' + line, 'DUPLICATE_PATH'],
    [JSON.stringify({ ...row, card: 'R-1234' }), 'BAD_FIELDS'],
    [JSON.stringify({ ...row, reason: ' ' }), 'BAD_FIELDS'],
    ...['', ' ', 'a/../x', 'C:/x', '/a', 'a\\b', './x', 'x//y', 'a\0b'].map(path =>
      [JSON.stringify({ ...row, path }), 'BAD_PATH']),
  ]) assert.throws(() => parseLedger(text), { code, exit: 1 });
});

test('R018fix M4 gitlink 删除不受 diff.ignoreSubmodules 影响', t => {
  const root = baseRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sha = sh(root, ['rev-parse', 'HEAD']).trim();
  sh(root, ['update-index', '--add', '--cacheinfo', '160000,' + sha + ',module']);
  sh(root, ['commit', '-qm', 'gitlink']);
  sh(root, ['update-index', '--force-remove', 'module']);
  sh(root, ['commit', '-qm', 'remove gitlink']);
  for (const mode of ['none', 'all']) {
    sh(root, ['config', 'diff.ignoreSubmodules', mode]);
    const before = snapshot(root);
    const result = runCli(scriptPath('deletions.mjs'), ['--cwd', root, '--from', 'HEAD^', '--json']);
    assert.deepEqual(snapshot(root), before);
    assert.equal(result.status, 1, mode + ': ' + result.stdout);
    assert.deepEqual(JSON.parse(result.stdout).unregistered, ['module']);
  }
});
