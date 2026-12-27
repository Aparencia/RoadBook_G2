import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { matchIntent } from '../../plugin/roadbook-2g/lib/autoload.mjs';
import { hasTakeCards, hasDiagramDecision, buildFlow } from '../lib/flow.mjs';
import { exportArchive } from '../lib/archive.mjs';
import { acquireLedgerLock, lockRootFor } from '../lib/timing.mjs';
import * as trace from '../lib/trace.mjs';
import { makeRepo, writeFile, sh, headSha, scriptPath } from './helpers.mjs';

function repo(t) {
  const root = makeRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('R-005 来源不能截断，单双来源使用一致的归一化', () => {
  const rows = [{ text: '图“侧栏”' }, { text: '工具层' }];
  const pick = source => trace.pickIdeas(rows, 'IDEAS.md ' + source);
  assert.equal(pick('「图侧栏」「工具层'), null);
  assert.equal(pick('“图侧栏」'), null);
  assert.deepEqual(pick('图侧栏'), pick('「图侧栏」'));
  assert.deepEqual(pick('「图侧栏」“工具层”').rows, rows);
});

test('R-006/007 取卡空围栏、无外框空表不算内容', () => {
  assert.equal(hasTakeCards('## 取卡\n~~~md\n\n~~~'), false);
  assert.equal(hasTakeCards('## 取卡\n4-1 分批建设'), true);
  const table = '## 图示\n名称 | 理由\n--- | ---\n';
  assert.equal(hasDiagramDecision(table), false);
  assert.equal(hasDiagramDecision(table + ' | '), false);
  assert.ok(hasDiagramDecision(table + '流程图 | 核对分支'));
});

test('R-006 后续状态不回需求，轻量标签无效，整合提交匹配归档才交付', t => {
  const root = repo(t);
  const flow = () => buildFlow(root, 'R-006').stage;
  const spec = 'docs/specs/R-006.md';
  const commit = (card, batch) => {
    sh(root, ['add', '-A']);
    sh(root, ['commit', '-qm', 'fixture\n\nRoadbook-Card: ' + card + '\nRoadbook-Batch: ' + batch]);
  };
  writeFile(root, spec, '状态：approved\n## 取卡\n4-1 分批建设\n');
  writeFile(root, 'CHANGELOG.md', '## [0.6.0]\nR-006\n');
  commit('R-006', 'R-006.1');
  for (const status of ['building', 'review', 'released']) {
    writeFile(root, spec, '状态：' + status + '\n## 取卡\n4-1 分批建设\n');
    assert.equal(flow(), '建设', status);
  }
  sh(root, ['tag', 'v0.6.0']);
  assert.equal(flow(), '建设');
  writeFile(root, 'docs/reviews/R-006.md', 'review\n');
  commit('R-006', 'R-006.2');
  const source = headSha(root);
  writeFile(root, 'integration.md');
  commit('R-099', 'R-099.1');
  sh(root, ['tag', '-a', '-f', 'v0.6.0', '-m', 'R-006 integration']);
  assert.equal(flow(), '审查');
  const archive = exportArchive(root, { card: 'R-006', version: 'v0.6.0', sources: [source] });
  assert.ok(archive.ok, JSON.stringify(archive));
  assert.equal(flow(), '已交付');
});

test('R-009 独立 ASCII 边界不依赖抑制词，过滤普通句', () => {
  const cfg = { suppressKeywords: [], keywords: ['test'] };
  for (const word of ['contest', 'testament']) assert.equal(matchIntent(word, cfg), undefined);
  for (const text of ['a featured film', 'a tested recipe']) assert.equal(matchIntent(text), undefined);
  for (const text of ['test the API', 'implement a feature', 'write tests']) assert.ok(matchIntent(text));
});

test('R-011 只清本队列已退出进程的完整临时登记', t => {
  const root = repo(t);
  const queue = lockRootFor(root);
  t.after(() => fs.rmSync(queue, { recursive: true, force: true }));
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  const register = (pid, kind, token = randomUUID()) => {
    const name = '.tmp-' + kind + '.' + token;
    writeFile(queue, name, JSON.stringify({ pid, token, ...(kind === 'ticket' ? { number: 1 } : {}) }));
    return path.join(queue, name);
  };
  const gone = [register(dead, 'choosing'), register(dead, 'ticket')];
  const keep = [register(process.pid, 'choosing'), register(null, 'ticket'), register(dead, 'other'), register(dead, 'ticket', 'unknown')];
  const lock = acquireLedgerLock(root);
  assert.ok(lock.ok);
  assert.ok(lock.release().ok);
  for (const p of keep) assert.ok(fs.existsSync(p));
  for (const p of gone) assert.equal(fs.existsSync(p), false);
});

test('R-005 只读对账，逐个字段对照实测，缺原文判不了', t => {
  const root = repo(t);
  const commit = gate => {
    writeFile(root, 'file', gate);
    sh(root, ['add', 'file']);
    sh(root, ['commit', '-qm', 'fixture\n\nRoadbook-Gate: ' + gate]);
  };
  commit('fixture');
  const parent = headSha(root);
  commit('gate=0;tests=3/3;receipts=2/2');
  const record = { parent, tree: sh(root, ['rev-parse', 'HEAD^{tree}']).trim(),
    output: 'gate · fixture @ ' + parent.slice(0, 7) + '\n[绿] tests 3/3\n[绿] receipts 2/2\ngate = 0\n', exit: 0 };
  const result = data => {
    const p = spawnSync(process.execPath, [scriptPath('audit.mjs'), 'check', 'HEAD'], {
      input: JSON.stringify(data), cwd: root, encoding: 'utf8' });
    assert.ok(p.stdout, p.stderr);
    return JSON.parse(p.stdout).state;
  };
  assert.equal(result(record), 'match');
  for (const key of ['parent', 'tree']) assert.equal(result({ ...record, [key]: 'f'.repeat(40) }), 'mismatch');
  for (const count of ['3/3', '2/2']) {
    for (const changed of ['1/3', '3/4']) assert.equal(result({ ...record, output: record.output.replace(count, changed) }), 'mismatch');
  }
  assert.equal(result(null), 'unknown');
});
