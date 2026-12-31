#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CARD_RE } from './lib/timing.mjs';
import { summarize } from './lib/timing-baseline.mjs';

const timing = fileURLToPath(new URL('./timing.mjs', import.meta.url));

function collect(args) {
  const [flag, card, repeat, count = '1'] = args;
  if (flag !== '--card' || !CARD_RE.test(card) ||
      !(args.length === 2 || (args.length === 4 && repeat === '--repeat' && ['1', '2'].includes(count)))) {
    process.exitCode = 2;
    return { ok: false, code: 'USAGE_INVALID', usage: 'node tools/timing-baseline.mjs --card R-xxx [--repeat 1|2]' };
  }

  const runs = [];
  const intervals = [];
  const origin = process.hrtime.bigint();
  const offset = () => Number((process.hrtime.bigint() - origin) / 1000000n);
  for (let i = 0; i < Number(count); i++) {
    const start = new Date().toISOString();
    const a = offset();
    const child = spawnSync(process.execPath, [timing, 'report', '--card', card, '--json'],
      { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    const b = offset();
    const end = new Date().toISOString();
    let result = null;
    let error = child.error?.code ?? null;
    if (!error && !child.signal) {
      try {
        result = JSON.parse(child.stdout);
      } catch {
        error = 'INVALID_OUTPUT';
      }
    }
    runs.push({ start, end, elapsedMs: b - a, exitCode: child.status, signal: child.signal, error, result });
    // A failed launch is an attempt, with no observed child execution.
    if (child.pid > 0) intervals.push([a, b]);
    if (error || child.status !== 0) {
      process.exitCode = child.status || 2;
      break;
    }
  }
  return { ok: !process.exitCode, card, attempts: runs.length, runs,
    summary: summarize([[0, offset()]], intervals) };
}

process.stdout.write(JSON.stringify(collect(process.argv.slice(2))) + '\n');
