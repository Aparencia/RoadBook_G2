#!/usr/bin/env node
// tools/diagram.mjs · 图导只读入口：按开发阶段或 RoadBook 阶段给选图建议，不写盘、不画图
// 用法：node tools/diagram.mjs [--phase <名称|id> | --stage <需求|取卡|建设|审查|已交付>] [--json]
import { PHASES, STAGE_HINTS, STAGE_NAMES, getPhase, phasesForStage } from './lib/diagrams.mjs';

const USAGE = `用法：
  node tools/diagram.mjs [--phase <名称|id> | --stage <阶段>] [--json]

  （无筛选）        通览六类开发阶段的选图目录
  --phase <名称>    只看一类，如 需求/分析、详细/程序设计、测试/维护辅助
  --stage <阶段>    按 RoadBook 阶段取建议：${STAGE_NAMES.join(' / ')}
  --json            机器输出一行 JSON（{ok, phases}；带 --stage 时加 stage）

只给“回答什么问题、何时用”的建议：先选图，不画就写理由；不渲染、不判断图的好坏。
只读：不写盘、不改索引。退出码：0 成功；2 用法或未知阶段。`;

class UsageError extends Error {}

function parseArgs(argv) {
  const out = { phase: null, stage: null, json: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') out.json = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--phase' || arg === '--stage') {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${arg} 缺值`);
      out[arg.slice(2)] = value;
    } else throw new UsageError(`未知参数：${arg}`);
  }
  if (out.phase !== null && out.stage !== null) throw new UsageError('--phase 与 --stage 只能同时给一个');
  return out;
}

function phaseLines(entry) {
  const lines = [`${entry.name} · ${entry.intent}`];
  for (const item of entry.diagrams) {
    lines.push(`  - ${item.name}：${item.question}`);
    lines.push(`      何时用：${item.when}`);
  }
  return lines;
}

function render(opts, phases, stage) {
  const lines = [];
  if (stage) {
    lines.push(`图导 · RoadBook 阶段：${stage}`);
    lines.push(`提示：${STAGE_HINTS[stage]}`);
  } else if (opts.phase) {
    lines.push(`图导 · ${phases[0].name}`);
    lines.push('只给建议：先问清要回答的问题；不画也要写明理由。');
  } else {
    lines.push('图导 · 六类开发阶段选图目录');
    lines.push('只给建议：先问清要回答的问题；不画也要写明理由。');
  }
  for (const entry of phases) {
    lines.push('');
    lines.push(...phaseLines(entry));
  }
  return lines.join('\n') + '\n';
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

  let phases = PHASES;
  let stage = null;
  if (opts.phase !== null) {
    const entry = getPhase(opts.phase);
    if (!entry) {
      const names = PHASES.map((item) => item.name).join('、');
      process.stderr.write(`未知图类：${opts.phase}；可用名称：${names}\n`);
      process.exitCode = 2;
      return;
    }
    phases = [entry];
  } else if (opts.stage !== null) {
    const picked = phasesForStage(opts.stage);
    if (!picked) {
      process.stderr.write(`未知 RoadBook 阶段：${opts.stage}；可用阶段：${STAGE_NAMES.join('、')}\n`);
      process.exitCode = 2;
      return;
    }
    phases = picked;
    stage = opts.stage;
  }

  if (opts.json) {
    const payload = stage ? { ok: true, stage, phases } : { ok: true, phases };
    process.stdout.write(JSON.stringify(payload) + '\n');
    return;
  }
  process.stdout.write(render(opts, phases, stage));
}

if (import.meta.main) main(process.argv.slice(2));
