// tools/test/flow.test.mjs · G2 竖切：阶段派生、负控、只读与首批卡契约
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, runCli, scriptPath, sh, writeFile } from './helpers.mjs';
import { loadCards } from '../lib/flow.mjs';

const FLOW = scriptPath('flow.mjs');
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const STUB_CARDS = {
  'cards/2-2-需求范围.md': '# 卡 2-2 · 需求范围\n\n阶段：需求\n触发：t\n产物：p\n出口：e\n出处：fixture\n',
  'cards/4-1-分批编码.md': '# 卡 4-1 · 分批编码\n\n阶段：建设\n触发：t\n产物：p\n出口：e\n出处：fixture\n',
  'cards/4-2-代码审查.md': '# 卡 4-2 · 代码审查\n\n阶段：审查\n触发：t\n产物：p\n出口：e\n出处：fixture\n',
  'cards/5-1-归档.md': '# 卡 5-1 · 归档\n\n阶段：交付\n触发：t\n产物：p\n出口：e\n出处：fixture\n',
};

function commit(repo, files, subject) {
  for (const [rel, content] of Object.entries(files)) {
    if (content === null) fs.rmSync(path.join(repo, rel), { force: true });
    else writeFile(repo, rel, content);
  }
  sh(repo, ['add', '-A']);
  const message = [
    subject,
    '',
    'Roadbook-Card: R-007',
    'Roadbook-Batch: R-007.1',
    'Roadbook-Anchor: root',
    'Roadbook-Scope-Sha: 000000000000',
    'Roadbook-Gate: gate=0;tests=1/1',
    '',
  ].join('\n');
  const msgFile = path.join(repo, '.git', `flow-fixture-${Date.now()}-${Math.random().toString(16).slice(2)}.txt`);
  fs.writeFileSync(msgFile, message, 'utf8');
  try {
    sh(repo, ['commit', '-q', '-F', msgFile]);
  } finally {
    fs.rmSync(msgFile, { force: true });
  }
}

function specText({ status = 'draft', take = false } = {}) {
  const lines = [
    '# R-007 竖切试验需求',
    '',
    `状态：${status}（2026-12-16）`,
    '来源：`IDEAS.md` 第 1 条',
    '档位：S',
    '',
    '## 现象',
    '',
    '一条用途待定的测试夹具。',
    '',
    '## 目标',
    '',
    '让 flow 有可判的阶段。',
    '',
    '## 验收',
    '',
    '1. 一条可执行的验收。',
    '',
    '## 非目标',
    '',
    '- 不接其他项目。',
  ];
  if (take) {
    lines.push('', '## 取卡', '', '- `4-1 分批编码`：小批提交，先让判据能红。');
  }
  return lines.join('\n') + '\n';
}

/**
 * 固定夹具：按 step 截断在一个阶段。
 * none → draft → approved → building → review → released
 */
function flowRepo(step = 'released') {
  const repo = makeRepo();
  commit(
    repo,
    {
      'README.md': '# fixture\n',
      'STATE.md': '# STATE\n\n## 裁决区（人）\n\n- 当前需求：R-007\n- 下一步：R-007 建设\n\n## 记录区（agent）\n\n- 圈状态：R-007 building\n',
      'IDEAS.md': '# IDEAS\n\n| 日期 | 想法 | 状态 | 去向 / 理由 |\n| :-- | :-- | :-- | :-- |\n| 2026-12-16 | 竖切试验需求 | active | R-007 |\n',
      ...STUB_CARDS,
    },
    'R-007.0 docs(base): fixture',
  );
  if (step === 'none') return repo;

  commit(repo, { 'docs/specs/R-007.md': specText({ status: 'draft' }) }, 'R-007.1 docs(loop): draft spec');
  if (step === 'draft') return repo;

  commit(repo, { 'docs/specs/R-007.md': specText({ status: 'approved' }) }, 'R-007.2 docs(loop): approve');
  if (step === 'approved') return repo;

  commit(
    repo,
    { 'docs/specs/R-007.md': specText({ status: 'approved', take: true }) },
    'R-007.3 docs(loop): take cards',
  );
  if (step === 'building') return repo;

  commit(repo, { 'docs/reviews/R-007.md': '# R-007 独立审查\n\n结论：must-fix 0。\n' }, 'R-007.4 docs(review): review');
  if (step === 'review') return repo;

  commit(
    repo,
    {
      'CHANGELOG.md': '# CHANGELOG\n\n## [0.9.0] - 2026-12-16\n\n### 新增\n\n- R-007 竖切试验（R-007）\n\n### 回滚\n\n- `git revert --no-commit v0.8.0..v0.9.0`。\n',
      'docs/specs/R-007.md': null,
      'docs/reviews/R-007.md': null,
    },
    'R-007.5 chore(release): release v0.9.0',
  );
  sh(repo, ['tag', '-a', 'v0.9.0', '-m', 'R-007 发布']);
  return repo;
}

function flowJson(repo, card = 'R-007') {
  const result = runCli(FLOW, ['--card', card, '--cwd', repo, '--json']);
  const text = result.stdout.trim();
  return { ...result, data: text ? JSON.parse(text) : null };
}

function flowText(repo, card = 'R-007') {
  return runCli(FLOW, ['--card', card, '--cwd', repo]);
}

function ids(data) {
  return data.cards.map((card) => card.id);
}

test('需求：无需求单但已在 STATE/IDEAS 出现 → 需求阶段，不代批', () => {
  const { status, data } = flowJson(flowRepo('none'));
  assert.equal(status, 0);
  assert.equal(data.stage, '需求');
  assert.ok(data.missing.some((item) => item.includes('需求单')));
  assert.ok(data.missing.some((item) => item.includes('批准')));
  assert.deepEqual(ids(data), ['2-2']);
});

test('需求：draft 不得报已批准；next 指向请人批', () => {
  const { status, data } = flowJson(flowRepo('draft'));
  assert.equal(status, 0);
  assert.equal(data.stage, '需求');
  assert.ok(data.missing.some((item) => item.includes('获批')));
  assert.ok(!data.have.some((item) => item.includes('已批准')));
  assert.match(data.next, /批/);
  assert.deepEqual(ids(data), ['2-2']);
});

test('取卡：approved 无取卡记录 → 取卡；写 ## 取卡 → 建设', () => {
  const repo = flowRepo('approved');
  const before = flowJson(repo);
  assert.equal(before.status, 0);
  assert.equal(before.data.stage, '取卡');
  assert.ok(before.data.missing.some((item) => item.includes('取卡记录')));
  assert.deepEqual(ids(before.data), ['2-2', '4-1', '4-2', '5-1']);

  commit(repo, { 'docs/specs/R-007.md': specText({ status: 'approved', take: true }) }, 'R-007.3 docs(loop): take cards');
  const after = flowJson(repo);
  assert.equal(after.status, 0);
  assert.equal(after.data.stage, '建设');
  assert.ok(after.data.have.some((item) => item.includes('取卡记录')));
  assert.deepEqual(ids(after.data), ['4-1']);
});

test('负控：空的 ## 取卡 不算记录', () => {
  const repo = flowRepo('approved');
  commit(
    repo,
    { 'docs/specs/R-007.md': `${specText({ status: 'approved' })}\n## 取卡\n\n<!-- 以后补 -->\n` },
    'R-007.3 docs(loop): empty take cards',
  );
  const { status, data } = flowJson(repo);
  assert.equal(status, 0);
  assert.equal(data.stage, '取卡');
  assert.ok(data.missing.some((item) => item.includes('取卡记录')));
});

test('建设：无审查单 → 不得报审查或已交付', () => {
  const { status, data } = flowJson(flowRepo('building'));
  assert.equal(status, 0);
  assert.equal(data.stage, '建设');
  assert.notEqual(data.stage, '审查');
  assert.notEqual(data.stage, '已交付');
  assert.ok(data.missing.some((item) => item.includes('审查单')));
  assert.ok(data.missing.some((item) => item.includes('已发布版本')));
  assert.deepEqual(ids(data), ['4-1']);
});

test('审查：有审查单、无 tag → 审查；不得报已交付', () => {
  const { status, data } = flowJson(flowRepo('review'));
  assert.equal(status, 0);
  assert.equal(data.stage, '审查');
  assert.notEqual(data.stage, '已交付');
  assert.ok(data.have.some((item) => item.includes('审查单')));
  assert.ok(data.missing.some((item) => item.includes('已发布版本')));
  assert.deepEqual(ids(data), ['4-2', '5-1']);
});

test('已交付：tag 且过程文档已删 → 已交付，missing 为空；不再给卡', () => {
  const repo = flowRepo('released');
  assert.equal(fs.existsSync(path.join(repo, 'docs', 'specs', 'R-007.md')), false);
  assert.equal(fs.existsSync(path.join(repo, 'docs', 'reviews', 'R-007.md')), false);
  const { status, data } = flowJson(repo);
  assert.equal(status, 0);
  assert.equal(data.stage, '已交付');
  assert.deepEqual(data.missing, []);
  assert.ok(data.have.some((item) => item.includes('v0.9.0')));
  assert.deepEqual(data.cards, []);
});

test('负控：有 tag 但 CHANGELOG 缺本节 → 不报已交付', () => {
  const repo = flowRepo('review');
  commit(
    repo,
    {
      'CHANGELOG.md': '# CHANGELOG\n\n## [0.8.0] - 2026-12-01\n\n- 旧版。\n',
      'docs/specs/R-007.md': null,
      'docs/reviews/R-007.md': null,
    },
    'R-007.5 chore(release): tag without changelog section',
  );
  sh(repo, ['tag', '-a', 'v0.9.0', '-m', 'R-007 发布']);
  const { status, data } = flowJson(repo);
  assert.equal(status, 0);
  assert.notEqual(data.stage, '已交付');
  assert.ok(data.missing.some((item) => item.includes('CHANGELOG')));
});

test('未知 R 号：退出 1，不代拟需求单', () => {
  const repo = flowRepo('none');
  const { status, data } = flowJson(repo, 'R-999');
  assert.equal(status, 1);
  assert.equal(data.ok, false);
  assert.equal(data.code, 'CARD_NOT_FOUND');
  assert.equal(fs.existsSync(path.join(repo, 'docs', 'specs', 'R-999.md')), false);
});

test('只读：连跑前后工作树、索引、HEAD、文件清单一致', () => {
  const repo = flowRepo('review');
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rbt-flow-cwd-'));
  const snapshot = () => ({
    head: sh(repo, ['rev-parse', 'HEAD']).trim(),
    status: sh(repo, ['status', '--porcelain=v1', '--untracked-files=all']),
    index: sh(repo, ['ls-files', '--stage']),
    files: fs
      .readdirSync(repo, { recursive: true })
      .map((entry) => String(entry).replace(/\\/g, '/'))
      .filter((entry) => !entry.startsWith('.git'))
      .sort(),
    scratch: fs.readdirSync(scratch).sort(),
  });
  const before = snapshot();
  const text = runCli(FLOW, ['--card', 'R-007', '--cwd', repo]);
  const fromScratch = spawnSync(process.execPath, [FLOW, '--card', 'R-007', '--cwd', repo, '--json'], {
    cwd: scratch,
    encoding: 'utf8',
  });
  const again = flowJson(repo);
  assert.equal(text.status, 0, text.stderr);
  assert.equal(fromScratch.status, 0, fromScratch.stderr);
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual(snapshot(), before);
  fs.rmSync(scratch, { recursive: true, force: true });
});

test('用法：缺 --card 退出 2；--help 退出 0 且出现 flow 用法', () => {
  const missing = runCli(FLOW, []);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /--card/);
  const help = runCli(FLOW, ['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /flow\.mjs --card/);
  const bad = runCli(FLOW, ['--card', 'abc']);
  assert.equal(bad.status, 2);
});

test('首批卡：真仓库四张卡头部五字段齐，不含 v1 专属命令或阈值', () => {
  const cards = loadCards(ROOT);
  const wanted = ['2-2', '4-1', '4-2', '5-1'];
  for (const id of wanted) {
    const card = cards.find((entry) => entry.id === id);
    assert.ok(card, `缺卡 ${id}`);
    for (const field of ['阶段', '触发', '产物', '出口', '出处']) {
      assert.ok(card.fields[field], `${id} 缺字段 ${field}`);
    }
    assert.match(card.fields['出处'], /D:\/Code\/RoadBook\/playbook\//);
    const text = fs.readFileSync(path.join(ROOT, card.path), 'utf8');
    assert.doesNotMatch(text, /check\.ps1|powershell|_qc\/|1\.5 倍|300 行/i);
  }
});

test('真仓库：R-005 过程文档已删仍判已交付，missing 为空', () => {
  const { status, data } = flowJson(ROOT, 'R-005');
  assert.equal(status, 0);
  assert.equal(data.stage, '已交付');
  assert.deepEqual(data.missing, []);
});
