#!/usr/bin/env node
// tools/stage.mjs · G1b 写面（一）：清单校验 → 预演 → 暂存 → 读回比对
// 用法：node tools/stage.mjs --manifest <file|-> [--dry-run] [--json] [--cwd <dir>]
import fs from 'node:fs';
import path from 'node:path';
import { absoluteGitDir, assertGit, repoRoot, resolveCommit } from './lib/git.mjs';
import { applyStage, indexIsClean, parseManifest, planStage, validatePaths } from './lib/stage.mjs';

const USAGE = `用法：
  node tools/stage.mjs --manifest <file|-> [--dry-run] [--json] [--cwd <dir>]

  --manifest  清单文件；- 表示从 stdin 读（一行一个路径，仓库根相对）
  --dry-run   只在临时索引里预演，不动真实索引
  --json      机器输出一行 JSON
  --cwd       仓库内任意目录（默认当前目录）

退出码：0 成功；1 判据不符（清单/索引/集合比对）；2 环境或用法错误。`;

class UsageError extends Error {}

function parseArgs(argv) {
  const out = { manifest: null, dryRun: false, json: false, cwd: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') out.dryRun = true;
    else if (arg === '--json') out.json = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--manifest' || arg === '--cwd') {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${arg} 缺值`);
      out[arg.slice(2)] = value;
    } else throw new UsageError(`未知参数：${arg}`);
  }
  return out;
}

function fail(code, detail, { json, problems = [], exit = 1, remedy = null }) {
  if (json) {
    process.stdout.write(
      JSON.stringify({ ok: false, code, detail, problems, remedy }) + '\n',
    );
  } else {
    process.stderr.write(`[红] ${code}：${detail}\n`);
    for (const p of problems) {
      process.stderr.write(`      ${p.code}${p.path ? ` ${p.path}` : ''}：${p.detail}\n`);
    }
    if (remedy) process.stderr.write(`      补救：${remedy}\n`);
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
  if (!opts.manifest) {
    process.stderr.write(`缺 --manifest\n\n${USAGE}\n`);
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
  const gitDir = absoluteGitDir(root);
  if (!gitDir) {
    fail('NOT_A_REPO', '找不到 .git 目录', { json: opts.json, exit: 2 });
    return;
  }
  const head = resolveCommit(root, 'HEAD');

  let text;
  try {
    text = opts.manifest === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(opts.manifest, 'utf8');
  } catch (err) {
    fail('MANIFEST_UNREADABLE', `读不到清单 ${opts.manifest}：${err.message}`, { json: opts.json, exit: 2 });
    return;
  }

  const { paths, problems: manifestProblems } = parseManifest(text);
  if (manifestProblems.length > 0) {
    fail(manifestProblems[0].code, '清单不合规', {
      json: opts.json,
      problems: manifestProblems,
      exit: 1,
    });
    return;
  }

  const { ok: pathsOk, problems: pathProblems } = validatePaths(root, paths);
  if (!pathsOk) {
    fail(pathProblems[0].code, '清单里有不可提交的路径', {
      json: opts.json,
      problems: pathProblems,
      exit: 1,
    });
    return;
  }

  if (!indexIsClean(root, head)) {
    fail('INDEX_DIRTY', '索引里已有暂存内容，回滚无法证明正确', {
      json: opts.json,
      remedy: 'git reset  （或先把已有暂存提交/丢弃，再重跑）',
      exit: 1,
    });
    return;
  }

  const plan = planStage(root, paths, head);
  if (!plan.ok) {
    fail(plan.code, plan.detail, { json: opts.json, exit: 1 });
    return;
  }

  if (opts.dryRun) {
    emit({
      json: opts.json,
      dryRun: true,
      gitVersion,
      tree: plan.tree,
      changes: plan.changes,
      blobs: null,
    });
    return;
  }

  const applied = applyStage(root, paths, head, plan.tree);
  if (!applied.ok) {
    fail(applied.code, applied.detail ?? '暂存失败', {
      json: opts.json,
      problems: [
        ...(applied.extra ?? []).map((p) => ({ code: 'EXTRA', path: p, detail: '不在清单里却被暂存' })),
        ...(applied.missing ?? []).map((p) => ({ code: 'MISSING', path: p, detail: '清单里有但没有可暂存的改动' })),
      ],
      remedy: '已自动 git reset 回滚清单内路径；核对清单后重跑',
      exit: 1,
    });
    return;
  }

  emit({
    json: opts.json,
    dryRun: false,
    gitVersion,
    tree: applied.tree,
    changes: applied.changes,
    blobs: applied.blobs,
  });
}

function emit({ json, dryRun, gitVersion, tree, changes, blobs }) {
  if (json) {
    const payload = {
      ok: true,
      code: dryRun ? 'DRY_RUN' : 'OK',
      phase: 'stage',
      dryRun,
      git: gitVersion.text,
      tree,
      changes,
      blobs: blobs ? Object.fromEntries(blobs) : null,
    };
    process.stdout.write(JSON.stringify(payload) + '\n');
    return;
  }
  const lines = [
    `stage${dryRun ? ' --dry-run' : ''} · ${changes.length} 文件 · ${gitVersion.text}`,
    dryRun ? `树 ${tree}（预演；真实索引未动）` : `树 ${tree}`,
  ];
  for (const c of changes) {
    const blob = blobs?.get(c.path);
    lines.push(`  ${c.status}  ${c.path}${blob ? `  blob ${blob.blob.slice(0, 7)}` : ''}`);
  }
  if (!dryRun) lines.push(`提交时用：commit --expect-tree ${tree}`);
  process.stdout.write(lines.join('\n') + '\n');
}

if (import.meta.main) main(process.argv.slice(2));
