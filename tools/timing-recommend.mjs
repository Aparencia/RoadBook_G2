#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { repoRoot, resolveCommit } from './lib/git.mjs';
import { CARD_RE, LEDGER_PATH } from './lib/timing.mjs';
import { recommend } from './lib/timing-recommend.mjs';

function snapshot() {
  return {
    head: resolveCommit(process.cwd(), 'HEAD'),
    ledgerSha256: createHash('sha256').update(readFileSync(LEDGER_PATH)).digest('hex'),
  };
}

function query(script, args) {
  const file = fileURLToPath(new URL(script, import.meta.url));
  const r = spawnSync(process.execPath, [file, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (r.error || r.status !== 0) return null;
  return JSON.parse(r.stdout);
}

function main(args) {
  const [flag, card] = args;
  if (args.length !== 2 || flag !== '--card' || !CARD_RE.test(card)) {
    return { candidate: null, reason: 'USAGE_INVALID', usage: 'node tools/timing-recommend.mjs --card R-xxx' };
  }
  try {
    const root = repoRoot(process.cwd());
    if (!root || relative(root, process.cwd()) !== '') {
      return { candidate: null, reason: 'REPO_ROOT_REQUIRED' };
    }
    const before = snapshot();
    const report = query('./timing.mjs', ['report', '--card', card, '--json']);
    if (!report) return { candidate: null, reason: 'REPORT_FAILED' };
    if (!report.phases?.length) return { candidate: null, reason: 'NO_REPORT' };
    const baseline = query('./timing-baseline.mjs', ['--card', card, '--repeat', '2']);
    if (!baseline) return { candidate: null, reason: 'BASELINE_FAILED' };
    return recommend({ card, before, report, baseline, after: snapshot() });
  } catch {
    return { candidate: null, reason: 'EVIDENCE_UNAVAILABLE' };
  }
}

const output = main(process.argv.slice(2));
if (!output.candidate) process.exitCode = output.reason === 'USAGE_INVALID' ? 2 : 1;
process.stdout.write(JSON.stringify(output) + '\n');
