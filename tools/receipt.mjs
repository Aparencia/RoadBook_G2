#!/usr/bin/env node
// tools/receipt.mjs · 唯一入口：verify / stage / commit / show
import path from 'node:path';
import { assertGit, changedPaths, messageOf, parseTrailers, repoRoot, resolveCommit, shortSha } from './lib/git.mjs';
import { RECEIPT_KEYS } from './lib/receipts.mjs';
import { main as commitMain } from './commit.mjs';
import { main as stageMain } from './stage.mjs';
import { main as verifyMain } from './verify.mjs';

const USAGE = `用法：node tools/receipt.mjs <子命令> [参数]

  verify  审计历史回执      verify --range <a..b> | --rev <sha> | --history <sha>
  stage   预演与暂存清单    stage --manifest <file|-> [--dry-run]
  commit  提交并回读        commit --expect-tree <oid> --card … --gate … [--evidence <file|->]
  show    读单提交的回执    show [--rev HEAD] [--json] [--cwd <dir>]

各子命令完整参数：node tools/receipt.mjs <子命令> --help`;

const COMMANDS = { verify: verifyMain, stage: stageMain, commit: commitMain };

function show(argv) {
  const opts = { rev: 'HEAD', json: false, cwd: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--rev' || arg === '--cwd') {
      const value = argv[++i];
      if (value === undefined) {
        process.stderr.write(`${arg} 缺值\n`);
        process.exitCode = 2;
        return;
      }
      opts[arg.slice(2)] = value;
    } else {
      process.stderr.write(`未知参数：${arg}\n`);
      process.exitCode = 2;
      return;
    }
  }
  if (opts.help) {
    process.stdout.write(`用法：node tools/receipt.mjs show [--rev HEAD] [--json] [--cwd <dir>]\n`);
    return;
  }

  const cwd = opts.cwd ? path.resolve(opts.cwd) : process.cwd();
  try {
    assertGit(cwd);
  } catch (err) {
    process.stderr.write(`[红] ${err.code || 'GIT_ERROR'}：${err.message}\n`);
    process.exitCode = 2;
    return;
  }
  const root = repoRoot(cwd);
  if (!root) {
    process.stderr.write(`[红] NOT_A_REPO：${cwd} 不在 git 工作树里\n`);
    process.exitCode = 2;
    return;
  }
  const sha = resolveCommit(root, opts.rev);
  if (!sha) {
    process.stderr.write(`[红] REV_MISSING：无法解析 ${opts.rev}\n`);
    process.exitCode = 2;
    return;
  }

  const message = messageOf(root, sha);
  const receipt = {};
  for (const { key, value } of parseTrailers(root, message)) {
    if (RECEIPT_KEYS.includes(key)) receipt[key] = value;
  }
  const subject = (message.split('\n')[0] ?? '').trim();
  const files = changedPaths(root, sha).length;
  const short = shortSha(root, sha) ?? sha.slice(0, 7);

  if (opts.json) {
    process.stdout.write(JSON.stringify({ ok: true, rev: opts.rev, sha, short, subject, files, receipt }) + '\n');
    return;
  }
  const lines = [`show ${short} · ${subject}`, `  ${files} 文件`];
  for (const key of RECEIPT_KEYS) lines.push(`  ${key}: ${receipt[key] ?? '(缺)'}`);
  process.stdout.write(lines.join('\n') + '\n');
}

function main(argv) {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h') {
    process.stdout.write(`${USAGE}\n`);
    process.exitCode = command ? 0 : 2;
    return;
  }
  if (command === 'show') {
    show(rest);
    return;
  }
  const run = COMMANDS[command];
  if (!run) {
    process.stderr.write(`未知子命令：${command}\n\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }
  run(rest);
}

main(process.argv.slice(2));
