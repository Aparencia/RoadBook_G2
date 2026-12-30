#!/usr/bin/env node
// tools/commit.mjs · G1b 写面（二）：组消息 → 提交 → 回读
// 用法：node tools/commit.mjs --expect-tree <oid> --card <c> --batch <b> --type <t>
//        --scope <s> --summary <s> --gate <k=v;k=v> [--body-file <f>] [--json] [--cwd <dir>]
import fs from 'node:fs';
import path from 'node:path';
import { assertGit, repoRoot } from './lib/git.mjs';
import { commitBatch, validateFields } from './lib/commit.mjs';

const USAGE = `用法：
  node tools/commit.mjs --expect-tree <oid> --card <c> --batch <b> --type <t>
                        --scope <s> --summary <s> --gate <k=v;k=v>
                        [--body-file <f>] [--evidence <file|->] [--json] [--cwd <dir>]

  --expect-tree  stage 输出的树哈希（40 位）：把"比对过的那份内容"绑进提交
  --type         feat|fix|docs|chore|style|refactor|test
  --gate         门禁摘要，如 check=0;route=0；值不超 160 字符
  --evidence     提交前核对完整 gate JSON 证据（- 读标准输入）
  --body-file    正文文件（逐字进消息，不拼 trailer）

退出码：0 成功或幂等；1 判据不符；2 环境或用法错误。`;

class UsageError extends Error {}

const REQUIRED = ['expect-tree', 'card', 'batch', 'type', 'scope', 'summary', 'gate'];

function parseArgs(argv) {
  const out = { bodyFile: null, json: false, cwd: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') out.json = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`--${key} 缺值`);
      out[key] = value;
    } else throw new UsageError(`未知参数：${arg}`);
  }
  return out;
}

function fail(code, detail, { json, problems = [], exit = 1 }) {
  if (json) {
    process.stdout.write(JSON.stringify({ ok: false, code, phase: 'commit', detail, problems }) + '\n');
  } else {
    process.stderr.write(`[红] ${code}：${detail}\n`);
    for (const p of problems) process.stderr.write(`      ${p.code}：${p.detail}\n`);
  }
  process.exitCode = exit;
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
  const missing = REQUIRED.filter((key) => !opts[key]);
  if (missing.length > 0) {
    process.stderr.write(`缺参数：${missing.map((k) => `--${k}`).join(' ')}\n\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }

  const cwd = opts.cwd ? path.resolve(opts.cwd) : process.cwd();
  let gitVersion;
  try {
    gitVersion = assertGit(cwd);
  } catch (err) {
    fail(err.code || 'GIT_ERROR', err.message, { json: opts.json, exit: 2 });
    return;
  }
  const root = repoRoot(cwd);
  if (!root) {
    fail('NOT_A_REPO', `${cwd} 不在 git 工作树里`, { json: opts.json, exit: 2 });
    return;
  }

  const fields = {
    card: opts.card,
    batch: opts.batch,
    type: opts.type,
    scope: opts.scope,
    summary: opts.summary,
    gate: opts.gate,
    body: '',
  };
  if (opts['body-file']) {
    try {
      fields.body = fs.readFileSync(path.resolve(opts['body-file']), 'utf8');
    } catch (err) {
      fail('BODY_UNREADABLE', `读不到正文文件：${err.message}`, { json: opts.json, exit: 2 });
      return;
    }
  }

  const fieldProblems = validateFields(fields);
  if (fieldProblems.length > 0) {
    fail('MESSAGE_INVALID', '字段不合规', { json: opts.json, problems: fieldProblems, exit: 1 });
    return;
  }

  let evidence;
  if (opts.evidence !== undefined) {
    try {
      evidence = JSON.parse(fs.readFileSync(opts.evidence === '-' ? 0 : opts.evidence, 'utf8'));
    } catch (err) {
      fail(err.code === 'ENOENT' ? 'EVIDENCE_MISSING' : 'EVIDENCE_INVALID', err.message, { json: opts.json });
      return;
    }
  }
  const result = commitBatch(root, fields, opts['expect-tree'], evidence);

  if (!result.ok) {
    fail(result.code, result.detail ?? '提交失败', {
      json: opts.json,
      problems: result.problems ?? [],
      exit: result.code === 'INVALID_TREE' ? 1 : 1,
    });
    return;
  }

  if (opts.json) {
    process.stdout.write(
      JSON.stringify({
        ok: true,
        code: result.code,
        phase: 'commit',
        git: gitVersion.text,
        commit: result.commit,
        short: result.short,
        tree: result.tree,
        receipt: result.receipt,
        changes: result.changes,
        detail: result.message ?? null,
      }) + '\n',
    );
    return;
  }

  if (result.code === 'NOOP') {
    process.stdout.write(
      `commit · 无需提交：HEAD ${result.short} 已是同批同树\n`,
    );
    return;
  }

  const lines = [
    `commit · ${result.short} · ${result.subject}`,
    `树 ${result.tree.slice(0, 12)} · ${result.changes.length} 文件`,
    `回读：trailer 5/5 · Anchor 相符 · Scope-Sha 相符`,
  ];
  process.stdout.write(lines.join('\n') + '\n');
}

if (import.meta.main) main(process.argv.slice(2));
