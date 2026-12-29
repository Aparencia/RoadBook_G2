import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { makeRepo, sh, writeFile, scriptPath } from './helpers.mjs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { invokeRoadbook } from '../lib/tool-layer.mjs';
import { acquireLedgerLock, lockRootFor, readLedger } from '../lib/timing.mjs';

const args = [scriptPath('roadbook.mjs'), 'call', '--input', '-', '--enable-writes'];
const card = 'R-012', phase = 'build', at = '2026-12-25T10:00:00.000Z';
const log = { card, phase, kind: 'agent_active', start: at, end: at };
const req = (action, params, requestId = action) => ({ contractVersion: 1, action, params, requestId });
const start = req('timing.start', { card, phase, at });
const stage = req('receipt.stage', { manifest: 'docs/specs/R-012.md\ndocs/reviews/R-012.md' });
function fixture(t) {
  const cwd = makeRepo();
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  for (const file of stage.params.manifest.split('\n')) writeFile(cwd, file);
  writeFile(cwd, 'unrelated.txt');
  return cwd;
}
function archiveFixture(t) {
  const cwd = makeRepo();
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  for (const cardName of ['R-012', 'R-013', 'R-014']) {
    writeFile(cwd, `docs/specs/${cardName}.md`, `spec ${cardName}\n`);
    writeFile(cwd, `docs/reviews/${cardName}.md`, `review ${cardName}\n`);
  }
  sh(cwd, ['add', '-A']);
  sh(cwd, ['commit', '-qm', 'fixture']);
  return cwd;
}
const exportReq = (cardName, version, requestId) => req('archive.export', { card: cardName, version, sources: ['HEAD'] }, requestId);
function invoke(cwd, input, crash = '', error, env = {}) {
  const r = spawnSync(process.execPath, args, { cwd, input: JSON.stringify(input), encoding: 'utf8',
    env: { ...process.env, ...env, ROADBOOK_TEST_CRASH_AT: crash } });
  assert.ifError(r.error);
  if (crash) {
    assert.notEqual(r.status, 0, crash + ' ' + r.stdout);
    assert.equal(r.stdout + r.stderr, '', crash + ' must terminate without a response');
    return;
  }
  assert.equal(r.status, error ? 1 : 0, r.stdout + r.stderr);
  const e = JSON.parse(r.stdout);
  assert.equal(e.error?.code, error);
  return e;
}
function simultaneous(cwd, requests) {
  return Promise.all(requests.map(input => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, Array.isArray(input) ? input : args, { cwd, windowsHide: true });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', s => { out += s; });
    child.on('error', reject);
    child.on('close', () => {
      try { resolve(JSON.parse(out)); } catch (err) { reject(err); }
    });
    child.stdin.end(Array.isArray(input) ? undefined : JSON.stringify(input));
  })));
}

for (const point of ['', 'after-prepare', 'after-effect', 'after-done']) {
  test('six writes, stable retry and one effect: ' + (point || 'normal'), t => {
    const cwd = fixture(t);
    function once(input) {
      if (point) invoke(cwd, input, point);
      const first = invoke(cwd, input);
      assert.equal(first.replayed, Boolean(point));
      assert.deepEqual(invoke(cwd, input), { ...first, replayed: true });
      if (!point) {
        const other = input.action === 'timing.start' ? req('timing.log', log, input.requestId) : { ...start, requestId: input.requestId };
        invoke(cwd, other, '', 'IDEMPOTENCY_CONFLICT');
      }
      assert.equal(fs.existsSync(lockRootFor(cwd)), false);
      return first.data;
    }
    const tree = once(stage).tree;
    assert.equal(sh(cwd, ['write-tree']).trim(), tree);
    assert.deepEqual(sh(cwd, ['diff', '--cached', '--name-only']).trim().split('\n'), stage.params.manifest.split('\n').sort());
    const fields = { expectTree: tree, card, batch: 'R-012.1', type: 'test', scope: 'api', gate: 'fixture=1', summary: 'test', body: 'test body' };
    const result = once(req('receipt.commit', fields));
    assert.equal(sh(cwd, ['rev-list', 'HEAD']).trim(), result.commit);
    assert.equal(sh(cwd, ['rev-parse', 'HEAD^{tree}']).trim(), tree);
    assert.match(sh(cwd, ['log', '-1', '--format=%B']), /test body\n\nRoadbook-Card: R-012/);
    const archive = once(req('archive.export', { card, version: 'v0.12.0', sources: ['HEAD'] }));
    assert.equal(sh(cwd, ['rev-list', 'docs-archive']).trim(), archive.docsCommit);
    assert.equal(archive.code, 'CREATED');
    const opened = once(start);
    const closed = once(req('timing.stop', start.params));
    assert.equal(closed.record.closes, opened.record.id);
    const logged = once(req('timing.log', { ...log, id: 'business' }));
    assert.equal(logged.record.id, 'business');
    assert.deepEqual(readLedger(cwd).records, [opened.record, closed.record, logged.record]);
    if (!point) {
      assert.equal(invoke(cwd, req('timing.log', { ...log, id: 'business' }, 'second')).data.code, 'NOOP');
      invoke(cwd, req('timing.log', { ...log, id: 'business', label: 'changed' }, 'third'), '', 'ID_CONFLICT');
      invoke(cwd, req('timing.start', { ...start.params, phase: 'review' }), '', 'IDEMPOTENCY_CONFLICT');
    }
  });
}

test('atomic ledger replacement and concurrent requests', async t => {
  const cwd = fixture(t);
  invoke(cwd, req('timing.log', log));
  const before = readLedger(cwd).raw;
  invoke(cwd, start, 'timing-before-ledger-rename');
  assert.equal(readLedger(cwd).raw, before);
  const same = await simultaneous(cwd, Array(4).fill(start));
  assert.equal(same.filter(e => e.ok && e.replayed).length, 4);
  const other = await simultaneous(cwd, [1, 2, 3].map(i => req('timing.log', log, 'parallel-' + i)));
  assert.equal(other.filter(e => e.ok && !e.replayed).length, 3);
  assert.equal(readLedger(cwd).records.length, 5);
  assert.ok(readLedger(cwd).raw.startsWith(before));
  assert.deepEqual(fs.readdirSync(path.join(cwd, 'docs/timing')), ['ledger.jsonl']);
  assert.equal(fs.existsSync(lockRootFor(cwd)), false);
  const starts = await simultaneous(cwd, [1, 2].map(i => req('timing.start', { ...start.params, card: 'R-013' }, 'start-' + i)));
  assert.equal(starts.filter(e => e.ok).length, 1);
  assert.equal(starts.find(e => !e.ok).error.code, 'PHASE_ALREADY_OPEN');
});

test('valid JSON journal tamper cannot forge a replay', t => {
  const cwd = fixture(t);
  invoke(cwd, start);
  const dir = path.join(cwd, '.git/roadbook-2g/requests');
  const file = path.join(dir, fs.readdirSync(dir)[0]);
  const record = JSON.parse(fs.readFileSync(file));
  record.response.record.phase = 'forged';
  fs.writeFileSync(file, JSON.stringify(record));
  invoke(cwd, start, '', 'STATE_CORRUPT');
});

test('recovery never overwrites externally staged entries', t => {
  const cwd = fixture(t);
  invoke(cwd, stage, 'after-prepare');
  writeFile(cwd, 'docs/specs/R-012.md', 'external');
  sh(cwd, ['add', 'docs/specs/R-012.md', 'unrelated.txt']);
  const tree = sh(cwd, ['write-tree']);
  invoke(cwd, stage, '', 'RECOVERY_CONFLICT');
  assert.equal(sh(cwd, ['write-tree']), tree);
});

test('a prepared start cannot reopen a window after another writer opens it', t => {
  const cwd = fixture(t);
  invoke(cwd, start, 'after-prepare');
  invoke(cwd, { ...start, requestId: 'alternative' });
  invoke(cwd, start, '', 'RECOVERY_CONFLICT');
  assert.equal(readLedger(cwd).records.length, 1);
});

test('object exists but ref update aborted, same intent retries with original receipt checks', t => {
  const cwd = fixture(t);
  const tree = invoke(cwd, stage).data.tree;
  const input = req('receipt.commit', { expectTree: tree, card, batch: 'R-012.1', type: 'test', scope: 'api', gate: 'fixture=1', summary: 'object crash' });
  // Git has already written the commit object at the prepared hook. Veto
  // publication so Git releases its locks, then interrupt before journaling.
  const hook = '.git/hooks/reference-transaction';
  writeFile(cwd, hook, '#!/bin/sh\nif test "$1" = prepared; then\n  read old new ref\n  echo "$new" > .git/unpublished\n  exit 1\nfi\nexit 0\n');
  fs.chmodSync(path.join(cwd, hook), 0o755);
  invoke(cwd, input, 'commit-before-ref');
  const oid = fs.readFileSync(path.join(cwd, '.git/unpublished'), 'utf8').trim();
  assert.equal(sh(cwd, ['cat-file', '-t', oid]).trim(), 'commit');
  assert.equal(sh(cwd, ['rev-list', '--all']).trim(), '');
  fs.unlinkSync(path.join(cwd, hook));
  const completed = invoke(cwd, input);
  assert.equal(completed.replayed, true);
  assert.deepEqual(invoke(cwd, input), completed);
  assert.equal(sh(cwd, ['rev-list', 'HEAD']).trim(), completed.data.commit);
});

test('timing crash before ledger rename leaves no worktree temp and never removes user files', t => {
  const cwd = makeRepo();
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  writeFile(cwd, 'unrelated.txt');
  const userFile = 'docs/timing/.roadbook-0123456789abcdef01234567.tmp';
  writeFile(cwd, userFile, 'user data\n');
  invoke(cwd, req('timing.log', { ...log, id: 'pre' }, 'pre'));
  sh(cwd, ['add', 'docs/timing/ledger.jsonl', userFile, 'unrelated.txt']);
  sh(cwd, ['commit', '-qm', 'ledger base']);
  const before = readLedger(cwd).raw;
  invoke(cwd, start, 'timing-before-ledger-rename');
  assert.equal(readLedger(cwd).raw, before);
  const spillDir = path.join(cwd, '.git/roadbook-2g/tmp');
  const spilled = fs.existsSync(spillDir) ? fs.readdirSync(spillDir) : [];
  assert.equal(spilled.length, 1);
  assert.match(spilled[0], /^ledger-[a-f0-9]{24}\.tmp$/);
  assert.deepEqual(fs.readdirSync(path.join(cwd, 'docs/timing')).sort(), ['.roadbook-0123456789abcdef01234567.tmp', 'ledger.jsonl']);
  assert.equal(fs.readFileSync(path.join(cwd, userFile), 'utf8'), 'user data\n');
  assert.equal(sh(cwd, ['status', '--porcelain', '--untracked-files=all']).trim(), '');
  const otherLog = { ...log, id: 'other', start: '2026-12-25T10:01:00Z', end: '2026-12-25T10:02:00Z' };
  const other = invoke(cwd, req('timing.log', otherLog, 'different-after-crash'));
  assert.equal(other.replayed, false);
  assert.deepEqual(fs.readdirSync(path.join(cwd, 'docs/timing')).sort(), ['.roadbook-0123456789abcdef01234567.tmp', 'ledger.jsonl']);
  assert.equal(fs.readFileSync(path.join(cwd, userFile), 'utf8'), 'user data\n');
  assert.equal(sh(cwd, ['status', '--porcelain', '--untracked-files=all']).trim(), 'M docs/timing/ledger.jsonl');
  const afterOther = readLedger(cwd).raw;
  assert.ok(afterOther.startsWith(before));
  if (fs.existsSync(spillDir)) assert.deepEqual(fs.readdirSync(spillDir), []);
  const retried = invoke(cwd, start);
  assert.equal(retried.replayed, true);
  const ledger = readLedger(cwd);
  assert.equal(ledger.records.filter(entry => entry.id === retried.data.record.id).length, 1);
  assert.ok(ledger.raw.startsWith(afterOther));
  assert.deepEqual(fs.readdirSync(path.join(cwd, 'docs/timing')).sort(), ['.roadbook-0123456789abcdef01234567.tmp', 'ledger.jsonl']);
  assert.equal(fs.readFileSync(path.join(cwd, userFile), 'utf8'), 'user data\n');
  assert.equal(sh(cwd, ['status', '--porcelain', '--untracked-files=all']).trim(), 'M docs/timing/ledger.jsonl');
  if (fs.existsSync(spillDir)) assert.deepEqual(fs.readdirSync(spillDir), []);
  assert.equal(fs.existsSync(lockRootFor(cwd)), false);
});

test('archive recovery rebases a prepared intent after a peer appends and keeps an applied intent', t => {
  const rq12 = exportReq('R-012', 'v0.12.0', 'm2-a12');
  const rq13 = exportReq('R-013', 'v0.13.0', 'm2-a13');
  const rq14 = exportReq('R-014', 'v0.14.0', 'm2-a14');

  // Prepared only, no effect: a peer archives another card before retry.
  const a = archiveFixture(t);
  const seedA = invoke(a, rq14);
  assert.equal(seedA.data.code, 'CREATED');
  invoke(a, rq12, 'after-prepare');
  const peerA = invoke(a, rq13);
  assert.equal(peerA.data.code, 'CREATED');
  assert.equal(sh(a, ['rev-list', '--count', 'docs-archive']).trim(), '2');
  const recovered = invoke(a, rq12);
  assert.equal(recovered.replayed, true);
  assert.equal(recovered.data.code, 'CREATED');
  assert.equal(recovered.data.parent, peerA.data.docsCommit);
  assert.equal(recovered.data.docsCommit, sh(a, ['rev-parse', 'docs-archive']).trim());
  assert.deepEqual(
    sh(a, ['log', '--format=%s', 'docs-archive']).trim().split('\n').sort(),
    ['archive(R-012): v0.12.0', 'archive(R-013): v0.13.0', 'archive(R-014): v0.14.0'],
  );
  assert.deepEqual(invoke(a, rq12), { ...recovered, replayed: true });
  assert.equal(sh(a, ['rev-list', '--count', 'docs-archive']).trim(), '3');

  // Effect already applied: a later peer archive must not change the recovered result.
  const b = archiveFixture(t);
  const seedB = invoke(b, rq14);
  invoke(b, rq12, 'after-effect');
  const crashedTip = sh(b, ['rev-parse', 'docs-archive']).trim();
  const peerB = invoke(b, rq13);
  assert.equal(peerB.data.code, 'CREATED');
  const replayB = invoke(b, rq12);
  assert.equal(replayB.replayed, true);
  assert.equal(replayB.data.code, 'CREATED');
  assert.equal(replayB.data.docsCommit, crashedTip);
  assert.equal(replayB.data.parent, seedB.data.docsCommit);
  assert.deepEqual(invoke(b, rq12), { ...replayB, replayed: true });
  assert.equal(sh(b, ['rev-list', '--count', 'docs-archive']).trim(), '3');

  // The rebased baseline is persisted: a second crash before done still recovers as CREATED.
  const c = archiveFixture(t);
  invoke(c, rq14);
  invoke(c, rq12, 'after-prepare');
  const peerC = invoke(c, rq13);
  invoke(c, rq12, 'after-effect');
  const journalDir = path.join(c, '.git/roadbook-2g/requests');
  const journal = fs.readdirSync(journalDir)
    .map(name => JSON.parse(fs.readFileSync(path.join(journalDir, name), 'utf8')))
    .find(entry => entry.requestId === 'm2-a12');
  assert.equal(journal.state, 'prepared');
  assert.equal(journal.intent.oldTip, peerC.data.docsCommit);
  const retriedC = invoke(c, rq12);
  assert.equal(retriedC.replayed, true);
  assert.equal(retriedC.data.code, 'CREATED');
  assert.equal(retriedC.data.parent, peerC.data.docsCommit);
  assert.equal(retriedC.data.docsCommit, sh(c, ['rev-parse', 'docs-archive']).trim());
  assert.deepEqual(invoke(c, rq12), { ...retriedC, replayed: true });
  assert.equal(sh(c, ['rev-list', '--count', 'docs-archive']).trim(), '3');
});

test('archive recovery rejects a descendant rewrite that drops an existing archive record', t => {
  const cwd = archiveFixture(t);
  const rq12 = exportReq('R-012', 'v0.12.0', 'guard-a12');
  const rq14 = exportReq('R-014', 'v0.14.0', 'guard-a14');
  const seed = invoke(cwd, rq14);
  invoke(cwd, rq12, 'after-prepare');
  const oldTip = seed.data.docsCommit;
  writeFile(cwd, '.git/tamper-index.json', `${JSON.stringify({ format: 1, records: [] }, null, 2)}\n`);
  const run = (args, env = process.env) => {
    const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const blob = run(['hash-object', '-w', '.git/tamper-index.json']);
  const env = { ...process.env, GIT_INDEX_FILE: path.join(cwd, '.git/tamper.index') };
  run(['read-tree', '--empty'], env);
  run(['update-index', '--add', '--cacheinfo', `100644,${blob},index.json`], env);
  const tree = run(['write-tree'], env);
  const tampered = run(['commit-tree', tree, '-p', oldTip, '-m', 'archive(R-012): v0.12.0']);
  run(['update-ref', 'refs/heads/docs-archive', tampered, oldTip]);
  invoke(cwd, rq12, '', 'RECOVERY_CONFLICT');
  assert.equal(sh(cwd, ['rev-parse', 'docs-archive']).trim(), tampered);
  const journalDir = path.join(cwd, '.git/roadbook-2g/requests');
  const journal = fs.readdirSync(journalDir)
    .map(name => JSON.parse(fs.readFileSync(path.join(journalDir, name), 'utf8')))
    .find(entry => entry.requestId === 'guard-a12');
  assert.equal(journal.state, 'prepared');
});

test('archive recovery keeps a prepared journal on a same-card different-version conflict', t => {
  const cwd = archiveFixture(t);
  invoke(cwd, exportReq('R-012', 'v0.11.0', 'conflict-seed'));
  const target = exportReq('R-012', 'v0.12.0', 'conflict-main');
  invoke(cwd, target, 'after-prepare');
  const peer = invoke(cwd, exportReq('R-013', 'v0.13.0', 'conflict-peer'));
  assert.equal(peer.data.code, 'CREATED');
  invoke(cwd, target, '', 'RECOVERY_CONFLICT');
  assert.equal(sh(cwd, ['rev-parse', 'docs-archive']).trim(), peer.data.docsCommit);
  const journalDir = path.join(cwd, '.git/roadbook-2g/requests');
  const journal = fs.readdirSync(journalDir)
    .map(name => JSON.parse(fs.readFileSync(path.join(journalDir, name), 'utf8')))
    .find(entry => entry.requestId === 'conflict-main');
  assert.equal(journal.state, 'prepared');
});

test('archive recovery rejects a forged new card record whose files do not match its manifest', t => {
  const cwd = archiveFixture(t);
  const rq12 = exportReq('R-012', 'v0.12.0', 'forge-a12');
  const rq14 = exportReq('R-014', 'v0.14.0', 'forge-a14');
  const seed = invoke(cwd, rq14);
  invoke(cwd, rq12, 'after-prepare');
  const oldTip = seed.data.docsCommit;
  const source = 'a'.repeat(40);
  const forgedManifest = {
    format: 1,
    card: 'R-013',
    version: 'v0.13.0',
    sourceCommits: [source],
    files: [
      { path: 'review.md', sourcePath: 'docs/reviews/R-013.md', sourceCommit: source, bytes: 999, sha256: 'f'.repeat(64) },
      { path: 'spec.md', sourcePath: 'docs/specs/R-013.md', sourceCommit: source, bytes: 999, sha256: 'f'.repeat(64) },
    ],
  };
  const canonical = value => `${JSON.stringify(value, null, 2)}\n`;
  writeFile(cwd, '.git/forge/manifest.json', canonical(forgedManifest));
  writeFile(cwd, '.git/forge/spec.md', 'FORGED SPEC NOT MATCHING MANIFEST');
  writeFile(cwd, '.git/forge/review.md', 'forged review');
  writeFile(cwd, '.git/forge/unlisted.bin', 'unlisted');
  writeFile(cwd, '.git/forge/index.json', canonical({
    format: 1,
    records: [
      { card: 'R-013', version: 'v0.13.0', manifest: 'R-013/manifest.json', files: 2 },
      { card: 'R-014', version: 'v0.14.0', manifest: 'R-014/manifest.json', files: 2 },
    ],
  }));
  const run = (args, env = process.env) => {
    const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const blob = file => run(['hash-object', '-w', file]);
  const env = { ...process.env, GIT_INDEX_FILE: path.join(cwd, '.git/forge.index') };
  run(['read-tree', oldTip], env);
  run(['update-index', '--add', '--cacheinfo', `100755,${blob('.git/forge/spec.md')},R-013/spec.md`], env);
  run(['update-index', '--add', '--cacheinfo', `100644,${blob('.git/forge/review.md')},R-013/review.md`], env);
  run(['update-index', '--add', '--cacheinfo', `100644,${blob('.git/forge/manifest.json')},R-013/manifest.json`], env);
  run(['update-index', '--add', '--cacheinfo', `100644,${blob('.git/forge/unlisted.bin')},R-013/unlisted.bin`], env);
  run(['update-index', '--add', '--cacheinfo', `100644,${blob('.git/forge/index.json')},index.json`], env);
  const tree = run(['write-tree'], env);
  const forged = run(['commit-tree', tree, '-p', oldTip, '-m', 'archive(R-013): v0.13.0']);
  run(['update-ref', 'refs/heads/docs-archive', forged, oldTip]);
  invoke(cwd, rq12, '', 'RECOVERY_CONFLICT');
  assert.equal(sh(cwd, ['rev-parse', 'docs-archive']).trim(), forged);
  const journalDir = path.join(cwd, '.git/roadbook-2g/requests');
  const journal = fs.readdirSync(journalDir)
    .map(name => JSON.parse(fs.readFileSync(path.join(journalDir, name), 'utf8')))
    .find(entry => entry.requestId === 'forge-a12');
  assert.equal(journal.state, 'prepared');
});

const timing = scriptPath('timing.mjs');
const flags = ['--card', card, '--phase', phase];
function legacy(cwd, ...argv) {
  const r = spawnSync(process.execPath, [timing, ...argv], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  if (argv.includes('--json')) return JSON.parse(r.stdout);
}

test('timing CLI and v1 share phase windows, exec, aliases and explicit ids in both directions', t => {
  const cwd = fixture(t);
  const opened = invoke(cwd, start).data.record;
  const args = ['log', ...flags, '--kind', 'agent-active', '--start', at, '--end', at, '--json', '--id'];
  const interval = invoke(cwd, req('timing.log', { ...log, kind: 'agent-active', id: 'api' })).data.record;
  assert.equal(interval.kind, 'agent_active');
  const noop = legacy(cwd, ...args, 'api');
  assert.equal(noop.code, 'NOOP');
  assert.deepEqual(noop.record, interval);
  assert.equal(legacy(cwd, 'stop', ...flags, '--at', at, '--json').record.closes, opened.id);
  const old = legacy(cwd, 'start', ...flags, '--at', at, '--json');
  const business = legacy(cwd, ...args, 'old');
  assert.deepEqual(invoke(cwd, req('timing.log', { ...log, id: 'old' }, 'old-noop')).data,
    { code: 'NOOP', record: business.record });
  invoke(cwd, req('timing.log', { ...log, id: 'old', label: 'changed' }, 'old-conflict'), '', 'ID_CONFLICT');
  legacy(cwd, 'exec', ...flags, '--label', 'check', '--', process.execPath, '-e', 'process.exit(0)');
  assert.equal(invoke(cwd, req('timing.stop', { card, phase })).data.record.closes, old.record.id);
  const report = legacy(cwd, 'report', '--card', card, '--json');
  assert.deepEqual(invoke(cwd, req('timing.report', { card })).data, report);
  const rows = readLedger(cwd).records;
  assert.equal(rows.length, 7);
  assert.ok(rows.some(r => r.source === 'timing:exec' && r.exitCode === 0));
});

test('live holder times out without losing ownership, dead holder is reclaimed by v1', t => {
  const cwd = fixture(t);
  const lock = acquireLedgerLock(cwd);
  assert.ok(lock.ok);
  try {
    const file = path.join(lock.lockRoot, 'ticket.' + lock.token);
    const before = fs.readFileSync(file);
    const result = invokeRoadbook(start, { cwd, allowWrites: true, lockTimeoutMs: 80 });
    assert.equal(result.exitCode, 1);
    assert.equal(result.envelope.error.code, 'IDEMPOTENCY_IN_PROGRESS');
    assert.deepEqual(fs.readFileSync(file), before);
    assert.deepEqual(fs.readdirSync(lock.lockRoot), [path.basename(file)]);
    assert.equal(fs.existsSync(path.join(cwd, '.git/roadbook-2g')), false);
    assert.equal(readLedger(cwd).raw, '');
  } finally { lock.release(); }
  const helper = "import { acquireLedgerLock } from " + JSON.stringify(new URL('../lib/timing.mjs', import.meta.url).href)
    + "; if (!acquireLedgerLock(process.cwd()).ok) process.exit(1)";
  const dead = spawnSync(process.execPath, ['--input-type=module', '-e', helper], { cwd });
  assert.equal(dead.status, 0);
  assert.equal(fs.readdirSync(lockRootFor(cwd)).length, 1);
  assert.equal(invoke(cwd, start).replayed, false);
  assert.equal(readLedger(cwd).records.length, 1);
  assert.equal(fs.existsSync(lockRootFor(cwd)), false);
});

test('simultaneous parameter conflict and competing legacy start have one winner each', async t => {
  const cwd = fixture(t);
  const pair = [req('timing.log', log, 'race'), req('timing.log', { ...log, label: 'other' }, 'race')];
  const results = await simultaneous(cwd, pair);
  assert.equal(results.filter(r => r.ok).length, 1);
  assert.equal(results.find(r => !r.ok).error.code, 'IDEMPOTENCY_CONFLICT');
  const winner = results.findIndex(r => r.ok);
  assert.deepEqual(readLedger(cwd).records, [results[winner].data.record]);
  assert.deepEqual(invoke(cwd, pair[winner]), { ...results[winner], replayed: true });
  const lock = acquireLedgerLock(cwd);
  assert.ok(lock.ok);
  const both = simultaneous(cwd, [start, [timing, 'start', ...flags, '--at', at, '--json']]);
  try {
    // Force overlap by waiting for both contenders to queue behind us.
    const deadline = Date.now() + 15000;
    while (fs.readdirSync(lock.lockRoot).filter(name => name.startsWith('ticket.')).length < 3) {
      assert.ok(Date.now() < deadline, 'both writers must use the same queue');
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  } finally { lock.release(); }
  const replies = await both;
  assert.equal(replies.filter(r => r.ok).length, 1);
  const failed = replies.find(r => !r.ok);
  assert.equal(failed.error?.code ?? failed.code, 'PHASE_ALREADY_OPEN');
  assert.equal(readLedger(cwd).records.length, 2);
  assert.equal(fs.existsSync(lockRootFor(cwd)), false);
});

const digest = text => createHash('sha256').update(text).digest('hex');
const requestFile = (cwd, input) => path.join(cwd, '.git/roadbook-2g/requests', digest(input.requestId) + '.json');
function sealed(payload) {
  return JSON.stringify({ ...payload, checksum: digest(JSON.stringify(payload)) });
}

test('invalid journal JSON, missing fields, moved repository and resealed invalid intent fail closed', t => {
  const cwd = fixture(t);
  invoke(cwd, start);
  const file = requestFile(cwd, start);
  const { checksum, ...payload } = JSON.parse(fs.readFileSync(file));
  const before = readLedger(cwd).raw;
  for (const text of ['{', ...['response', 'repository', 'requestId', 'action', 'fingerprint'].map(key =>
    sealed({ ...payload, [key]: undefined })), sealed({ ...payload, intent: {} })]) {
    fs.writeFileSync(file, text);
    invoke(cwd, start, '', 'STATE_CORRUPT');
    assert.equal(fs.readFileSync(file, 'utf8'), text);
    assert.equal(readLedger(cwd).raw, before);
  }
  fs.writeFileSync(file, sealed(payload));
  const moved = fixture(t);
  writeFile(moved, 'docs/timing/ledger.jsonl', before);
  writeFile(moved, path.relative(cwd, file), sealed(payload));
  invoke(moved, start, '', 'STATE_CORRUPT');
  assert.equal(readLedger(moved).raw, before);
  const input = req('timing.log', log);
  invoke(cwd, input, 'after-prepare');
  const prepared = requestFile(cwd, input);
  const { checksum: ignored, ...record } = JSON.parse(fs.readFileSync(prepared));
  record.intent.record.kind = 'bogus';
  fs.writeFileSync(prepared, sealed(record));
  invoke(cwd, input, '', 'STATE_CORRUPT');
  assert.equal(readLedger(cwd).raw, before);
});

function commitRequest(expectTree, batch = 'R-012.1') {
  return req('receipt.commit', { expectTree, card, batch, type: 'test', scope: 'api', gate: 'fixture=1', summary: 'fixture' }, batch);
}

test('rejected commit clears prepared and retries the same request after hook removal', t => {
  const cwd = fixture(t);
  const input = commitRequest(invoke(cwd, stage).data.tree);
  const hook = '.git/hooks/pre-commit';
  writeFile(cwd, hook, '#!/bin/sh\nexit 1\n');
  fs.chmodSync(path.join(cwd, hook), 0o755);
  invoke(cwd, input, '', 'COMMIT_REJECTED');
  assert.equal(fs.existsSync(requestFile(cwd, input)), false);
  assert.equal(sh(cwd, ['write-tree']).trim(), input.params.expectTree);
  assert.equal(sh(cwd, ['rev-list', '--all']).trim(), '');
  fs.unlinkSync(path.join(cwd, hook));
  assert.equal(invoke(cwd, input).replayed, false);
  assert.equal(invoke(cwd, input).replayed, true);
  assert.equal(sh(cwd, ['rev-list', '--count', 'HEAD']).trim(), '1');
});

test('stage recognizes a matching peer index, commit distinguishes descendants from competing commits', t => {
  const cwd = fixture(t);
  invoke(cwd, stage, 'after-prepare');
  const peer = invoke(cwd, { ...stage, requestId: 'peer' });
  assert.deepEqual(invoke(cwd, stage).data, peer.data);
  const input = commitRequest(peer.data.tree);
  invoke(cwd, input, 'after-effect');
  const first = sh(cwd, ['rev-parse', 'HEAD']).trim();
  const next = invoke(cwd, req('receipt.stage', { manifest: 'unrelated.txt' }, 'next'));
  const second = invoke(cwd, commitRequest(next.data.tree, 'R-012.2'));
  assert.equal(invoke(cwd, input).data.commit, first);
  assert.equal(sh(cwd, ['rev-parse', 'HEAD']).trim(), second.data.commit);
  const other = fixture(t);
  invoke(other, stage);
  invoke(other, input, 'after-prepare');
  const competitor = invoke(other, commitRequest(peer.data.tree, 'R-012.3'));
  invoke(other, input, '', 'RECOVERY_CONFLICT');
  assert.equal(sh(other, ['rev-parse', 'HEAD']).trim(), competitor.data.commit);
});

test('peer export of identical card is NOOP, divergent content remains a conflict', t => {
  const input = exportReq(card, 'v0.12.0', 'original');
  for (const changed of [false, true]) {
    const cwd = archiveFixture(t);
    invoke(cwd, input, 'after-prepare');
    if (changed) {
      writeFile(cwd, 'docs/specs/R-012.md', 'changed\n');
      sh(cwd, ['commit', '-qam', 'different source']);
    }
    const peer = invoke(cwd, { ...input, requestId: 'peer' });
    assert.equal(peer.data.code, 'CREATED');
    if (changed) invoke(cwd, input, '', 'RECOVERY_CONFLICT');
    else {
      const result = invoke(cwd, input);
      assert.equal(result.replayed, true);
      assert.deepEqual(result.data, { ...peer.data, code: 'NOOP', parent: null });
      assert.deepEqual(invoke(cwd, input), result);
    }
    assert.equal(sh(cwd, ['rev-list', 'docs-archive']).trim(), peer.data.docsCommit);
  }
});

test('all six writes: immediate crash hygiene, peer before retry and full normal data parity', t => {
  const seed = fixture(t);
  writeFile(seed, 'docs/timing/ledger.jsonl', '');
  sh(seed, ['add', '-A']);
  sh(seed, ['commit', '-qm', 'tracked baseline']);
  const temp = fs.mkdtempSync(path.join(tmpdir(), 'rb-isolated-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const env = { GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at, TMP: temp, TEMP: temp, TMPDIR: temp };
  function exercise(point) {
    const cwd = fixture(t);
    fs.cpSync(seed, cwd, { recursive: true });
    writeFile(cwd, 'docs/specs/R-012.md', 'final spec\n');
    writeFile(cwd, 'docs/reviews/R-012.md', 'final review\n');
    const data = [];
    let peers = 0;
    function once(input) {
      const call = (request, crash) => invoke(cwd, request, crash, undefined, env);
      const crash = point === 'special'
        ? (input.action.startsWith('timing.') ? 'timing-before-ledger-rename'
          : input.action === 'receipt.commit' ? 'commit-before-ref' : '')
        : point;
      if (crash) {
        const hook = '.git/hooks/reference-transaction';
        if (crash === 'commit-before-ref') {
          writeFile(cwd, hook, '#!/bin/sh\nif test "$1" = prepared; then exit 1; fi\nexit 0\n');
          fs.chmodSync(path.join(cwd, hook), 0o755);
        }
        call(input, crash);
        assert.deepEqual(fs.readdirSync(temp), [], input.action + ' ' + point);
        assert.deepEqual(fs.readdirSync(path.join(cwd, 'docs/timing')), ['ledger.jsonl']);
        assert.doesNotMatch(sh(cwd, ['status', '--porcelain', '--untracked-files=all']), /^\?\?/m);
        if (crash === 'commit-before-ref') fs.unlinkSync(path.join(cwd, hook));
        peers++;
        const peer = call(req('timing.log', log, 'peer-' + input.action));
        assert.equal(peer.replayed, false);
      }
      const result = call(input);
      assert.equal(result.replayed, Boolean(crash));
      assert.deepEqual(call(input), { ...result, replayed: true });
      data.push(result.data);
      return result.data;
    }
    once(commitRequest(once(stage).tree));
    once(exportReq(card, 'v0.12.0', 'archive'));
    once(start);
    once(req('timing.stop', start.params));
    once(req('timing.log', log));
    assert.equal(readLedger(cwd).records.length, 3 + peers);
    return data;
  }
  const normal = exercise('');
  for (const point of ['after-prepare', 'after-effect', 'after-done', 'special']) assert.deepEqual(exercise(point), normal, point);
});

function editIntent(cwd, input, edit) {
  const file = requestFile(cwd, input);
  const { checksum, ...record } = JSON.parse(fs.readFileSync(file));
  edit(record.intent);
  fs.writeFileSync(file, sealed(record));
}

for (const mode of ['expired', 'missing', 'legacy', 'direct', 'own', 'array', 'malformed']) {
  test('R017 archive ownership: ' + mode, async t => {
    const cwd = archiveFixture(t);
    const input = exportReq(card, 'v0.12.0', 'original');
    const peer = mode === 'legacy' || mode === 'direct';
    invoke(cwd, input, peer ? 'after-prepare' : 'after-effect');
    if (peer) {
      if (mode === 'legacy') editIntent(cwd, input, i => delete i.owner);
      const { exportArchive } = await import('../lib/archive.mjs');
      assert.equal(exportArchive(cwd, input.params).code, 'CREATED');
    } else if (mode === 'expired' || mode === 'missing') {
      assert.match(sh(cwd, ['reflog', 'show', 'docs-archive']), /roadbook-export /);
      if (mode === 'expired') sh(cwd, ['reflog', 'expire', '--expire=now', 'refs/heads/docs-archive']);
      else sh(cwd, ['reflog', 'delete', 'docs-archive@{0}']);
      assert.equal(sh(cwd, ['reflog', 'show', 'docs-archive']), '');
    } else if (mode === 'array' || mode === 'malformed') {
      editIntent(cwd, input, i => { i.owner = mode === 'array' ? [i.owner] : '-'.repeat(36); });
    }
    const tip = sh(cwd, ['rev-parse', 'docs-archive']).trim();
    if (mode === 'own' || mode === 'direct') {
      const recovered = invoke(cwd, input);
      assert.equal(recovered.data.code, peer ? 'NOOP' : 'CREATED');
      assert.equal(recovered.data.docsCommit, tip);
      assert.deepEqual(invoke(cwd, input), recovered);
    } else {
      const error = ['array', 'malformed'].includes(mode) ? 'STATE_CORRUPT' : 'RECOVERY_CONFLICT';
      for (let n = 0; n < 2; n++) {
        invoke(cwd, input, '', error);
        assert.equal(JSON.parse(fs.readFileSync(requestFile(cwd, input))).state, 'prepared');
      }
    }
    assert.equal(sh(cwd, ['rev-list', 'docs-archive']).trim(), tip);
  });
}

for (const partial of [false, true]) {
  test('R017 unchanged manifest, partial=' + partial, t => {
    const cwd = fixture(t);
    sh(cwd, ['add', 'unrelated.txt']);
    sh(cwd, ['commit', '-qm', 'baseline']);
    const input = req('receipt.stage', { manifest: 'unrelated.txt' + (partial ? '\n' + stage.params.manifest : '') });
    const normal = invoke(cwd, input, '', 'STAGE_MISMATCH');
    invoke(cwd, input, 'after-prepare');
    assert.deepEqual(invoke(cwd, input, '', 'STAGE_MISMATCH').error, normal.error);
    assert.equal(sh(cwd, ['diff', '--cached', '--name-only']), '');
    assert.equal(fs.existsSync(requestFile(cwd, input)), false);
  });
}

for (const [name, edit] of Object.entries({
  empty: i => { i.previewChanges = []; },
  missing: i => i.previewChanges.pop(),
  duplicate: i => i.previewChanges.push(i.previewChanges[0]),
  status: i => { i.previewChanges[0].status = 'M'; },
  invalid: i => { i.previewChanges[0].status = '?'; },
  oid: i => { i.expectTree = 'g'.repeat(40); },
})) {
  test('R017 resealed stage: ' + name, t => {
    const cwd = fixture(t);
    invoke(cwd, stage, 'after-effect');
    const tree = sh(cwd, ['write-tree']);
    editIntent(cwd, stage, edit);
    invoke(cwd, stage, '', 'STATE_CORRUPT');
    assert.equal(sh(cwd, ['write-tree']), tree);
  });
}

test('R017 stage validates preview before retry and done replay', t => {
  for (const point of ['after-prepare', 'after-done']) {
    const cwd = fixture(t);
    invoke(cwd, stage, point);
    const tree = sh(cwd, ['write-tree']);
    editIntent(cwd, stage, i => { i.previewChanges[0].status = 'M'; });
    invoke(cwd, stage, '', 'STATE_CORRUPT');
    assert.equal(sh(cwd, ['write-tree']), tree);
  }
});

test('R017 SHA-256 stage replays both unborn and committed baselines', t => {
  const cwd = fs.mkdtempSync(path.join(tmpdir(), 'rb-sha256-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  sh(cwd, ['init', '--object-format=sha256', '-q']);
  for (const status of ['A', 'M']) {
    writeFile(cwd, 'a.txt', status);
    const input = req('receipt.stage', { manifest: 'a.txt' }, status);
    const first = invoke(cwd, input);
    assert.equal(first.replayed, false);
    assert.match(first.data.tree, /^[a-f0-9]{64}$/);
    assert.deepEqual(first.data.changes, [{ status, path: 'a.txt' }]);
    assert.deepEqual(invoke(cwd, input), { ...first, replayed: true });
    if (status === 'A') sh(cwd, ['-c', 'user.name=test', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'base']);
  }
});

function specsFirst(cwd) {
  writeFile(cwd, '.git/order', 'docs/specs/*\n');
  sh(cwd, ['config', 'diff.orderFile', '.git/order']);
}

for (const sample of ['Unicode', 'diff.orderFile']) {
  test('R017 M7 commit data and replay match normal execution with ' + sample, t => {
    const files = sample === 'Unicode' ? ['\uE000.txt', '\u{1F600}.txt'] : stage.params.manifest.split('\n');
    const env = { GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at };
    function run(point) {
      const cwd = fixture(t);
      if (sample === 'Unicode') {
        for (const file of files) writeFile(cwd, file);
      } else {
        specsFirst(cwd);
      }
      const staged = invoke(cwd, req('receipt.stage', { manifest: files.join('\n') })).data;
      if (sample === 'diff.orderFile') {
        assert.deepEqual(sh(cwd, ['diff', '--cached', '--name-only']).trim().split('\n'), files);
      }
      const input = commitRequest(staged.tree);
      if (point) invoke(cwd, input, point, undefined, env);
      const result = invoke(cwd, input, '', undefined, env);
      const replay = invoke(cwd, input);
      assert.equal(replay.replayed, true);
      assert.deepEqual(replay.data, result.data);
      return result.data;
    }
    const normal = run('');
    assert.deepEqual(normal.changes, [...files].sort().map(path => ({ status: 'A', path })));
    for (const point of ['after-effect', 'after-prepare', 'after-done']) {
      assert.deepEqual(run(point), normal);
    }
  });
}

test('R017 M7 commit replay orders legacy done changes', t => {
  const cwd = fixture(t);
  const input = commitRequest(invoke(cwd, stage).data.tree);
  const expected = invoke(cwd, input).data;
  const file = requestFile(cwd, input);
  const { checksum, ...record } = JSON.parse(fs.readFileSync(file));
  record.response.changes.reverse();
  fs.writeFileSync(file, sealed(record));
  assert.deepEqual(invoke(cwd, input).data, expected);
});

for (const point of ['after-effect', 'after-prepare']) {
  test('R017 second M5 diff.orderFile ' + point, t => {
    const expected = invoke(fixture(t), stage).data;
    const cwd = fixture(t);
    invoke(cwd, stage, point);
    specsFirst(cwd);
    const recovered = invoke(cwd, stage);
    assert.deepEqual(recovered.data, expected);
    assert.deepEqual(sh(cwd, ['diff', '--cached', '--name-only']).trim().split('\n'), stage.params.manifest.split('\n'));
    sh(cwd, ['config', '--unset', 'diff.orderFile']);
    assert.deepEqual(invoke(cwd, stage), recovered);
  });
}

test('R017 second M5 normal stage and legacy done use stable path order', t => {
  const expected = invoke(fixture(t), stage).data;
  const cwd = fixture(t);
  specsFirst(cwd);
  assert.deepEqual(invoke(cwd, stage).data, expected);
  const file = requestFile(cwd, stage);
  const { checksum, ...record } = JSON.parse(fs.readFileSync(file));
  record.response.changes.reverse();
  fs.writeFileSync(file, sealed(record));
  assert.deepEqual(invoke(cwd, stage).data, expected);
  editIntent(cwd, stage, i => i.previewChanges.reverse());
  assert.deepEqual(invoke(cwd, stage).data, expected);
});

for (const [name, edit] of Object.entries({
  missing: i => i.previewChanges.pop(),
  duplicate: i => i.previewChanges.push(i.previewChanges[0]),
  extra: i => i.previewChanges.push({ path: 'unrelated.txt', status: 'A' }),
  status: i => { i.previewChanges[0].status = 'M'; },
  tree: i => { i.expectTree = '0'.repeat(i.expectTree.length); },
})) {
  test('R017 second M5 order change with corrupt ' + name, t => {
    const cwd = fixture(t);
    invoke(cwd, stage, 'after-effect');
    specsFirst(cwd);
    const tree = sh(cwd, ['write-tree']);
    editIntent(cwd, stage, edit);
    invoke(cwd, stage, '', name === 'tree' ? 'RECOVERY_CONFLICT' : 'STATE_CORRUPT');
    assert.equal(sh(cwd, ['write-tree']), tree);
  });
}

for (const mode of ['crash', 'rebase', 'retry', 'peer']) {
  test('R017 second S2 legacy archive ' + mode, t => {
    const cwd = archiveFixture(t);
    const input = exportReq(card, 'v0.12.0', 'legacy');
    const read = () => JSON.parse(fs.readFileSync(requestFile(cwd, input)));
    invoke(cwd, input, 'after-prepare');
    editIntent(cwd, input, i => delete i.owner);
    if (mode === 'peer') {
      invoke(cwd, { ...input, requestId: 'peer' });
      for (let n = 0; n < 2; n++) {
        invoke(cwd, input, '', 'RECOVERY_CONFLICT');
        assert.equal(read().state, 'prepared');
        assert.equal(read().intent.owner, undefined);
      }
    } else {
      if (mode === 'rebase') invoke(cwd, exportReq('R-013', 'v0.13.0', 'peer'));
      if (mode !== 'retry') invoke(cwd, input, 'after-effect');
      const prepared = read();
      assert.equal(prepared.state, 'prepared');
      const result = invoke(cwd, input);
      assert.equal(result.data.code, 'CREATED');
      assert.equal(result.data.docsCommit, sh(cwd, ['rev-parse', 'docs-archive']).trim());
      assert.deepEqual(invoke(cwd, input), result);
      const { state, intent } = read();
      assert.equal(state, 'done');
      if (mode === 'retry') {
        editIntent(cwd, input, i => delete i.owner);
        assert.deepEqual(invoke(cwd, input), result);
      } else {
        assert.equal(typeof intent.owner, 'string');
        assert.equal(intent.owner, prepared.intent.owner);
        assert.equal(sh(cwd, ['reflog', 'show', '-1', '--format=%gs', 'docs-archive']).trim(), 'roadbook-export ' + intent.owner);
      }
    }
    assert.equal(sh(cwd, ['rev-list', '--count', 'docs-archive']).trim(), mode === 'rebase' ? '2' : '1');
  });
}
