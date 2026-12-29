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

// Only current literal sites: first arguments (including fallback branches)
// and CLI error envelopes. Dynamic upstream codes require separate review.
function directCodes(source) {
  const codes = new Set();
  for (const [, arg] of source.matchAll(/(?:new ToolError|\bfail)\(\s*([^,\n]+)/g)) {
    for (const [, code] of arg.matchAll(/(?:^|[?:])\s*['"]([A-Z][A-Z0-9_]*)['"]/g)) codes.add(code);
  }
  for (const [, code] of source.matchAll(/(?:error:\s*|return\s+)\{\s*code:\s*['"]([A-Z][A-Z0-9_]*)['"],\s*message\b/g)) {
    codes.add(code);
  }
  return codes;
}

test('v1 errors cover current literal direct codes and conditional fallbacks', () => {
  const { errors } = JSON.parse(fs.readFileSync(scriptPath('contracts/roadbook.v1.json')));
  const codes = directCodes(['lib/tool-layer.mjs', 'roadbook.mjs']
    .map(file => fs.readFileSync(scriptPath(file), 'utf8')).join('\n'));
  assert.deepEqual([...directCodes("if (code === 'OTHER') fail('E2_TEST', message); // 'UNRELATED_TOKEN'")], ['E2_TEST']);
  for (const code of ['TOOL_USAGE_ERROR', 'ARCHIVE_FAILED', 'INTERNAL_ERROR']) assert.ok(codes.has(code), code);
  const missing = table => [...codes].filter(code => !Object.hasOwn(table, code));
  assert.deepEqual(missing(errors), []);
  const { TIMESTAMP_INVALID, ...incomplete } = errors;
  assert.deepEqual(missing(incomplete), ['TIMESTAMP_INVALID']);
});
