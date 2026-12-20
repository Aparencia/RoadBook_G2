// tools/test/requirements.test.mjs · R-008 需求澄清卡与四份初始问卷包的结构/覆盖契约
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCards } from '../lib/flow.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const CARD = 'cards/2-1-需求澄清.md';
const PACK_DIR = 'design/requirements';
const PACKS = ['universal.md', 'ui-visual.md', 'plugin-integration.md', 'cli-workflow.md'];

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function tablesOf(text) {
  const blocks = [];
  let cur = [];
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*\|/.test(line)) cur.push(line.trim());
    else if (cur.length > 0) {
      blocks.push(cur);
      cur = [];
    }
  }
  if (cur.length > 0) blocks.push(cur);
  return blocks
    .filter((block) => block.length >= 2)
    .map((block) => ({
      header: block[0].slice(1, -1).split('|').map((cell) => cell.trim()),
      rows: block.slice(2).map((line) => line.slice(1, -1).split('|').map((cell) => cell.trim())),
    }));
}

const PLACEHOLDERS = new Set(['', '—', '–', '-', '--', '/', 'n/a', 'todo', 'tbd', '无', '待定']);

function substantive(cell) {
  const value = cell.replace(/[*_`]+/g, '').trim();
  return !PLACEHOLDERS.has(value.toLowerCase()) && /[\p{L}\p{N}]/u.test(value);
}

test('澄清卡：2-1 被 loadCards 识别，五字段齐，阶段为需求', () => {
  const cards = loadCards(ROOT);
  const card = cards.find((entry) => entry.id === '2-1');
  assert.ok(card, '缺卡 2-1');
  assert.equal(card.path, CARD);
  assert.equal(card.stage, '需求');
  assert.equal(card.fields['阶段'], '需求');
  for (const field of ['触发', '产物', '出口', '出处']) {
    assert.ok(card.fields[field]?.trim(), `2-1 缺字段 ${field}`);
  }
});

test('澄清卡：三档按需、规则/LLM/人边界、四类探索手段与硬条件均有明文', () => {
  const text = read(CARD);
  for (const needle of [
    '直通',
    '标准',
    '探索',
    '规则问卷',
    'LLM',
    '合法借鉴',
    '竞品调研',
    '可视化确认',
    '头脑风暴',
    '原型',
    '推荐默认',
    '硬条件',
    '用户明确批准',
    '存在不代表每次都用',
  ]) {
    assert.ok(text.includes(needle), `2-1 缺少关键约定：${needle}`);
  }
});

test('问卷包：README 与四包存在，每包是候选清单而非强制卷，问题带默认与跳过条件', () => {
  const readme = read(`${PACK_DIR}/README.md`);
  for (const needle of ['通用', '界面/可视化', '插件/集成', 'CLI/流程', '直通', '标准', '探索', '按需', '不要求', '候选']) {
    assert.ok(readme.includes(needle), `requirements/README 缺少：${needle}`);
  }
  for (const file of PACKS) {
    const text = read(`${PACK_DIR}/${file}`);
    assert.match(text, /^# 问卷包 /, `${file} 缺标题`);
    for (const column of ['通俗问法', '推荐默认', '何时跳过']) {
      assert.ok(text.includes(column), `${file} 缺列/约定：${column}`);
    }
    assert.ok(text.includes('候选'), `${file} 未说明是候选清单`);

    const questionTables = tablesOf(text).filter((table) => table.header.some((cell) => cell.includes('推荐默认')));
    assert.ok(questionTables.length > 0, `${file} 缺问题表`);
    let total = 0;
    for (const table of questionTables) {
      const column = (label) => table.header.findIndex((cell) => cell.includes(label));
      const idx = ['通俗问法', '为什么问', '推荐默认', '何时跳过'].map(column);
      for (const at of idx) assert.ok(at >= 0, `${file} 问题表缺列：${table.header.join(' / ')}`);
      for (const [rowIndex, row] of table.rows.entries()) {
        total += 1;
        assert.equal(row.length, table.header.length, `${file} 第 ${rowIndex + 1} 行列数不符`);
        for (const at of idx) {
          assert.ok(substantive(row[at]), `${file} 第 ${rowIndex + 1} 行 ${table.header[at]} 为空/占位`);
        }
      }
    }
    assert.ok(total >= 8, `${file} 候选问题过少（${total}）`);
  }
});

test('问卷包覆盖：通用验收边界、界面文件树矩阵、插件持久开关隔离、CLI 退出/证据/回退', () => {
  const expected = {
    'universal.md': ['可执行验收', '非目标', '采用假设', '拍板人'],
    'ui-visual.md': [
      '文件树默认交互矩阵',
      '展开',
      '折叠',
      '选中',
      '打开',
      '重命名',
      '删除',
      '默认要',
      '可选',
      '首版不做',
      '无权限',
    ],
    'plugin-integration.md': ['持久', '独立开关', '停用', '卸载', '失败隔离', '回滚', '宿主'],
    'cli-workflow.md': ['退出码', '证据', '回退', '只读', '人工裁决'],
  };
  for (const [file, needles] of Object.entries(expected)) {
    const text = read(`${PACK_DIR}/${file}`);
    for (const needle of needles) {
      assert.ok(text.includes(needle), `${file} 覆盖缺：${needle}`);
    }
  }
});

test('界面包：文件树默认交互矩阵逐行有默认建议，且用到 默认要/可选/首版不做', () => {
  const text = read(`${PACK_DIR}/ui-visual.md`);
  const matrix = tablesOf(text).find((table) => table.header.some((cell) => cell.includes('首版建议')));
  assert.ok(matrix, '缺文件树默认交互矩阵');
  assert.ok(matrix.rows.length >= 10, `文件树矩阵行数不足（${matrix.rows.length}）`);
  const suggestionAt = matrix.header.findIndex((cell) => cell.includes('首版建议'));
  for (const [rowIndex, row] of matrix.rows.entries()) {
    assert.equal(row.length, matrix.header.length, `文件树矩阵第 ${rowIndex + 1} 行列数不符`);
    for (const cell of row) assert.ok(substantive(cell), `文件树矩阵第 ${rowIndex + 1} 行有空/占位单元格`);
    assert.match(row[suggestionAt], /默认要|可选|首版不做/, `文件树矩阵第 ${rowIndex + 1} 行缺首版建议档位`);
  }
});

test('链接：本次新增/修改的需求文档相对链接全部可解析', () => {
  const files = [
    'README.md',
    'cards/2-1-需求澄清.md',
    'cards/2-2-需求范围.md',
    `${PACK_DIR}/README.md`,
    ...PACKS.map((file) => `${PACK_DIR}/${file}`),
  ];
  // 过程单在发布清点会被删除：存在时顺带查它的链接，发布后只查永久文档，不能让门禁依赖过程文件。
  if (fs.existsSync(path.join(ROOT, 'docs/specs/R-008.md'))) files.push('docs/specs/R-008.md');
  let checked = 0;
  for (const rel of files) {
    const abs = path.join(ROOT, rel);
    const text = read(rel);
    for (const match of text.matchAll(/\]\(([^)]+)\)/g)) {
      let target = match[1].trim();
      if (target.startsWith('<') && target.includes('>')) target = target.slice(1, target.indexOf('>'));
      else target = target.split(/\s+/)[0];
      if (/^(?:[a-z]+:|#)/i.test(target)) continue;
      target = target.split('#')[0];
      if (!target) continue;
      const resolved = path.resolve(path.dirname(abs), decodeURIComponent(target));
      assert.ok(fs.existsSync(resolved), `${rel} 坏链：${target}`);
      checked += 1;
    }
  }
  assert.ok(checked >= 25, `检查到的相对链接过少（${checked}）`);
});
