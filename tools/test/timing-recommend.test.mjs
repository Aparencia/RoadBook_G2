import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { makeRepo, scriptPath, sh, writeFile } from './helpers.mjs';
import { recommend } from '../lib/timing-recommend.mjs';
import { checklist } from '../lib/timing-checklist.mjs';

const card = 'R-011';
function fixture(a = 1000, b = 1) {
  const source = { head: 'a'.repeat(40), ledgerSha256: 'b'.repeat(64) };
  const report = { ok: true, card, phases: [{ phase: 'build', toolGateMs: 99999 }] };
  const runs = [a, b].map((elapsedMs, i) => ({
    elapsedMs, exitCode: 0, error: null, signal: null, result: structuredClone(report),
    start: new Date(i * 2000).toISOString(), end: new Date(i * 2000 + elapsedMs).toISOString(),
  }));
  return { card, before: source, after: { ...source }, report,
    baseline: { ok: true, card, attempts: 2, runs, summary: {
      wallMs: a + b + 4, toolGateMs: a + b, toolBasis: a + b ? 'measured' : 'zero',
    } } };
}

for (const key of ['head', 'ledgerSha256']) {
  test('R2-S1 计时来源不从原型或访问器取值 ' + key, () => {
    for (const inherited of [true, false]) {
      const input = fixture();
      let reads = 0;
      const value = input.before[key];
      const descriptor = { get() { reads++; return value; }, enumerable: true };
      const proto = Object.defineProperty({}, key, descriptor);
      for (const source of [input.before, input.after]) {
        delete source[key];
        if (inherited) Object.setPrototypeOf(source, proto);
        else Object.defineProperty(source, key, descriptor);
      }
      assert.deepEqual(recommend(input), { candidate: null, reason: 'SOURCE_MISSING_OR_CHANGED' });
      assert.equal(reads, 0);
    }
  });

  test('R2-S1 不可枚举的来源也要逐值核对并传给清单 ' + key, () => {
    const input = fixture();
    for (const source of [input.before, input.after]) Object.defineProperty(source, key, { enumerable: false });
    const row = recommend(input);
    assert.equal(row.candidate.source[key], input.before[key]);
    assert.equal(checklist([JSON.parse(JSON.stringify(row))]).items.length, 1);
    input.after[key] = 'c'.repeat(input.before[key].length);
    assert.deepEqual(recommend(input), { candidate: null, reason: 'SOURCE_MISSING_OR_CHANGED' });
  });
}

test('R-040 S1 同一个数组型卡号不能通过来源核对', () => {
  const input = fixture();
  input.card = input.report.card = input.baseline.card = [card];
  for (const run of input.baseline.runs) run.result.card = input.card;
  assert.deepEqual(recommend(input), { candidate: null, reason: 'NO_REPORT' });
  assert.equal(recommend(fixture()).candidate.source.card, card);
});

test('a faster or slower repeat never establishes a speedup, including measured zero', () => {
  for (const pair of [[1000, 1], [1, 1000], [0, 0]]) {
    const { candidate } = recommend(fixture(...pair));
    assert.deepEqual(candidate.facts.elapsedMs, pair);
    assert.equal(candidate.facts.toolGateMs, pair[0] + pair[1]);
    assert.equal(candidate.impact.savingsMs, null);
    assert.match(candidate.impact.limit, /样本不足/);
    assert.match(candidate.next, /账本/);
    assert.match(candidate.verify, /退出码/);
  }
});

test('missing, failed or inconsistent evidence gives no recommendation', () => {
  for (const change of [
    e => { e.after.head = 'c'.repeat(40); },
    e => { e.after.ledgerSha256 = 'd'.repeat(64); },
    e => { e.before = e.after = {}; },
    e => { e.report.phases = []; },
    e => { e.baseline.ok = false; },
    e => { e.baseline.card = 'R-012'; },
    e => { e.baseline.runs.pop(); },
    e => { e.baseline.attempts = 1; },
    e => { e.baseline.runs[0].result.phases[0].toolGateMs++; },
    e => { e.baseline.runs[1].exitCode = 1; },
    e => { e.baseline.runs[1].elapsedMs = null; },
    e => { delete e.baseline.runs[0].start; },
    e => { e.baseline.summary.wallMs = 10; },
    e => { e.baseline.summary.toolGateMs++; },
    e => { e.baseline.summary.toolBasis = 'unknown'; },
  ]) {
    const input = fixture();
    change(input);
    const out = recommend(input);
    assert.equal(out.candidate, null, String(change));
    assert.ok(out.reason);
  }
});

for (const field of ['head', 'ledgerSha256']) {
  test(`matching source snapshots reject an array wrapping a valid ${field}`, () => {
    const input = fixture();
    input.before[field] = [input.before[field]];
    input.after[field] = [input.after[field]];
    assert.deepEqual(recommend(input), { candidate: null, reason: 'SOURCE_MISSING_OR_CHANGED' });
  });
}

test('matching reports must contain valid target phases', () => {
  for (const bad of [null, {}, { phase: ['build'] }, { phase: 'bad phase' }]) {
    const input = fixture();
    input.report.phases = [bad];
    for (const run of input.baseline.runs) run.result = structuredClone(input.report);
    assert.deepEqual(recommend(input), { candidate: null, reason: 'NO_REPORT' });
  }
});

test('samples need ordered ISO timestamps independent of monotonic durations', () => {
  for (const fields of [
    { start: 0 }, { end: 0 }, { end: '1970-02-30T00:00:00Z' },
    { end: '1969-12-30T00:00:00Z' },
  ]) {
    const input = fixture();
    Object.assign(input.baseline.runs[0], fields);
    assert.deepEqual(recommend(input), { candidate: null, reason: 'INCONSISTENT_RUNS' });
  }
  const input = fixture();
  input.baseline.runs[0].end = input.baseline.runs[0].start;
  assert.deepEqual(recommend(input).candidate.facts.elapsedMs, [1000, 1]);
});

test('a signal or query error independently disqualifies an otherwise successful run', () => {
  for (const fields of [{ signal: 'SIGTERM' }, { error: 'INVALID_OUTPUT' }]) {
    const input = fixture();
    Object.assign(input.baseline.runs[1], fields);
    assert.deepEqual(recommend(input), { candidate: null, reason: 'INCONSISTENT_RUNS' });
  }
});

test('CLI reads fixed commands without changing the ledger or working tree', t => {
  const cwd = makeRepo();
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const file = 'docs/timing/ledger.jsonl';
  const text = JSON.stringify({ type: 'phase_start', phase: 'build', card, at: new Date(0), id: 's' }) + '\n';
  writeFile(cwd, file, text);
  sh(cwd, ['add', file]);
  sh(cwd, ['commit', '-qm', 'fixture']);
  function call(status, ...args) {
    const r = spawnSync(process.execPath, [scriptPath('timing-recommend.mjs'), '--card', ...args],
      { cwd, encoding: 'utf8' });
    assert.equal(r.status, status, r.stderr + r.stdout);
    return JSON.parse(r.stdout).candidate;
  }
  const c = call(0, card);
  assert.equal(c.source.head, sh(cwd, ['rev-parse', 'HEAD']).trim());
  assert.equal(c.source.samples.length, 2);
  assert.equal(c.facts.matches, 2);
  assert.equal(call(2, card, '--', 'node'), null);
  assert.equal(call(1, 'R-999'), null);
  assert.equal(sh(cwd, ['status', '--porcelain']).trim(), '');
  assert.equal(fs.readFileSync(path.join(cwd, file), 'utf8'), text);
  writeFile(cwd, file, 'corrupt\n');
  assert.equal(call(1, card), null);
});
