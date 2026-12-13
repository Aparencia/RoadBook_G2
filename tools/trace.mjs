#!/usr/bin/env node
// tools/trace.mjs · 圈迹：每圈七段证据、门禁读数、历史圈（只读）
// 用法：node tools/trace.mjs [--cycle R-xxx] [--all] [--json] [--cwd <dir>]
import path from 'node:path';
import { assertGit, repoRoot, resolveCommit } from './lib/git.mjs';
import { buildAll, buildTrace } from './lib/trace.mjs';

const USAGE = `用法：
  node tools/trace.mjs [--cycle R-xxx] [--all] [--json] [--cwd <dir>]

  --cycle  指定圈号；省略时取 STATE「当前需求」，取不到取最新一圈
  --all    列出全部圈摘要
  --json   机器输出一行 JSON（页面契约）
  --cwd    仓库内任意目录（默认当前目录）

只读：不写盘、不改索引。退出码：0 成功；1 圈号不存在；2 环境或用法。`;

const LABELS = {
  idea: '① 想法',
  requirement: '② 需求',
  build: '③ 建设',
  review: '④ 审查',
  release: '⑤ 上线',
  version: '⑥ 版本',
  next: '⑦ 下一圈',
};

const GLYPH = { artifact: '●', declared: '◐', missing: '○' };
const STATE_LABEL = { artifact: '产物', declared: '仅声明', missing: '缺失' };

class UsageError extends Error {}

function parseArgs(argv) {
  const out = { cycle: null, all: false, json: false, cwd: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--all') out.all = true;
    else if (arg === '--json') out.json = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--cycle' || arg === '--cwd') {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${arg} 缺值`);
      out[arg === '--cycle' ? 'cycle' : 'cwd'] = value;
    } else throw new UsageError(`未知参数：${arg}`);
  }
  return out;
}

function formatDuration(minutes) {
  const total = Number(minutes) || 0;
  if (total < 60) return `${total} 分钟`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${hours} 小时 ${rest} 分` : `${hours} 小时`;
}

function countStates(segments) {
  const counts = { artifact: 0, declared: 0, missing: 0 };
  for (const segment of segments) {
    if (segment.state in counts) counts[segment.state] += 1;
  }
  return counts;
}

function routeLines(payload) {
  const { round, segments, meta } = payload;
  const counts = countStates(segments);
  const lines = [];
  const version = round.version ? ` · ${round.version}` : '';
  const date = meta?.date ? `${meta.date} · ` : '';
  lines.push(
    `${round.id} · ${round.title ?? '未命名'} · ${date}${meta?.batches ?? 0} 批 · ${formatDuration(
      meta?.durationMinutes,
    )}${version}`,
  );
  lines.push(
    `gate ${meta?.gateStart ?? '?'} → ${meta?.gateEnd ?? '?'} · 产物 ${counts.artifact} · 仅声明 ${
      counts.declared
    } · 缺失 ${counts.missing}`,
  );
  lines.push('─'.repeat(52));

  const sorted = [...segments].sort((a, b) => a.order - b.order);
  for (const segment of sorted) {
    const glyph = GLYPH[segment.state] ?? '○';
    const state = STATE_LABEL[segment.state] ?? segment.state;
    lines.push(
      `${glyph} ${LABELS[segment.key] ?? segment.key}  ${segment.artifact ?? '—'}  [${state}]`,
    );
  }

  const versionAt = sorted.findIndex((segment) => segment.key === 'version');
  const releaseAt = sorted.findIndex((segment) => segment.key === 'release');
  if (versionAt >= 0 && releaseAt >= 0 && versionAt < releaseAt) {
    lines.push('注：⑥ 版本在 ⑤ 上线之前；PROCESS 第 5 段按定义依赖 tag。');
  }
  return lines;
}

function tableLines(rounds) {
  const lines = ['圈      批次  时长      gate 起→止        骨架     tag'];
  for (const round of rounds) {
    const skeleton = round.skeleton ? `${round.skeleton.files} 文件` : '—';
    const gate = `${round.gateStart ?? '?'} → ${round.gateEnd ?? '?'}`;
    lines.push(
      `${round.id.padEnd(7)} ${String(round.batches).padStart(2)}   ${formatDuration(
        round.durationMinutes,
      ).padEnd(8)} ${gate.padEnd(16)} ${skeleton.padEnd(7)} ${round.version ?? '—'}`,
    );
  }
  return lines;
}

function fail(code, message, exit, json) {
  if (json) process.stdout.write(JSON.stringify({ ok: false, code, message }) + '\n');
  else process.stderr.write(`[红] ${code}：${message}\n`);
  process.exitCode = exit;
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
  if (opts.all && opts.cycle) {
    process.stderr.write(`--all 与 --cycle 不能同时用\n\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }

  const cwd = opts.cwd ? path.resolve(opts.cwd) : process.cwd();
  let root;
  try {
    assertGit(cwd);
    root = repoRoot(cwd);
  } catch (err) {
    fail(err.code ?? 'GIT_ERROR', err.message, 2, opts.json);
    return;
  }
  if (!root) {
    fail('NOT_A_REPO', `${cwd} 不在 git 工作树里`, 2, opts.json);
    return;
  }
  if (!resolveCommit(root, 'HEAD')) {
    fail('NO_COMMITS', `${root} 还没有提交`, 2, opts.json);
    return;
  }

  let payload;
  try {
    payload = opts.all ? buildAll(root) : buildTrace(root, { cycle: opts.cycle });
  } catch (err) {
    fail(err.code ?? 'TRACE_FAILED', String(err.message ?? err), 2, opts.json);
    return;
  }

  if (opts.json) {
    process.stdout.write(JSON.stringify(payload) + '\n');
    process.exitCode = payload.ok ? 0 : 1;
    return;
  }

  if (!payload.ok) {
    process.stderr.write(`[红] ${payload.code}：${payload.message}\n`);
    process.exitCode = 1;
    return;
  }

  if (opts.all) {
    if (payload.rounds.length === 0) {
      process.stdout.write('还没有 R 圈\n');
      return;
    }
    process.stdout.write(`${tableLines(payload.rounds).join('\n')}\n`);
    return;
  }

  if (!payload.round) {
    process.stdout.write('还没有 R 圈\n');
    return;
  }
  process.stdout.write(`${routeLines(payload).join('\n')}\n`);
}

if (import.meta.main) main(process.argv.slice(2));
