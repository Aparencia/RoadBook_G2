// tools/test/archive-integration.test.mjs · R-010 发布校验、bundle 与 flow 的归档接入
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { headSha, makeRepo, runCli, scriptPath, sh, writeFile } from './helpers.mjs';

const ARCHIVE = scriptPath('archive.mjs');
const RELEASE = scriptPath('release.mjs');
const FLOW = scriptPath('flow.mjs');

function commit(repo, files, subject, trailers = []) {
  for (const [rel, content] of Object.entries(files)) {
    if (content === null) fs.rmSync(path.join(repo, rel), { force: true });
    else writeFile(repo, rel, content);
  }
  sh(repo, ['add', '-A']);
  if (trailers.length === 0) {
    sh(repo, ['commit', '-qm', subject]);
  } else {
    const file = path.join(repo, '.git', `msg-${Date.now()}-${Math.random().toString(16).slice(2)}.txt`);
    fs.writeFileSync(file, `${subject}\n\n${trailers.join('\n')}\n`);
    try {
      sh(repo, ['commit', '-q', '-F', file]);
    } finally {
      fs.rmSync(file, { force: true });
    }
  }
  return headSha(repo);
}

function archiveJson(repo, args) {
  const result = runCli(ARCHIVE, [...args, '--cwd', repo, '--json']);
  const text = result.stdout.trim();
  return { ...result, data: text ? JSON.parse(text) : null };
}

function releaseJson(repo, reviewedHead, extra = []) {
  const result = runCli(RELEASE, [
    'check',
    '--tag',
    'v0.10.0',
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

function stateText(version, next, current) {
  return [
    '# STATE.md',
    '',
    '## 裁决区（人）',
    '',
    `- 当前需求：${current}`,
    `- 下一步：${next}`,
    `- 版本：${version}（本笔发布，tag 指向本笔）`,
    `- 锚点：${version}`,
    '',
    '## 记录区（agent）',
    '',
    '- 圈状态：released',
    '',
  ].join('\n');
}

function changelogText(version) {
  return [
    '# CHANGELOG',
    '',
    `## [${version.replace(/^v/, '')}] - 2026-12-23`,
    '',
    '### 新增',
    '',
    '- R-010 归档分支与可追溯发布（R-010）',
    '',
    '### 回滚',
    '',
    `- \`git revert --no-commit v0.9.0..${version}\`，检查后提交。`,
    '',
  ].join('\n');
}

/**
 * 构造一个主分支发布夹具：定稿文档 → 归档 → 发布提交（删过程文档）→ 注解 tag。
 * withTool=true 时含 tools/archive.mjs 标记，使 release check 对 v0.10.0 启用归档检查。
 */
function releaseRepo({
  version = 'v0.10.0',
  card = 'R-010',
  withArchive = true,
  docsInTag = true,
  withTool = true,
  prior = false,
  bundle = false,
} = {}) {
  const repo = makeRepo();
  const initial = {
    'AGENTS.md': '# AGENTS\n',
    'PROCESS.md': '# PROCESS\n',
    'CHANGELOG.md': changelogText('v0.9.0'),
    'STATE.md': stateText('v0.9.0', `${card} 建设`, card),
    'README.md': '# README\n',
    'IDEAS.md': '# IDEAS\n',
    'tools/x.mjs': 'export const x = 1\n',
    [`docs/specs/${card}.md`]: `# ${card} 测试需求\n\n状态：approved\n`,
    [`docs/reviews/${card}.md`]: `# ${card} 审查\n\n结论：must-fix 0。\n`,
  };
  if (withTool) initial['tools/archive.mjs'] = '// R-010 archive tool marker for release check fixtures\n';
  if (prior) {
    initial['docs/specs/R-009.md'] = '# R-009 旧需求\n';
    initial['docs/reviews/R-009.md'] = '# R-009 旧审查\n';
  }
  const reviewHead = commit(repo, initial, 'final docs + code');

  let previousDocsCommit = null;
  if (withArchive && prior) {
    const old = archiveJson(repo, ['export', '--card', 'R-009', '--version', 'v0.9.0', '--source', reviewHead]);
    assert.equal(old.status, 0, old.stderr || old.stdout);
    previousDocsCommit = old.data.docsCommit;
  }
  let docsCommit = null;
  if (withArchive) {
    const exported = archiveJson(repo, [
      'export',
      '--card',
      card,
      '--version',
      version,
      '--source',
      reviewHead,
    ]);
    assert.equal(exported.status, 0, exported.stderr || exported.stdout);
    docsCommit = exported.data.docsCommit;
  }

  const releaseFiles = {
    'CHANGELOG.md': changelogText(version),
    'STATE.md': stateText(version, '待意图', card),
    'README.md': '# README released\n',
    'IDEAS.md': '# IDEAS updated\n',
    [`docs/specs/${card}.md`]: null,
    [`docs/reviews/${card}.md`]: null,
  };
  if (prior) {
    releaseFiles['docs/specs/R-009.md'] = null;
    releaseFiles['docs/reviews/R-009.md'] = null;
  }
  const release = commit(repo, releaseFiles, `${card}.8 chore(release): release ${version}`, [
    `Roadbook-Card: ${card}`,
    `Roadbook-Batch: ${card}.8`,
  ]);
  const message = [
    `${version} ${card} 归档发布`,
    '',
    `发布提交: ${release}`,
    docsInTag && docsCommit ? `Docs-Commit: ${docsCommit}` : null,
    `回滚: git revert --no-commit v0.9.0..${version}`,
  ]
    .filter(Boolean)
    .join('\n');
  sh(repo, ['tag', '-a', version, '-m', message, release]);

  let bundlePath = null;
  if (bundle) {
    bundlePath = path.join(repo, '.git', `release-${version}.bundle`);
    sh(repo, ['bundle', 'create', bundlePath, '--all']);
  }
  return { repo, reviewHead, release, docsCommit, previousDocsCommit, bundlePath };
}

function byKey(data) {
  return Object.fromEntries(data.checks.map((check) => [check.key, check.state]));
}

test('绿：v0.10.0 发布检查七项含 archive 与含归档的 bundle；flow 给出归档定位', () => {
  const { repo, reviewHead, docsCommit, bundlePath } = releaseRepo({ bundle: true });
  const beforeStatus = sh(repo, ['status', '--porcelain']);
  const checked = releaseJson(repo, reviewHead, ['--bundle', bundlePath]);
  assert.equal(checked.status, 0, JSON.stringify(checked.data));
  assert.equal(checked.data.ok, true);
  assert.equal(checked.data.checks.length, 7);
  assert.deepEqual(byKey(checked.data), {
    tag: 'pass',
    process: 'pass',
    changelog: 'pass',
    'review-head': 'pass',
    archive: 'pass',
    state: 'pass',
    bundle: 'pass',
  });
  const archiveCheck = checked.data.checks.find((check) => check.key === 'archive');
  assert.match(archiveCheck.detail, /R-010 v0\.10\.0/);
  assert.match(archiveCheck.detail, /Docs-Commit/);
  const bundleCheck = checked.data.checks.find((check) => check.key === 'bundle');
  assert.match(bundleCheck.detail, /docs-archive/);

  const flow = runCli(FLOW, ['--card', 'R-010', '--cwd', repo, '--json']);
  assert.equal(flow.status, 0, flow.stderr);
  const data = JSON.parse(flow.stdout);
  assert.equal(data.stage, '已交付');
  assert.deepEqual(data.missing, []);
  assert.deepEqual(data.archive, {
    ref: 'docs-archive',
    path: 'R-010',
    docsCommit,
    version: 'v0.10.0',
  });
  const text = runCli(FLOW, ['--card', 'R-010', '--cwd', repo]);
  assert.equal(text.status, 0);
  assert.match(text.stdout, /归档：docs-archive@/);
  assert.match(text.stdout, /node tools\/archive\.mjs show --card R-010/);
  assert.equal(sh(repo, ['status', '--porcelain']), beforeStatus);
});

test('红：tag 缺 Docs-Commit 时 archive 与 bundle 都判红', () => {
  const { repo, reviewHead, bundlePath } = releaseRepo({ docsInTag: false, bundle: true });
  const checked = releaseJson(repo, reviewHead, ['--bundle', bundlePath]);
  assert.equal(checked.status, 1);
  const keys = byKey(checked.data);
  assert.equal(keys.archive, 'fail');
  assert.equal(keys.bundle, 'fail');
  const archiveCheck = checked.data.checks.find((check) => check.key === 'archive');
  assert.match(archiveCheck.detail, /DOCS_COMMIT_MISSING/);
  const bundleCheck = checked.data.checks.find((check) => check.key === 'bundle');
  assert.match(bundleCheck.detail, /Docs-Commit/);
});

test('红：归档文件被篡改后 release check 的 archive 项判红', () => {
  const { repo, reviewHead, docsCommit } = releaseRepo();
  const main = sh(repo, ['symbolic-ref', '--short', 'HEAD']).trim();
  sh(repo, ['checkout', '-q', 'docs-archive']);
  writeFile(repo, 'R-010/spec.md', '# tampered\n');
  sh(repo, ['add', '--', 'R-010/spec.md']);
  sh(repo, ['commit', '-qm', 'tamper archive spec']);
  sh(repo, ['checkout', '-q', main]);
  assert.notEqual(headSha(repo), docsCommit);
  const checked = releaseJson(repo, reviewHead);
  assert.equal(checked.status, 1);
  assert.equal(byKey(checked.data).archive, 'fail');
  const archiveCheck = checked.data.checks.find((check) => check.key === 'archive');
  assert.match(archiveCheck.detail, /ARCHIVE_FILE_MISMATCH/);
});

test('bundle 负控：缺 docs-archive 或归档头早于 Docs-Commit 均判红', () => {
  const single = releaseRepo({ bundle: true });
  const tagOnly = path.join(single.repo, '.git', 'tag-only.bundle');
  sh(single.repo, ['bundle', 'create', tagOnly, 'refs/tags/v0.10.0']);
  const missingRef = releaseJson(single.repo, single.reviewHead, ['--bundle', tagOnly]);
  assert.equal(missingRef.status, 1);
  assert.equal(byKey(missingRef.data).archive, 'pass');
  assert.equal(byKey(missingRef.data).bundle, 'fail');
  assert.match(
    missingRef.data.checks.find((check) => check.key === 'bundle').detail,
    /不含 refs\/heads\/docs-archive/,
  );

  const two = releaseRepo({ prior: true, bundle: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-archive-bundle-'));
  try {
    const bare = path.join(tmp, 'repo.git');
    sh(tmp, ['clone', '-q', '--bare', two.repo, bare]);
    sh(bare, ['update-ref', 'refs/heads/docs-archive', two.previousDocsCommit]);
    const oldBundle = path.join(tmp, 'old-head.bundle');
    sh(bare, ['bundle', 'create', oldBundle, '--all']);
    const oldHead = releaseJson(two.repo, two.reviewHead, ['--bundle', oldBundle]);
    assert.equal(oldHead.status, 1);
    assert.equal(byKey(oldHead.data).archive, 'pass');
    assert.equal(byKey(oldHead.data).bundle, 'fail');
    assert.match(
      oldHead.data.checks.find((check) => check.key === 'bundle').detail,
      /不包含 Docs-Commit/,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('旧版本 v0.9.0 不新增 archive 检查；flow 缺档案仍已交付且 archive 为 null', () => {
  const old = releaseRepo({
    version: 'v0.9.0',
    card: 'R-009',
    withArchive: false,
    docsInTag: false,
    withTool: true,
  });
  const result = runCli(RELEASE, [
    'check',
    '--tag',
    'v0.9.0',
    '--reviewed-head',
    old.reviewHead,
    '--cwd',
    old.repo,
    '--json',
  ]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const data = JSON.parse(result.stdout);
  assert.equal(data.checks.length, 6);
  assert.equal(data.checks.some((check) => check.key === 'archive'), false);

  const flow = runCli(FLOW, ['--card', 'R-009', '--cwd', old.repo, '--json']);
  assert.equal(flow.status, 0, flow.stderr);
  const payload = JSON.parse(flow.stdout);
  assert.equal(payload.stage, '已交付');
  assert.deepEqual(payload.missing, []);
  assert.equal(payload.archive, null);
  const text = runCli(FLOW, ['--card', 'R-009', '--cwd', old.repo]);
  assert.match(text.stdout, /归档：未找到对应版本的档案（仅提示，不影响阶段）/);
});

test('审查回归 M5：带 prerequisite 的 thin bundle 不能借外层对象库判绿', () => {
  const { repo, reviewHead, docsCommit } = releaseRepo();
  // 造一个 docs-archive 新 tip C2（同一棵树、父为 Docs-Commit C1）；归档记录仍指向 C1。
  const tree = sh(repo, ['rev-parse', `${docsCommit}^{tree}`]).trim();
  const c2 = sh(repo, ['commit-tree', tree, '-p', docsCommit, '-m', 'extra archive commit']).trim();
  sh(repo, ['update-ref', 'refs/heads/docs-archive', c2, docsCommit]);
  const thin = path.join(repo, '.git', 'thin.bundle');
  sh(repo, ['bundle', 'create', thin, 'refs/tags/v0.10.0', 'refs/heads/docs-archive', `^${docsCommit}`]);

  const checked = releaseJson(repo, reviewHead, ['--bundle', thin]);
  assert.equal(checked.status, 1, JSON.stringify(checked.data));
  assert.equal(byKey(checked.data).archive, 'pass');
  assert.equal(byKey(checked.data).bundle, 'fail');
  assert.match(
    checked.data.checks.find((check) => check.key === 'bundle').detail,
    /隔离 verify 失败/,
  );
});

test('审查回归 R2-S1：系统临时目录不可用时 bundle 校验受控失败，不抛 ENOENT/退出 2', () => {
  const { repo, reviewHead, bundlePath } = releaseRepo({ bundle: true });
  const missingTemp = path.join(os.tmpdir(), `rb-missing-temp-${process.pid}-${Date.now()}`);
  const result = spawnSync(
    process.execPath,
    [
      RELEASE,
      'check',
      '--tag',
      'v0.10.0',
      '--reviewed-head',
      reviewHead,
      '--bundle',
      bundlePath,
      '--cwd',
      repo,
      '--json',
    ],
    { encoding: 'utf8', env: { ...process.env, TEMP: missingTemp, TMP: missingTemp } },
  );
  assert.equal(result.status, 1, result.stderr || result.stdout);
  const data = JSON.parse(result.stdout.trim());
  assert.equal(data.ok, false);
  const bundle = data.checks.find((check) => check.key === 'bundle');
  assert.equal(bundle.state, 'fail');
  assert.match(bundle.detail, /无法创建临时隔离目录/);
  assert.equal(data.checks.find((check) => check.key === 'archive').state, 'pass');
});
