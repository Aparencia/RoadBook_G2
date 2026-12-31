#!/usr/bin/env node
// 只在临时副本中注入固定故障。原始组沿用 verify.test 中的 Scope-Sha 测试。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const sort = 'uniq.sort((a, b) => utf8(a).compare(utf8(b)));';
const faults = new Map([
  ['order', [sort, '']],
  ['utf16', [sort, 'uniq.sort();']],
  ['dedup', ['[...new Set(paths.map(normalizePath))]', 'paths.map(normalizePath)']],
  ['prefix', [String.raw`.replace(/^\.\//, '')`, '']],
  ['separator', [String.raw`.replace(/\\/g, '/')`, '']],
]);

function inject(source, fault) {
  if (fault === 'clean') return source;
  const [target, replacement] = faults.get(fault);
  if (source.split(target).length !== 2) throw Error('故障注入点缺失或不唯一：' + fault);
  return source.replace(target, replacement);
}

function run(cwd, suite, name) {
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  const args = ['--test', '--test-reporter=tap', '--test-name-pattern', '^' + name, 'test/' + suite];
  const r = spawnSync(process.execPath, args, { cwd, env, encoding: 'utf8', windowsHide: true });
  const tap = r.stdout ?? '';
  const picked = tap.split(/\r?\n/).filter(line => /^(not )?ok \d+ - /.test(line) && line.includes(name));
  if (picked.length === 1 && !picked[0].includes('# SKIP')) {
    if (r.status === 0 && picked[0].startsWith('ok ')) return { detected: false };
    if (r.status === 1 && picked[0].startsWith('not ok ') && tap.includes('ERR_ASSERTION')) {
      return { detected: true, example: tap.match(/reverse=(?:true|false).*?duplicate=(?:true|false)/)?.[0] };
    }
  }
  throw Error('试点执行异常或未命中测试：' + (r.error ?? r.stderr + tap));
}

function isolated(fault, suite, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-path-trial-'));
  try {
    for (const sub of ['lib', 'test']) fs.mkdirSync(path.join(dir, sub));
    for (const file of ['lib/git.mjs', 'test/helpers.mjs', 'test/verify.test.mjs', 'test/generated-paths.test.mjs']) {
      fs.copyFileSync(new URL(file, import.meta.url), path.join(dir, file));
    }
    const source = fs.readFileSync(new URL('lib/receipts.mjs', import.meta.url), 'utf8');
    fs.writeFileSync(path.join(dir, 'lib/receipts.mjs'), inject(source, fault));
    return run(dir, suite, name);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function compare(fault) {
  const original = isolated(fault, 'verify.test.mjs', 'Scope-Sha 对顺序不敏感');
  const generated = isolated(fault, 'generated-paths.test.mjs', '生成路径组合');
  return { fault, original: original.detected, generated: generated.detected, example: generated.example };
}

const selected = process.argv.slice(2);
if (selected.length > 1 || (selected.length && !faults.has(selected[0]))) {
  console.error('用法：node tools/path-trial.mjs [' + [...faults.keys()].join('|') + ']');
  process.exitCode = 2;
} else {
  const rows = ['clean', ...(selected.length ? selected : faults.keys())].map(compare);
  const ok = !rows[0].original && !rows[0].generated && rows.slice(1).every(row => row.generated && row.example);
  console.log(JSON.stringify({ ok, rows }));
  process.exitCode = ok ? 0 : 1;
}
