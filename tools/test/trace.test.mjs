// tools/test/trace.test.mjs · 圈迹派生与页面契约
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { headSha, makeRepo, runCli, scriptPath, sh, writeFile } from './helpers.mjs';

const TRACE = scriptPath('trace.mjs');

function gitAt(repo, args, date) {
  return execFileSync('git', args, {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
  });
}

function receipt(card, batch, gate) {
  return (
    '\n\n' +
    `Roadbook-Card: ${card}\n` +
    `Roadbook-Batch: ${batch}\n` +
    'Roadbook-Anchor: root\n' +
    'Roadbook-Scope-Sha: 000000000000\n' +
    `Roadbook-Gate: ${gate}\n`
  );
}

function commit(repo, files, subject, date, card = null, batch = null, gate = null) {
  for (const [rel, content] of Object.entries(files)) {
    if (content === null) fs.rmSync(path.join(repo, rel), { force: true });
    else writeFile(repo, rel, content);
  }
  gitAt(repo, ['add', '-A'], date);
  const message = card ? `${subject}${receipt(card, batch, gate)}` : subject;
  gitAt(repo, ['commit', '-qm', message], date);
  return headSha(repo);
}

function stateText({
  current = '无',
  next = '待意图',
  notes = [],
  done = ['2026-12-13 · base'],
} = {}) {
  const lines = [
    '# STATE.md',
    '',
    '## 裁决区（人）',
    '',
    `- 当前需求：${current}`,
    `- 下一步：${next}`,
    '- 版本：v0.0.0',
    '- 锚点：v0.0.0',
    '',
    '## 记录区（agent）',
    '',
    '- 未决：',
    ...(notes.length > 0 ? notes.map((line) => `  - ${line}`) : ['  - 无']),
    '',
    '- 最近完成：',
    ...done.map((line) => `  - ${line}`),
    '',
  ];
  return lines.join('\n');
}

function ideasText(rows) {
  const lines = [
    '# IDEAS.md',
    '',
    '| 日期 | 想法 | 状态 | 去向 / 理由 |',
    '| :-- | :-- | :-- | :-- |',
    ...rows.map(([text, status, dest]) => `| 2026-12-13 | ${text} | ${status} | ${dest} |`),
    '',
  ];
  return lines.join('\n');
}

const IDEAS = [
  ['七段循环骨架', 'idea', 'R-001'],
  ['docs doctor 只读面：槽位覆盖 / 触发器命中 / 台账悬挂 / process 积压四行', 'idea', '下一圈'],
  ['圈迹：每圈七段证据、门禁读数、历史圈的只读派生', 'idea', 'R-003'],
  ['发布检查：六条机械事实', 'idea', 'R-005'],
  ['审查头守卫：整合文档外零改动', 'idea', 'R-005'],
];

function cycleRepo() {
  const repo = makeRepo();
  commit(
    repo,
    {
      'AGENTS.md': '# AGENTS\n',
      'STATE.md': stateText(),
      'IDEAS.md': ideasText(IDEAS),
      'CHANGELOG.md': '# CHANGELOG\n',
    },
    'base: seed',
    '2026-12-13T09:00:00+0800',
  );

  // R-001：完整圈，先 tag 后干净副本
  commit(
    repo,
    {
      'docs/specs/R-001.md':
        '# R-001 流程骨架\n\n状态：draft（待批）\n来源：IDEAS.md 第 1 条\n档位：S\n\n## 验收\n\n1. 一条\n2. 两条\n',
    },
    'R-001.1 docs(loop): spec',
    '2026-12-13T10:00:00+0800',
    'R-001',
    'R-001.1',
    'gate=0;tests=33/33;receipts=1/1',
  );
  commit(
    repo,
    {
      'docs/specs/R-001.md':
        '# R-001 流程骨架\n\n状态：approved（用户回复"批"）\n来源：IDEAS.md 第 1 条\n档位：S\n\n## 验收\n\n1. 一条\n2. 两条\n',
    },
    'R-001.2 docs(loop): approve',
    '2026-12-13T10:05:00+0800',
    'R-001',
    'R-001.2',
    'gate=0;tests=34/34;receipts=2/2',
  );
  commit(
    repo,
    { 'tools/x.mjs': 'export const x = 1\n' },
    'R-001.3 feat(tool): build',
    '2026-12-13T10:10:00+0800',
    'R-001',
    'R-001.3',
    'gate=0;tests=35/35;receipts=3/3',
  );
  commit(
    repo,
    {
      'docs/reviews/R-001.md':
        '# R-001 审查\n\n## 首轮：不通过（must-fix 2）\n\n## 最终结论\n',
    },
    'R-001.4 docs(review): review',
    '2026-12-13T10:20:00+0800',
    'R-001',
    'R-001.4',
    'gate=0;tests=36/36;receipts=4/4',
  );
  commit(
    repo,
    {
      'docs/reviews/R-001.md':
        '# R-001 审查\n\n## 首轮：不通过（must-fix 2）\n\n## 复检：修订标题\n\n## 最终结论\n',
    },
    'R-001.4b docs(review): revise',
    '2026-12-13T10:25:00+0800',
    'R-001',
    'R-001.4b',
    'gate=0;tests=36/36;receipts=5/5',
  );
  commit(
    repo,
    {
      'CHANGELOG.md': '# CHANGELOG\n\n## [0.1.0] - 2026-12-13\n\n- 首版\n',
      'docs/specs/R-001.md': null,
      'docs/reviews/R-001.md': null,
    },
    'R-001.5 chore(release): release',
    '2026-12-13T10:30:00+0800',
    'R-001',
    'R-001.5',
    'gate=0;tests=36/36;receipts=5/5',
  );
  gitAt(repo, ['tag', 'v0.1.0'], '2026-12-13T10:30:00+0800');
  commit(
    repo,
    {
      'STATE.md': stateText({
        current: '无',
        next: 'R-002 需求单',
        notes: ['2026-12-13 · 干净副本待复核（旧行，不应被 ⑤ 引用）'],
        done: ['2026-12-13 · R-001.6：发布后证据（干净副本 gate 36/36）'],
      }),
    },
    'R-001.6 docs(state): post',
    '2026-12-13T10:32:00+0800',
    'R-001',
    'R-001.6',
    'gate=0;tests=36/36;receipts=6/6',
  );

  // R-002：缺 review，需求单状态三次变化
  const spec2 = (status) =>
    `# R-002 docs doctor 只读面\n\n状态：${status}\n来源：IDEAS.md docs doctor 行\n档位：S\n\n## 验收\n\n1. 一条\n2. 两条\n`;
  commit(
    repo,
    { 'docs/specs/R-002.md': spec2('approved（用户回复"继续"）') },
    'R-002.1 docs(loop): spec',
    '2026-12-13T11:00:00+0800',
    'R-002',
    'R-002.1',
    'gate=0;tests=40/40;receipts=7/7',
  );
  commit(
    repo,
    { 'docs/specs/R-002.md': spec2('draft（待确认）') },
    'R-002.2 docs(loop): reopen',
    '2026-12-13T11:02:00+0800',
    'R-002',
    'R-002.2',
    'gate=0;tests=44/44;receipts=8/8',
  );
  commit(
    repo,
    { 'docs/specs/R-002.md': spec2('approved（用户回复「批」）') },
    'R-002.3 docs(loop): approve',
    '2026-12-13T11:04:00+0800',
    'R-002',
    'R-002.3',
    'gate=0;tests=45/45;receipts=9/9',
  );
  commit(
    repo,
    { 'tools/y.mjs': 'export const y = 1\n', 'AGENTS.md': '# AGENTS\n\n- 骨架调整\n' },
    'R-002.4 feat(tool): build',
    '2026-12-13T11:06:00+0800',
    'R-002',
    'R-002.4',
    'gate=0;tests=45/45;receipts=10/10',
  );
  commit(
    repo,
    {
      'CHANGELOG.md':
        '# CHANGELOG\n\n## [0.2.0] - 2026-12-13\n\n- 第二圈\n\n## [0.1.0] - 2026-12-13\n\n- 首版\n',
      'docs/specs/R-002.md': null,
    },
    'R-002.5 chore(release): release',
    '2026-12-13T11:10:00+0800',
    'R-002',
    'R-002.5',
    'gate=0;tests=46/46;receipts=11/11',
  );
  gitAt(repo, ['tag', 'v0.2.0'], '2026-12-13T11:10:00+0800');
  commit(
    repo,
    {
      'STATE.md': stateText({
        current: '无',
        next: 'R-003 需求单',
        done: ['2026-12-13 · R-002.6：发布后证据（干净副本 gate 46/46）'],
      }),
    },
    'R-002.6 docs(state): post',
    '2026-12-13T11:12:00+0800',
    'R-002',
    'R-002.6',
    'gate=0;tests=46/46;receipts=12/12',
  );

  // R-003：缺 tag
  commit(
    repo,
    {
      'docs/specs/R-003.md':
        '# R-003 圈迹数据层\n\n状态：approved（用户回复"继续"）\n来源：IDEAS.md 第 3 条\n档位：M\n\n## 验收\n\n1. 一条\n',
    },
    'R-003.1 docs(loop): spec',
    '2026-12-13T12:00:00+0800',
    'R-003',
    'R-003.1',
    'gate=0;tests=46/46;receipts=13/13',
  );
  commit(
    repo,
    {
      'tools/z.mjs': 'export const z = 1\n',
      'STATE.md': stateText({ current: 'R-003', next: 'R-003 建设' }),
    },
    'R-003.2 feat(tool): build',
    '2026-12-13T12:05:00+0800',
    'R-003',
    'R-003.2',
    'gate=0;tests=46/46;receipts=14/14',
  );

  // R-004：需求单没有状态行与来源，验证「未识别」
  commit(
    repo,
    { 'docs/specs/R-004.md': '# R-004 无状态需求单\n\n## 验收\n\n1. 一条\n' },
    'R-004.1 docs(loop): spec',
    '2026-12-13T13:00:00+0800',
    'R-004',
    'R-004.1',
    'gate=0;tests=46/46;receipts=15/15',
  );
  commit(
    repo,
    {
      'tools/w.mjs': 'export const w = 1\n',
      'STATE.md': stateText({ current: 'R-004', next: 'R-004 建设' }),
    },
    'R-004.2 feat(tool): build',
    '2026-12-13T13:05:00+0800',
    'R-004',
    'R-004.2',
    'gate=0;tests=46/46;receipts=16/16',
  );

  // R-005：来源引用两行想法
  commit(
    repo,
    {
      'docs/specs/R-005.md':
        '# R-005 多行来源\n\n状态：approved（用户回复"批"）\n来源：`IDEAS.md` 2026-12-13「发布检查」「审查头守卫」两行\n档位：S\n\n## 验收\n\n1. 一条\n',
    },
    'R-005.1 docs(loop): spec',
    '2026-12-13T14:00:00+0800',
    'R-005',
    'R-005.1',
    'gate=0;tests=46/46;receipts=17/17',
  );

  // R-006：两行中一行未命中，不部分命中
  commit(
    repo,
    {
      'docs/specs/R-006.md':
        '# R-006 部分未命中\n\n状态：draft\n来源：`IDEAS.md` 2026-12-13「发布检查」「不存在的想法」两行\n档位：S\n\n## 验收\n\n1. 一条\n',
    },
    'R-006.1 docs(loop): spec',
    '2026-12-13T15:00:00+0800',
    'R-006',
    'R-006.1',
    'gate=0;tests=46/46;receipts=18/18',
  );

  return repo;
}

const REPO = cycleRepo();

function traceJson(repo, args = []) {
  const result = runCli(TRACE, ['--cwd', repo, ...args, '--json']);
  const text = result.stdout.trim();
  return { ...result, data: text ? JSON.parse(text) : null };
}

test('R-001：七段齐、实际顺序 ⑥ 在 ⑤ 前、只读契约', () => {
  const { status, data } = traceJson(REPO, ['--cycle', 'R-001']);
  assert.equal(status, 0);
  assert.equal(data.ok, true);
  assert.equal(data.round.id, 'R-001');
  assert.equal(data.round.status, 'released');
  assert.equal(data.round.version, 'v0.1.0');
  assert.equal(data.segments.length, 7);

  const byKey = Object.fromEntries(data.segments.map((segment) => [segment.key, segment]));
  assert.equal(byKey.release.state, 'declared');
  assert.equal(byKey.version.state, 'artifact');
  assert.equal(byKey.review.state, 'artifact');
  assert.match(byKey.review.artifact, /复检：修订标题/);
  assert.match(byKey.release.artifact, /发布后证据/);
  assert.doesNotMatch(byKey.release.artifact, /待复核/);
  assert.ok(byKey.version.order < byKey.release.order);
  assert.equal(data.gate.tests.passed, 36);
  assert.equal(data.gate.tests.total, 36);
  assert.equal(data.history.length, 0);

  const terminal = runCli(TRACE, ['--cwd', REPO, '--cycle', 'R-001']);
  assert.equal(terminal.status, 0);
  assert.match(terminal.stdout, /① 想法/);
  assert.ok(terminal.stdout.indexOf('⑥ 版本') < terminal.stdout.indexOf('⑤ 上线'));
  assert.match(terminal.stdout, /注：⑥ 版本在 ⑤ 上线之前/);
});

test('R-002：缺 review、仅声明上线、状态行历史', () => {
  const { data } = traceJson(REPO, ['--cycle', 'R-002']);
  const byKey = Object.fromEntries(data.segments.map((segment) => [segment.key, segment]));
  assert.equal(data.round.status, 'released');
  assert.equal(byKey.review.state, 'missing');
  assert.equal(byKey.release.state, 'declared');
  assert.match(byKey.release.artifact, /STATE\.md/);
  assert.equal(byKey.version.state, 'artifact');
  assert.ok(byKey.version.order < byKey.release.order);

  const requirement = byKey.requirement.artifact;
  const specShas = sh(REPO, ['log', '--reverse', '--format=%h', '--', 'docs/specs/R-002.md'])
    .trim()
    .split(/\r?\n/);
  assert.ok(requirement.includes(`${specShas[0]} approved("继续")`), requirement);
  assert.ok(requirement.includes(`${specShas[1]} draft`), requirement);
  assert.ok(requirement.includes(`${specShas[2]} approved("批")`), requirement);
  const positions = specShas.slice(0, 3).map((sha) => requirement.indexOf(sha));
  assert.ok(positions[0] < positions[1] && positions[1] < positions[2], requirement);

  assert.deepEqual(data.history.map((row) => row.id), ['R-001']);
});

test('R-003：缺 tag 时 version/release 缺失，不画成产物', () => {
  const { data } = traceJson(REPO, ['--cycle', 'R-003']);
  const byKey = Object.fromEntries(data.segments.map((segment) => [segment.key, segment]));
  assert.equal(data.round.status, 'building');
  assert.equal(byKey.version.state, 'missing');
  assert.equal(byKey.release.state, 'missing');
  assert.equal(byKey.build.state, 'artifact');
});

test('R-004：缺状态行与来源写「未识别」，不猜', () => {
  const { data } = traceJson(REPO, ['--cycle', 'R-004']);
  const byKey = Object.fromEntries(data.segments.map((segment) => [segment.key, segment]));
  assert.equal(byKey.idea.state, 'missing');
  assert.match(byKey.requirement.artifact, /未识别/);
  assert.equal(data.round.title, '无状态需求单');
});

test('R-005：来源引两行想法，① 记产物并列出两条', () => {
  const { data } = traceJson(REPO, ['--cycle', 'R-005']);
  const byKey = Object.fromEntries(data.segments.map((segment) => [segment.key, segment]));
  assert.equal(byKey.idea.state, 'artifact');
  assert.match(byKey.idea.artifact, /发布检查/);
  assert.match(byKey.idea.artifact, /审查头守卫/);
});

test('R-005 负控：两行中一行未命中，不部分命中', () => {
  const { data } = traceJson(REPO, ['--cycle', 'R-006']);
  const byKey = Object.fromEntries(data.segments.map((segment) => [segment.key, segment]));
  assert.equal(byKey.idea.state, 'missing');
  assert.equal(byKey.idea.artifact, null);
});

test('--all：跨圈摘要、tag、骨架 diff', () => {
  const result = runCli(TRACE, ['--cwd', REPO, '--all']);
  assert.equal(result.status, 0);
  for (const id of ['R-001', 'R-002', 'R-003', 'R-004']) {
    assert.match(result.stdout, new RegExp(id));
  }
  assert.match(result.stdout, /v0\.1\.0/);
  assert.match(result.stdout, /v0\.2\.0/);
  assert.match(result.stdout, /1 文件/);

  const { status, data } = traceJson(REPO, ['--all']);
  assert.equal(status, 0);
  assert.equal(data.ok, true);
  assert.ok(Array.isArray(data.rounds));
  assert.ok(data.rounds.length >= 4);
  const r002 = data.rounds.find((round) => round.id === 'R-002');
  assert.equal(r002.batches, 6);
  assert.ok(r002.durationMinutes > 0);
  assert.equal(r002.gateStart, '40/40');
  assert.equal(r002.gateEnd, '46/46');
  assert.equal(r002.skeleton.files, 1);
  const r001 = data.rounds.find((round) => round.id === 'R-001');
  assert.equal(r001.skeleton, null);
});

test('无参取 STATE 当前需求；--json 一行', () => {
  const result = runCli(TRACE, ['--cwd', REPO, '--json']);
  assert.equal(result.status, 0);
  const lines = result.stdout.trim().split(/\r?\n/);
  assert.equal(lines.length, 1);
  const data = JSON.parse(lines[0]);
  assert.equal(data.round.id, 'R-004');
});

test('无参：STATE 当前需求取不到时取最新一圈', () => {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'rbt-fallback-'));
  fs.cpSync(REPO, copy, { recursive: true });
  commit(
    copy,
    { 'STATE.md': stateText({ current: '无', next: '待意图' }) },
    'state: no current',
    '2026-12-13T14:00:00+0800',
  );
  const { data } = traceJson(copy);
  assert.equal(data.round.id, 'R-006');
});

test('未知圈退出 1；运行前后工作树不变', () => {
  const before = sh(REPO, ['status', '--porcelain']);
  const { status, data } = traceJson(REPO, ['--cycle', 'R-999']);
  assert.equal(status, 1);
  assert.equal(data.ok, false);
  assert.equal(data.code, 'CYCLE_NOT_FOUND');
  const after = sh(REPO, ['status', '--porcelain']);
  assert.equal(after, before);
});

test('只读：全新仓库 + 独立 cwd，双快照都不变', () => {
  const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'rbt-fresh-'));
  fs.cpSync(REPO, fresh, { recursive: true });
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rbt-cwd-'));
  const repoBefore = sh(fresh, ['status', '--porcelain']);
  const scratchBefore = fs.readdirSync(scratch).sort();
  const run = spawnSync(process.execPath, [TRACE, '--cwd', fresh, '--json'], {
    cwd: scratch,
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stderr);
  const repoAfter = sh(fresh, ['status', '--porcelain']);
  const scratchAfter = fs.readdirSync(scratch).sort();
  assert.equal(repoAfter, repoBefore);
  assert.deepEqual(scratchAfter, scratchBefore);
});

test('不是仓库退出 2；没有 R 圈时 round 为 null', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rbt-none-'));
  const { status, data } = traceJson(dir);
  assert.equal(status, 2);
  assert.equal(data.code, 'NOT_A_REPO');

  const plain = makeRepo();
  commit(plain, { 'a.txt': 'x\n' }, 'base', '2026-12-13T09:00:00+0800');
  const empty = traceJson(plain);
  assert.equal(empty.status, 0);
  assert.equal(empty.data.round, null);
  assert.deepEqual(empty.data.segments, []);
});
