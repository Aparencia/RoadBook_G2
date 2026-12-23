#!/usr/bin/env node
// tools/release.mjs · 发布证据链：只读核对 tag 的发布事实
// 用法：node tools/release.mjs check --tag <vX.Y.Z> --reviewed-head <sha> [--bundle <path>] [--cwd <dir>] [--json]
import path from 'node:path';
import { assertGit, repoRoot, resolveCommit, shortSha } from './lib/git.mjs';
import { checkRelease } from './lib/release.mjs';

const USAGE = `用法：
  node tools/release.mjs check --tag <vX.Y.Z> --reviewed-head <sha> [--bundle <path>] [--cwd <dir>] [--json]

  check           只读核对发布证据（tag / process / changelog / review-head / state / bundle）
  --tag           注解 tag 名（必填）
  --reviewed-head 审查覆盖的代码头（必填；须是 tag 祖先）
  --bundle        可选；git bundle 全量备份路径
  --cwd           仓库内任意目录（默认当前目录）
  --json          机器输出一行 JSON

只读：不写真实仓库、不建 worktree、不联网；--bundle 校验仅在系统临时目录建隔离 bare 库并于结束时清理。
退出码：0 事实齐全；1 有红；2 环境或用法。`;

class UsageError extends Error {}

function parseArgs(argv) {
  const out = {
    command: null,
    tag: null,
    reviewedHead: null,
    bundle: null,
    cwd: null,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === 'check' && out.command === null) out.command = 'check';
    else if (arg === '--json') out.json = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--tag' || arg === '--reviewed-head' || arg === '--bundle' || arg === '--cwd') {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${arg} 缺值`);
      if (arg === '--tag') out.tag = value;
      else if (arg === '--reviewed-head') out.reviewedHead = value;
      else if (arg === '--bundle') out.bundle = value;
      else out.cwd = value;
    } else if (out.command === null && !arg.startsWith('-')) {
      throw new UsageError(`未知子命令：${arg}`);
    } else {
      throw new UsageError(`未知参数：${arg}`);
    }
  }
  return out;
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
  if (opts.command !== 'check') {
    process.stderr.write(`缺子命令 check\n\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }
  if (!opts.tag || !opts.reviewedHead) {
    process.stderr.write(`--tag 与 --reviewed-head 必填\n\n${USAGE}\n`);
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

  const bundle = opts.bundle ? path.resolve(cwd, opts.bundle) : null;
  let payload;
  try {
    payload = checkRelease(root, { tag: opts.tag, reviewedHead: opts.reviewedHead, bundle });
  } catch (err) {
    fail(err.code ?? 'RELEASE_CHECK_FAILED', String(err.message ?? err), 2, opts.json);
    return;
  }

  const exit = payload.ok ? 0 : 1;
  if (opts.json) {
    const out = { ...payload };
    if (!payload.ok) {
      const failed = payload.checks.filter((check) => check.state === 'fail').length;
      out.code = 'CHECKS_FAILED';
      out.message = `${failed} 项红`;
    }
    process.stdout.write(JSON.stringify(out) + '\n');
    process.exitCode = exit;
    return;
  }

  const short = payload.releaseCommit ? (shortSha(root, payload.releaseCommit) ?? '?') : '?';
  const lines = [`release check · ${payload.tag} @ ${short}${payload.card ? ` · ${payload.card}` : ''}`];
  for (const check of payload.checks) {
    const label = check.state === 'pass' ? '绿' : check.state === 'fail' ? '红' : '跳过';
    lines.push(`[${label}] ${check.key}：${check.detail}`);
  }
  lines.push(`release check = ${exit}`);
  process.stdout.write(lines.join('\n') + '\n');
  process.exitCode = exit;
}

if (import.meta.main) main(process.argv.slice(2));
