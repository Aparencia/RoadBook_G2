#!/usr/bin/env node
// tools/docs.mjs · 文档体检只读面（docs doctor）
// 设计见 design/docs.md §10。五行输出，红不红都跑；不写盘、不改索引。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { git, gitZ, repoRoot } from './lib/git.mjs';

const SLOTS = ['rule', 'state', 'fact', 'judgment', 'lesson', 'process', 'history'];

const exact = (name) => (p) => p === name;
const prefix = (pre) => (p) => p.startsWith(pre);
const token = (frag) => (p) => new RegExp(`(?:^|[^A-Za-z])${frag}(?=[^A-Za-z]|$)`).test(path.posix.basename(p));
const ext = (e) => (p) => p.toLowerCase().endsWith(e);
const baseRegex = (re) => (p) => re.test(path.posix.basename(p));
const wordRegex = (words) => (p) => new RegExp(`(?:^|[^A-Za-z])(?:${words})(?=[^A-Za-z]|$)`, 'i').test(path.posix.basename(p));

// 先按生命周期路径判槽位，名称关键词只用于剩余文件；否则 docs/specs/SCHEMA.md 会被名称抢走。
const STRUCT_RULES = {
  rule: [exact('AGENTS.md'), exact('CLAUDE.md'), exact('PROCESS.md'), prefix('.cursor/rules/')],
  state: [exact('STATE.md'), exact('PROGRESS.md'), exact('TODO.md'), exact('NOTES.md'), exact('IDEAS.md')],
  fact: [prefix('docs/registry/')],
  judgment: [prefix('docs/decisions/'), prefix('docs/adr/'), prefix('docs/rfc/')],
  lesson: [prefix('docs/lessons/'), prefix('docs/postmortems/')],
  process: [prefix('docs/specs/'), prefix('docs/reviews/'), prefix('docs/plans/')],
  history: [exact('CHANGELOG.md'), prefix('docs/versions/'), prefix('docs/archive/')],
};

const NAME_RULES = {
  fact: [
    token('DICT'),
    token('SCHEMA'),
    baseRegex(/^openapi\.ya?ml$/i),
    baseRegex(/\.schema\.json$/i),
    ext('.sql'),
  ],
  lesson: [wordRegex('postmortem|incident')],
};

const PROCESS_PREFIXES = ['docs/specs/', 'docs/reviews/', 'docs/plans/'];
const LEDGER_PATH = 'docs/registry/docs.ledger.jsonl';
const ALLOWED_LEDGER_STATES = new Set(['planned', 'deprecated', 'retired']);

const USAGE = `用法：
  node tools/docs.mjs doctor [--cwd <dir>] [--json] [--off process,lesson,judgment]
  node tools/doc-query.mjs --help   文档包、查询、版本与影响

只读输出五行：slots / triggers / ledger / process / ideas。
退出码：0 报告完成；2 环境或用法错误。`;

class UsageError extends Error {}

function parseArgs(argv) {
  const out = { command: null, cwd: null, json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') out.json = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--off') {
      out.off = [...new Set((argv[++i] ?? '').split(','))];
      if (out.off.some(s => !['judgment', 'lesson', 'process'].includes(s))) throw new UsageError('--off 仅接受可选槽位');
    } else if (arg === '--cwd') {
      const value = argv[++i];
      if (value === undefined) throw new UsageError('--cwd 缺值');
      out.cwd = value;
    } else if (!arg.startsWith('-') && out.command === null) out.command = arg;
    else throw new UsageError(`未知参数：${arg}`);
  }
  return out;
}

function nameMatch(p) {
  for (const slot of Object.keys(NAME_RULES)) {
    if (NAME_RULES[slot].some((match) => match(p))) return slot;
  }
  return null;
}

function isDoc(p) {
  const base = path.posix.basename(p);
  return (
    /\.md$/i.test(p) ||
    base === 'package.json' ||
    p.startsWith('docs/registry/') ||
    nameMatch(p) !== null
  );
}

function slotOf(p) {
  for (const slot of SLOTS) {
    if (STRUCT_RULES[slot].some((match) => match(p))) return slot;
  }
  return nameMatch(p);
}

const advice = {
  rule: '核对项目约束或 AGENTS.md',
  state: '确认当前任务与交接入口',
  fact: '从接口、表或配置派生清单',
  history: '确认版本记录与回退位置',
};

function titleSlot(root, file) {
  if (!/\.md$/i.test(file)) return null;
  const absolute = path.join(root, file);
  if (!fs.lstatSync(absolute, { throwIfNoEntry: false })?.isFile() ||
      !fs.realpathSync(absolute).startsWith(fs.realpathSync(root) + path.sep)) return null;
  let fence;
  for (const line of fs.readFileSync(absolute, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (fence) {
      if (fence.test(line)) fence = null;
      continue;
    }
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) fence = new RegExp('^ {0,3}' + marker[0] + '{' + marker.length + ',}\\s*$');
    const title = /^ {0,3}#\s+(.+)$/.exec(line)?.[1];
    if (!title) continue;
    const words = ['项目规则|约束', '项目状态|进度', '数据字典|接口清单', '决策记录|决策', '事故复盘|教训', '需求单|审查单|计划', '版本记录|变更日志'];
    return SLOTS.find((s, i) => new RegExp('^(?:' + words[i] + '|' + s + ')(?:$|[ ：:·-])', 'i').test(title));
  }
}

function scanSlots(root, tracked, disabled = []) {
  const docs = tracked.filter(isDoc);
  const bySlot = Object.fromEntries(SLOTS.map((slot) => [slot, []]));
  const unmatched = [];
  for (const file of docs) {
    const slot = slotOf(file) || titleSlot(root, file);
    if (slot) bySlot[slot].push(file);
    else unmatched.push(file);
  }
  const enabled = SLOTS.filter(s => !disabled.includes(s));
  const missing = enabled.filter(s => !bySlot[s].length);
  const suggestions = missing.filter(s => advice[s]).map(s => ({ slot: s, advice: advice[s] }));
  return { total: enabled.length, covered: enabled.length - missing.length, missing, disabled, suggestions, bySlot, unmatched };
}

function normalizeRel(p) {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

function ledgerStats(root, trackedSet) {
  const abs = path.join(root, LEDGER_PATH);
  if (!fs.existsSync(abs)) return { exceptions: 0, dangling: 0 };
  let exceptions = 0;
  let dangling = 0;
  for (const line of fs.readFileSync(abs, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    exceptions += 1;
    let row = null;
    try {
      row = JSON.parse(line);
    } catch {
      dangling += 1;
      continue;
    }
    if (!row || typeof row.path !== 'string') {
      dangling += 1;
      continue;
    }
    // 台账只记异常：planned / deprecated / retired；active 或缺状态都算坏行。
    if (!ALLOWED_LEDGER_STATES.has(row.state)) {
      dangling += 1;
      continue;
    }
    if (row.state === 'retired') continue;
    if (!trackedSet.has(normalizeRel(row.path))) dangling += 1;
  }
  return { exceptions, dangling };
}

function processStats(root, tracked) {
  const files = tracked.filter((p) => PROCESS_PREFIXES.some((pre) => p.startsWith(pre)));
  let oldestDays = null;
  for (const file of files) {
    const r = git(['log', '--diff-filter=A', '--format=%ct', '--', file], { cwd: root });
    const stamps = r.out
      .split(/\r?\n/)
      .map((line) => Number(line.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (stamps.length === 0) continue;
    const days = Math.max(0, Math.floor((Date.now() / 1000 - Math.min(...stamps)) / 86400));
    if (oldestDays === null || days > oldestDays) oldestDays = days;
  }
  return { unintegrated: files.length, oldestDays };
}

// 保留原始行号与转义字符。围栏只能由同字符、至少等长的独立行结束。
function ideaRows(text) {
  let fence;
  const rows = text.split(/\r?\n/).map(row => {
    if (fence) {
      if (fence.test(row)) fence = null;
      return null;
    }
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(row)?.[1];
    if (marker) {
      fence = new RegExp('^ {0,3}' + marker[0] + '{' + marker.length + ',}\\s*$');
      return null;
    }
    if (/^(?: {4}| *\t)/.test(row)) return null;
    // null 表示表格中断。含未转义竖线的短行保留到下一步，避免截断后续记录。
    if (!/(?<!\\)\|/.test(row)) return null;
    return row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(s => s.trim());
  });
  const divider = cells => cells?.length >= 3 && cells.every(cell => /^:?-+:?$/.test(cell));
  // 无表头的行片段仍可单独使用。有表头时只读分隔线后的连续表格。
  const hasHeader = rows.some((cells, i) => divider(cells) && rows[i - 1]?.length >= 3);
  let inTable = false;
  return rows.map((cells, i) => {
    if (cells && cells.length < 3) return null;
    if (!cells || divider(cells)) {
      inTable = !!cells && rows[i - 1]?.length >= 3;
      return null;
    }
    return inTable || !hasHeader ? cells : null;
  });
}

export function ideaStats(text, now = Date.now()) {
  const day = 86_400_000;
  const today = Math.floor(now / day);
  const stale = [];
  let oldestDays = null;
  for (const [i, cells] of ideaRows(text).entries()) {
    if (!cells) continue;
    const [date, summary, status] = cells;
    if (!summary || status !== 'idea' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const stamp = Date.parse(date);
    // Date.parse 会把 2 月 30 日滚到 3 月。
    if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== date) continue;
    const ageDays = today - stamp / day;
    if (ageDays < 30) continue;
    stale.push({ line: i + 1, date, ageDays, summary, status });
    oldestDays = Math.max(oldestDays ?? 0, ageDays);
  }
  return { stale, oldestDays };
}

function doctor(root, off) {
  const ideas = path.join(root, 'IDEAS.md');
  const scan = gitZ(['ls-files', '-z'], { cwd: root });
  if (scan.code) throw new Error(scan.err);
  const tracked = scan.parts;
  const slots = scanSlots(root, tracked, off);
  return {
    slots,
    triggers: { status: 'n/a' },
    ledger: ledgerStats(root, new Set(tracked)),
    process: processStats(root, tracked),
    ideas: ideaStats(fs.existsSync(ideas) ? fs.readFileSync(ideas, 'utf8') : ''),
  };
}

function human(stats) {
  const missing = stats.slots.suggestions.map(s => ' ' + s.slot + ' 缺失，' + s.advice).join('') +
    (stats.slots.disabled.length ? ' off=' + stats.slots.disabled.join(',') : '');
  const oldest = stats.process.oldestDays === null ? '-' : `${stats.process.oldestDays}d`;
  const triggers = stats.triggers.status === 'n/a' ? 'n/a（无计数）' : String(stats.triggers.status);
  return [
    `slots:    ${stats.slots.covered}/${stats.slots.total} covered${missing}, unmatched ${stats.slots.unmatched.length}`,
    `triggers: ${triggers}`,
    `ledger:   ${stats.ledger.exceptions} exceptions, ${stats.ledger.dangling} dangling`,
    `process:  ${stats.process.unintegrated} unintegrated, oldest ${oldest}`,
    `ideas: ${stats.ideas.stale.length} stale, oldest ${stats.ideas.oldestDays === null ? '-' : stats.ideas.oldestDays + 'd'}`,
  ].join('\n');
}

function finish(json, payload, text, code) {
  if (json) process.stdout.write(JSON.stringify(payload) + '\n');
  else process.stdout.write(`${text}\n`);
  process.exitCode = code;
}

export function main(argv) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    process.stderr.write(`${err.message}\n\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }
  if (opts.help) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  if (opts.command !== 'doctor') {
    process.stderr.write(`未知子命令：${opts.command ?? '(空)'}\n\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }

  const cwd = opts.cwd ? path.resolve(opts.cwd) : process.cwd();
  if (!fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) {
    finish(opts.json, {ok:false,code:'BAD_CWD',message:cwd}, '目录不可用：'+cwd, 2);
    return;
  }
  let root;
  try { root = repoRoot(cwd); } catch (error) {
    finish(opts.json, { ok: false, code: error.code ?? 'READ_FAILED', message: error.message }, error.message, 2);
    return;
  }
  if (!root) {
    finish(opts.json, { ok: false, code: 'NOT_A_REPO', message: `${cwd} 不在 git 工作树里` }, `[红] NOT_A_REPO：${cwd} 不在 git 工作树里`, 2);
    return;
  }

  let stats;
  try { stats = doctor(root, opts.off); } catch (error) {
    finish(opts.json, { ok: false, code: 'READ_FAILED', message: error.message }, error.message, 2);
    return;
  }
  const payload = { ok: true, command: 'doctor', cwd: root, ...stats };
  finish(opts.json, payload, human(stats), 0);
}

const invokedDirectly = process.argv[1] ? path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) : false;
if (invokedDirectly) main(process.argv.slice(2));
