// tools/test/helpers.mjs · 测试共用夹具
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function sh(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    },
  });
}

export function makeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-'));
  sh(dir, ['init', '-q', '.']);
  sh(dir, ['config', 'user.email', 'test@example.invalid']);
  sh(dir, ['config', 'user.name', 'test']);
  sh(dir, ['config', 'core.autocrlf', 'false']);
  sh(dir, ['config', 'commit.gpgsign', 'false']);
  sh(dir, ['config', 'tag.gpgsign', 'false']);
  return dir;
}

export function writeFile(repo, rel, content = 'x\n') {
  const abs = path.join(repo, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
}

export function headSha(repo) {
  const r = spawnSync('git', ['rev-parse', '--verify', '--quiet', 'HEAD'], { cwd: repo, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

export function scriptPath(name) {
  return fileURLToPath(new URL(`../${name}`, import.meta.url));
}

export function runCli(script, args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

export function writeManifest(repo, paths) {
  const file = path.join(repo, '.git', `manifest-${Date.now()}-${Math.random().toString(16).slice(2)}.txt`);
  fs.writeFileSync(file, paths.join('\n') + '\n');
  return file;
}

/** 建一个带首笔提交的仓库；首笔只放 files 里的文件 */
export function baseRepo(files = ['a.txt']) {
  const repo = makeRepo();
  for (const file of files) writeFile(repo, file, 'one\n');
  sh(repo, ['add', '--', ...files]);
  sh(repo, ['commit', '-qm', 'base']);
  return repo;
}
