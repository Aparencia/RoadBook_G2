#!/usr/bin/env node
// tools/flow.mjs · G2 竖切：按需求号只读派生当前阶段、已有/缺失证据、下一步与适用卡
// 用法：node tools/flow.mjs --card R-xxx [--json] [--cwd <dir>]
import path from 'node:path';
import { fail } from './lib/cli-error.mjs';
import { assertGit, repoRoot, resolveCommit } from './lib/git.mjs';
import { buildFlow, CARD_RE } from './lib/flow.mjs';
import { STAGE_HINTS } from './lib/diagrams.mjs';

const USAGE = `用法：
  node tools/flow.mjs --card R-xxx [--json] [--cwd <dir>]

  --card   需求号，如 R-006
  --json   机器输出一行 JSON
  --cwd    仓库内任意目录（默认当前目录）

新项目：在目标仓库准备 cards/、STATE.md 和需求单，用 receipt.mjs stage --manifest - 暂存，按 receipt.mjs commit --help 创建根提交。

只读：不写盘、不改索引、不碰 STATE；识别需求澄清与图示取舍，按阶段给出图类提示（建议，不是门禁）。
退出码：0 成功；1 需求号不存在；2 环境或用法。`;

class UsageError extends Error {}

function parseArgs(argv) {
  const out = { card: null, json: false, cwd: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') out.json = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--card' || arg === '--cwd') {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${arg} 缺值`);
      out[arg === '--card' ? 'card' : 'cwd'] = value;
    } else throw new UsageError(`未知参数：${arg}`);
  }
  return out;
}

function flowLines(payload) {
  const lines = [`flow · ${payload.card} · 阶段：${payload.stage}`];
  lines.push(`已有：${payload.have.length ? payload.have.join('；') : '无'}`);
  lines.push(`缺失：${payload.missing.length ? payload.missing.join('；') : '无'}`);
  lines.push(`下一步：${payload.next}`);
  if (payload.archive) {
    lines.push(`归档：${payload.archive.ref}@${payload.archive.docsCommit.slice(0, 12)} · ${payload.archive.path} · ${payload.archive.version} → node tools/archive.mjs show --card ${payload.card}`);
  } else if (payload.stage === '已交付') {
    lines.push('归档：未找到对应版本的档案（仅提示，不影响阶段）');
  }
  const phaseNames = payload.diagrams.map((entry) => entry.name).join('、');
  const hint = STAGE_HINTS[payload.stage].replace(/。$/, '');
  lines.push(
    `图：${phaseNames}（${hint}）；先选图，不画写理由 → node tools/diagram.mjs --stage ${payload.stage}`,
  );
  if (payload.cards.length === 0) {
    lines.push('卡：无');
  } else {
    lines.push('卡：');
    for (const card of payload.cards) {
      lines.push(`  ${card.id}  ${card.title ?? '未命名'}  ${card.path}`);
    }
  }
  return lines;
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
  if (!opts.card) {
    process.stderr.write(`缺 --card\n\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }
  if (!CARD_RE.test(opts.card)) {
    process.stderr.write(`需求号应形如 R-006：${opts.card}\n\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }

  const cwd = opts.cwd ? path.resolve(opts.cwd) : process.cwd();
  let root;
  try {
    assertGit();
    root = repoRoot(cwd, { diagnose: true });
  } catch (err) {
    fail(err.code ?? 'GIT_ERROR', err.message, 2, opts.json);
    return;
  }
  if (!root) {
    fail('NOT_A_REPO', `${cwd} 不在 git 工作树里。核对 --cwd；新项目可先 git init，再在目标仓库准备 cards/、STATE.md 和需求单，用 receipt.mjs stage 和 receipt.mjs commit 创建根提交。`, 2, opts.json);
    return;
  }
  if (!resolveCommit(root, 'HEAD')) {
    fail('NO_COMMITS', `${root} 还没有提交。在目标仓库准备 cards/、STATE.md 和需求单，用 receipt.mjs stage 暂存，再用 receipt.mjs commit 创建根提交。`, 2, opts.json);
    return;
  }

  let payload;
  try {
    payload = buildFlow(root, opts.card);
  } catch (err) {
    fail(err.code ?? 'FLOW_FAILED', String(err.message ?? err), 2, opts.json);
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
  process.stdout.write(`${flowLines(payload).join('\n')}\n`);
}

if (import.meta.main) main(process.argv.slice(2));
