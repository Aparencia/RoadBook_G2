import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { postcheck } from '../lib/postcheck.mjs';
import { baseRepo, headSha, scriptPath, sh, writeFile } from './helpers.mjs';

const card = 'R-022';
const missing = 'b'.repeat(40);
function fixture(t) {
  const root = baseRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function invoke(cwd, args, input, status) {
  const r = spawnSync(process.execPath, [scriptPath('postcheck-recommend.mjs'), ...args], {
    cwd, input, encoding: 'utf8',
  });
  assert.equal(r.status, status, r.stderr + r.stdout);
  assert.equal(r.stdout.trim().split('\n').length, 1);
  return JSON.parse(r.stdout);
}

function check(root, head, fields, impact) {
  const data = { card, ...fields };
  const result = invoke(root, [head], JSON.stringify(data), 0);
  assert.deepEqual(result.report, postcheck(root, head, data));
  assert.equal(result.report.impact, impact);
  assert.ok(result.reason.trim());
  if (impact === '缺证' || impact === '头不一致') {
    assert.equal(result.candidate.source, result.report.source);
    assert.equal(result.candidate.benefit, '未知');
  } else {
    assert.equal(result.candidate, null);
  }
  return result;
}

test('批准登记仍在途，固定提交可重复读取，不触碰索引、工作树或私有记录', t => {
  const root = fixture(t);
  writeFile(root, 'STATE.md', '- 圈状态：R-022 已批准，待建设\n');
  writeFile(root, 'docs/specs/R-022.md', '# R-022 交接\n状态：approved\n');
  sh(root, ['add', 'STATE.md', 'docs/specs/R-022.md']);
  sh(root, ['commit', '-qm', 'approval']);
  const head = headSha(root);
  sh(root, ['commit', '--allow-empty', '-qm', 'later']);
  writeFile(root, 'STATE.md', 'dirty');
  const privateFile = '.git/roadbook-2g/a1/run-probe.json';
  writeFile(root, privateFile, 'private');
  const snapshot = () => [headSha(root), sh(root, ['--no-optional-locks', 'status', '--porcelain']),
    fs.readdirSync(path.join(root, '.git/roadbook-2g'), { recursive: true }),
    ...['.git/index', 'STATE.md', 'a.txt', 'docs/specs/R-022.md', privateFile]
      .map(file => fs.readFileSync(path.join(root, file)))];
  const before = snapshot();
  const row = check(root, head, {}, '在途');
  assert.equal(row.report.next, '等待交付');
  assert.doesNotMatch(JSON.stringify(row), /失败|缺证|private/);
  assert.deepEqual(check(root, head, {}, '在途'), row);
  check(root, head, { review: headSha(root) }, '头不一致');
  assert.deepEqual(snapshot(), before);
});

test('仅错头或明确空清单提出相应改进，错头优先，效果未知', t => {
  const root = fixture(t);
  const head = headSha(root);
  const claim = { review: head, claim: 'accepted', refs: [] };
  const evidence = check(root, head, claim, '缺证').candidate;
  assert.match(evidence.action, /同头.*清单/);
  assert.match(evidence.retest, /卡号.*试用头.*原件/);
  const mismatch = check(root, head, { ...claim, review: missing }, '头不一致').candidate;
  assert.match(mismatch.action, /并列.*试用头.*被审头/);
  assert.match(mismatch.retest, /逐位/);
  assert.doesNotMatch(mismatch.action, /清单/);
  const unavailable = check(root, missing, claim, '未知');
  assert.match(unavailable.report.fact, /内容未知/);
  assert.equal(unavailable.report.next, '暂停沿用旧审查');
});

test('未知、待人验和未见冲突不产生建议，不回显引用，保留零值和计时未知', t => {
  const root = fixture(t);
  const head = headSha(root);
  const refs = ['private-ref'];
  const timing = { card, attempts: 1, runs: [{ elapsedMs: 0, exitCode: 0 }], summary: { toolBasis: 'zero' } };
  for (const [fields, impact] of [
    [{}, '未知'],
    [{ review: head, claim: 'accepted' }, '未知'],
    [{ review: head, claim: 'accepted', refs }, '未知'],
    [{ review: head, phase: 'candidate' }, '待人验'],
    [{ review: head, refs }, '未见冲突'],
  ]) {
    const row = check(root, head, { ...fields, timing }, impact);
    assert.match(row.report.fact, /0 ms/);
    assert.doesNotMatch(JSON.stringify(row), /private-ref/);
  }
  timing.runs[0].elapsedMs = 17;
  const row = check(root, head, { review: missing, timing }, '头不一致');
  assert.match(row.report.fact, /计时未知/);
  assert.doesNotMatch(JSON.stringify(row), /17 ms/);
});

test('无效命令、JSON 和摘要退出 2，不产生候选', () => {
  for (const [args, input, code] of [
    [['HEAD'], '{}', 'USAGE_INVALID'],
    [[missing, 'extra'], '{}', 'USAGE_INVALID'],
    [[missing], '{', 'INVALID_JSON'],
    [[missing], JSON.stringify({ card, impact: '缺证' }), 'INVALID_SUMMARY'],
  ]) {
    const row = invoke(process.cwd(), args, input, 2);
    assert.equal(row.code, code);
    assert.equal(row.ok, false);
    assert.ok(!('candidate' in row));
  }
});
