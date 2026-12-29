import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { makeRepo, sh, writeFile, scriptPath } from './helpers.mjs';
import { invokeRoadbook } from '../lib/tool-layer.mjs';

export const args = [scriptPath('roadbook.mjs'), 'call', '--input', '-', '--enable-writes'];
export const card = 'R-012';
export const phase = 'build';
export const at = '2026-12-25T10:00:00.000Z';
export const log = { card, phase, kind: 'agent_active', start: at, end: at };
export const req = (action, params, requestId = action) => ({ contractVersion: 1, action, params, requestId });
export const start = req('timing.start', { card, phase, at });
export const stage = req('receipt.stage', { manifest: 'docs/specs/R-012.md\ndocs/reviews/R-012.md' });
export const exportReq = (cardName, version, requestId) =>
  req('archive.export', { card: cardName, version, sources: ['HEAD'] }, requestId);

export function fixture(t) {
  const cwd = makeRepo();
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  for (const file of stage.params.manifest.split('\n')) writeFile(cwd, file);
  writeFile(cwd, 'unrelated.txt');
  return cwd;
}

export function archiveFixture(t) {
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

export function invoke(cwd, input, crash = '', error, env = {}) {
  // Non-crash calls exercise the tool layer in-process. Crash points and
  // isolated TMP overrides still use the real CLI child so SIGKILL and
  // system-temp cleanup semantics stay covered.
  if (!crash) {
    const saved = {};
    for (const [key, value] of Object.entries(env)) {
      saved[key] = process.env[key];
      process.env[key] = value;
    }
    try {
      const { envelope: e, exitCode } = invokeRoadbook(input, { cwd, allowWrites: true, callerCwd: cwd });
      assert.equal(exitCode, error ? 1 : 0, JSON.stringify(e));
      assert.equal(e.error?.code, error);
      return e;
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }
  const r = spawnSync(process.execPath, args, {
    cwd, input: JSON.stringify(input), encoding: 'utf8',
    env: { ...process.env, ...env, ROADBOOK_TEST_CRASH_AT: crash },
  });
  assert.ifError(r.error);
  assert.notEqual(r.status, 0, crash + ' ' + r.stdout);
  assert.equal(r.stdout + r.stderr, '', crash + ' must terminate without a response');
}

export function simultaneous(cwd, requests) {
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

const digest = text => createHash('sha256').update(text).digest('hex');
export const requestFile = (cwd, input) =>
  path.join(cwd, '.git/roadbook-2g/requests', digest(input.requestId) + '.json');
export function sealed(payload) {
  return JSON.stringify({ ...payload, checksum: digest(JSON.stringify(payload)) });
}

export function commitRequest(expectTree, batch = 'R-012.1') {
  return req('receipt.commit', { expectTree, card, batch, type: 'test', scope: 'api', gate: 'fixture=1', summary: 'fixture' }, batch);
}

export function editIntent(cwd, input, edit) {
  const file = requestFile(cwd, input);
  const { checksum, ...record } = JSON.parse(fs.readFileSync(file));
  edit(record.intent);
  fs.writeFileSync(file, sealed(record));
}

export function specsFirst(cwd) {
  writeFile(cwd, '.git/order', 'docs/specs/*\n');
  sh(cwd, ['config', 'diff.orderFile', '.git/order']);
}
