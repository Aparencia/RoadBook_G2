import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { baseRepo, makeRepo, sh, writeFile, scriptPath } from './helpers.mjs';
import { commitBatch } from '../lib/commit.mjs';
import { exportArchive } from '../lib/archive.mjs';

const card = 'R-012', tag = 'v0.12.0';
const cli = scriptPath('roadbook.mjs');
function run(cwd, file, args, input, code = 0) {
  const r = spawnSync(process.execPath, [file, ...args], { cwd, input, encoding: 'utf8' });
  assert.equal(r.status, code, args.join(' ') + ': ' + r.stderr + r.stdout.slice(0, 500));
  if (file === cli) assert.equal(r.stdout.trim().split('\n').length, 1);
  return JSON.parse(r.stdout);
}
function fixture(t) {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const commit = batch => {
    sh(dir, ['add', '-A']);
    const result = commitBatch(dir, { card, batch, type: 'test', scope: 'fixture', summary: 'fixture', gate: 'fixture=1' },
      sh(dir, ['write-tree']).trim());
    assert.equal(result.ok, true, JSON.stringify(result));
    return result.commit;
  };
  for (const rel of ['tools/archive.mjs', 'AGENTS.md', 'PROCESS.md', 'README.md', 'IDEAS.md',
    'docs/specs/R-012.md', 'docs/reviews/R-012.md']) writeFile(dir, rel);
  const reviewedHead = commit('R-012.1');
  const archived = exportArchive(dir, { card, version: tag, sources: [reviewedHead] });
  assert.equal(archived.ok, true, JSON.stringify(archived));
  for (const rel of ['docs/specs/R-012.md', 'docs/reviews/R-012.md']) fs.unlinkSync(path.join(dir, rel));
  writeFile(dir, 'STATE.md', '# STATE\n\n## 裁决区（人）\n\n- 当前需求：R-012\n- 下一步：待意图\n- 版本：v0.12.0\n- 锚点：v0.12.0\n\n## 记录区（agent）\n\n- 圈状态：released\n');
  writeFile(dir, 'CHANGELOG.md', '# CHANGELOG\n\n## [0.12.0] - 2026-12-25\n\n- R-012\n\n### 回滚\n\n- git revert --no-commit v0.11.0..v0.12.0\n');
  const release = commit('R-012.2');
  sh(dir, ['tag', '-a', tag, '-m', [tag + ' R-012', '', '发布提交: ' + release, 'Docs-Commit: ' + archived.docsCommit,
    '回滚: git revert --no-commit v0.11.0..v0.12.0'].join('\n')]);
  writeFile(dir, 'pending.txt');
  return { dir, reviewedHead };
}

function snapshot(dir) {
  const files = {};
  for (const file of fs.readdirSync(dir, { recursive: true })) {
    if (file.startsWith('.git' + path.sep + 'objects' + path.sep)) continue;
    const abs = path.join(dir, file);
    files[file] = fs.statSync(abs).isDirectory() ? null : fs.readFileSync(abs, 'hex');
  }
  return files;
}
test('describe and all 13 reads match the legacy JSON without changing refs, index or working files', t => {
  const { dir, reviewedHead } = fixture(t);
  const before = snapshot(dir);
  const actions = [
    ['gate.check', { skipTests: true }, 'gate', '--skip-tests'],
    ['docs.doctor', {}, 'docs', 'doctor'],
    ['flow.get', { card }, 'flow', '--card', card],
    ['trace.get', { cycle: card }, 'trace', '--cycle', card],
    ['diagram.get', {}, 'diagram'],
    ['release.check', { tag, reviewedHead }, 'release', 'check', '--tag', tag, '--reviewed-head', reviewedHead],
    ['receipt.verify', {}, 'receipt', 'verify', '--rev', 'HEAD'],
    ['receipt.show', {}, 'receipt', 'show', '--rev', 'HEAD'],
    ['receipt.stagePreview', { manifest: 'pending.txt\n' }, 'receipt', 'stage', '--manifest', '-', '--dry-run'],
    ['archive.list', {}, 'archive', 'list'],
    ['archive.show', { card }, 'archive', 'show', '--card', card],
    ['archive.verify', { tag }, 'archive', 'verify', '--tag', tag],
    ['timing.report', { card }, 'timing', 'report', '--card', card],
  ];
  const contract = run(dir, cli, ['describe']);
  assert.deepEqual(contract, JSON.parse(fs.readFileSync(scriptPath('contracts/roadbook.v1.json'))));
  assert.equal(contract.contractVersion, 1);
  assert.deepEqual(contract.actions.filter(a => a.kind === 'read').map(a => a.name).sort(), actions.map(a => a[0]).sort());
  assert.deepEqual(contract.actions.filter(a => a.kind === 'write').map(a => a.name).sort(),
    ['archive.export', 'receipt.commit', 'receipt.stage', 'timing.log', 'timing.start', 'timing.stop']);
  assert.equal(contract.actions.length, 19);
  for (const [action, params, script, ...args] of actions) {
    const request = { contractVersion: 1, action, params, requestId: 'query' };
    const response = run(dir, cli, ['call', '--input', '-'], JSON.stringify(request));
    const legacy = run(dir, scriptPath(script + '.mjs'), [...args, '--json'], params.manifest);
    assert.deepEqual(response, { contractVersion: 1, ok: true, action, requestId: 'query', replayed: false, data: legacy }, action);
    assert.deepEqual(snapshot(dir), before, action);
  }
  for (const [action, params] of [['flow.get', { card: 'R-999' }], ['release.check', { tag: 'v9.9.9', reviewedHead }]]) {
    const result = run(dir, cli, ['call', '--input', '-'], JSON.stringify({ contractVersion: 1, action, params }), 1);
    assert.equal(result.ok, false);
    assert.equal(typeof result.error.code, 'string');
  }
  writeFile(dir, 'docs/timing/ledger.jsonl', 'broken\n');
  const bad = run(dir, cli, ['call', '--input', '-'], JSON.stringify({ contractVersion: 1, action: 'timing.report', params: { card } }), 1);
  assert.equal(bad.error.code, 'LEDGER_CORRUPT');
});

test('legacy usage errors preserve exit 2 with or without JSON', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const empty = run(dir, cli, ['call', '--input', '-'], JSON.stringify({
    contractVersion: 1, action: 'receipt.verify', params: { range: 'nope' },
  }), 2);
  assert.equal(empty.error.code, 'NO_COMMITS');
  const seeded = baseRepo();
  t.after(() => fs.rmSync(seeded, { recursive: true, force: true }));
  for (const [action, params, script, args, code] of [
    ['diagram.get', { phase: 'invalid' }, 'diagram', ['--phase', 'invalid'], 'TOOL_USAGE_ERROR'],
    ['receipt.verify', { range: 'nope' }, 'receipt', ['verify', '--range', 'nope'], 'RANGE_INVALID'],
    ['receipt.show', { rev: 'nope' }, 'receipt', ['show', '--rev', 'nope'], 'TOOL_USAGE_ERROR'],
  ]) {
    const legacy = spawnSync(process.execPath, [scriptPath(script + '.mjs'), ...args, '--json'], { cwd: seeded, encoding: 'utf8' });
    assert.equal(legacy.status, 2, legacy.stdout + legacy.stderr);
    const result = run(seeded, cli, ['call', '--input', '-'], JSON.stringify({ contractVersion: 1, action, params }), 2);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, code);
    if (legacy.stdout.trim()) assert.deepEqual(result.error.details, JSON.parse(legacy.stdout));
  }
});

test('read variants match legacy data and reject conflicting options without writes', t => {
  const { dir, reviewedHead } = fixture(t);
  const bundle = 'backup.bundle';
  sh(dir, ['bundle', 'create', bundle, '--all']);
  writeFile(dir, 'checks/ok.test.mjs', "import test from 'node:test'; test('ok', () => {});");
  const before = snapshot(dir);
  const call = (action, params, code) => run(dir, cli, ['call', '--input', '-'], JSON.stringify({ contractVersion: 1, action, params }), code);
  for (const [action, params, script, ...args] of [
    ['trace.get', { all: true }, 'trace', '--all'],
    ['diagram.get', { phase: '需求/分析' }, 'diagram', '--phase', '需求/分析'],
    ['diagram.get', { stage: '建设' }, 'diagram', '--stage', '建设'],
    ['receipt.verify', { range: 'HEAD~1..HEAD' }, 'receipt', 'verify', '--range', 'HEAD~1..HEAD'],
    ['archive.verify', { all: true }, 'archive', 'verify', '--all'],
    ['archive.show', { card, file: 'spec.md' }, 'archive', 'show', '--card', card, '--file', 'spec.md'],
    ['release.check', { tag, reviewedHead, bundle }, 'release', 'check', '--tag', tag, '--reviewed-head', reviewedHead, '--bundle', bundle],
    ['gate.check', { testDir: 'checks' }, 'gate', '--test-dir', 'checks'],
  ]) assert.deepEqual(call(action, params, 0).data, run(dir, scriptPath(script + '.mjs'), [...args, '--json']), action);
  for (const [action, params] of [
    ['trace.get', { cycle: card, all: true }], ['diagram.get', { phase: '需求/分析', stage: '建设' }],
    ['receipt.verify', { range: 'HEAD', rev: 'HEAD' }], ['archive.verify', { all: true, tag }],
  ]) assert.equal(call(action, params, 2).error.code, 'INVALID_REQUEST');
  for (const [action, params] of [
    ['archive.show', { card, file: 'missing.md' }], ['release.check', { tag, reviewedHead, bundle: 'missing' }],
    ['gate.check', { testDir: 'missing' }],
  ]) assert.equal(call(action, params, 1).ok, false);
  assert.deepEqual(snapshot(dir), before);
});
