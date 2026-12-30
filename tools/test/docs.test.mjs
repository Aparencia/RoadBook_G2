// tools/test/docs.test.mjs · docs doctor 的夹具与只读断言
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { makeRepo, runCli, scriptPath, sh, writeFile } from './helpers.mjs';

const DOCS = scriptPath('docs.mjs');

function commitFiles(repo, files, message = 'fixture', date = null) {
  const paths = Object.keys(files);
  for (const [rel, content] of Object.entries(files)) writeFile(repo, rel, content);
  sh(repo, ['add', '--', ...paths]);
  const env = { ...process.env };
  if (date) {
    env.GIT_AUTHOR_DATE = date;
    env.GIT_COMMITTER_DATE = date;
  }
  const r = spawnSync('git', ['commit', '-q', '-m', message], { cwd: repo, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

test('doctor：七槽位齐，五行输出与 JSON 一致', () => {
  const repo = makeRepo();
  commitFiles(repo, {
    'AGENTS.md': '# rules\n',
    'STATE.md': '# state\n',
    'docs/registry/schema.json': '{}\n',
    'docs/decisions/d.md': '# d\n',
    'docs/lessons/l.md': '# l\n',
    'docs/specs/R-001.md': '# spec\n',
    'CHANGELOG.md': '# change\n',
  });

  const human = runCli(DOCS, ['doctor', '--cwd', repo]);
  assert.equal(human.status, 0, human.stderr);
  const lines = human.stdout.trim().split(/\r?\n/);
  assert.equal(lines.length, 5);
  assert.equal(lines[4], 'ideas: 0 stale, oldest -');
  assert.match(lines[0], /^slots:\s+7\/7 covered/);
  assert.equal(lines[1], 'triggers: n/a（无计数）');
  assert.match(lines[2], /^ledger:\s+0 exceptions, 0 dangling/);
  assert.match(lines[3], /^process:\s+1 unintegrated/);

  const json = runCli(DOCS, ['doctor', '--cwd', repo, '--json']);
  assert.equal(json.status, 0, json.stderr);
  const payload = JSON.parse(json.stdout);
  assert.deepEqual(payload.ideas, { stale: [], oldestDays: null });
  assert.equal(payload.slots.covered, 7);
  assert.deepEqual(payload.slots.missing, []);
  assert.deepEqual(payload.slots.unmatched, []);
  assert.deepEqual(payload.ledger, { exceptions: 0, dangling: 0 });
  assert.equal(payload.process.unintegrated, 1);
  assert.equal(typeof payload.process.oldestDays, 'number');
});

test('doctor：缺槽位与 unmatched 计入', () => {
  const repo = makeRepo();
  commitFiles(repo, {
    'AGENTS.md': '# rules\n',
    'STATE.md': '# state\n',
    'CHANGELOG.md': '# change\n',
    'README.md': '# readme\n',
  });
  const r = runCli(DOCS, ['doctor', '--cwd', repo, '--json']);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.slots.covered, 3);
  assert.deepEqual(payload.slots.missing, ['fact', 'judgment', 'lesson', 'process']);
  assert.deepEqual(payload.slots.unmatched, ['README.md']);
});

test('doctor：路径前缀优先于名称关键词，fact 配置进入扫描', () => {
  const repo = makeRepo();
  commitFiles(repo, {
    'AGENTS.md': '# rules\n',
    'STATE.md': '# state\n',
    'CHANGELOG.md': '# change\n',
    'docs/specs/SCHEMA.md': '# spec schema\n',
    'predict.md': '# predict\n',
    'openapi.yaml': 'openapi: 3\n',
    'schema.sql': 'create table t(id int);\n',
    'data.schema.json': '{}\n',
    'incident.md': '# incident\n',
    'coincident.md': '# coincident\n',
  });
  const r = runCli(DOCS, ['doctor', '--cwd', repo, '--json']);
  const payload = JSON.parse(r.stdout);
  assert.ok(payload.slots.bySlot.process.includes('docs/specs/SCHEMA.md'), JSON.stringify(payload.slots.bySlot.process));
  assert.ok(payload.slots.bySlot.fact.includes('openapi.yaml'));
  assert.ok(payload.slots.bySlot.fact.includes('schema.sql'));
  assert.ok(payload.slots.bySlot.fact.includes('data.schema.json'));
  assert.ok(payload.slots.bySlot.lesson.includes('incident.md'));
  assert.deepEqual([...payload.slots.unmatched].sort(), ['coincident.md', 'predict.md']);
});

test('doctor：process 积压按首次提交日期算最旧，编辑不会变新', () => {
  const repo = makeRepo();
  const old = new Date(Date.now() - 45 * 86_400_000).toISOString();
  commitFiles(
    repo,
    {
      'AGENTS.md': '# rules\n',
      'STATE.md': '# state\n',
      'CHANGELOG.md': '# change\n',
      'docs/specs/old.md': '# old\n',
    },
    'old spec',
    old,
  );
  writeFile(repo, 'docs/specs/old.md', '# old edited\n');
  sh(repo, ['add', '--', 'docs/specs/old.md']);
  sh(repo, ['commit', '-q', '-m', 'edit old spec']);
  const r = runCli(DOCS, ['doctor', '--cwd', repo, '--json']);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.process.unintegrated, 1);
  assert.ok(payload.process.oldestDays >= 45, JSON.stringify(payload.process));
});

test('doctor：台账只认 planned/deprecated/retired，路径归一化后判悬挂', () => {
  const repo = makeRepo();
  commitFiles(repo, {
    'AGENTS.md': '# rules\n',
    'STATE.md': '# state\n',
    'CHANGELOG.md': '# change\n',
    'docs/registry/docs.ledger.jsonl':
      '{"path":"AGENTS.md","state":"planned"}\n' +
      '{"path":"./STATE.md","state":"planned"}\n' +
      '{"path":"STATE.md","state":"deprecated","replacedBy":"STATE.md"}\n' +
      '{"path":"docs/missing.md","state":"planned"}\n' +
      '{"path":"gone.md","state":"retired"}\n' +
      '{"path":"AGENTS.md","state":"active"}\n' +
      'not-json\n',
  });
  const r = runCli(DOCS, ['doctor', '--cwd', repo, '--json']);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.ledger.exceptions, 7);
  assert.equal(payload.ledger.dangling, 3);
});

test('doctor：只读，跑完工作树不变', () => {
  const repo = makeRepo();
  commitFiles(repo, { 'AGENTS.md': '# rules\n', 'STATE.md': '# state\n', 'CHANGELOG.md': '# change\n' });
  const before = sh(repo, ['status', '--porcelain']);
  const r = runCli(DOCS, ['doctor', '--cwd', repo]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(sh(repo, ['status', '--porcelain']), before);
});

test('R-018 doctor 只提示 UTC 满 30 天的 idea，忽略坏行', async t => {
  const repo = makeRepo();
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const rows = [
    '| 日期 | 想法 | 状态 | 去向 |',
    '| --- | --- | --- | --- |',
    '| 2026-03-02 | 29 | idea | |',
    '| 2026-03-01 | 刚到期 | idea | |',
    '| 2026-02-30 | 坏日期 | idea | |',
    '| 2026-02-28 | 更早 | idea | |',
    ...['active', 'done', 'killed'].map(s => '| 2026-01-01 | 旧 | ' + s + ' | |'),
    '| broken |',
  ].join('\n');
  const { ideaStats } = await import('../docs.mjs');
  assert.deepEqual(ideaStats(rows, Date.parse('2026-03-31T23:59:59Z')), {
    oldestDays: 31, stale: [
      { line: 4, date: '2026-03-01', ageDays: 30, summary: '刚到期', status: 'idea' },
      { line: 6, date: '2026-02-28', ageDays: 31, summary: '更早', status: 'idea' },
    ],
  });
  const text = '| 2000-01-01 | 提示 | idea | |\n';
  writeFile(repo, 'IDEAS.md', text);
  const args = ['doctor', '--cwd', repo];
  const human = runCli(DOCS, args);
  const json = runCli(DOCS, [...args, '--json']);
  assert.equal(human.status, 0);
  assert.equal(json.status, 0);
  const { ideas } = JSON.parse(json.stdout);
  assert.equal(ideas.stale.length, 1);
  assert.ok(ideas.oldestDays >= 30);
  assert.equal(human.stdout.trim().split('\n').at(-1), 'ideas: 1 stale, oldest ' + ideas.oldestDays + 'd');
  assert.equal(fs.readFileSync(path.join(repo, 'IDEAS.md'), 'utf8'), text);
});

test('R018fix S3 识别有无外框的表格，跳过代码与表外示例', async () => {
  const { ideaStats } = await import('../docs.mjs');
  const sample = '| 2000-01-01 | 示例 | idea | |';
  const rows = [
    '~~~md', sample, '~~~', '````markdown', '```', sample, '````',
    '    ' + sample, '普通文字 ' + sample, '示例：', sample, '',
    '日期 | 想法 | 状态 | 去向', '--- | --- | --- | ---',
    '2026-03-01 | a\\|b | idea | 待定', '',
    '| 日期 | 想法 | 状态 | 去向 |', '| --- | --- | --- | --- |',
    '| 2026-02-28 | 合法 | idea | |', '', '正文', sample,
  ].join('\n');
  const stats = ideaStats(rows, Date.parse('2026-03-31T00:00:00Z'));
  assert.deepEqual(stats.stale.map(x => [x.line, x.summary]), [[15, 'a\\|b'], [19, '合法']]);
  assert.equal(stats.oldestDays, 31);
  assert.equal(ideaStats('2026-03-01 | 兼容 | idea', Date.parse('2026-03-31')).stale.length, 1);
});

test('R018R2 S1 表内缺列跳过本行，保留后续原始行号和表尾边界', async () => {
  const { ideaStats } = await import('../docs.mjs');
  const header = ['日期 | 想法 | 状态', '--- | --- | ---'];
  const valid = '2026-03-01 | 到期 | idea';
  const rows = [
    ...header, valid, '|bad|row|', valid, '|尾|', '', valid,
    ...header, '|缺列|', valid, '正文', valid,
    ...header, 'bad | row', valid, '~~~', valid, '~~~', valid,
    ...header, valid, '    ' + valid, valid, '~~~', valid,
  ];
  const result = ideaStats(rows.join('\n'), Date.parse('2026-03-31'));
  assert.deepEqual(result.stale.map(item => item.line), [3, 5, 12, 18, 25]);
  assert.equal(result.oldestDays, 30);
});
