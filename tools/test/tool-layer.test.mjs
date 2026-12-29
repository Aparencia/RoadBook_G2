import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeRepo, scriptPath } from './helpers.mjs';

const cli = scriptPath('roadbook.mjs');
test('v1 describes error codes and types for every action result', () => {
  const contract = JSON.parse(fs.readFileSync(scriptPath('contracts/roadbook.v1.json')));
  assert.ok(contract.errors?.STATE_CORRUPT);
  for (const action of contract.actions) {
    const schema = action.resultSchema;
    for (const key of schema.required) assert.ok(schema.properties[key].type, action.name + '.' + key);
    assert.ok(Object.keys(schema.properties).length > 1);
  }
});
function repo(t) {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function call(cwd, request, { target = cwd, write = false, code = 0 } = {}) {
  const args = [cli, 'call', '--input', '-', '--cwd', target];
  if (write) args.push('--enable-writes');
  const r = spawnSync(process.execPath, args, { cwd, input: JSON.stringify(request), encoding: 'utf8' });
  assert.equal(r.status, code, r.stdout + r.stderr);
  assert.equal(r.stdout.trim().split('\n').length, 1);
  const e = JSON.parse(r.stdout);
  assert.equal(e.ok, code === 0);
  return e;
}
const start = { contractVersion: 1, action: 'timing.start', params: { card: 'R-012', phase: 'build' }, requestId: 'r012-demo' };

test('same caller, different --cwd cannot duplicate a write', t => {
  const a = repo(t), b = repo(t);
  const first = call(a, start, { write: true });
  assert.equal(first.replayed, false);
  assert.deepEqual(call(a, start, { write: true }), { ...first, replayed: true });
  const other = call(a, start, { write: true, target: b, code: 1 });
  assert.equal(other.error.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(fs.existsSync(path.join(b, 'docs')), false);
  assert.equal(fs.existsSync(path.join(b, '.git/roadbook-2g')), false);
});

test('v1 rejects missing or null params and fails closed on invalid ids and write switch', t => {
  const dir = repo(t);
  for (const [change, code, error] of [
    [{ action: 'archive.list', params: null }, 2, 'INVALID_REQUEST'],
    [{ action: 'archive.list', params: undefined }, 2, 'INVALID_REQUEST'],
    [{ action: 'timing.exec' }, 2, 'UNKNOWN_ACTION'],
    [{ contractVersion: 2 }, 2, 'UNSUPPORTED_CONTRACT_VERSION'],
    [{ extra: true }, 2, 'INVALID_REQUEST'],
    [{ params: { ...start.params, typo: true } }, 2, 'INVALID_REQUEST'],
    [{ requestId: 'bad id' }, 1, 'INVALID_REQUEST_ID'],
    [{ requestId: undefined }, 1, 'REQUEST_ID_REQUIRED'],
    [{}, 1, 'WRITES_DISABLED'],
  ]) {
    const result = call(dir, { ...start, ...change }, { write: error !== 'WRITES_DISABLED', code });
    assert.equal(result.error.code, error);
  }
  assert.equal(fs.existsSync(path.join(dir, 'docs')), false);
  assert.equal(fs.existsSync(path.join(dir, '.git/roadbook-2g')), false);
});

test('v1 errors cover all direct codes including conditional fallbacks', () => {
  const { errors } = JSON.parse(fs.readFileSync(scriptPath('contracts/roadbook.v1.json')));
  const codes = new Set();
  for (const file of ['lib/tool-layer.mjs', 'roadbook.mjs']) {
    const source = fs.readFileSync(scriptPath(file), 'utf8');
    for (const [, code] of source.matchAll(/['"]([A-Z][A-Z_]+)['"]/g)) {
      // Exclude Git tokens, system errors, success codes and upstream-only comparisons.
      if (!['HEAD', 'SIGKILL', 'ENOENT', 'OK', 'NOOP', 'CREATED', 'LEDGER_LOCKED',
        'COMMIT_REJECTED', 'POST_COMMIT_MISMATCH'].includes(code)) codes.add(code);
    }
  }
  const missing = table => [...codes].filter(code => !Object.hasOwn(table, code));
  assert.deepEqual(missing(errors), []);
  const { TIMESTAMP_INVALID, ...incomplete } = errors;
  assert.deepEqual(missing(incomplete), ['TIMESTAMP_INVALID']);
});
