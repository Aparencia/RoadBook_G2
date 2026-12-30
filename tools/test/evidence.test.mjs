import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { commitBatch } from '../lib/commit.mjs';
import { seal } from '../lib/batch.mjs';
import { makeRepo, headSha, scriptPath, sh, writeFile } from './helpers.mjs';

function fixture(t, card = 'R-018') {
  const root = makeRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const file of ['batch.mjs', 'gate.mjs', 'verify.mjs', 'lib/git.mjs', 'lib/batch.mjs', 'lib/audit.mjs', 'lib/receipts.mjs']) {
    writeFile(root, 'tools/' + file, fs.readFileSync(scriptPath(file)));
  }
  writeFile(root, 'STATE.md', 'R-018\n');
  writeFile(root, 'tools/test/one.test.mjs', "import test from 'node:test'; test('one', () => {});\n");
  sh(root, ['add', '-A']);
  const fields = { card, batch: 'R-018.1', type: 'test', scope: 'audit', summary: 'fixture', gate: 'fixture' };
  assert.ok(commitBatch(root, fields, sh(root, ['write-tree']).trim()).ok);
  const parent = headSha(root);
  writeFile(root, 'code.js');
  sh(root, ['add', 'code.js']);
  const tree = sh(root, ['write-tree']).trim();
  function run(args, status, data) {
    const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', input: JSON.stringify(data) });
    assert.equal(result.status, status, result.stdout + result.stderr);
    return JSON.parse(result.stdout);
  }
  function commit(gate, evidence, status, data, expected = tree) {
    return run([scriptPath('receipt.mjs'), 'commit', '--expect-tree', expected, '--card', 'R-018',
      '--batch', 'R-018.2', '--type', 'test', '--scope', 'audit', '--summary', 'test',
      '--gate', gate, '--json', ...(evidence ? ['--evidence', evidence] : [])], status, data);
  }
  return { root, run, commit, tree, parent };
}

test('R-018 提交前验证文件或 stdin，拒绝错误证据且不推进 HEAD', t => {
  const { root, tree, parent, commit, run } = fixture(t);
  const gate = 'gate=0;tests=1/1;receipts=1/1';
  const record = { parent, tree, exit: 0,
    output: 'gate · repo @ ' + parent.slice(0, 7) + '\n[绿] tests 1/1\n[绿] receipts 1/1\n[绿] cards 1/1\ngate = 0\n' };
  const wrong = '0'.repeat(40);
  const before = sh(root, ['status', '--porcelain']);
  for (const change of [{ tree: wrong }, { parent: wrong }, { exit: 1 }, { output: 'bad' }]) {
    assert.equal(commit(gate, '-', 1, { ...record, ...change }).code, 'EVIDENCE_MISMATCH');
  }
  assert.equal(commit(gate, 'absent', 1).code, 'EVIDENCE_MISSING');
  assert.equal(commit(gate.replace('1/1', '2/2'), '-', 1, record).ok, false);
  assert.equal(headSha(root), parent);
  assert.equal(sh(root, ['status', '--porcelain']), before);
  assert.equal(commit(gate, '-', 0, record).ok, true);
  assert.equal(run([scriptPath('audit.mjs'), 'check', 'HEAD'], 0, record).state, 'match');
});

test('R-018 full 私有证据与 pre 逐项对账，缺失或篡改不放行', t => {
  const { root, run, commit, tree, parent } = fixture(t);
  const pre = run(['tools/batch.mjs', 'pre'], 0);
  const file = path.join(root, '.git/roadbook-2g/audit', tree + '.json');
  assert.equal(path.resolve(pre.evidence), file);
  const raw = fs.readFileSync(file, 'utf8');
  const { checksum, ...data } = JSON.parse(raw);
  assert.equal(data.parent, parent);
  assert.equal(data.tree, tree);
  assert.equal(data.receipt, pre.receipt);
  assert.match(data.output, /\[绿\] tests 1\/1\n\[绿\] receipts 1\/1\n\[绿\] cards 1\/1/);
  assert.equal(commit(pre.receipt, file, 0).ok, true);
  const post = status => run(['tools/batch.mjs', 'post'], status);
  const snapshot = () => [headSha(root), sh(root, ['show-ref']), fs.readFileSync(path.join(root, '.git/index'))];
  const before = snapshot();
  assert.equal(post(0).executed, true);
  assert.deepEqual(snapshot(), before);
  assert.equal(fs.readFileSync(file, 'utf8'), raw);
  assert.equal(run([scriptPath('audit.mjs'), 'check', 'HEAD'], 0, JSON.parse(raw)).state, 'match');
  for (const patch of [{ parent: tree }, { tree: parent }, { receipt: 'other' },
    { checks: { ...data.checks, passed: 2 } }, { output: data.output.replace('1/1', '2/2') }]) {
    fs.writeFileSync(file, JSON.stringify(seal({ ...data, ...patch })));
    assert.equal(post(1).code, 'EVIDENCE_MISMATCH');
  }
  fs.writeFileSync(file, JSON.stringify({ ...data, checksum: 'broken' }));
  assert.equal(post(1).code, 'EVIDENCE_MISMATCH');
  fs.unlinkSync(file);
  assert.equal(post(1).code, 'EVIDENCE_MISSING');
  assert.deepEqual(snapshot(), before);
  assert.equal(sh(root, ['status', '--porcelain']), '');
});

test('R-018 未指定 evidence 的提交保留原行为，post 拦下改写的 docs 回执', t => {
  const { root, run } = fixture(t);
  sh(root, ['mv', 'code.js', 'README.md']);
  const pre = run(['tools/batch.mjs', 'pre'], 0);
  assert.equal(pre.scope, 'docs');
  const changed = pre.receipt.replace('documents=1', 'documents=2');
  run([scriptPath('receipt.mjs'), 'commit', '--expect-tree', pre.tree, '--card', 'R-018',
    '--batch', 'R-018.2', '--type', 'test', '--scope', 'docs', '--summary', 'test',
    '--gate', changed, '--json'], 0);
  assert.equal(run(['tools/batch.mjs', 'post'], 1).code, 'EVIDENCE_MISMATCH');
});

const gate = 'gate=0;tests=1/1;receipts=1/1';
const proof = ({ parent, tree }) => ({ parent, tree, exit: 0,
  output: 'gate · repo @ ' + parent.slice(0, 7) + '\n[绿] tests 1/1\n[绿] receipts 1/1\ngate = 0\n' });

test('R018fix M2 已提交的证据按原父提交重试，冲突与篡改仍拒绝', t => {
  const f = fixture(t);
  const data = proof(f);
  const { root, commit } = f;
  const first = commit(gate, '-', 0, data);
  const index = () => fs.readFileSync(path.join(root, '.git/index'));
  const bytes = index();
  assert.equal(commit(gate, '-', 0, data).code, 'NOOP');
  for (const patch of [{ parent: first.commit }, { tree: f.parent }, { exit: 1 }]) {
    assert.equal(commit(gate, '-', 1, { ...data, ...patch }).code, 'EVIDENCE_MISMATCH');
  }
  assert.equal(commit(gate.replace('1/1', '2/2'), '-', 1,
    { ...data, output: data.output.replace('1/1', '2/2') }).code, 'EVIDENCE_MISMATCH');
  assert.equal(commit(gate, '-', 1, data, f.parent).code, 'CONFLICT');
  assert.ok(index().equals(bytes));
  assert.equal(commit(gate, null, 0).code, 'NOOP');
  assert.equal(headSha(root), first.commit);
});

test('R018fix S1 拒绝过期证据不刷新真实索引', t => {
  const f = fixture(t);
  const { root, commit } = f;
  writeFile(root, 'code.js', 'new\n');
  sh(root, ['add', 'code.js']);
  const staged = () => sh(root, ['ls-files', '--stage']);
  const index = () => fs.readFileSync(path.join(root, '.git/index'));
  const before = staged(), bytes = index();
  assert.equal(commit(gate, '-', 1, proof(f)).code, 'EVIDENCE_MISMATCH');
  assert.equal(headSha(root), f.parent);
  assert.equal(staged(), before);
  assert.ok(index().equals(bytes), 'index bytes changed');
  const tree = sh(root, ['write-tree']).trim();
  assert.equal(commit(gate, '-', 0, { ...proof(f), tree }, tree).code, 'OK');
});

test('R018S2 full pre 遇异常卡不得出证', t => {
  const { root, run, tree } = fixture(t, 'foo');
  const result = run(['tools/batch.mjs', 'pre'], 1);
  assert.equal(result.receipts.ok, true);
  assert.deepEqual(result.cards.invalid, ['foo']);
  assert.equal(result.receipt, null);
  assert.equal(fs.existsSync(path.join(root, '.git/roadbook-2g/audit', tree + '.json')), false);
});

test('R018S2 full 证据拒绝重签的异常卡，兼容旧记录', async t => {
  const { differences } = await import('../lib/audit.mjs');
  const { run, tree, parent } = fixture(t);
  const pre = run(['tools/batch.mjs', 'pre'], 0);
  const { checksum, ...data } = JSON.parse(fs.readFileSync(pre.evidence));
  const compare = cards => differences(seal({ ...data, cards }), parent, tree, pre.receipt, 'full');
  assert.deepEqual(compare({ ...data.cards, invalid: ['foo'] }), ['batch']);
  assert.deepEqual(compare({ ok: true, matched: 1, total: 1, missing: [] }), []);
  assert.deepEqual(data.cards.invalid, []);
  assert.deepEqual(data.cards.legacy, []);
});
