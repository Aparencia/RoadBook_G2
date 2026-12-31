import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import cp, { spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { headSha, makeRepo, scriptPath, sh, writeFile } from './helpers.mjs';
import { runA1 } from '../lib/a1.mjs';
import { seal } from '../lib/batch.mjs';
import { scopeSha } from '../lib/receipts.mjs';

const current = '## 裁决区（人）\n- 当前需求：R-020\n## 记录区（agent）\n';

function fixture(t, status = 'approved', state = current) {
  const root = makeRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  sh(root, ['checkout', '-qb', 'feature/trial']);
  const card = 'R-020';
  const spec = 'docs/specs/' + card + '.md';
  writeFile(root, spec, `状态：${status}\n## 澄清\n只改标题\n## 取卡\n4-1 分批编码\n## 图示\n不画：只改标题\n`);
  writeFile(root, 'STATE.md', state);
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
  assert.equal(checked.verifiedHead, head);
  assert.equal(checked.gate.exit, 0);
  assert.match(checked.gate.output, /gate = 0/);
  assert.equal(cli('resume').phase, 'awaiting-review');
  assert.equal(cli('decide', {}).code, 'REVIEW_REQUIRED');
  assert.equal(cli('review', { head: plan.base }).code, 'HEAD_MISMATCH');
  const packet = cli('packet');
  assert.deepEqual(Object.keys(packet.material).sort(), ['diff', 'gate', 'spec']);
  const review = { head, packetId: packet.packetId, reviewer: 'independent', evidence: 'title checked', markdown: '# Title', findings: [] };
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

test('S2 A1 检查每笔提交，越界后回退仍停止；超预算不跑门禁', t => {
  const { plan, cli, build, root } = fixture(t);
  assert.equal(cli('start', { ...plan, maxCommits: 4 }).phase, 'planned');
  const other = { ...plan, id: 'short', maxCommits: 1 };
  assert.equal(cli('start', other, other.id).phase, 'planned');
  const first = build('NOTES.md');
  fs.unlinkSync(path.join(root, 'NOTES.md'));
  sh(root, ['commit', '-qam', 'revert']);
  const head = build();
  const outside = cli('resume');
  const budget = cli('resume', undefined, other.id);
  assert.equal(outside.code, 'OUT_OF_SCOPE');
  assert.equal(budget.code, 'BUDGET_EXHAUSTED');
  for (const [result, maxCommits, used, lowerBound, violation] of [
    [outside, 4, 3, false, { sha: first, path: 'NOTES.md', status: 'A' }],
    [budget, 1, 2, true, null],
  ]) {
    const event = JSON.parse(fs.readFileSync(result.record, 'utf8')).events.at(-1);
    for (const item of [result, event]) {
      assert.equal(item.head, plan.base);
      assert.equal(item.observedHead, head);
      assert.equal(item.verifiedHead, null);
      assert.equal(item.maxCommits, maxCommits);
      assert.equal(item.used, used);
      assert.equal(item.lowerBound, lowerBound);
      assert.deepEqual(item.violation, violation);
    }
    assert.deepEqual(cli('status', undefined, result.id), result);
  }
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
    head: verified.head, reviewer: 'peer', packetId: 'wrong', evidence: 'checked', markdown: '# Findings',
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
  const { reviewId } = cli('review', { packetId, head, reviewer: 'peer', evidence: 'checked', markdown: '# Reject', findings: [] });
  const rejected = cli('decide', { head, reviewId, choice: 'reject', human: plan.human, evidence: 'fixture reject' });
  assert.equal(rejected.code, 'REJECTED');
  assert.equal(cli('export-review').markdown, '# Reject');
  assert.deepEqual(cli('resume'), rejected);
});

function expireDuringSnapshot(t, expires) {
  const original = cp.spawnSync;
  let clock = expires - 100;
  const mock = t.mock.method(cp, 'spawnSync', (exe, args, opts) => {
    const result = original(exe, args, opts);
    if (exe === 'git' && args[0] === 'status') clock = expires;
    return result;
  });
  t.mock.method(Date, 'now', () => clock);
  syncBuiltinESMExports();
  t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
}

test('M1 快照跨过授权截止点不派发', async t => {
  const { cli, plan, root } = fixture(t);
  assert.equal(cli('start', plan).phase, 'planned');
  expireDuringSnapshot(t, plan.expires);
  let calls = 0;
  const result = await runA1(root, { action: 'resume', id: plan.id }, { implement() { calls++; } });
  assert.equal(calls, 0);
  assert.equal(result.code, 'EXPIRED');
});

test('M1 快照跨过授权截止点不接受裁决', async t => {
  const { cli, plan, root, build } = fixture(t);
  cli('start', plan);
  const head = build();
  cli('resume');
  const packet = cli('packet');
  const { reviewId } = cli('review', { head, packetId: packet.packetId, reviewer: 'peer', evidence: 'test', markdown: '# Test', findings: [] });
  expireDuringSnapshot(t, plan.expires);
  const data = { head, reviewId, human: plan.human, choice: 'accept', evidence: 'test' };
  const result = await runA1(root, { action: 'decide', id: plan.id, data });
  assert.equal(result.phase, 'stopped');
  assert.equal(result.code, 'EXPIRED');
});

for (const prefix of ['    <!--', '\t<!--', '行内示例 `<!--`', '<!--']) {
  test('R5-M1 不能通过注释遮住真实裁决 ' + JSON.stringify(prefix), async t => {
    const state = ['## 裁决区', '', prefix, '', '- 当前需求：无', '## 记录区', '',
      '~~~', '-->', '- 当前需求：R-020', '## 记录区', '~~~', ''].join('\n');
    const { root, cli, plan } = fixture(t, 'approved', state);
    let calls = 0;
    const action = runA1(root, { action: 'start', id: plan.id, data: plan }, {
      implement() { calls++; },
    });
    const result = await action.catch(error => ({ code: error.code }));
    assert.equal(calls, 0);
    assert.equal(result.code, 'NOT_APPROVED');
    assert.equal(cli('status').code, 'RUN_NOT_FOUND');
  });
}

test('R5-M1 授权只认原始字段，不能拼接注释、藏入 HTML 或同时指定两张卡', t => {
  for (const value of ['- 当前<!-- -->需求：R-020', '<pre>\n- 当前需求：R-020\n</pre>',
    '- 当前需求：R-020 R-999', '- 当前需求：R-020（说明） R-999']) {
    const { cli, plan } = fixture(t, 'approved', current.replace('- 当前需求：R-020', value));
    assert.equal(cli('start', plan).code, 'NOT_APPROVED', value);
  }
});

test('R5-M1 保留标准头部与围栏样例，记录区备注不能改写授权', t => {
  const state = ['# STATE.md · 项目', '> 说明', '## 项目身份', '- 项目：示例', '',
    '## 裁决区（人）', '```md', '<!--', '## 记录区', '```', '- 当前需求：R-020（示例）',
    '- 下一步：R-020', '- 版本：v1', '- 锚点：v1', '## 记录区（agent）', '<!-- 备注 -->', ''].join('\n');
  const { cli, plan, build } = fixture(t, 'approved', state);
  assert.equal(cli('start', { ...plan, files: ['STATE.md'] }).phase, 'planned');
  build('STATE.md', state.replace('- 当前需求', '- 当前<!-- -->需求'));
  assert.equal(cli('resume').code, 'PROTECTED_PATH');
});

test('M2 历史、注释、围栏及歧义字段均不能授权', t => {
  const stale = current.replace('R-020', '无') + '- 当前需求：R-020\n';
  const cases = [stale, current.split('\n').slice(1).join('\n'), current + current,
    current.replace('- 当前需求', '- 当前需求：无\n- 当前需求'),
    current.replace('- 当前需求：R-020', '<!--\n- 当前需求：R-020\n-->'),
    current.replace('- 当前需求：R-020', '~~~md\n- 当前需求：R-020\n~~~')];
  for (const state of cases) {
    const { cli, plan } = fixture(t, 'approved', state);
    assert.equal(cli('start', plan).code, 'NOT_APPROVED', state);
  }
});

for (const spaces of [0, 1, 2, 3]) {
  test('R3-M1 标题边界与两区定位采用相同缩进规则：' + spaces, t => {
    const pad = ' '.repeat(spaces);
    for (const prefix of ['# ', '## ']) {
      const state = current.replace('- 当前需求', pad + prefix + '历史示例\n- 当前需求');
      const { cli, plan } = fixture(t, 'approved', state);
      assert.equal(cli('start', plan).code, 'NOT_APPROVED', state);
    }
    const valid = current.replaceAll('## ', pad + '## ');
    const { cli, plan } = fixture(t, 'approved', valid);
    assert.equal(cli('start', plan).phase, 'planned', valid);
  });
}

test('R3-M1 空标题、缩进的重复分区与不明确的章节边界均拒绝', t => {
  for (const heading of ['  ##', '历史示例\n  ---', '  ## 裁决区', '   ## 记录区']) {
    const state = current.replace('- 当前需求', heading + '\n- 当前需求');
    const { cli, plan } = fixture(t, 'approved', state);
    assert.equal(cli('start', plan).code, 'NOT_APPROVED', state);
  }
});

for (const marker of ['~', '`']) {
  for (const pad of ['    ', '\t']) {
    test('R4-M1 缩进代码不能改变裁决区边界 ' + marker + JSON.stringify(pad), t => {
      const fence = marker.repeat(3);
      const state = (card, sample) => [
        '## 裁决区', '', pad + fence, '', '- 当前需求：' + card, '', '## 记录区', '',
        fence, '- 当前需求：' + sample, '## 记录区', fence, '',
      ].join('\n');
      const rejected = fixture(t, 'approved', state('无', 'R-020'));
      assert.equal(rejected.cli('start', rejected.plan).code, 'NOT_APPROVED');
      const allowed = fixture(t, 'approved', state('R-020', 'R-999'));
      assert.equal(allowed.cli('start', { ...allowed.plan, files: ['STATE.md'] }).phase, 'planned');
      allowed.build('STATE.md', state('无', 'R-020'));
      assert.equal(allowed.cli('resume').code, 'PROTECTED_PATH');
    });
  }

  test('R2-M1 短围栏不能让示例成为当前需求 ' + marker, t => {
    const outer = marker.repeat(4);
    const inner = marker.repeat(3);
    const sample = [outer + 'md', inner, '- 当前需求：R-020', inner, outer].join('\n');
    const { cli, plan } = fixture(t, 'approved', current.replace('- 当前需求：R-020', sample));
    assert.equal(cli('start', plan).code, 'NOT_APPROVED');
  });

  test('R2-M1 较长同类围栏后允许正文，保护实际裁决区 ' + marker, t => {
    const example = [marker.repeat(4), marker.repeat(3), '## 记录区（agent）',
      '- 当前需求：R-999', marker.repeat(5)].join('\n');
    const state = current.replace('- 当前需求', example + '\n- 当前需求');
    const { cli, plan, build } = fixture(t, 'approved', state);
    assert.equal(cli('start', { ...plan, files: ['STATE.md', 'README.md'] }).phase, 'planned');
    build('STATE.md', state.replace('R-020', 'R-022'));
    assert.equal(cli('resume').code, 'PROTECTED_PATH');
  });
}

test('R6-M1 列表内围栏不得把记录区示例变成授权，也不能绕过 STATE 保护', async t => {
  for (const fence of ['~~~', '```']) {
    const sample = ['## 裁决区', '- 下一步：待意图', '  ' + fence, '  说明', '    ' + fence,
      '- 当前需求：无', '## 记录区', fence, '- 当前需求：R-020', '## 记录区', fence].join('\n');
    const { root, plan } = fixture(t, 'approved', sample);
    let calls = 0;
    await assert.rejects(runA1(root, { action: 'start', id: plan.id, data: plan },
      { implement() { calls++; } }), { code: 'NOT_APPROVED' });
    assert.equal(calls, 0);
    const good = fixture(t);
    assert.equal(good.cli('start', { ...good.plan, files: ['STATE.md'] }).phase, 'planned');
    good.build('STATE.md', sample);
    assert.equal(good.cli('resume').code, 'PROTECTED_PATH');
  }
});

// 还原旧版可读且校验和自洽的检查点，只用于独立临时仓库。
function legacy(file, change) {
  const { checksum, ...run } = JSON.parse(fs.readFileSync(file, 'utf8'));
  change(run);
  fs.writeFileSync(file, JSON.stringify(seal(run)));
}

test('R6-M2 恢复旧计划按基线重验，start 重放和 resume 均不得误派发', async t => {
  for (const action of ['resume', 'start']) {
    const { root, plan, cli, build } = fixture(t);
    const { record } = cli('start', plan);
    plan.base = build('STATE.md', current.replace('R-020', '无') + '- 当前需求：R-020\n');
    legacy(record, run => { run.head = run.mandate.base = run.events[0].head = plan.base; });
    let calls = 0;
    const result = await runA1(root, { action, id: plan.id, data: plan }, { implement() { calls++; } });
    assert.equal(calls, 0);
    assert.equal(result.code, 'NOT_APPROVED');
    assert.equal(cli('resume').phase, 'stopped');
  }
});

test('R6-S1 未记录验证头的旧任务止于交接前，不接受审查或签发候选', t => {
  for (const action of ['packet', 'review', 'decide']) {
    const { plan, cli, build, count } = fixture(t);
    cli('start', plan);
    const head = build();
    const { record } = cli('resume');
    const review = { head, packetId: cli('packet').packetId, reviewer: 'independent',
      evidence: 'title checked', markdown: '# Title', findings: [] };
    const data = action === 'decide' ? { head, reviewId: cli('review', review).reviewId,
      human: plan.human, choice: 'accept', evidence: 'human approval' } : review;
    legacy(record, run => { delete run.verifiedHead; });
    assert.equal(cli(action, data).code, 'REVERIFY_REQUIRED');
    assert.equal(cli('status').phase, 'stopped');
    assert.equal(cli('export-review').code, 'DECISION_REQUIRED');
    assert.equal(count(), '1');
  }
});

for (const [open, close] of [['<!--', '-->'], ['~~~', '~~~']]) {
  test('R7-M1 列表 ' + open + ' 包裹的需求节不派发，真实补齐后允许计划', async t => {
    const { root, plan, build, cli } = fixture(t);
    const titles = ['澄清', '取卡', '图示'];
    let calls = 0;
    for (const title of titles) {
      const spec = ['状态：approved', '', '- 示例', '', '    ' + open, '  ## ' + title,
        '  示例', '    ' + close, '', ...titles.filter(x => x !== title).map(x => '## ' + x + '\n真实记录')].join('\n');
      plan.base = build('docs/specs/R-020.md', spec);
      const result = await runA1(root, { action: 'start', id: plan.id, data: plan },
        { implement() { calls++; } }).catch(error => ({ code: error.code }));
      assert.equal(calls, 0, title);
      assert.equal(result.code, 'MISSING_PLAN');
      assert.equal(cli('status').code, 'RUN_NOT_FOUND');
      const flow = JSON.parse(spawnSync(process.execPath, [scriptPath('flow.mjs'), '--cwd', root,
        '--card', plan.card, '--json'], { encoding: 'utf8' }).stdout);
      assert.ok(flow.missing.some(line => line.includes(title)), title);
      assert.doesNotMatch(flow.next, /按卡分批建设/);
    }
    plan.base = build('docs/specs/R-020.md', '状态：approved\n' + titles.map(x => '## ' + x + '\n- 真实记录').join('\n'));
    assert.equal(cli('start', plan).phase, 'planned');
  });
}

for (const [name, sample] of [
  ['M1 分隔线后代码', '- - -\n\n  ~~~\n## 澄清\n示例\n  ~~~'],
  ['M2 列表空表', '## 澄清\n- 字段：\n\n  |问题|答案|\n  |---|---|'],
  ['M2 列表纯标题', '## 澄清\n- 字段：\n\n  说明\n  ---'],
]) {
  test('R8-' + name + ' 不派发且 flow 指出缺口', async t => {
    const { root, plan, build, cli } = fixture(t);
    const spec = '状态：approved\n## 取卡\n4-1 分批编码\n## 图示\n不画：只改标题\n\n' + sample;
    plan.base = build('docs/specs/R-020.md', spec);
    let calls = 0;
    const result = await runA1(root, { action: 'start', id: plan.id, data: plan },
      { implement() { calls++; } }).catch(error => ({ code: error.code }));
    assert.equal(calls, 0);
    assert.equal(result.code, 'MISSING_PLAN');
    assert.equal(cli('status').code, 'RUN_NOT_FOUND');
    const r = spawnSync(process.execPath, [scriptPath('flow.mjs'), '--cwd', root,
      '--card', plan.card, '--json'], { encoding: 'utf8' });
    assert.equal(r.status, 0);
    const flow = JSON.parse(r.stdout);
    assert.equal(flow.stage, '建设');
    assert.match(flow.next, /补齐需求澄清/);
    assert.ok(flow.missing.some(line => line.includes('需求澄清')));
  });
}

test('R8-A1 无法明确授权的格式只可人工建设，恢复旧计划也不派发', async t => {
  const { root, plan, cli, build } = fixture(t);
  const { record } = cli('start', plan);
  const spec = '状态：approved\n## 澄清\n只改标题\n## 取卡\n4-1 分批编码\n## 图示\n|图|理由|\n|---|---|\n|无|只改标题|\n';
  plan.base = build('docs/specs/R-020.md', spec);
  legacy(record, run => {
    run.head = run.mandate.base = run.events[0].head = plan.base;
    run.spec = spec;
  });
  let calls = 0;
  const result = await runA1(root, { action: 'resume', id: plan.id }, { implement() { calls++; } });
  assert.equal(calls, 0);
  assert.equal(result.code, 'MISSING_PLAN');
  assert.equal(result.phase, 'stopped');
  const r = spawnSync(process.execPath, [scriptPath('flow.mjs'), '--cwd', root,
    '--card', plan.card, '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  const flow = JSON.parse(r.stdout);
  assert.ok(flow.have.some(line => line.includes('图示取舍')));
  assert.match(flow.next, /A1.*暂停/);
});

test('R6-M3 缩进示例不能补足 A1 建设所需澄清', t => {
  const { plan, cli, build } = fixture(t);
  plan.base = build('docs/specs/R-020.md', '状态：approved\n\n    ~~~\n    ## 澄清\n    示例\n    ~~~\n\n## 取卡\n4-1\n## 图示\n不画：只改标题\n');
  assert.equal(cli('start', plan).code, 'MISSING_PLAN');
});

test('S1 保护测试文件及目录，普通源码仍可授权', t => {
  const { cli, plan } = fixture(t);
  for (const file of ['test.js', 'test-title.js', '__tests__/title.js', 'x.test.js', 'a-spec.ts', 'TEST.jsx']) {
    assert.equal(cli('start', { ...plan, files: ['src/' + file] }).code, 'PROTECTED_PATH', file);
  }
  assert.equal(cli('start', { ...plan, files: ['src/contest.js'] }).phase, 'planned');
});

test('S3 外部报告绑定裁决后才可导出到另一工作树，候选树保持干净', t => {
  const { plan, cli, build, root, count } = fixture(t);
  cli('start', plan);
  const head = build();
  cli('resume');
  const { packetId } = cli('packet');
  const other = root + '-docs';
  sh(root, ['worktree', 'add', '--detach', other, head]);
  t.after(() => fs.rmSync(other, { recursive: true, force: true }));
  const source = path.join(other, 'report.md');
  fs.writeFileSync(source, '# 独立审查\r\n' + head + '\r\n');
  const markdown = fs.readFileSync(source, 'utf8');
  const review = { head, packetId, reviewer: 'peer', evidence: 'checked', findings: [] };
  assert.equal(cli('review', review).code, 'INVALID_REVIEW');
  const { reviewId } = cli('review', { ...review, markdown });
  assert.equal(cli('export-review').code, 'DECISION_REQUIRED');
  const decision = { head, reviewId, human: plan.human, choice: 'accept', evidence: 'reply' };
  assert.equal(cli('decide', decision).phase, 'candidate');
  fs.appendFileSync(source, 'changed');
  const out = cli('export-review');
  assert.equal(out.reviewId, reviewId);
  assert.equal(out.head, head);
  assert.equal(out.path, 'docs/reviews/R-020.md');
  assert.notEqual(out.markdown, fs.readFileSync(source, 'utf8'));
  writeFile(other, out.path, out.markdown);
  assert.equal(fs.readFileSync(path.join(other, out.path), 'utf8'), markdown);
  assert.equal(sh(root, ['status', '--porcelain']), '');
  assert.equal(cli('resume').phase, 'candidate');
  // R2-S1：恢复失败改变运行状态，但不应抹去已经绑定的裁决。
  writeFile(root, 'untracked.md');
  const stopped = cli('resume');
  assert.equal(stopped.code, 'DIRTY');
  assert.equal(stopped.phase, 'stopped');
  const saved = fs.readFileSync(stopped.record);
  assert.deepEqual(cli('export-review'), out);
  assert.deepEqual(fs.readFileSync(stopped.record), saved);
  assert.deepEqual(cli('status'), stopped);
  assert.equal(count(), '1');
});

test('R2-S1 尚未裁决就停止的审查不能导出', t => {
  const { plan, cli, build, root } = fixture(t);
  cli('start', plan);
  const head = build();
  cli('resume');
  const { packetId } = cli('packet');
  const review = { head, packetId, reviewer: 'peer', evidence: 'checked', markdown: '# Draft', findings: [] };
  assert.equal(cli('review', review).phase, 'awaiting-decision');
  writeFile(root, 'untracked.md');
  assert.equal(cli('resume').code, 'DIRTY');
  assert.equal(cli('export-review').code, 'DECISION_REQUIRED');
});
