#!/usr/bin/env node
import { repoRoot } from './lib/git.mjs';
import { knowledge } from './lib/knowledge.mjs';

const usage = `node tools/knowledge.mjs list [--query 关键词] [--json] [--cwd 路径]
node tools/knowledge.mjs show|recipe --card R-xxx [--json] [--cwd 路径]`;

function invalid() {
  throw Object.assign(new Error(usage), { code: 'USAGE_INVALID' });
}

function parse([command, ...args]) {
  if (!['list', 'show', 'recipe'].includes(command)) invalid();
  const options = { command };
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (!['--query', '--card', '--json', '--cwd'].includes(flag)) invalid();
    const key = flag.slice(2);
    if (Object.hasOwn(options, key)) invalid();
    if (key === 'json') options.json = true;
    else {
      const value = args[++i];
      if (!value?.trim() || value.startsWith('--')) invalid();
      options[key] = value;
    }
  }
  if (command === 'list' ? options.card : options.query || !/^R-\d{3}$/.test(options.card ?? '')) invalid();
  return options;
}

function timingLines({ phases, recordIds, ledger }) {
  const lines = ['## 计时', '', ledger + ' · ' + (recordIds.join('、') || '无记录')];
  const ms = value => value === null ? '未知' : value + ' ms';
  for (const p of phases) {
    lines.push('', '### ' + p.phase + (p.open ? '（未关闭）' : '（已关闭）'), '',
      '- 阶段总时长：' + ms(p.wallMs), '- 工具与门禁：' + ms(p.toolGateMs),
      '- 代理活跃：' + ms(p.agentActiveMs), '- 人等待：' + ms(p.humanWaitMs),
      '- 未知字段：' + (p.unknown.join('、') || '无') + (p.openSince ? ' · 开始于 ' + p.openSince : ''));
  }
  return lines;
}

function recipeLines(recipe) {
  if (!recipe) return ['## 复用配方', '', '无配方'];
  const lines = ['## ' + recipe.name + ' · ' + (recipe.verified ? '已验证' : '未验证，不推荐'),
    '', recipe.scope, '', '适用前提：' + recipe.prerequisite];
  for (const reason of recipe.reasons) lines.push('- ' + reason);
  if (recipe.verified) {
    recipe.steps.forEach(({ command, expect }, index) => {
      lines.push('', (index + 1) + '. `' + command + '`', '   预期：' + expect);
    });
  }
  lines.push('', '失败处理：' + recipe.onFailure,
    '', '验证证据：' + (recipe.evidence.docsCommit ?? '无可核验归档标签'));
  return lines;
}

function markdown(page, command) {
  if (command === 'list') {
    return ['# 历史知识 · ' + page.records.length + ' 条', '',
      ...page.records.map(r => '- ' + [r.card, r.title, r.version, r.status].join(' · '))].join('\n');
  }
  const lines = ['# ' + page.card + ' · ' + page.title, '', page.version + ' · 已归档 · 做法' + page.status];
  function link(label, id, source) {
    lines.push('', label + '：`node tools/knowledge.mjs show --card ' + id + '`',
      '', '> ' + source.quote.replaceAll('\n', '\n> '), '', source.card + '/' + source.file + ' · ' + source.sha256);
  }
  if (page.successor) link('后继', page.successor.to, page.successor.source);
  for (const edge of page.predecessors) link('前身', edge.from, edge.source);
  if (command === 'show') lines.push('', '## 现象', '', page.problem ?? '原文未标明', '', '## 目标', '', page.goal ?? '原文未标明');
  lines.push('', ...recipeLines(page.recipe), '', ...timingLines(page.timing), '', '## 来源', '',
    '- ' + page.archive.branch + ' @ ' + page.archive.tip, '- 首次归档：' + page.archive.docsCommit + ':' + page.archive.manifest);
  for (const entry of page.archive.files) lines.push('- ' + entry.path + ' ← ' + entry.sourceCommit + ':' + entry.sourcePath +
    '（' + entry.bytes + ' 字节，SHA-256 ' + entry.sha256 + '）');
  return lines.join('\n');
}

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--help') console.log(usage);
else {
  try {
    const options = parse(args);
    const root = repoRoot(options.cwd ?? process.cwd());
    if (!root) throw Object.assign(new Error('找不到 Git 工作树'), { code: 'NOT_A_REPO' });
    const result = knowledge(root, options);
    console.log(options.json ? JSON.stringify(result) : markdown(result, options.command));
  } catch (err) {
    const code = err.code ?? 'KNOWLEDGE_FAILED';
    if (args.includes('--json')) console.log(JSON.stringify({ ok: false, code, message: err.message }));
    else console.error(code + '：' + err.message);
    process.exitCode = ['USAGE_INVALID', 'NOT_A_REPO', 'GIT_MISSING', 'GIT_SPAWN_FAILED'].includes(code) ? 2 : 1;
  }
}
