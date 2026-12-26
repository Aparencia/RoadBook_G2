import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { makeRepo, sh, writeFile, scriptPath } from './helpers.mjs';
import { lockRootFor, readLedger } from '../lib/timing.mjs';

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
function invoke(cwd, input, crash = '', error) {
  const r = spawnSync(process.execPath, args, { cwd, input: JSON.stringify(input), encoding: 'utf8',
    env: { ...process.env, ROADBOOK_TEST_CRASH_AT: crash } });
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
    const child = spawn(process.execPath, args, { cwd, windowsHide: true });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', s => { out += s; });
    child.on('error', reject);
    child.on('close', () => {
      try { resolve(JSON.parse(out)); } catch (err) { reject(err); }
    });
    child.stdin.end(JSON.stringify(input));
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
