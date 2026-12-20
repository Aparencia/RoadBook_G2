// tools/test/flow-diagrams.test.mjs · R-007 图导接入 flow：阶段提示、## 图示 正反控、只读与历史不回归
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, runCli, scriptPath, sh, writeFile } from './helpers.mjs';

const FLOW = scriptPath('flow.mjs');
const DIAGRAM = scriptPath('diagram.mjs');
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const ALL_PHASES = ['需求/分析', '总体/架构设计', '详细/程序设计', '面向对象设计', '数据库设计', '测试/维护辅助'];
const STAGE_PHASES = {
  需求: ['需求/分析'],
  取卡: ALL_PHASES,
  建设: ['总体/架构设计', '详细/程序设计', '面向对象设计', '数据库设计', '测试/维护辅助'],
  审查: ['测试/维护辅助'],
  已交付: ['测试/维护辅助'],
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
  const msgFile = path.join(repo, '.git', `flow-diagrams-fixture-${Date.now()}-${Math.random().toString(16).slice(2)}.txt`);
  fs.writeFileSync(msgFile, message, 'utf8');
  try {
    sh(repo, ['commit', '-q', '-F', msgFile]);
  } finally {
    fs.rmSync(msgFile, { force: true });
  }
}

function diagramBlock(mode) {
  if (mode === 'none') return [];
  if (mode === 'comment') return ['', '## 图示', '', '<!-- 以后补 -->'];
  if (mode === 'emptyFence') return ['', '## 图示', '', '```mermaid', '```'];
  if (mode === 'headingOnly') return ['', '## 图示', '', '### 用例图'];
  if (mode === 'boldLabel') return ['', '## 图示', '', '**用例图**'];
  if (mode === 'bulletLabel') return ['', '## 图示', '', '- **用例图**：'];
  if (mode === 'boldLabelPeriod') return ['', '## 图示', '', '**用例图**。'];
  if (mode === 'plainLabelPeriod') return ['', '## 图示', '', '用例图。'];
  if (mode === 'longHeading') {
    return ['', '## 图示', '', '### 这是一个超过二十四个字符的纯 Markdown 标题用来占位且不应该被当作正文内容'];
  }
  if (mode === 'longBoldLabel') {
    return ['', '## 图示', '', '**实体关系图（数据库设计阶段）用来占位但没有任何正文说明的长标签**'];
  }
  if (mode === 'longBoldLabelWithPeriod') {
    return ['', '## 图示', '', '**实体关系图（数据库设计阶段）用来占位但没有任何正文说明的长标签。**'];
  }
  if (mode === 'emptyTable') return ['', '## 图示', '', '| 候选图 | 决定 |', '| --- | --- |'];
  if (mode === 'emptyTablePipes') return ['', '## 图示', '', '| | |'];
  if (mode === 'reason') {
    return ['', '## 图示', '', '- 用例图：不画。理由：纯静态目录，没有角色与用例边界需要建模。'];
  }
  if (mode === 'boldReason') return ['', '## 图示', '', '**不画：无持久化数据**'];
  if (mode === 'shortCommaReason') return ['', '## 图示', '', '- 不画，无数据库。'];
  if (mode === 'shortPlainReason') return ['', '## 图示', '', '无数据库。'];
  if (mode === 'unfencedAscii') return ['', '## 图示', '', 'A --> B'];
  if (mode === 'tableData') {
    return ['', '## 图示', '', '| 候选图 | 决定 |', '| --- | --- |', '| 用例图 | 画：回答角色什么目标 |'];
  }
  if (mode === 'mermaid') {
    return ['', '## 图示', '', '```mermaid', 'flowchart LR', '  A["需求"] --> B["图示取舍"]', '```'];
  }
  throw new Error(`未知图示夹具：${mode}`);
}

function specText({ status = 'draft', take = false, diagram = 'none' } = {}) {
  const lines = [
    '# R-007 竖切试验需求',
    '',
    `状态：${status}（2026-12-20）`,
    '来源：`IDEAS.md` 第 1 条',
    '档位：S',
    '',
    '## 现象',
    '',
    '一条用途待定的测试夹具。',
    '',
    '## 目标',
    '',
    '让 flow 有可判的阶段，并带图示建议。',
    '',
    '## 验收',
    '',
    '1. 一条可执行的验收。',
    '',
    '## 非目标',
    '',
    '- 不接其他项目。',
  ];
  if (take) lines.push('', '## 取卡', '', '- `4-1 分批编码`：小批提交，先让判据能红。');
  lines.push(...diagramBlock(diagram));
  return lines.join('\n') + '\n';
}

/** 固定夹具：none → draft → approved → building → review → released；diagram 控制需求单 ## 图示 的形态。 */
function flowRepo(step = 'released', diagram = 'none') {
  const repo = makeRepo();
  commit(
    repo,
    {
      'README.md': '# fixture\n',
      'STATE.md': '# STATE\n\n## 裁决区（人）\n\n- 当前需求：R-007\n- 下一步：R-007 建设\n\n## 记录区（agent）\n\n- 圈状态：R-007 building\n',
      'IDEAS.md': '# IDEAS\n\n| 日期 | 想法 | 状态 | 去向 / 理由 |\n| :-- | :-- | :-- | :-- |\n| 2026-12-20 | 竖切试验需求 | active | R-007 |\n',
    },
    'R-007.0 docs(base): fixture',
  );
  if (step === 'none') return repo;

  commit(repo, { 'docs/specs/R-007.md': specText({ status: 'draft', diagram }) }, 'R-007.1 docs(loop): draft spec');
  if (step === 'draft') return repo;

  commit(repo, { 'docs/specs/R-007.md': specText({ status: 'approved', diagram }) }, 'R-007.2 docs(loop): approve');
  if (step === 'approved') return repo;

  commit(repo, { 'docs/specs/R-007.md': specText({ status: 'approved', take: true, diagram }) }, 'R-007.3 docs(loop): take');
  if (step === 'building') return repo;

  commit(repo, { 'docs/reviews/R-007.md': '# R-007 独立审查\n\n结论：must-fix 0。\n' }, 'R-007.4 docs(review): review');
  if (step === 'review') return repo;

  commit(
    repo,
    {
      'CHANGELOG.md': '# CHANGELOG\n\n## [0.9.0] - 2026-12-20\n\n### 新增\n\n- R-007 竖切试验（R-007）\n\n### 回滚\n\n- `git revert --no-commit v0.8.0..v0.9.0`。\n',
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

test('阶段提示：flow 文本与 JSON 都带正确图类，并与 diagram --stage 同一份', () => {
  const cases = [
    ['none', '需求'],
    ['approved', '取卡'],
    ['building', '建设'],
    ['review', '审查'],
    ['released', '已交付'],
  ];
  for (const [step, stage] of cases) {
    const repo = flowRepo(step);
    const { status, stderr, data } = flowJson(repo);
    assert.equal(status, 0, `${stage}: ${stderr}`);
    assert.equal(data.stage, stage);
    assert.deepEqual(data.diagrams.map((phase) => phase.name), STAGE_PHASES[stage]);
    for (const key of ['card', 'stage', 'have', 'missing', 'next', 'cards']) assert.ok(key in data, `${stage} 缺原字段 ${key}`);

    const reference = JSON.parse(runCli(DIAGRAM, ['--stage', stage, '--json']).stdout);
    assert.deepEqual(data.diagrams, reference.phases, `${stage} 与 diagram --stage 不是同一份`);

    const text = flowText(repo);
    assert.equal(text.status, 0, text.stderr);
    const line = text.stdout.split(/\r?\n/).find((item) => item.startsWith('图：'));
    assert.ok(line, `${stage} 缺以「图：」开头的提示行`);
    for (const name of STAGE_PHASES[stage]) assert.ok(line.includes(name), `${stage} 图：行缺 ${name}`);
    assert.ok(line.includes(`node tools/diagram.mjs --stage ${stage}`), `${stage} 图：行缺命令`);
  }
});

test('图示取舍：缺失、仅注释、空围栏、空壳标题/标签都记缺口，draft 仍停在需求', () => {
  for (const mode of [
    'none',
    'comment',
    'emptyFence',
    'headingOnly',
    'boldLabel',
    'bulletLabel',
    'boldLabelPeriod',
    'plainLabelPeriod',
    'longHeading',
    'longBoldLabel',
    'longBoldLabelWithPeriod',
    'emptyTable',
    'emptyTablePipes',
  ]) {
    const repo = flowRepo('draft', 'none');
    writeFile(repo, 'docs/specs/R-007.md', specText({ status: 'draft', diagram: mode }));
    const { status, data } = flowJson(repo);
    assert.equal(status, 0);
    assert.equal(data.stage, '需求');
    assert.ok(!data.have.some((item) => item.includes('图示取舍')), `${mode} 不应算已有`);
    assert.ok(data.missing.some((item) => item.includes('图示取舍')), `${mode} 应列入缺口`);
  }
});

test('图示取舍：不画理由或真实图内容算已有；缺它不改建设/审查阶段', () => {
  for (const mode of [
    'reason',
    'boldReason',
    'shortCommaReason',
    'shortPlainReason',
    'unfencedAscii',
    'tableData',
    'mermaid',
  ]) {
    const repo = flowRepo('draft', 'none');
    writeFile(repo, 'docs/specs/R-007.md', specText({ status: 'draft', diagram: mode }));
    const { data } = flowJson(repo);
    assert.equal(data.stage, '需求');
    assert.ok(data.have.some((item) => item.includes('图示取舍')), `${mode} 应算已有`);
    assert.ok(!data.missing.some((item) => item.includes('图示取舍')), `${mode} 不应再报缺口`);
  }

  const building = flowRepo('building', 'none');
  let current = flowJson(building).data;
  assert.equal(current.stage, '建设');
  assert.ok(current.missing.some((item) => item.includes('图示取舍')));
  writeFile(building, 'docs/specs/R-007.md', specText({ status: 'approved', take: true, diagram: 'reason' }));
  current = flowJson(building).data;
  assert.equal(current.stage, '建设');
  assert.ok(current.have.some((item) => item.includes('图示取舍')));
  assert.ok(!current.missing.some((item) => item.includes('图示取舍')));

  const review = flowRepo('review', 'none');
  current = flowJson(review).data;
  assert.equal(current.stage, '审查');
  assert.ok(current.missing.some((item) => item.includes('图示取舍')));
  writeFile(review, 'docs/specs/R-007.md', specText({ status: 'approved', take: true, diagram: 'mermaid' }));
  current = flowJson(review).data;
  assert.equal(current.stage, '审查');
  assert.ok(current.have.some((item) => item.includes('图示取舍')));
});

test('已交付不回归：夹具无图示仍已交付 missing=[]；真仓库 R-001…R-006 同判', () => {
  const fixture = flowJson(flowRepo('released', 'none'));
  assert.equal(fixture.status, 0, fixture.stderr);
  assert.equal(fixture.data.stage, '已交付');
  assert.deepEqual(fixture.data.missing, []);

  for (const card of ['R-001', 'R-002', 'R-003', 'R-004', 'R-005', 'R-006']) {
    const { status, stderr, data } = flowJson(ROOT, card);
    assert.equal(status, 0, `${card}: ${stderr}`);
    assert.equal(data.stage, '已交付', card);
    assert.deepEqual(data.missing, [], card);
    assert.deepEqual(data.diagrams.map((phase) => phase.name), ['测试/维护辅助'], card);
  }
});

test('只读：接入图提示后从仓库外连跑，flow 不改工作树/索引/HEAD/文件清单', () => {
  const repo = flowRepo('review', 'mermaid');
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rbt-flow-diagrams-cwd-'));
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
  const text = flowText(repo);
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
