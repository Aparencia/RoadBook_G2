#!/usr/bin/env node
// tools/verify.mjs · G1a 只读面：按回执规范审计提交（不写盘、不碰索引）
// 用法：node tools/verify.mjs [--range <a..b> | --rev <sha> | --history <sha>] [--json] [--cwd <dir>]
import path from 'node:path';
import {
  assertGit,
  changedPaths,
  messageOf,
  parentsOf,
  repoRoot,
  resolveCommit,
  revList,
  shortSha,
} from './lib/git.mjs';
import { inspectCommit } from './lib/receipts.mjs';

const USAGE = `用法：
  node tools/verify.mjs [--range <a..b> | --rev <sha> | --history <sha>] [--json] [--cwd <dir>]

  --range  审计区间（必须含 ".."，rev-list 旧到新）
  --rev    审计单个提交（默认 HEAD）
  --history 审计指定提交及其全部祖先（含根提交）
  --json   机器输出一行 JSON
  --cwd    仓库内任意目录（默认当前目录）

退出码：0 全绿；1 有红；2 环境或用法错误。`;

function parseArgs(argv) {
  const out = { range: null, rev: null, json: false, cwd: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') out.json = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--range' || arg === '--rev' || arg === '--history' || arg === '--cwd') {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${arg} 缺值`);
      out[arg.slice(2)] = value;
    } else throw new UsageError(`未知参数：${arg}`);
  }
  if (out.history !== undefined && (!out.history || out.range !== null || out.rev !== null)) {
    throw new UsageError('--history 需要提交且不能与 --range 或 --rev 混用');
  }
  return out;
}

class UsageError extends Error {}

function bail(code, message, json) {
  if (json) {
    process.stdout.write(JSON.stringify({ ok: false, code, message }) + '\n');
  } else {
    process.stderr.write(`[红] ${code}：${message}\n`);
  }
  process.exitCode = 2;
}

export function main(argv) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    if (err instanceof UsageError) {
      process.stderr.write(`${err.message}\n\n${USAGE}\n`);
      process.exitCode = 2;
      return;
    }
    throw err;
  }
  if (opts.help) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }

  const cwd = opts.cwd ? path.resolve(opts.cwd) : process.cwd();

  let gitVersion;
  try {
    gitVersion = assertGit(cwd);
  } catch (err) {
    bail(err.code || 'GIT_ERROR', err.message, opts.json);
    return;
  }

  const root = repoRoot(cwd);
  if (!root) {
    bail('NOT_A_REPO', `${cwd} 不在 git 工作树里`, opts.json);
    return;
  }
  if (!resolveCommit(root, 'HEAD')) {
    bail('NO_COMMITS', `${root} 还没有提交`, opts.json);
    return;
  }

  const scopeLabel = opts.history ?? opts.range ?? opts.rev ?? 'HEAD';
  let shas;
  if (opts.range) {
    if (!opts.range.includes('..')) {
      bail('RANGE_INVALID', '--range 必须含 ".."；单个提交用 --rev', opts.json);
      return;
    }
    shas = revList(root, opts.range);
    if (shas === null) {
      bail('RANGE_INVALID', `无法解析区间 ${opts.range}`, opts.json);
      return;
    }
  } else {
    const rev = opts.history ?? opts.rev ?? 'HEAD';
    const sha = resolveCommit(root, rev);
    if (!sha) {
      bail('REV_MISSING', `无法解析 ${rev}`, opts.json);
      return;
    }
    shas = opts.history ? revList(root, sha) : [sha];
    if (!shas?.length) {
      bail('HISTORY_INVALID', `无法读取提交历史 ${rev}`, opts.json);
      return;
    }
  }

  const seen = new Map();
  const results = [];
  for (const sha of shas) {
    const parents = parentsOf(root, sha) ?? [];
    const commit = {
      sha,
      cwd: root,
      message: messageOf(root, sha),
      parents,
      changed: changedPaths(root, sha),
    };
    const result = inspectCommit(commit, seen);
    result.short = shortSha(root, sha) ?? sha.slice(0, 7);
    const red = result.problems.some((p) => p.level === 'red');
    const warn = result.problems.some((p) => p.level === 'warn');
    result.level = red ? 'red' : warn ? 'warn' : 'ok';
    results.push(result);
  }

  const summary = {
    ok: results.filter((r) => r.level === 'ok').length,
    warn: results.filter((r) => r.level === 'warn').length,
    red: results.filter((r) => r.level === 'red').length,
    total: results.length,
  };
  const failed = summary.red > 0;

  if (opts.json) {
    const payload = {
      ok: !failed,
      range: scopeLabel,
      git: gitVersion.text,
      commits: results.map((r) => ({
        sha: r.sha,
        short: r.short,
        subject: r.subject,
        level: r.level,
        receipt: r.values,
        problems: r.problems,
      })),
      summary,
    };
    process.stdout.write(JSON.stringify(payload) + '\n');
  } else {
    const lines = [`verify ${scopeLabel} · ${summary.total} 提交 · ${gitVersion.text}`];
    for (const r of results) {
      const tag = r.level === 'red' ? '[红]' : r.level === 'warn' ? '[黄]' : '[绿]';
      lines.push(`${tag} ${r.short}  ${r.subject}`);
      for (const p of r.problems) {
        lines.push(`      ${p.level === 'red' ? '红' : '黄'} ${p.code}：${p.detail}`);
      }
    }
    lines.push(`合计 ${summary.ok} 绿 / ${summary.warn} 黄 / ${summary.red} 红`);
    process.stdout.write(lines.join('\n') + '\n');
  }

  process.exitCode = failed ? 1 : 0;
}

if (import.meta.main) main(process.argv.slice(2));
