#!/usr/bin/env node
// 仅检查暂存的 JavaScript 文件。按对象 ID 读内容，不导入待检模块。
import { spawnSync } from 'node:child_process';
import { posix } from 'node:path';
import { gitBuffer, gitZ, repoRoot } from './lib/git.mjs';

function list(cwd, args) {
  const r = gitZ(args, { cwd });
  if (r.code !== 0) throw new Error(r.err);
  return r.parts;
}

function blob(cwd, oid) {
  const r = gitBuffer(['cat-file', 'blob', oid], { cwd });
  if (r.code !== 0) throw new Error(r.err);
  return r.out;
}

function inputType(file, packages) {
  if (file.endsWith('.mjs')) return 'module';
  if (file.endsWith('.cjs')) return 'commonjs';
  for (let dir = posix.dirname(file); ; dir = posix.dirname(dir)) {
    const manifest = posix.join(dir, 'package.json');
    if (packages.has(manifest)) return packages.get(manifest)();
    if (dir === '.' || posix.basename(dir) === 'node_modules') return 'commonjs';
  }
}

function check(bytes, type) {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return 'UTF8';
  }
  if (bytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))) return 'BOM';
  if (bytes.includes(13)) return 'CR';
  const r = spawnSync(process.execPath, ['--check', '--input-type=' + type], {
    input: bytes, encoding: 'utf8', windowsHide: true,
  });
  if (r.error) throw r.error;
  if (r.status !== 0) return 'SYNTAX ' + r.stderr.trim();
}

function main() {
  const cwd = repoRoot(process.cwd());
  if (!cwd) throw new Error('需要 Git 工作树');
  const changed = new Set(list(cwd, ['diff', '--cached', '--no-renames', '--name-only', '-z']));
  const packages = new Map();
  const sources = [];
  for (const entry of list(cwd, ['ls-files', '--stage', '-z'])) {
    const tab = entry.indexOf('\t');
    const [mode, oid, stage] = entry.slice(0, tab).split(' ');
    const file = entry.slice(tab + 1);
    if (stage !== '0') throw new Error('未解决的索引冲突：' + file);
    if (!mode.startsWith('100')) continue;
    if (posix.basename(file) === 'package.json') {
      let type;
      packages.set(file, () => {
        if (type) return type;
        const manifest = JSON.parse(blob(cwd, oid).toString('utf8'));
        type = manifest.type === 'module' ? 'module' : 'commonjs';
        return type;
      });
    }
    if (changed.has(file) && /\.[cm]?js$/.test(file)) sources.push({ file, oid });
  }
  let failed = 0;
  for (const { file, oid } of sources) {
    const issue = check(blob(cwd, oid), inputType(file, packages));
    if (issue) {
      console.error(file, issue);
      failed++;
    }
  }
  console.log(`code-check checked=${sources.length} failed=${failed}`);
  return failed ? 1 : 0;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
