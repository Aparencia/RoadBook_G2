// tools/test/flow-clarification.test.mjs · R-008 需求澄清接入 flow：正反控、阶段不变、候选卡、只读与历史不回归
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, runCli, scriptPath, sh, writeFile } from './helpers.mjs';
import { scanMarkdown, hasClarification, hasDiagramDecision, hasTakeCards, hasA1Plan } from '../lib/flow.mjs';

for (const [title, check] of [['澄清', hasClarification], ['取卡', hasTakeCards], ['图示', hasDiagramDecision]]) {
  test('R7-M1 ' + title + ' 只认列表外的真实章节，组合缩进不改变边界', () => {
    const heading = '## ' + title;
    const real = [heading, '- 真实记录'].join('\n');
    for (const [item, pad] of [['- 示例', '  '], ['* 示例', '  '], ['1. 示例', '   '],
      ['+ 外层\n  - 内层', '    '], ['-\t示例', '\t']]) {
      for (const [open, close] of [['<!--', '-->'], ['~~~md', '~~~'], ['````md', '````']]) {
        for (const extra of ['', '  ', '   ']) {
          const sample = [item, '', pad + extra + open, pad + heading, pad + '示例', pad + close].join('\n');
          assert.equal(check(sample), false, sample);
          assert.equal(check(sample + '\n' + real), true, sample);
          // 未闭的列表围栏在退回顶层时结束；HTML 注释继续遮住后文。
          assert.equal(check(sample.slice(0, sample.lastIndexOf('\n')) + '\n' + real), open !== '<!--');
        }
      }
    }
    assert.equal(check('- 示例\n\n  ' + heading + '\n  示例'), false);
    assert.equal(check('<!-- 示例 -->' + heading + '\n示例'), false);
    assert.equal(check(heading + '\n## 其他 <!-- 标记 -->\n其他正文'), false);
    assert.equal(check('- 示例\n    <!--\n' + real + '\n-->'), false);
    assert.equal(check(heading + '\n- <!--\n  注释\n  -->'), false);
    assert.equal(check(heading + '\n- 字段：\n    <!--\n  注释\n    -->'), false);
    assert.equal(check('- ```md\n  ' + heading + '\n  示例\n  ```\n' + real), true);
    assert.equal(check('~~~\n- 示例\n' + heading + '\n示例\n~~~'), false);
  });
}

for (const [title, check] of [['澄清', hasClarification], ['取卡', hasTakeCards], ['图示', hasDiagramDecision]]) {
  test('R8-M1 分隔线不应开启列表或让围栏内的' + title + '变为正文', () => {
    for (const divider of ['- - -', '* * *', '_ _ _', '  -  -  -  -', '-\t-\t-']) {
      for (const fence of ['~~~', '```']) {
        const sample = [divider, '', '  ' + fence, '## ' + title, '示例', '  ' + fence].join('\n');
        assert.equal(check(sample), false, sample);
        assert.equal(check(sample + '\n## ' + title + '\n真实记录'), true, sample);
      }
    }
  });

  test('R8-M2 列表中的' + title + '按同一套表格和下划线标题规则核对', () => {
    for (const [item, pad] of [['- 字段：', '  '], ['1. 字段：', '   '], ['- 外层：\n  * 字段：', '    ']]) {
      const prefix = '## ' + title + '\n' + item + '\n\n' + pad;
      for (const underline of ['---', '===', '-', '=']) {
        assert.equal(check(prefix + '说明\n' + pad + underline), false);
      }
      for (const [header, separator] of [['|问题|答案|', '|---|---|'], ['问题 | 答案', '--- | ---']]) {
        const table = prefix + header + '\n' + pad + separator;
        assert.equal(check(table), false);
        assert.equal(check(table + '\n' + pad + '| | |'), false);
        assert.equal(check(table + '\n' + pad + '|范围|仅标题|'), true);
      }
    }
  });
}

test('R8-A1 三节只取唯一顶格声明和明确首行，正文后可附图或表', () => {
  const titles = ['澄清', '取卡', '图示'];
  for (const title of titles) {
    const other = titles.filter(x => x !== title).map(x => '## ' + x + '\n- 实际记录').join('\n');
    const plan = section => '状态：approved\n' + other + '\n' + section;
    const heading = '## ' + title + '\n';
    for (const line of ['明确说明', '- 已知事实：已确认', '4-1 编码', '- `4-1` 分批建设']) {
      const basic = plan(heading + '\n' + line);
      assert.ok(hasA1Plan(basic), basic);
      for (const next of ['- =', '- ==', '- 后续条目', '### 详情', '']) {
        const sample = basic + '\n' + next;
        assert.ok(hasA1Plan(sample), sample);
        assert.ok(hasClarification(sample) && hasDiagramDecision(sample) && hasTakeCards(sample), sample);
      }
      assert.ok(hasA1Plan(basic + '\n\n```text\n## 澄清\n```\n'));
      assert.ok(hasA1Plan(basic + '\n\n|结果|\n|---|\n|已确认|'));
      assert.ok(!hasA1Plan(basic + '\n' + heading + '重复'));
      assert.ok(!hasA1Plan(basic + '\n~~~\n未闭合'));
      assert.ok(!hasA1Plan(basic + '\n  ~~~\n示例\n  ~~~'));
    }
    for (const body of ['- 字段：', '1. # 示例', '- 1) # 示例', '  缩进', '说明\n---', '说明\n后续\n===',
      '字段 | 结果\n--- | ---', '|图|\n|---|\n|有数据|', '~~~\n示例\n~~~', '> 引用', '<!-- 占位 -->\n内容']) {
      assert.equal(hasA1Plan(plan(heading + body)), false, body);
    }
    for (const prefix of [' ', '   ', '- ', '## 示例\n<!--\n', '- - -\n\n  ~~~\n']) {
      assert.equal(hasA1Plan(plan(prefix + heading + '正文')), false, prefix);
    }
  }
});

test('R6-M3 缩进代码不能提供标题或正文，也不遮住后续真实章节', () => {
  for (const [title, check] of [['澄清', hasClarification], ['图示', hasDiagramDecision], ['取卡', hasTakeCards]]) {
    for (const pad of ['    ', '\t', '  \t']) {
      const example = ['~~~', '## ' + title, '示例', '~~~'].map(line => pad + line).join('\n');
      assert.equal(check(example), false);
      assert.equal(check('## ' + title + '\n\n' + pad + '示例'), false);
      assert.equal(check(example + '\n\n   ## ' + title + '\n实际内容'), true);
    }
  }
});

test('R4-M1 开闭围栏使用原行缩进，注释和非法信息串不能制造开围栏', () => {
  for (const marker of ['~~~', '```']) {
    for (const pad of ['', ' ', '  ', '   ']) {
      const block = [pad + marker + 'md', '    ' + marker, pad + marker, '正文'];
      assert.deepEqual(scanMarkdown(block.join('\n')).map(row => row.kind),
        ['fence', 'fenceContent', 'fence', 'text']);
    }
  }
  for (const line of ['<!-- 示例 -->~~~', '```a`b', '  \t~~~']) {
    assert.equal(scanMarkdown(line + '\n正文')[1].kind, 'text');
  }
});

const FLOW = scriptPath('flow.mjs');
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const STUB_CARDS = {
  'cards/2-1-需求澄清.md': '# 卡 2-1 · 需求澄清\n\n阶段：需求\n触发：t\n产物：p\n出口：e\n出处：fixture\n',
  'cards/2-2-需求范围.md': '# 卡 2-2 · 需求范围\n\n阶段：需求\n触发：t\n产物：p\n出口：e\n出处：fixture\n',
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
    'Roadbook-Card: R-008',
    'Roadbook-Batch: R-008.1',
    'Roadbook-Anchor: root',
    'Roadbook-Scope-Sha: 000000000000',
    'Roadbook-Gate: gate=0;tests=1/1',
    '',
  ].join('\n');
  const msgFile = path.join(repo, '.git', `flow-clarify-fixture-${Date.now()}-${Math.random().toString(16).slice(2)}.txt`);
  fs.writeFileSync(msgFile, message, 'utf8');
  try {
    sh(repo, ['commit', '-q', '-F', msgFile]);
  } finally {
    fs.rmSync(msgFile, { force: true });
  }
}

function clarifyBlock(mode) {
  if (mode === 'none') return [];
  if (mode === 'blank') return ['', '## 澄清', '', '   '];
  if (mode === 'comment') return ['', '## 澄清', '', '<!-- 以后补 -->'];
  if (mode === 'emptyFence') return ['', '## 澄清', '', '```', '```'];
  if (mode === 'commentedSection') {
    return ['', '<!--', '## 澄清', '', '- 类型：注释里的模板示例，不是本节内容。', '-->'];
  }
  if (mode === 'fencedTemplate') {
    return ['', '```md', '## 澄清', '', '- 类型：围栏里的模板示例，不是本节内容。', '```'];
  }
  if (mode === 'unclosedComment') return ['', '## 澄清', '', '<!-- 待补'];
  if (mode === 'plainLabelShell') return ['', '## 澄清', '', '已知事实', '待决'];
  if (mode === 'plainLabelColons') return ['', '## 澄清', '', '类型：', '澄清模式：', '待决：'];
  if (mode === 'headingOnly') return ['', '## 澄清', '', '### 已知事实', '### 采用假设（默认）', '### 待决'];
  if (mode === 'boldLabel') return ['', '## 澄清', '', '**已知事实**', '**待决**'];
  if (mode === 'direct') {
    return [
      '',
      '## 澄清',
      '',
      '- 类型：CLI/流程（主）',
      '- 澄清模式：直通',
      '### 已知事实',
      '- 目标、范围与可执行验收已由用户写明，无需额外追问。',
      '### 采用假设（默认）',
      '- 无',
      '### 待决',
      '- 无',
    ];
  }
  if (mode === 'standard') {
    return [
      '',
      '## 澄清',
      '',
      '- 类型：CLI/流程（主）',
      '- 澄清模式：标准',
      '- 启用：通用包、cli-workflow 包、LLM 追问；未启用：竞品调研、头脑风暴、原型（理由：方向清楚的小改）',
      '### 已问已答',
      '- Q：验收用哪个命令？ → A：node tools/example.mjs --help 退出 0。',
      '### 采用假设（默认）',
      '- 不新增第三方件。',
      '### 待决',
      '- 无',
    ];
  }
  throw new Error(`未知澄清夹具：${mode}`);
}

function specText({ status = 'draft', take = false, clarify = 'none' } = {}) {
  const lines = [
    '# R-008 竖切试验需求',
    '',
    `状态：${status}（2026-12-21）`,
    '来源：`IDEAS.md` 第 1 条',
    '档位：S',
    '',
    '## 现象',
    '',
    '一条用途待定的测试夹具。',
    '',
    '## 目标',
    '',
    '让 flow 识别需求澄清证据。',
    '',
    '## 验收',
    '',
    '1. 一条可执行的验收。',
    '',
    '## 非目标',
    '',
    '- 不接其他项目。',
    '',
    '## 图示',
    '',
    '- 用例图：不画。理由：纯静态夹具，没有角色与用例边界需要建模。',
  ];
  if (take) lines.push('', '## 取卡', '', '- `4-1 分批编码`：小批提交，先让判据能红。');
  lines.push(...clarifyBlock(clarify));
  return lines.join('\n') + '\n';
}

/** 固定夹具：none → draft → approved → building → review → released；clarify 控制 ## 澄清 的形态。 */
function flowRepo(step = 'released', clarify = 'none') {
  const repo = makeRepo();
  commit(
    repo,
    {
      'README.md': '# fixture\n',
      'STATE.md': '# STATE\n\n## 裁决区（人）\n\n- 当前需求：R-008\n- 下一步：R-008 建设\n\n## 记录区（agent）\n\n- 圈状态：R-008 building\n',
      'IDEAS.md': '# IDEAS\n\n| 日期 | 想法 | 状态 | 去向 / 理由 |\n| :-- | :-- | :-- | :-- |\n| 2026-12-21 | 需求澄清夹具 | active | R-008 |\n',
      ...STUB_CARDS,
    },
    'R-008.0 docs(base): fixture',
  );
  if (step === 'none') return repo;

  commit(repo, { 'docs/specs/R-008.md': specText({ status: 'draft', clarify }) }, 'R-008.1 docs(loop): draft spec');
  if (step === 'draft') return repo;

  commit(repo, { 'docs/specs/R-008.md': specText({ status: 'approved', clarify }) }, 'R-008.2 docs(loop): approve');
  if (step === 'approved') return repo;

  commit(repo, { 'docs/specs/R-008.md': specText({ status: 'approved', take: true, clarify }) }, 'R-008.3 docs(loop): take');
  if (step === 'building') return repo;

  commit(repo, { 'docs/reviews/R-008.md': '# R-008 独立审查\n\n结论：must-fix 0。\n' }, 'R-008.4 docs(review): review');
  if (step === 'review') return repo;

  commit(
    repo,
    {
      'CHANGELOG.md': '# CHANGELOG\n\n## [0.9.0] - 2026-12-21\n\n### 新增\n\n- R-008 竖切试验（R-008）\n\n### 回滚\n\n- `git revert --no-commit v0.8.0..v0.9.0`。\n',
      'docs/specs/R-008.md': null,
      'docs/reviews/R-008.md': null,
    },
    'R-008.5 chore(release): release v0.9.0',
  );
  sh(repo, ['tag', '-a', 'v0.9.0', '-m', 'R-008 发布']);
  return repo;
}

function flowJson(repo, card = 'R-008') {
  const result = runCli(FLOW, ['--card', card, '--cwd', repo, '--json']);
  const text = result.stdout.trim();
  return { ...result, data: text ? JSON.parse(text) : null };
}

function flowText(repo, card = 'R-008') {
  return runCli(FLOW, ['--card', card, '--cwd', repo]);
}

test('澄清记录缺失或空壳：missing 报需求澄清，draft 仍需求且 next 先指向澄清', () => {
  for (const mode of [
    'none',
    'blank',
    'comment',
    'emptyFence',
    'commentedSection',
    'fencedTemplate',
    'unclosedComment',
    'plainLabelShell',
    'plainLabelColons',
    'headingOnly',
    'boldLabel',
  ]) {
    const repo = flowRepo('draft', 'none');
    writeFile(repo, 'docs/specs/R-008.md', specText({ status: 'draft', clarify: mode }));
    const { status, data } = flowJson(repo);
    assert.equal(status, 0);
    assert.equal(data.stage, '需求');
    assert.ok(!data.have.some((item) => item.includes('需求澄清')), `${mode} 不应算已有`);
    assert.ok(data.missing.some((item) => item.includes('需求澄清')), `${mode} 应报需求澄清缺口`);
    assert.match(data.next, /澄清/);
    assert.match(data.next, /批/);
  }
  const noneSpec = flowJson(flowRepo('none'));
  assert.equal(noneSpec.status, 0);
  assert.equal(noneSpec.data.stage, '需求');
  assert.ok(noneSpec.data.missing.some((item) => item.includes('需求澄清')));
  assert.match(noneSpec.data.next, /澄清/);
});

test('澄清记录正例：直通短记录与标准记录都算已有，next 回到请用户批', () => {
  for (const mode of ['direct', 'standard']) {
    const repo = flowRepo('draft', 'none');
    writeFile(repo, 'docs/specs/R-008.md', specText({ status: 'draft', clarify: mode }));
    const { status, data } = flowJson(repo);
    assert.equal(status, 0);
    assert.equal(data.stage, '需求');
    assert.ok(data.have.some((item) => item.includes('需求澄清')), `${mode} 应算已有`);
    assert.ok(!data.missing.some((item) => item.includes('需求澄清')), `${mode} 不应再报缺口`);
    assert.match(data.next, /请用户批/);
  }
});

test('缺澄清报告缺口：已批准/建设/审查/已交付阶段派生不变，已交付 missing 为空', () => {
  const expected = [
    ['approved', '取卡'],
    ['building', '建设'],
    ['review', '审查'],
    ['released', '已交付'],
  ];
  for (const [step, stage] of expected) {
    const { status, data } = flowJson(flowRepo(step, 'none'));
    assert.equal(status, 0, `${stage}: ${data?.message ?? ''}`);
    assert.equal(data.stage, stage);
    if (stage === '已交付') {
      assert.deepEqual(data.missing, []);
    } else {
      assert.ok(data.missing.some((item) => item.includes('需求澄清')), `${stage} 应报缺口`);
    }
  }
});

test('建设提示按澄清和图示的实际缺口给出下一步', t => {
  const repo = flowRepo('building');
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const base = specText({ status: 'approved', take: true });
  const results = [];
  for (const clarified of [false, true]) {
    for (const diagram of [false, true]) {
      const spec = diagram ? base : base.replace(/## 图示[^]*?(?=## 取卡)/, '');
      const block = clarifyBlock(clarified ? 'direct' : 'comment').join('\n');
      writeFile(repo, 'docs/specs/R-008.md', spec + block);
      const { status, data, stderr } = flowJson(repo);
      assert.equal(status, 0, stderr);
      assert.equal(data.stage, '建设');
      results.push([data.next.includes('澄清'), data.next.includes('图示'), data.next.includes('分批建设')]);
    }
  }
  // 列依次为提示澄清、提示图示、提示分批建设。行按两项都缺、仅缺澄清、仅缺图示、齐备排列。
  assert.deepEqual(results, [
    [true, true, false],
    [true, false, false],
    [false, true, false],
    [false, false, true],
  ]);
});

test('候选卡：需求阶段同时列出 2-1 需求澄清与 2-2 需求范围', () => {
  const { status, data } = flowJson(flowRepo('draft', 'direct'));
  assert.equal(status, 0);
  assert.equal(data.stage, '需求');
  assert.deepEqual(data.cards.map((card) => card.id), ['2-1', '2-2']);
});

test('只读：接入 ## 澄清 后从仓库外连跑文本/JSON，仓库与 cwd 快照不变', () => {
  const repo = flowRepo('review', 'standard');
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rbt-flow-clarify-cwd-'));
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
  const fromScratch = spawnSync(process.execPath, [FLOW, '--card', 'R-008', '--cwd', repo, '--json'], {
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

test('真仓库：R-007 已交付仍判已交付且 missing 为空', () => {
  const { status, stderr, data } = flowJson(ROOT, 'R-007');
  assert.equal(status, 0, stderr);
  assert.equal(data.stage, '已交付');
  assert.deepEqual(data.missing, []);
});
