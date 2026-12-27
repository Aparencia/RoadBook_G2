// tools/test/release.test.mjs · 发布证据链：绿、负控与只读
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { headSha, makeRepo, runCli, scriptPath, sh, writeFile } from './helpers.mjs';

const RELEASE = scriptPath('release.mjs');
const TAG = 'v1.0.0';

function stateText({ current = '无（R-001 已发布）', next = '待意图', version = 'v1.0.0', anchor = 'v1.0.0' } = {}) {
  return [
    '# STATE.md',
    '',
    '## 裁决区（人）',
    '',
    `- 当前需求：${current}`,
    `- 下一步：${next}`,
    `- 版本：${version}（本笔发布，tag 指向本笔）`,
    `- 锚点：${anchor}（tag 指向本笔）`,
    '',
    '## 记录区（agent）',
    '',
    '- 圈状态：R-001 released',
    '',
  ].join('\n');
}

function changelogText({ rollback = true, section = true } = {}) {
  if (!section) {
    return [
      '# CHANGELOG',
      '',
      '## [0.9.0] - 2026-12-14',
      '',
      '### 回滚',
      '',
      '- `git revert --no-commit v0.8.0..v0.9.0`，检查后提交。',
      '',
    ].join('\n');
  }
  const lines = ['# CHANGELOG', '', '## [1.0.0] - 2026-12-14', '', '### 新增', '- 测试', ''];
  if (rollback) lines.push('### 回滚', '', '- `git revert --no-commit v0.9.0..v1.0.0`，检查后提交。', '');
  return lines.join('\n');
}

function commit(repo, files, subject) {
  for (const [rel, content] of Object.entries(files)) {
    if (content === null) fs.rmSync(path.join(repo, rel), { force: true });
    else writeFile(repo, rel, content);
  }
  sh(repo, ['add', '-A']);
  sh(repo, ['commit', '-qm', subject]);
  return headSha(repo);
}

function releaseRepo({
  annotated = true,
  keepSpec = false,
  rollback = true,
  section = true,
  lateCode = false,
  stateNext = '待意图',
  stateVersion = 'v1.0.0',
  stateAnchor = stateVersion,
  card = true,
  hashInTag = true,
} = {}) {
  const repo = makeRepo();
  const base = commit(
    repo,
    {
      'AGENTS.md': '# AGENTS\n',
      'PROCESS.md': '# PROCESS\n',
      'README.md': '# README\n',
      'IDEAS.md': '# IDEAS\n',
      'CHANGELOG.md': '# CHANGELOG\n',
      'STATE.md': stateText({ current: 'R-001', next: 'R-001 建设', version: 'v0.9.0', anchor: 'v0.9.0' }),
      'tools/x.mjs': 'export const x = 1\n',
      'docs/specs/R-001.md': '# R-001 测试需求\n\n状态：approved\n',
      'docs/reviews/R-001.md': '# R-001 审查\n',
    },
    'base',
  );
  const reviewHead = base;

  if (lateCode) commit(repo, { 'tools/late.mjs': 'export const late = 1\n' }, 'late code');

  const release = commit(
    repo,
    {
      'CHANGELOG.md': changelogText({ rollback, section }),
      'STATE.md': stateText({ next: stateNext, version: stateVersion, anchor: stateAnchor }),
      'README.md': '# README v1.0.0\n',
      'IDEAS.md': '# IDEAS\n\n| 1.0.0 |\n',
      'docs/specs/R-001.md': keepSpec ? '# R-001 测试需求\n' : null,
      'docs/reviews/R-001.md': null,
    },
    'release',
  );

  const message = [
    card ? 'v1.0.0 R-001 测试发布' : 'v1.0.0 测试发布',
    '',
    hashInTag ? `发布提交: ${release}` : `发布提交: ${release.slice(0, 7)}`,
    '门禁: gate=0 tests=1/1',
    '回滚: git revert --no-commit v0.9.0..v1.0.0',
  ].join('\n');
  if (annotated) sh(repo, ['tag', '-a', TAG, '-m', message]);
  else sh(repo, ['tag', TAG, release]);

  return { repo, reviewHead, release, tag: TAG };
}

function releaseJson(repo, reviewedHead, extra = []) {
  const result = runCli(RELEASE, [
    'check',
    '--tag',
    TAG,
    '--reviewed-head',
    reviewedHead,
    '--cwd',
    repo,
    '--json',
    ...extra,
  ]);
  const text = result.stdout.trim();
  return { ...result, data: text ? JSON.parse(text) : null };
}

function releaseText(repo, reviewedHead, extra = []) {
  return runCli(RELEASE, [
    'check',
    '--tag',
    TAG,
    '--reviewed-head',
    reviewedHead,
    '--cwd',
    repo,
    ...extra,
  ]);
}

test('绿：注解 tag、process 空、CHANGELOG 回滚、审查头、STATE；bundle 跳过', () => {
  const { repo, reviewHead } = releaseRepo();

  const { status, data } = releaseJson(repo, reviewHead);
  assert.equal(status, 0);
  assert.equal(data.ok, true);
  assert.equal(data.tag, TAG);
  assert.equal(data.card, 'R-001');
  assert.equal(data.releaseCommit, headSha(repo));
  assert.equal(data.checks.length, 6);

  const byKey = Object.fromEntries(data.checks.map((check) => [check.key, check.state]));
  assert.deepEqual(byKey, {
    tag: 'pass',
    process: 'pass',
    changelog: 'pass',
    'review-head': 'pass',
    state: 'pass',
    bundle: 'skip',
  });

  const terminal = releaseText(repo, reviewHead);
  assert.equal(terminal.status, 0);
  assert.match(terminal.stdout, /\[绿\] tag/);
  assert.match(terminal.stdout, /\[绿\] process/);
  assert.match(terminal.stdout, /\[绿\] changelog/);
  assert.match(terminal.stdout, /\[绿\] review-head/);
  assert.match(terminal.stdout, /\[绿\] state/);
  assert.match(terminal.stdout, /\[跳过\] bundle/);
  assert.match(terminal.stdout, /release check = 0/);
});

test('红：轻量 tag', () => {
  const { repo, reviewHead } = releaseRepo({ annotated: false });
  const { status, data } = releaseJson(repo, reviewHead);
  assert.equal(status, 1);
  assert.equal(data.ok, false);
  const tag = data.checks.find((check) => check.key === 'tag');
  assert.equal(tag.state, 'fail');
  assert.match(tag.detail, /轻量|注解/);
  assert.equal(data.checks.find((check) => check.key === 'process').state, 'skip');
});

test('红：tag 树 process 非空', () => {
  const { repo, reviewHead } = releaseRepo({ keepSpec: true });
  const { status, data } = releaseJson(repo, reviewHead);
  assert.equal(status, 1);
  const process = data.checks.find((check) => check.key === 'process');
  assert.equal(process.state, 'fail');
  assert.match(process.detail, /docs\/specs\/R-001\.md/);
});

test('红：CHANGELOG 缺回滚节', () => {
  const { repo, reviewHead } = releaseRepo({ rollback: false });
  const { status, data } = releaseJson(repo, reviewHead);
  assert.equal(status, 1);
  const changelog = data.checks.find((check) => check.key === 'changelog');
  assert.equal(changelog.state, 'fail');
  assert.match(changelog.detail, /回滚/);
});

test('红：CHANGELOG 缺本节', () => {
  const { repo, reviewHead } = releaseRepo({ section: false });
  const { status, data } = releaseJson(repo, reviewHead);
  assert.equal(status, 1);
  const changelog = data.checks.find((check) => check.key === 'changelog');
  assert.equal(changelog.state, 'fail');
  assert.match(changelog.detail, /缺 ## \[1\.0\.0\] 节/);
  assert.equal(data.code, 'CHECKS_FAILED');
  assert.match(data.message, /1 项红/);
});

test('红：tag 注解缺 Card', () => {
  const { repo, reviewHead } = releaseRepo({ card: false });
  const { status, data } = releaseJson(repo, reviewHead);
  assert.equal(status, 1);
  const tag = data.checks.find((check) => check.key === 'tag');
  assert.equal(tag.state, 'fail');
  assert.match(tag.detail, /缺 R-xxx/);
});

test('红：tag 注解缺全哈希', () => {
  const { repo, reviewHead } = releaseRepo({ hashInTag: false });
  const { status, data } = releaseJson(repo, reviewHead);
  assert.equal(status, 1);
  const tag = data.checks.find((check) => check.key === 'tag');
  assert.equal(tag.state, 'fail');
  assert.match(tag.detail, /缺发布提交全哈希/);
});

test('红：审查头后改代码', () => {
  const { repo, reviewHead } = releaseRepo({ lateCode: true });
  const { status, data } = releaseJson(repo, reviewHead);
  assert.equal(status, 1);
  const review = data.checks.find((check) => check.key === 'review-head');
  assert.equal(review.state, 'fail');
  assert.match(review.detail, /tools\/late\.mjs/);
});

test('红：审查头非祖先或不可解析', () => {
  const first = releaseRepo();
  const after = commit(first.repo, { 'tools/after.mjs': 'export const after = 1\n' }, 'after tag');
  const nonAncestor = releaseJson(first.repo, after);
  assert.equal(nonAncestor.status, 1);
  const nonAncestorCheck = nonAncestor.data.checks.find((check) => check.key === 'review-head');
  assert.equal(nonAncestorCheck.state, 'fail');
  assert.match(nonAncestorCheck.detail, /不是 v1\.0\.0 的祖先/);

  const second = releaseRepo();
  const unresolvable = releaseJson(second.repo, '0'.repeat(40));
  assert.equal(unresolvable.status, 1);
  const unresolvableCheck = unresolvable.data.checks.find((check) => check.key === 'review-head');
  assert.equal(unresolvableCheck.state, 'fail');
  assert.match(unresolvableCheck.detail, /不可解析/);
});

test('红：STATE 下一步非法', () => {
  const { repo, reviewHead } = releaseRepo({ stateNext: '继续优化' });
  const { status, data } = releaseJson(repo, reviewHead);
  assert.equal(status, 1);
  const state = data.checks.find((check) => check.key === 'state');
  assert.equal(state.state, 'fail');
  assert.match(state.detail, /继续优化/);
});

test('红：仅 STATE 锚点错误', () => {
  const { repo, reviewHead } = releaseRepo({ stateAnchor: 'v0.9.0' });
  const { status, data } = releaseJson(repo, reviewHead);
  assert.equal(status, 1);
  assert.match(data.checks.find(c => c.key === 'state').detail, /锚点/);
});

test('红：STATE 版本/锚点不符', () => {
  const { repo, reviewHead } = releaseRepo({ stateVersion: 'v0.9.0' });
  const { status, data } = releaseJson(repo, reviewHead);
  assert.equal(status, 1);
  const state = data.checks.find((check) => check.key === 'state');
  assert.equal(state.state, 'fail');
  assert.match(state.detail, /版本/);
});

test('红：STATE 版本后缀不算命中', () => {
  const { repo, reviewHead } = releaseRepo({ stateVersion: 'v1.0.0-rc1' });
  const { status, data } = releaseJson(repo, reviewHead);
  assert.equal(status, 1);
  const state = data.checks.find((check) => check.key === 'state');
  assert.equal(state.state, 'fail');
  assert.match(state.detail, /版本/);
});

test('bundle：verify 通过则绿，缺文件则红', () => {
  const { repo, reviewHead } = releaseRepo();
  const bundle = path.join(repo, '.git', 'release.bundle');
  sh(repo, ['bundle', 'create', bundle, '--all']);

  const ok = releaseJson(repo, reviewHead, ['--bundle', bundle]);
  assert.equal(ok.status, 0);
  assert.equal(ok.data.checks.find((check) => check.key === 'bundle').state, 'pass');

  const missing = path.join(repo, '.git', 'nope.bundle');
  const bad = releaseJson(repo, reviewHead, ['--bundle', missing]);
  assert.equal(bad.status, 1);
  assert.equal(bad.data.checks.find((check) => check.key === 'bundle').state, 'fail');

  const corrupt = path.join(repo, '.git', 'corrupt.bundle');
  fs.writeFileSync(corrupt, 'not a bundle\n');
  const badVerify = releaseJson(repo, reviewHead, ['--bundle', corrupt]);
  assert.equal(badVerify.status, 1);
  assert.equal(badVerify.data.checks.find((check) => check.key === 'bundle').state, 'fail');
});

test('bundle：只含后缀 tag 不算命中', () => {
  const { repo, reviewHead, release } = releaseRepo();
  sh(repo, ['tag', 'v1.0.0-rc1', release]);
  const bundle = path.join(repo, '.git', 'rc.bundle');
  sh(repo, ['bundle', 'create', bundle, 'refs/tags/v1.0.0-rc1']);

  const result = releaseJson(repo, reviewHead, ['--bundle', bundle]);
  assert.equal(result.status, 1);
  const check = result.data.checks.find((item) => item.key === 'bundle');
  assert.equal(check.state, 'fail');
  assert.match(check.detail, /不含 refs\/tags\/v1\.0\.0/);
});

test('只读：运行前后 git status 不变', () => {
  const { repo, reviewHead } = releaseRepo();
  const before = sh(repo, ['status', '--porcelain']);
  const result = releaseText(repo, reviewHead);
  assert.equal(result.status, 0);
  const after = sh(repo, ['status', '--porcelain']);
  assert.equal(after, before);
});

test('负控：注入一次写盘，只读前后快照会红', () => {
  const { repo, reviewHead } = releaseRepo();
  const toolsDir = path.dirname(RELEASE);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-release-mut-'));
  fs.cpSync(path.join(toolsDir, 'lib'), path.join(tmp, 'lib'), { recursive: true });

  const source = fs
    .readFileSync(RELEASE, 'utf8')
    .replace("import path from 'node:path';", "import fs from 'node:fs';\nimport path from 'node:path';")
    .replace(
      'export function main(argv) {',
      "export function main(argv) {\n  fs.writeFileSync(path.join(process.cwd(), '.release-mut'), 'x');",
    );
  fs.writeFileSync(path.join(tmp, 'release.mjs'), source);

  const before = sh(repo, ['status', '--porcelain']);
  const result = spawnSync(
    process.execPath,
    [path.join(tmp, 'release.mjs'), 'check', '--tag', TAG, '--reviewed-head', reviewHead, '--cwd', repo],
    { cwd: repo, encoding: 'utf8' },
  );
  const after = sh(repo, ['status', '--porcelain']);
  assert.equal(result.status, 0);
  assert.equal(fs.existsSync(path.join(repo, '.release-mut')), true);
  assert.notEqual(after, before);
  assert.match(after, /\.release-mut/);

  fs.rmSync(path.join(repo, '.release-mut'), { force: true });
  fs.rmSync(tmp, { recursive: true, force: true });

  const beforeClean = sh(repo, ['status', '--porcelain']);
  const clean = releaseText(repo, reviewHead);
  const afterClean = sh(repo, ['status', '--porcelain']);
  assert.equal(clean.status, 0);
  assert.equal(fs.existsSync(path.join(repo, '.release-mut')), false);
  assert.equal(afterClean, beforeClean);
});

test('用法：缺 --reviewed-head 退出 2；--help 退出 0', () => {
  const missing = runCli(RELEASE, ['check', '--tag', TAG]);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /--reviewed-head/);

  const help = runCli(RELEASE, ['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /release\.mjs check/);
});
