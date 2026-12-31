#!/usr/bin/env node
import fs from 'node:fs';
import { runA1 } from './lib/a1.mjs';

const [action, id, ...extra] = process.argv.slice(2);
if (action === '--help') {
  console.log('node tools/a1.mjs start|resume|status|packet|review|decide|export-review|cancel <id>，start/review/decide 从 stdin 读取 JSON');
} else {
  try {
    if (extra.length) throw new Error('INVALID_ARGUMENTS');
    const data = ['start', 'review', 'decide'].includes(action) ? JSON.parse(fs.readFileSync(0, 'utf8')) : undefined;
    const result = await runA1(process.cwd(), { action, id, data });
    console.log(JSON.stringify(result));
    process.exitCode = result.ok ? 0 : 1;
  } catch (error) {
    const code = error instanceof SyntaxError ? 'INVALID_JSON' : error.code ?? 'INVALID_REQUEST';
    console.log(JSON.stringify({ ok: false, code, id }));
    process.exitCode = 1;
  }
}
