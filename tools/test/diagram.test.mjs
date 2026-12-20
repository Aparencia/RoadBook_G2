// tools/test/diagram.test.mjs · 图导目录与只读入口：六类覆盖、筛选、阶段映射、错误边界与只读
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCli, scriptPath, sh } from './helpers.mjs';

const DIAGRAM = scriptPath('diagram.mjs');
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const IDS = ['requirements', 'architecture', 'detailed', 'oo', 'database', 'maintenance'];
const PHASE_NAMES = ['需求/分析', '总体/架构设计', '详细/程序设计', '面向对象设计', '数据库设计', '测试/维护辅助'];
const DIAGRAMS_BY_PHASE = {
  '需求/分析': ['用例图', '数据流图（DFD）', 'ER 图（实体-关系图）'],
  '总体/架构设计': ['系统架构图', '模块结构图', 'HIPO 图', '层次图', '部署图', '组件图'],
  '详细/程序设计': [
    '程序流程图',
    'N-S 图（盒图）',
    'PAD 图（问题分析图）',
    '控制流图',
    '调用图',
    '状态图',
    '活动图',
    '时序图',
    '判定表',
    '判定树',
  ],
  '面向对象设计': ['UML 类图', '对象图', '用例图', '时序图', '协作图/通信图', '状态图', '活动图', '组件图', '部署图'],
  '数据库设计': ['ER 图（实体-关系图）', '数据库表结构图'],
  '测试/维护辅助': ['控制流图', '调用图', '程序依赖图'],
};
const STAGE_PHASES = {
  需求: ['需求/分析'],
  取卡: PHASE_NAMES,
  建设: ['总体/架构设计', '详细/程序设计', '面向对象设计', '数据库设计', '测试/维护辅助'],
  审查: ['测试/维护辅助'],
  已交付: ['测试/维护辅助'],
};

function diagramJson(args = []) {
  const result = runCli(DIAGRAM, [...args, '--json']);
  const text = result.stdout.trim();
  return { ...result, data: text ? JSON.parse(text) : null };
}

test('目录：--json 恰为六类，字段非空，覆盖全部图名与条数', () => {
  const { status, stdout, stderr, data } = diagramJson();
  assert.equal(status, 0, stderr);
  assert.equal(stdout.trim().split(/\r?\n/).length, 1);
  assert.equal(data.ok, true);
  assert.deepEqual(data.phases.map((phase) => phase.id), IDS);
  assert.deepEqual(data.phases.map((phase) => phase.name), PHASE_NAMES);
  for (const phase of data.phases) {
    assert.ok(phase.intent.trim(), `${phase.name} 缺 intent`);
    assert.deepEqual(phase.diagrams.map((item) => item.name), DIAGRAMS_BY_PHASE[phase.name]);
    for (const item of phase.diagrams) {
      assert.ok(item.question.trim(), `${phase.name}/${item.name} 缺 question`);
      assert.ok(item.when.trim(), `${phase.name}/${item.name} 缺 when`);
    }
  }
});

test('目录：同名图在不同阶段按各自问题分别收录', () => {
  const { data } = diagramJson();
  const questions = (phaseName, diagramName) =>
    data.phases.find((phase) => phase.name === phaseName).diagrams.find((item) => item.name === diagramName).question;
  for (const [name, a, b] of [
    ['用例图', '需求/分析', '面向对象设计'],
    ['ER 图（实体-关系图）', '需求/分析', '数据库设计'],
    ['时序图', '详细/程序设计', '面向对象设计'],
    ['控制流图', '详细/程序设计', '测试/维护辅助'],
  ]) {
    assert.notEqual(questions(a, name), questions(b, name), `${name} 在 ${a} / ${b} 被写成同一问题`);
  }
});

test('人工输出：默认逐类可读；--phase 按名称或 id 只给一类', () => {
  const all = runCli(DIAGRAM, []);
  assert.equal(all.status, 0, all.stderr);
  for (const name of PHASE_NAMES) assert.ok(all.stdout.includes(name), `缺类别 ${name}`);
  assert.equal((all.stdout.match(/何时用：/g) ?? []).length, 33);
  assert.match(all.stdout, /只给建议/);

  const one = runCli(DIAGRAM, ['--phase', '详细/程序设计']);
  assert.equal(one.status, 0, one.stderr);
  assert.ok(one.stdout.includes('详细/程序设计'));
  assert.ok(one.stdout.includes('PAD 图（问题分析图）'));
  for (const other of PHASE_NAMES.filter((name) => name !== '详细/程序设计')) {
    assert.ok(!one.stdout.includes(other), `--phase 泄漏了 ${other}`);
  }

  const byId = diagramJson(['--phase', 'database']);
  assert.equal(byId.status, 0, byId.stderr);
  assert.deepEqual(byId.data.phases.map((phase) => phase.name), ['数据库设计']);
  assert.deepEqual(byId.data.phases[0].diagrams.map((item) => item.name), DIAGRAMS_BY_PHASE['数据库设计']);
});

test('--stage：五个 RoadBook 阶段的映射精确且复用同一目录', () => {
  const all = diagramJson();
  for (const [stage, names] of Object.entries(STAGE_PHASES)) {
    const result = diagramJson(['--stage', stage]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.data.ok, true);
    assert.equal(result.data.stage, stage);
    assert.deepEqual(result.data.phases.map((phase) => phase.name), names);
    assert.deepEqual(
      result.data.phases,
      all.data.phases.filter((phase) => names.includes(phase.name)),
      `${stage} 的图目录不是总目录的同一份子集`,
    );
    const text = runCli(DIAGRAM, ['--stage', stage]);
    assert.equal(text.status, 0, text.stderr);
    assert.ok(text.stdout.includes(`阶段：${stage}`));
    for (const name of names) assert.ok(text.stdout.includes(name), `${stage} 人工输出缺 ${name}`);
  }
});

test('用法与错误：--help 退出 0；未知/缺值/冲突/未知参数退出 2 并写 stderr', () => {
  const help = runCli(DIAGRAM, ['--help']);
  assert.equal(help.status, 0);
  for (const flag of ['--phase', '--stage', '--json']) assert.ok(help.stdout.includes(flag));

  const cases = [
    [['--phase', '不存在'], /需求\/分析|未知/],
    [['--stage', '设计'], /需求|未知/],
    [['--phase'], /--phase/],
    [['--stage'], /--stage/],
    [['--phase', '需求/分析', '--stage', '建设'], /不能同时|只能/],
    [['--wat'], /未知参数/],
  ];
  for (const [args, pattern] of cases) {
    const result = runCli(DIAGRAM, args);
    assert.equal(result.status, 2, `${args.join(' ')} 应退出 2`);
    assert.match(result.stderr, pattern);
  }
});

test('只读：从仓库外连跑默认/JSON/--phase/--stage，仓库与 cwd 文件快照不变', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rbt-diagram-cwd-'));
  const snapshot = () => ({
    status: sh(ROOT, ['status', '--porcelain=v1', '--untracked-files=all']),
    head: sh(ROOT, ['rev-parse', 'HEAD']).trim(),
    index: sh(ROOT, ['ls-files', '--stage']),
    files: fs
      .readdirSync(ROOT, { recursive: true })
      .map((entry) => String(entry).replace(/\\/g, '/'))
      .filter((entry) => !entry.startsWith('.git'))
      .sort(),
    scratch: fs.readdirSync(scratch).sort(),
  });
  const before = snapshot();
  for (const args of [[], ['--json'], ['--phase', '需求/分析'], ['--stage', '建设', '--json']]) {
    const result = spawnSync(process.execPath, [DIAGRAM, ...args], { cwd: scratch, encoding: 'utf8' });
    assert.equal(result.status, 0, `${args.join(' ')}：${result.stderr}`);
  }
  assert.deepEqual(snapshot(), before);
  fs.rmSync(scratch, { recursive: true, force: true });
});
