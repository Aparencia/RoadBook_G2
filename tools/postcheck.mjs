#!/usr/bin/env node
import fs from 'node:fs';
import { isHead, postcheck, validSummary } from './lib/postcheck.mjs';

function report(head, extra, usage) {
  if (extra.length || !isHead(head)) return { ok: false, code: 'USAGE_INVALID', usage };
  let data;
  try {
    data = JSON.parse(fs.readFileSync(0, 'utf8'));
  } catch {
    return { ok: false, code: 'INVALID_JSON' };
  }
  if (!validSummary(data)) return { ok: false, code: 'INVALID_SUMMARY', usage };
  return postcheck(process.cwd(), head, data);
}

export function runPostcheckCli(command, format) {
  const [head, ...extra] = process.argv.slice(2);
  const usage = 'node tools/' + command + '.mjs <40位小写提交号>，stdin JSON 输入 card 和可选 review、phase、claim、refs、timing，见 design/postcheck.md';
  if (head === '--help' && !extra.length) return console.log(usage);
  const result = report(head, extra, usage);
  if (result.ok === false) process.exitCode = 2;
  console.log(JSON.stringify(result.ok === false ? result : format(result)));
}

if (import.meta.main) runPostcheckCli('postcheck', result => result);
