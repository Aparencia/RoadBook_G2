import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { makeRepo, scriptPath, writeFile } from './helpers.mjs';
import { summarize } from '../lib/timing-baseline.mjs';

test('baseline merges windows and clips runs without counting gaps or inferring people', () => {
  const s = summarize([[10, 30], [20, 40]], [[0, 25], [20, 35], [20, 35]]);
  assert.equal(s.wallMs, 30);
  assert.equal(s.toolGateMs, 25);
  assert.equal(s.agentActiveMs, null);
  assert.equal(s.humanWaitMs, null);
  assert.deepEqual(s.unknown, ['agentActiveMs', 'humanWaitMs']);
  assert.equal(summarize([[0, 40]], [[1, 4], [8, 10]]).toolGateMs, 5);
});

test('baseline distinguishes unknown, zero and outside the window', () => {
  for (const [windows, runs, ms, basis] of [
    [[], [[5, 5]], null, 'unknown'],
    [[[0, 10]], [], null, 'unknown'],
    [[[0, 10]], [[5, 5]], 0, 'zero'],
    [[[0, 10]], [[15, 15], [10, 12]], 0, 'outside'],
    [[[0, 10]], [[5, 5], [7, 12]], 3, 'measured'],
  ]) {
    const s = summarize(windows, runs);
    assert.equal(s.toolGateMs, ms);
    assert.equal(s.toolBasis, basis);
  }
});

function invoke(cwd, args, name = 'timing-baseline.mjs') {
  const r = spawnSync(process.execPath, [scriptPath(name), ...args], { cwd, encoding: 'utf8' });
  return { status: r.status, data: JSON.parse(r.stdout) };
}
const card = ['--card', 'R-011'];
const ledger = 'docs/timing/ledger.jsonl';

function traceBaseline(launchFails = false) {
  // Record both clock reads and spawn calls in order, outside the CLI's own runs.
  const preload = `
    import child from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module';
    const events = [];
    const launchFails = ${launchFails};
    const ticks = launchFails ? [0, 2, 7, 10] : [0, 2, 7, 20, 26, 30];
    let seq = 0;
    child.spawnSync = (exe, args) => {
      events.push([exe, ...args]);
      if (launchFails) return { pid: 0, status: null, signal: null, error: { code: 'ENOENT' } };
      seq++;
      return { pid: seq, status: 0, signal: null, stdout: JSON.stringify({ seq }) };
    };
    syncBuiltinESMExports();
    process.on('exit', () => process.stderr.write(JSON.stringify(events)));
    process.hrtime.bigint = () => {
      const ms = ticks.shift();
      events.push(ms);
      return BigInt(ms) * 1000000n;
    };
  `;
  const r = spawnSync(process.execPath, [
    '--import', 'data:text/javascript,' + encodeURIComponent(preload),
    scriptPath('timing-baseline.mjs'), ...card, '--repeat', '2',
  ], { encoding: 'utf8' });
  assert.equal(r.status, launchFails ? 2 : 0, r.stderr);
  return { events: JSON.parse(r.stderr), data: JSON.parse(r.stdout) };
}

const query = [process.execPath, scriptPath('timing.mjs'), 'report', ...card, '--json'];

test('baseline issues two distinct queries and excludes gaps from measured time', () => {
  const { events, data: { runs, summary } } = traceBaseline();
  assert.deepEqual(events, [0, 2, query, 7, 20, query, 26, 30]);
  assert.deepEqual(runs.map(run => run.result.seq), [1, 2]);
  assert.deepEqual(runs.map(run => run.elapsedMs), [5, 6]);
  assert.equal(summary.toolGateMs, 11);
  assert.equal(summary.wallMs, 30);
});

test('baseline stops on a failed launch without counting it as tool time', () => {
  const { events, data } = traceBaseline(true);
  assert.deepEqual(events, [0, 2, query, 7, 10]);
  assert.equal(data.attempts, 1);
  assert.equal(data.runs.length, 1);
  assert.equal(data.runs[0].error, 'ENOENT');
  assert.equal(data.runs[0].exitCode, null);
  assert.equal(data.runs[0].elapsedMs, 5);
  assert.equal(data.summary.wallMs, 10);
  assert.equal(data.summary.toolGateMs, null);
  assert.equal(data.summary.toolBasis, 'unknown');
  assert.ok(data.summary.unknown.includes('toolGateMs'));
});

test('baseline repeats only report, preserving data and isolating target intervals', t => {
  const repo = makeRepo();
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const row = { card: 'R-011', phase: 'probe', type: 'interval', kind: 'agent_active',
    id: 'x', source: 'timing:exec', start: new Date(0), end: new Date(99) };
  const original = JSON.stringify(row) + '\n';
  writeFile(repo, ledger, original);
  const direct = invoke(repo, ['report', ...card, '--json'], 'timing.mjs');
  assert.equal(direct.status, 0);
  const { status, data } = invoke(repo, [...card, '--repeat', '2']);
  assert.equal(status, 0);
  assert.equal(data.attempts, 2);
  assert.equal(data.runs.length, 2);
  for (const run of data.runs) {
    assert.deepEqual(run.result, direct.data);
    assert.equal(run.exitCode, 0);
    assert.ok(Number.isFinite(Date.parse(run.start)) && Number.isFinite(Date.parse(run.end)));
    assert.ok(run.elapsedMs >= 0);
  }
  assert.equal(data.summary.agentActiveMs, null);
  assert.equal(data.summary.toolGateMs, data.runs.reduce((n, run) => n + run.elapsedMs, 0));
  assert.equal(fs.readFileSync(path.join(repo, ledger), 'utf8'), original);
});

test('baseline stops on first query error and rejects extra command arguments', t => {
  const repo = makeRepo();
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  writeFile(repo, ledger, 'broken\n');
  const { status, data } = invoke(repo, [...card, '--repeat', '2']);
  assert.equal(status, 1);
  assert.equal(data.attempts, 1);
  assert.equal(data.runs[0].exitCode, 1);
  assert.equal(data.runs[0].result.code, 'LEDGER_CORRUPT');
  for (const extra of [['--', 'node'], ['--repeat', '3'], ['--source', 'timing:exec']]) {
    assert.equal(invoke(repo, [...card, ...extra]).status, 2);
  }
});
