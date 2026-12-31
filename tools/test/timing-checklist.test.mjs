import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { makeRepo, scriptPath, sh, writeFile } from './helpers.mjs';
import { recommend } from '../lib/timing-recommend.mjs';
import { checklist } from '../lib/timing-checklist.mjs';

function observation(a = 1000, b = 1, card = 'R-011', offset = 0) {
  const source = { head: 'a'.repeat(40), ledgerSha256: 'b'.repeat(64) };
  const report = { ok: true, card, phases: [{ phase: 'build', toolGateMs: 99999 }] };
  const runs = [a, b].map((elapsedMs, i) => ({
    elapsedMs, exitCode: 0, signal: null, error: null, result: report,
    start: new Date(offset + i * 2000).toISOString(),
    end: new Date(offset + i * 2000 + elapsedMs).toISOString(),
  }));
  return recommend({ card, before: source, after: source, report, baseline: {
    ok: true, card, attempts: 2, runs,
    summary: { wallMs: a + b + 4, toolGateMs: a + b, toolBasis: a + b ? 'measured' : 'zero' },
  } });
}

test('one task per source keeps distinct measurements and ignores key order', () => {
  const first = observation();
  const duplicate = structuredClone(first);
  const { source, facts } = duplicate.candidate;
  source.samples = source.samples.map(({ start, end }) => ({ end, start }));
  duplicate.candidate.facts = Object.fromEntries(Object.entries(facts).reverse());
  const otherHead = observation();
  otherHead.candidate.source.head = 'c'.repeat(64);
  const otherLedger = observation();
  otherLedger.candidate.source.ledgerSha256 = 'd'.repeat(64);
  const input = [first, otherHead, duplicate, observation(1000, 1, 'R-011', 10000),
    observation(1, 1000), observation(0, 0), otherLedger, observation(1, 1, 'R-012')];
  const output = checklist(input);
  assert.deepEqual(output, checklist(input));
  assert.deepEqual(output.rejected, []);
  assert.deepEqual(output.items.map(item => item.evidence.length), [4, 1, 1, 1]);
  const [task, byHead, byLedger, byCard] = output.items;
  assert.equal(byHead.source.head, otherHead.candidate.source.head);
  assert.equal(byLedger.source.ledgerSha256, otherLedger.candidate.source.ledgerSha256);
  assert.equal(byCard.source.card, 'R-012');
  assert.deepEqual(task.source.commands, source.commands);
  assert.deepEqual(task.evidence.map(e => e.facts.elapsedMs), [[1000, 1], [1000, 1], [1, 1000], [0, 0]]);
  assert.deepEqual(task.evidence[0], { samples: source.samples, facts });
  assert.equal(task.savingsMs, null);
  assert.match(task.next, /账本/);
  assert.match(task.verify, /退出码/);
});

test('invalid inputs cannot add evidence to a valid group or supply instructions', () => {
  const cases = [
    c => { c.source.head = [c.source.head]; },
    c => { c.source.ledgerSha256 = [c.source.ledgerSha256]; },
    c => { c.source.card = [c.source.card]; },
    c => { c.source.head = 'a'.repeat(41); },
    c => { c.source.ledgerSha256 = 'bad'; },
    c => { c.source.commands.push('extra'); },
    c => { c.source.commands[1] += ' --run'; },
    c => { c.source.commands.reverse(); },
    c => { c.source.card = 'R-012'; },
    c => { c.source.samples.pop(); },
    c => { c.source.samples[0].start = '2025-02-30T00:00:00.000Z'; },
    c => { c.source.samples[0].start = [c.source.samples[0].start]; },
    c => { c.source.samples[1].end = c.source.samples[0].start; },
    c => { c.facts.attempts = 1; },
    c => { c.facts.matches = 1; },
    c => { c.facts.elapsedMs[0] = null; },
    c => { c.facts.elapsedMs.push(0); },
    c => { c.facts.elapsedMs = [-1, 1]; c.facts.toolGateMs = 0; },
    c => { c.facts.wallMs = null; },
    c => { c.facts.wallMs = 1000; },
    c => { c.facts.toolGateMs++; },
    c => { c.impact.repeatMs++; },
    c => { c.impact.savingsMs = 999; },
    c => { delete c.impact.savingsMs; },
    c => { delete c.verify; },
  ];
  const invalid = cases.map(change => {
    const row = observation();
    change(row.candidate);
    return row;
  });
  const safe = observation();
  safe.candidate.next = safe.candidate.verify = safe.candidate.impact.limit = 'UNTRUSTED';
  const result = checklist([...invalid, safe]);
  assert.deepEqual(result.rejected.map(r => r.line), invalid.map((_, i) => i + 1));
  assert.equal(result.items.length, 1);
  assert.doesNotMatch(JSON.stringify(result), /UNTRUSTED/);
});

test('CLI reads R-037 lines, reports original line numbers and never writes the repo', t => {
  const cwd = makeRepo();
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const ledger = 'docs/timing/ledger.jsonl';
  const text = JSON.stringify({ type: 'phase_start', card: 'R-011', phase: 'build',
    at: new Date(0), id: 's' }) + '\n';
  writeFile(cwd, ledger, text);
  sh(cwd, ['add', ledger]);
  sh(cwd, ['commit', '-qm', 'fixture']);
  const snapshot = () => [sh(cwd, ['rev-parse', 'HEAD']), sh(cwd, ['ls-files', '--stage']),
    sh(cwd, ['status', '--porcelain']), fs.readFileSync(cwd + '/' + ledger, 'utf8')];
  const before = snapshot();
  const rec = spawnSync(process.execPath, [scriptPath('timing-recommend.mjs'), '--card', 'R-011'],
    { cwd, encoding: 'utf8' });
  assert.equal(rec.status, 0, rec.stderr + rec.stdout);
  function call(status, input, ...args) {
    const r = spawnSync(process.execPath, [scriptPath('timing-checklist.mjs'), ...args],
      { cwd, input, encoding: 'utf8' });
    assert.equal(r.status, status, r.stderr + r.stdout);
    assert.equal(r.stdout.trim().split('\n').length, 1);
    const output = JSON.parse(r.stdout);
    if (status) {
      assert.deepEqual(output.items, []);
      assert.ok(output.reason);
    }
    return output;
  }
  const absent = '{"candidate":null,"reason":"NO_REPORT"}';
  const lines = [rec.stdout.trim(), '', absent, rec.stdout.trim()].join('\r\n');
  const result = call(0, lines);
  assert.deepEqual(result, call(0, lines));
  assert.deepEqual(result, call(0, '\uFEFF' + lines));
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].evidence.length, 1);
  assert.deepEqual(result.rejected, [{ line: 3, reason: 'NO_REPORT' }]);
  call(1, '');
  call(1, absent);
  call(1, 'null\n{}\n[]');
  assert.equal(call(2, rec.stdout + '{').line, 2);
  assert.equal(call(2, rec.stdout, '--run').reason, 'USAGE_INVALID');
  assert.deepEqual(snapshot(), before);
});
