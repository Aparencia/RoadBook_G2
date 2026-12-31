import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { baseRepo, headSha, scriptPath, sh, writeFile } from './helpers.mjs';

const card = 'R-022';
function run(cwd, head, data, status = 0) {
  const r = spawnSync(process.execPath, [scriptPath('postcheck.mjs'), head], {
    cwd, encoding: 'utf8', input: typeof data === 'string' ? data : JSON.stringify({ card, ...data }),
  });
  assert.equal(r.status, status, r.stderr + r.stdout);
  assert.equal(r.stdout.trim().split('\n').length, 1);
  const row = JSON.parse(r.stdout);
  if (!status) {
    for (const key of ['source', 'fact', 'impact', 'next', 'retest']) assert.ok(row[key]?.trim());
    assert.equal(row.source, (data.card ?? card) + '@' + head);
  }
  return row;
}

test('批准提交仅登记需求和状态，重复读取固定版本不触碰现场', t => {
  const root = baseRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  writeFile(root, 'STATE.md', '- 当前需求：R-022\n- 圈状态：R-022 已批准，待建设\n');
  writeFile(root, 'docs/specs/R-022.md', '# R-022 交接\n\n状态：approved\n');
  sh(root, ['add', 'STATE.md', 'docs/specs/R-022.md']);
  sh(root, ['commit', '-qm', 'approval']);
  const head = headSha(root);
  sh(root, ['commit', '--allow-empty', '-qm', 'later']);
  writeFile(root, 'STATE.md', 'dirty');
  writeFile(root, '.git/roadbook-2g/a1/run-probe.json', 'private');
  const snapshot = () => [headSha(root), ...['.git/index', 'STATE.md', '.git/roadbook-2g/a1/run-probe.json']
    .map(file => fs.readFileSync(path.join(root, file))), sh(root, ['--no-optional-locks', 'status', '--porcelain'])];
  const before = snapshot();
  const row = run(root, head, {});
  assert.equal(row.impact, '在途');
  assert.deepEqual(run(root, head, {}), row);
  assert.equal(run(root, head, { card: 'R-099' }).impact, '未知');
  assert.equal(run(root, head, { review: headSha(root) }).impact, '头不一致');
  assert.deepEqual(snapshot(), before);
});

test('同卡仅改登记两文件时，需求草稿或圈状态未批准均不能报在途', t => {
  const root = baseRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [spec, state] of [['draft', '已批准'], ['approved', '待批准']]) {
    writeFile(root, 'docs/specs/R-022.md', '# R-022 交接\n\n状态：' + spec + '\n');
    writeFile(root, 'STATE.md', '- 圈状态：R-022 ' + state + '\n');
    sh(root, ['add', 'STATE.md', 'docs/specs/R-022.md']);
    sh(root, ['commit', '-qm', spec]);
    assert.equal(run(root, headSha(root), {}).impact, '未知', spec + ' / ' + state);
  }
});

test('错头优先，区分缺证、未知、待人验，不回显引用或代验', t => {
  const root = baseRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const head = headSha(root);
  const accepted = { review: head, claim: 'accepted' };
  for (const [data, expected] of [
    [{ ...accepted, refs: [] }, '缺证'],
    [{ phase: 'candidate', review: 'a'.repeat(40) }, '头不一致'],
    [{ phase: 'candidate', review: head }, '待人验'],
    [accepted, '未知'],
    [{ phase: 'candidate' }, '未知'],
    [{ ...accepted, refs: ['private'] }, '未知'],
    [{ review: head, refs: ['private'] }, '未见冲突'],
  ]) {
    const row = run(root, head, data);
    assert.equal(row.impact, expected);
    assert.ok(!JSON.stringify(row).includes('private'));
  }
  const missing = 'b'.repeat(40);
  for (const data of [{ review: head }, { ...accepted, refs: [] }]) {
    const row = run(root, missing, data);
    assert.equal(row.impact, '未知');
    assert.match(row.fact, /内容未知/);
    assert.ok(row.fact.includes('被审头 ' + head + ' 与试用头不同'));
    assert.match(row.next, /暂停沿用旧审查/);
  }
  for (const data of [{}, { review: missing }]) {
    const row = run(root, missing, data);
    assert.equal(row.impact, '未知');
    assert.doesNotMatch(JSON.stringify(row), /头不同|头不一致|暂停沿用旧审查/);
  }
});

test('计时缺来源为未知，实测零值保留，拒绝错误输入', t => {
  const root = baseRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const head = headSha(root);
  const timing = { card, attempts: 1, runs: [{ elapsedMs: 0, exitCode: 0 }], summary: { toolBasis: 'zero' } };
  assert.match(run(root, head, {}).fact, /计时未知/);
  assert.match(run(root, head, { timing }).fact, /0 ms/);
  const measured = { ...timing, runs: [{ elapsedMs: 17, exitCode: 1 }], summary: { toolBasis: 'measured' } };
  assert.match(run(root, head, { timing: measured }).fact, /17 ms（退出 1）/);
  const mixed = { ...measured, attempts: 2, runs: [...timing.runs, ...measured.runs] };
  assert.match(run(root, head, { timing: mixed }).fact, /0 ms（退出 0）、17 ms（退出 1）/);
  for (const invalid of [
    { ...measured, summary: timing.summary },
    { ...timing, summary: measured.summary },
    { ...mixed, summary: timing.summary },
  ]) {
    const { fact } = run(root, head, { timing: invalid });
    assert.match(fact, /计时未知/);
    assert.doesNotMatch(fact, / ms/);
  }
  assert.match(run(root, head, { timing: { ...timing, summary: { toolBasis: 'outside' } } }).fact, /计时未知/);
  assert.match(run(root, head, { timing: { ...timing, card: 'R-021' } }).fact, /计时未知/);
  assert.match(run(root, head, { timing: { ...timing, summary: null } }).fact, /计时未知/);
  for (const input of ['{', 'null', { card: '../bad' }, { refs: [null] }, { review: 'HEAD' }, { typo: true }]) {
    assert.equal(run(root, head, input, 2).ok, false);
  }
  run(root, 'HEAD', {}, 2);
});
