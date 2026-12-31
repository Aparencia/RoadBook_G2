import test from 'node:test';
import assert from 'node:assert/strict';
import { runCli, scriptPath } from './helpers.mjs';

test('路径试点可重放漏去重，区分手写未检出和生成检出', () => {
  const r = runCli(scriptPath('path-trial.mjs'), ['dedup']);
  assert.equal(r.status, 0, r.stderr);
  const { rows } = JSON.parse(r.stdout);
  assert.deepEqual(rows.map(({ fault, original, generated }) => [fault, original, generated]), [
    ['clean', false, false],
    ['dedup', false, true],
  ]);
  assert.match(rows[1].example, /duplicate=true/);
});
