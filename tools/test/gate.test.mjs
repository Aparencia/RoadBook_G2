// tools/test/gate.test.mjs · gate 的契约与负控
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { scopeSha } from '../lib/receipts.mjs';
import { baseRepo, headSha, makeRepo, runCli, scriptPath, sh, writeFile } from './helpers.mjs';

const GATE = scriptPath('gate.mjs');

function commitWithReceipt(repo, { file = 'a.txt', content = 'one\n', batch = 'R-001.1', anchor = 'root', scope, card = 'R-001' } = {}) {
  writeFile(repo, file, content);
  sh(repo, ['add', '--', file]);
  const message =
    [
      `${batch} feat(test): fixture`,
      '',
      `Roadbook-Card: ${card}`,
      `Roadbook-Batch: ${batch}`,
      `Roadbook-Anchor: ${anchor}`,
      `Roadbook-Scope-Sha: ${scope ?? scopeSha([file])}`,
      'Roadbook-Gate: gate=0',
    ].join('\n') + '\n';
  const msgFile = path.join(repo, '.git', `message-${batch}.txt`);
  fs.writeFileSync(msgFile, message, 'utf8');
  sh(repo, ['commit', '-q', '-F', msgFile]);
  return headSha(repo);
}

test('gate 绿：合法回执仓库退出 0', () => {
  const repo = makeRepo();
  commitWithReceipt(repo);
  const r = runCli(GATE, ['--skip-tests', '--cwd', repo, '--json']);
  assert.equal(r.status, 0, r.stderr);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.receipts.total, 1);
  assert.equal(payload.receipts.red, 0);
});

test('gate 负控：缺 trailer 判红', () => {
  const repo = baseRepo();
  const r = runCli(GATE, ['--skip-tests', '--cwd', repo, '--json']);
  assert.equal(r.status, 1, r.stderr);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.ok, false);
  assert.ok(
    payload.receipts.problems.some((p) => p.code === 'MISSING_TRAILER'),
    JSON.stringify(payload.receipts.problems),
  );
});

test('gate 负控：Anchor 不符判红', () => {
  const repo = makeRepo();
  commitWithReceipt(repo);
  commitWithReceipt(repo, { file: 'b.txt', batch: 'R-001.2', anchor: '1234567', scope: scopeSha(['b.txt']) });
  const r = runCli(GATE, ['--skip-tests', '--cwd', repo, '--json']);
  assert.equal(r.status, 1, r.stderr);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.ok, false);
  assert.ok(
    payload.receipts.problems.some((p) => p.code === 'ANCHOR_MISMATCH'),
    JSON.stringify(payload.receipts.problems),
  );
});
