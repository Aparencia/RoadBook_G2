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
