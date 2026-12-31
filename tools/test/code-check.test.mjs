import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { baseRepo, scriptPath, sh, writeFile } from './helpers.mjs';

function check(cwd) {
  return spawnSync(process.execPath, [scriptPath('code-check.mjs')], { cwd, encoding: 'utf8' });
}

test('规范检查读取暂存区，不执行代码，按最近的暂存包区分模块', t => {
  const repo = baseRepo();
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  assert.equal(check(repo).status, 0);
  writeFile(repo, 'package.json', '{"type":"module"}');
  writeFile(repo, 'src/a b.js', 'export const a = 1;\nthrow Error("must not run");\n');
  writeFile(repo, 'src/sub/package.json', '{"type":"commonjs"}');
  writeFile(repo, 'src/sub/b.js', 'return;\n');
  writeFile(repo, 'other.cjs', 'return;\n');
  sh(repo, ['add', '--', 'src', 'package.json', 'other.cjs']);
  writeFile(repo, 'src/a b.js', 'invalid syntax!');
  writeFile(repo, 'package.json', '{}');
  const before = sh(repo, ['ls-files', '--stage']);
  const r = check(repo);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /checked=3/);
  assert.equal(sh(repo, ['ls-files', '--stage']), before);
});

test('规范检查定位暂存语法、BOM、CRLF 和非法 UTF-8，不被工作树修正掩盖', t => {
  const repo = baseRepo();
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  writeFile(repo, 'bad.mjs', 'const = ;\n');
  writeFile(repo, 'bom.js', '\uFEFFlet a;\n');
  writeFile(repo, 'cr.cjs', 'let a;\r\n');
  writeFile(repo, 'bytes.js', Buffer.from([0xff]));
  sh(repo, ['add', '--', 'bad.mjs', 'bom.js', 'cr.cjs', 'bytes.js']);
  writeFile(repo, 'bad.mjs', 'const a = 1;\n');
  const r = check(repo);
  assert.equal(r.status, 1);
  for (const issue of ['bad.mjs SYNTAX', 'bom.js BOM', 'cr.cjs CR', 'bytes.js UTF8']) {
    assert.ok(r.stderr.includes(issue), r.stderr);
  }
});
