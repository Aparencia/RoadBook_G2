import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { headSha, makeRepo, scriptPath, sh, writeFile } from './helpers.mjs';
import { runA1 } from '../lib/a1.mjs';
import { scopeSha } from '../lib/receipts.mjs';

function fixture(t, status = 'approved') {
  const root = makeRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  sh(root, ['checkout', '-qb', 'feature/trial']);
  const card = 'R-020';
  const spec = 'docs/specs/' + card + '.md';
  writeFile(root, spec, `状态：${status}\n## 澄清\n只改标题\n## 取卡\n4-1 分批编码\n## 图示\n不画：只改标题\n`);
  writeFile(root, 'STATE.md', '- 当前需求：R-020\n## 记录区（agent）\n');
  writeFile(root, 'README.md', 'old\n');
  const tools = ['gate.mjs', 'verify.mjs', 'lib/git.mjs', 'lib/receipts.mjs'];
  for (const file of tools) writeFile(root, 'tools/' + file, fs.readFileSync(scriptPath(file)));
  writeFile(root, 'tools/test/title.test.mjs', `import test from 'node:test';
    import fs from 'node:fs';
    import assert from 'node:assert/strict';
    test('title', () => {
      fs.appendFileSync('.git/gate-count', '1');
      assert.equal(fs.readFileSync('README.md','utf8'), 'new\\n');
    });`);
  let batch = 0;
  function commit(files) {
    const anchor = headSha(root) ?? 'root';
    const id = card + '.' + (++batch);
    sh(root, ['add', '--', ...files]);
    sh(root, ['commit', '-qm', id + ' docs(test): fixture', '-m', [
      'Roadbook-Card: ' + card, 'Roadbook-Batch: ' + id, 'Roadbook-Anchor: ' + anchor,
      'Roadbook-Scope-Sha: ' + scopeSha(files), 'Roadbook-Gate: fixture',
    ].join('\n')]);
    return headSha(root);
  }
  const base = commit([spec, 'STATE.md', 'README.md', ...tools.map(f => 'tools/' + f), 'tools/test/title.test.mjs']);
  const plan = {
    id: 'demo', card, base, approval: 'human-approval-1', author: 'builder', human: 'owner',
    goal: '改标题', acceptance: '新标题为 new', files: ['README.md'], maxCommits: 2,
    expires: Date.now() + 120000,
  };
  function build(file = 'README.md', value = 'new\n') {
    writeFile(root, file, value);
    return commit([file]);
  }
  function cli(action, data, id = plan.id) {
    const r = spawnSync(process.execPath, [scriptPath('a1.mjs'), action, id], {
      cwd: root, input: JSON.stringify(data) ?? '', encoding: 'utf8',
    });
    assert.ok(r.stdout, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(r.status, out.ok ? 0 : 1, r.stdout);
    return out;
  }
  return { root, plan, cli, build, count: () => fs.readFileSync(path.join(root, '.git/gate-count'), 'utf8') };
}

test('A1 真实门禁、审查与人裁绑定同一提交，跨进程恢复不重复执行', t => {
  const { plan, cli, build, count, root } = fixture(t);
  assert.equal(cli('start', plan).phase, 'planned');
  const head = build();
  const checked = cli('resume');
  assert.equal(checked.phase, 'awaiting-review');
  assert.equal(checked.gate.exit, 0);
  assert.match(checked.gate.output, /gate = 0/);
  assert.equal(cli('resume').phase, 'awaiting-review');
  assert.equal(cli('decide', {}).code, 'REVIEW_REQUIRED');
  assert.equal(cli('review', { head: plan.base }).code, 'HEAD_MISMATCH');
  const packet = cli('packet');
  assert.deepEqual(Object.keys(packet.material).sort(), ['diff', 'gate', 'spec']);
  const review = { head, packetId: packet.packetId, reviewer: 'independent', evidence: 'title checked', findings: [] };
  assert.equal(cli('review', { ...review, reviewer: ' Builder ' }).code, 'INVALID_REVIEW');
  assert.equal(cli('review', review).phase, 'awaiting-decision');
  const decision = { head, human: plan.human, reviewId: 'wrong', choice: 'accept', evidence: 'human reply' };
  assert.equal(cli('decide', decision).code, 'INVALID_DECISION');
  assert.equal(cli('decide', { ...decision, human: 'other', reviewId: cli('status').reviewId }).code, 'INVALID_DECISION');
  decision.reviewId = cli('status').reviewId;
  const result = cli('decide', decision);
  assert.equal(result.phase, 'candidate');
  assert.deepEqual(cli('resume'), result);
  assert.equal(count(), '1');
  const record = JSON.parse(fs.readFileSync(result.record, 'utf8'));
  assert.deepEqual(record.review, review);
  assert.deepEqual(record.decision, decision);
  assert.match(record.diff, /\+new/);
  assert.equal(sh(root, ['status', '--porcelain']), '');
});

test('A1 未批准、保护路径、过期、撤销和授权重用均不得启动执行', t => {
  const { cli, plan } = fixture(t);
  assert.equal(cli('start', { ...plan, approval: '' }).code, 'NOT_APPROVED');
  assert.equal(cli('start', { ...plan, maxCost: 0 }).code, 'INVALID_MANDATE');
  assert.equal(cli('start', { ...plan, files: ['tools/gate.mjs'] }).code, 'PROTECTED_PATH');
  assert.equal(cli('start', { ...plan, expires: 1 }).code, 'EXPIRED');
  assert.equal(cli('start', plan).phase, 'planned');
  assert.equal(cli('start', { ...plan, goal: 'changed' }).code, 'ID_CONFLICT');
  assert.equal(cli('cancel').code, 'CANCELLED');
  assert.equal(cli('resume').code, 'CANCELLED');
  const draft = fixture(t, 'draft');
  assert.equal(draft.cli('start', draft.plan).code, 'NOT_APPROVED');
});

test('A1 检查每笔提交，越界后回退仍停止；超预算不跑门禁', t => {
  const { plan, cli, build, root } = fixture(t);
  assert.equal(cli('start', { ...plan, maxCommits: 4 }).phase, 'planned');
  const other = { ...plan, id: 'short', maxCommits: 1 };
  assert.equal(cli('start', other, other.id).phase, 'planned');
  build('NOTES.md');
  fs.unlinkSync(path.join(root, 'NOTES.md'));
  sh(root, ['commit', '-qam', 'revert']);
  build();
  assert.equal(cli('resume').code, 'OUT_OF_SCOPE');
  assert.equal(cli('resume', undefined, other.id).code, 'BUDGET_EXHAUSTED');
  assert.equal(fs.existsSync(path.join(root, '.git/gate-count')), false);
});

test('A1 门禁失败不产出候选且不自动重试', t => {
  const { plan, cli, build, count } = fixture(t);
  cli('start', plan);
  build('README.md', 'wrong\n');
  const result = cli('resume');
  assert.equal(result.code, 'GATE_FAILED');
  assert.equal(result.gate.exit, 1);
  assert.deepEqual(cli('resume'), result);
  assert.equal(count(), '1');
});

test('A1 宿主只派发一次，未关闭 must-fix 和漂移的头均不可验收', async t => {
  const { plan, root, cli, build } = fixture(t);
  const request = { action: 'start', id: plan.id, data: plan };
  let calls = 0;
  const host = { implement: async ({ mandate, spec }) => {
    calls++;
    assert.deepEqual(mandate, plan);
    assert.match(spec, /状态：approved/);
    build();
  } };
  const verified = await runA1(root, request, host);
  assert.equal(verified.phase, 'awaiting-review');
  assert.deepEqual(await runA1(root, request, host), verified);
  assert.equal(calls, 1);
  const review = {
    head: verified.head, reviewer: 'peer', packetId: 'wrong', evidence: 'checked',
    findings: [{ severity: 'must-fix', file: 'README.md', line: 1, reproduce: 'read', expected: '标题' }],
  };
  assert.equal(cli('review', review).code, 'INVALID_REVIEW');
  review.packetId = cli('packet').packetId;
  const { reviewId } = cli('review', review);
  const decision = { head: verified.head, human: plan.human, reviewId, choice: 'accept', evidence: 'reply' };
  assert.equal(cli('decide', decision).code, 'MUST_FIX_OPEN');
  build('README.md', 'changed\n');
  assert.equal(cli('decide', decision).code, 'HEAD_CHANGED');
});

test('A1 实现进程提交后中断，重启只核对已发生的副作用', async t => {
  const { plan, root, count } = fixture(t);
  const entry = new URL('../lib/a1.mjs', import.meta.url);
  const helpers = new URL('./helpers.mjs', import.meta.url);
  const request = { action: 'start', id: plan.id, data: plan };
  const message = ['R-020.2 docs(test): crash', '', 'Roadbook-Card: R-020', 'Roadbook-Batch: R-020.2',
    'Roadbook-Anchor: ' + plan.base, 'Roadbook-Scope-Sha: ' + scopeSha(['README.md']), 'Roadbook-Gate: fixture'];
  const source = `
    import { runA1 } from ${JSON.stringify(entry.href)};
    import { writeFile, sh } from ${JSON.stringify(helpers.href)};
    await runA1(process.cwd(), ${JSON.stringify(request)}, { implement({ root }) {
      writeFile(root, 'README.md', 'new\\n');
      sh(root, ['commit', '-qam', ${JSON.stringify(message.join('\n'))}]);
      process.exit(77);
    } });
  `;
  const r = spawnSync(process.execPath, ['--input-type=module', '--eval', source], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 77, r.stderr);
  const after = headSha(root);
  let calls = 0;
  const result = await runA1(root, request, { implement() { calls++; } });
  assert.equal(result.phase, 'awaiting-review', JSON.stringify(result));
  assert.equal(result.head, after);
  assert.equal(calls, 0);
  assert.equal(count(), '1');
});

test('A1 无进展停止，拒绝篡改的检查点', async t => {
  const { plan, root, cli } = fixture(t);
  const result = await runA1(root, { action: 'start', id: plan.id, data: plan }, { implement() {} });
  assert.equal(result.code, 'NO_PROGRESS');
  fs.writeFileSync(result.record, '{}');
  assert.equal(cli('resume').code, 'CORRUPT_RECORD');
});

test('A1 明确拒绝路径穿越和同名角色，保护 STATE 裁决区', t => {
  const { cli, plan, build } = fixture(t);
  assert.equal(cli('start', { ...plan, files: ['../README.md'] }).code, 'PROTECTED_PATH');
  assert.equal(cli('start', { ...plan, author: 'Owner' }).code, 'INVALID_MANDATE');
  assert.equal(cli('start', { ...plan, files: ['STATE.md', 'README.md'] }).phase, 'planned');
  build('STATE.md', '- 当前需求：R-999\n## 记录区（agent）\n');
  assert.equal(cli('resume').code, 'PROTECTED_PATH');
});

test('A1 拒绝不完整的授权，拒绝脏树且不调用实现', async t => {
  const { root, plan, cli } = fixture(t);
  assert.equal(cli('start', { ...plan, base: 'f'.repeat(40) }).code, 'BASE_MISMATCH');
  assert.equal(cli('start', { ...plan, maxCommits: 0 }).code, 'INVALID_MANDATE');
  writeFile(root, 'notes.txt', 'user data');
  let calls = 0;
  await assert.rejects(runA1(root, { action: 'start', id: plan.id, data: plan }, {
    implement() { calls++; },
  }), { code: 'DIRTY' });
  assert.equal(calls, 0);
  assert.equal(fs.readFileSync(path.join(root, 'notes.txt'), 'utf8'), 'user data');
});

test('A1 同一工作树并发恢复不能二次派发，明确拒绝后保持停止', async t => {
  const { root, plan, cli, build } = fixture(t);
  const request = { action: 'start', id: plan.id, data: plan };
  let conflict;
  const result = await runA1(root, request, { implement: async () => {
    try { await runA1(root, request); } catch (error) { conflict = error.code; }
    build();
  } });
  assert.equal(conflict, 'BUSY');
  assert.equal(result.phase, 'awaiting-review');
  const { packetId, head } = cli('packet');
  const { reviewId } = cli('review', { packetId, head, reviewer: 'peer', evidence: 'checked', findings: [] });
  const rejected = cli('decide', { head, reviewId, choice: 'reject', human: plan.human, evidence: 'fixture reject' });
  assert.equal(rejected.code, 'REJECTED');
  assert.deepEqual(cli('resume'), rejected);
});
