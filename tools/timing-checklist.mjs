#!/usr/bin/env node
// One R-037 CLI result per nonblank stdin line. Never run the supplied commands.
import { readFileSync } from 'node:fs';
import { checklist } from './lib/timing-checklist.mjs';

function main(args) {
  if (args.length) {
    return { items: [], reason: 'USAGE_INVALID', usage: 'node tools/timing-checklist.mjs (stdin: R-037 JSONL)' };
  }
  const rows = [];
  try {
    // Windows PowerShell can prepend a UTF-8 BOM to piped input.
    const input = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(0));
    for (const line of input.split(/\r?\n/)) {
      rows.push(line.trim() ? JSON.parse(line) : undefined);
    }
  } catch (err) {
    return err instanceof SyntaxError
      ? { items: [], reason: 'INVALID_JSON', line: rows.length + 1 }
      : { items: [], reason: 'INPUT_UNAVAILABLE' };
  }
  return checklist(rows);
}

const output = main(process.argv.slice(2));
process.exitCode = output.items.length ? 0 : output.reason === 'NO_VALID_CANDIDATE' ? 1 : 2;
process.stdout.write(JSON.stringify(output) + '\n');
