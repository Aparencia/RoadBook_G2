// tools/test/archive.test.mjs · R-010 归档分支：只读、写入、回填多源、冲突与篡改负控
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { headSha, makeRepo, runCli, scriptPath, sh, writeFile } from './helpers.mjs';

const ARCHIVE = scriptPath('archive.mjs');
const REF = 'refs/heads/docs-archive';

function commit(repo, files, subject) {
  for (const [rel, content] of Object.entries(files)) {
    if (content === null) fs.rmSync(path.join(repo, rel), { force: true });
    else writeFile(repo, rel, content);
  }
  sh(repo, ['add', '-A']);
  sh(repo, ['commit', '-qm', subject]);
  return headSha(repo);
}

function archiveCli(repo, args) {
  const result = runCli(ARCHIVE, [...args, '--cwd', repo]);
  let data = null;
  if (args.includes('--json') && result.stdout.trim()) data = JSON.parse(result.stdout.trim());
  return { ...result, data };
}

function gitShow(repo, rev, rel) {
  return sh(repo, ['show', `${rev}:${rel}`]);
}

function refSha(repo) {
  const r = spawnSync('git', ['rev-parse', '--verify', '--quiet', REF], { cwd: repo, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

function archiveCommits(repo) {
  const r = spawnSync('git', ['rev-list', '--reverse', REF], { cwd: repo, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim().split(/\r?\n/).filter(Boolean) : [];
}

function tag(repo, name, message, target) {
  sh(repo, ['tag', '-a', name, '-m', message, target]);
}

function message(card, release, docsCommit = null) {
  return [
    `${release} ${card} 测试发布`,
    '',
    `发布提交: ${release === 'v0.10.0' ? releaseCommit : releaseCommit}`,
    docsCommit ? `Docs-Commit: ${docsCommit}` : null,
    '回滚: git revert --no-commit v0.9.0..v0.10.0',
  ]
    .filter(Boolean)
    .join('\n');
}

let releaseCommit = '';

function fixture() {
  const repo = makeRepo();
  const source = commit(
    repo,
    {
      'README.md': '# fixture\n',
      'docs/specs/R-001.md': '# R-001 测试需求\n\n状态：approved\n',
      'docs/reviews/R-001.md': '# R-001 主审单\n\nmust-fix 0。\n',
      'docs/reviews/R-001-addendum.md': '# R-001 补审单\n\n补审通过。\n',
    },
    'source',
  );
  return { repo, source };
}

function exportOne(repo, { card = 'R-001', version = 'v0.10.0', sources }) {
  return archiveCli(repo, [
    'export',
    '--card',
    card,
    '--version',
    version,
    ...sources.flatMap((source) => ['--source', source]),
    '--json',
  ]);
}

test('导出：孤儿提交、清单和索引可核；主分支、主索引、工作树不变', () => {
  const { repo, source } = fixture();
  const beforeHead = headSha(repo);
  const beforeBranch = sh(repo, ['symbolic-ref', '--short', 'HEAD']).trim();
  const beforeFiles = sh(repo, ['ls-files']).trim();
  const beforeStatus = sh(repo, ['status', '--porcelain']);

  const r = exportOne(repo, { sources: [source] });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.equal(r.data.ok, true);
  assert.equal(r.data.code, 'CREATED');
  const docsCommit = r.data.docsCommit;
  assert.equal(refSha(repo), docsCommit);
  assert.equal(sh(repo, ['rev-list', '--parents', '-n', '1', docsCommit]).trim().split(/\s+/).length, 1);
  assert.equal(headSha(repo), beforeHead);
  assert.equal(sh(repo, ['symbolic-ref', '--short', 'HEAD']).trim(), beforeBranch);
  assert.equal(sh(repo, ['ls-files']).trim(), beforeFiles);
  assert.equal(sh(repo, ['status', '--porcelain']), beforeStatus);

  const tree = sh(repo, ['ls-tree', '-r', '--name-only', docsCommit]).trim().split(/\r?\n/).sort();
  assert.deepEqual(tree, [
    'R-001/manifest.json',
    'R-001/review-addendum.md',
    'R-001/review.md',
    'R-001/spec.md',
    'index.json',
  ]);

  const manifest = JSON.parse(gitShow(repo, docsCommit, 'R-001/manifest.json'));
  assert.equal(manifest.format, 1);
  assert.equal(manifest.card, 'R-001');
  assert.equal(manifest.version, 'v0.10.0');
  assert.deepEqual(manifest.sourceCommits, [source]);
  assert.deepEqual(
    manifest.files.map((f) => f.path),
    ['review-addendum.md', 'review.md', 'spec.md'],
  );
  for (const entry of manifest.files) {
    const body = gitShow(repo, docsCommit, `R-001/${entry.path}`);
    assert.equal(entry.sourceCommit, source);
    assert.equal(entry.bytes, Buffer.byteLength(body));
    assert.equal(entry.sha256, crypto.createHash('sha256').update(body).digest('hex'));
    assert.equal(entry.sourcePath, `docs/${entry.path === 'spec.md' ? 'specs' : 'reviews'}/R-001${entry.path === 'review.md' || entry.path === 'spec.md' ? '' : `-${entry.path.slice(7, -3)}`}.md`);
  }
  const index = JSON.parse(gitShow(repo, docsCommit, 'index.json'));
  assert.deepEqual(index, {
    format: 1,
    records: [{ card: 'R-001', version: 'v0.10.0', manifest: 'R-001/manifest.json', files: 3 }],
  });

  releaseCommit = source;
  tag(repo, 'v0.10.0', message('R-001', 'v0.10.0', docsCommit), source);
  const verified = archiveCli(repo, ['verify', '--tag', 'v0.10.0', '--json']);
  assert.equal(verified.status, 0, verified.stderr || verified.stdout);
  assert.equal(verified.data.ok, true);
  assert.equal(verified.data.backfilled, false);

  const shown = archiveCli(repo, ['show', '--card', 'R-001', '--file', 'spec.md']);
  assert.equal(shown.status, 0, shown.stderr);
  assert.equal(shown.stdout, gitShow(repo, docsCommit, 'R-001/spec.md'));
  assert.equal(shown.stdout, '# R-001 测试需求\n\n状态：approved\n');

  const listed = archiveCli(repo, ['list', '--json']);
  assert.equal(listed.status, 0);
  assert.equal(listed.data.exists, true);
  assert.equal(listed.data.tip, docsCommit);
  assert.equal(listed.data.records.length, 1);

  const beforeRefs = sh(repo, ['for-each-ref']).trim();
  const beforeStatus2 = sh(repo, ['status', '--porcelain']);
  assert.equal(archiveCli(repo, ['verify', '--all']).status, 0);
  assert.equal(archiveCli(repo, ['list', '--json']).status, 0);
  assert.equal(sh(repo, ['for-each-ref']).trim(), beforeRefs);
  assert.equal(sh(repo, ['status', '--porcelain']), beforeStatus2);
});

test('多源回填：R-008 式主审与补审分离；旧 tag 不要求 Docs-Commit', () => {
  const repo = makeRepo();
  const first = commit(
    repo,
    {
      'README.md': '# fixture\n',
      'docs/specs/R-001.md': '# 定稿需求\n',
      'docs/reviews/R-001.md': '# 主审\n',
    },
    'spec and review',
  );
  const second = commit(repo, { 'docs/reviews/R-001-addendum.md': '# 补审\n' }, 'addendum');
  releaseCommit = commit(
    repo,
    { 'docs/specs/R-001.md': null, 'docs/reviews/R-001.md': null, 'docs/reviews/R-001-addendum.md': null },
    'release delete docs',
  );
  tag(repo, 'v0.8.0', message('R-001', 'v0.8.0'), releaseCommit);

  const exported = exportOne(repo, { version: 'v0.8.0', sources: [first, second] });
  assert.equal(exported.status, 0, exported.stderr || exported.stdout);
  const manifest = JSON.parse(gitShow(repo, exported.data.docsCommit, 'R-001/manifest.json'));
  assert.deepEqual(manifest.sourceCommits, [first, second].sort());
  assert.equal(manifest.files.find((f) => f.path === 'spec.md').sourceCommit, first);
  assert.equal(manifest.files.find((f) => f.path === 'review-addendum.md').sourceCommit, second);

  const verified = archiveCli(repo, ['verify', '--tag', 'v0.8.0', '--json']);
  assert.equal(verified.status, 0, verified.stderr || verified.stdout);
  assert.equal(verified.data.ok, true);

  const shown = archiveCli(repo, ['show', '--card', 'R-001', '--file', 'review-addendum.md']);
  assert.equal(shown.status, 0);
  assert.equal(shown.stdout, '# 补审\n');
});

test('幂等：同输入重复导出返回 NOOP，不新增归档提交', () => {
  const { repo, source } = fixture();
  const first = exportOne(repo, { sources: [source] });
  assert.equal(first.status, 0);
  const second = exportOne(repo, { sources: [source] });
  assert.equal(second.status, 0, second.stderr || second.stdout);
  assert.equal(second.data.code, 'NOOP');
  assert.equal(second.data.docsCommit, first.data.docsCommit);
  assert.equal(archiveCommits(repo).length, 1);
  assert.equal(sh(repo, ['status', '--porcelain']), '');
});

test('冲突：同需求同版本内容不同退出 1，归档 ref 不变', () => {
  const { repo, source } = fixture();
  const first = exportOne(repo, { sources: [source] });
  assert.equal(first.status, 0);
  const oldRef = refSha(repo);
  const changed = commit(repo, { 'docs/specs/R-001.md': '# 被改过的定稿\n' }, 'change docs');
  const conflict = exportOne(repo, { sources: [changed] });
  assert.equal(conflict.status, 1);
  assert.equal(conflict.data.ok, false);
  assert.equal(conflict.data.code, 'ARCHIVE_CONFLICT');
  assert.equal(refSha(repo), oldRef);
  assert.equal(sh(repo, ['status', '--porcelain']), '');
});

test('冲突：其他需求占用同一版本号；同版本不同需求不能覆盖', () => {
  const repo = makeRepo();
  const source = commit(
    repo,
    {
      'docs/specs/R-001.md': '# one\n',
      'docs/reviews/R-001.md': '# one review\n',
      'docs/specs/R-002.md': '# two\n',
      'docs/reviews/R-002.md': '# two review\n',
    },
    'source',
  );
  assert.equal(exportOne(repo, { card: 'R-001', version: 'v0.10.0', sources: [source] }).status, 0);
  const oldRef = refSha(repo);
  const conflict = exportOne(repo, { card: 'R-002', version: 'v0.10.0', sources: [source] });
  assert.equal(conflict.status, 1);
  assert.equal(conflict.data.code, 'ARCHIVE_VERSION_CONFLICT');
  assert.equal(refSha(repo), oldRef);
});

test('源缺失或不完整：退出 1 并保持归档 ref 不存在', () => {
  const repo = makeRepo();
  const noDocs = commit(repo, { 'README.md': '# none\n' }, 'no docs');
  const incomplete = commit(repo, { 'docs/specs/R-001.md': '# only spec\n' }, 'only spec');
  const a = exportOne(repo, { sources: [noDocs] });
  assert.equal(a.status, 1);
  assert.equal(a.data.code, 'ARCHIVE_SOURCE_INCOMPLETE');
  const b = exportOne(repo, { sources: [incomplete] });
  assert.equal(b.status, 1);
  assert.equal(b.data.code, 'ARCHIVE_SOURCE_INCOMPLETE');
  assert.equal(refSha(repo), null);
  const unknown = exportOne(repo, { sources: ['0'.repeat(40)] });
  assert.equal(unknown.status, 1);
  assert.equal(unknown.data.code, 'ARCHIVE_SOURCE_UNRESOLVED');
  assert.equal(refSha(repo), null);
});

test('同源多提交文件冲突时拒绝合并', () => {
  const repo = makeRepo();
  const v1 = commit(
    repo,
    { 'docs/specs/R-001.md': '# v1\n', 'docs/reviews/R-001.md': '# review\n' },
    'v1',
  );
  const v2 = commit(repo, { 'docs/specs/R-001.md': '# v2\n' }, 'v2');
  const r = exportOne(repo, { sources: [v1, v2] });
  assert.equal(r.status, 1);
  assert.equal(r.data.code, 'ARCHIVE_SOURCE_CONFLICT');
  assert.equal(refSha(repo), null);
});

test('归档分支被检出时拒绝写 ref，不留半成品', () => {
  const { repo, source } = fixture();
  sh(repo, ['checkout', '-q', '-b', 'docs-archive']);
  const before = refSha(repo);
  const r = exportOne(repo, { sources: [source] });
  assert.equal(r.status, 1);
  assert.equal(r.data.code, 'ARCHIVE_CHECKED_OUT');
  assert.equal(refSha(repo), before);
});

test('归档分支在 linked worktree 被检出时同样拒绝写入', () => {
  const { repo, source } = fixture();
  sh(repo, ['branch', 'docs-archive']);
  const holder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-archive-wt-'));
  const wt = path.join(holder, 'checkout');
  try {
    sh(repo, ['worktree', 'add', '-q', wt, 'docs-archive']);
    const before = refSha(repo);
    const r = exportOne(repo, { sources: [source] });
    assert.equal(r.status, 1);
    assert.equal(r.data.code, 'ARCHIVE_CHECKED_OUT');
    assert.equal(refSha(repo), before);
    assert.equal(sh(repo, ['status', '--porcelain']), '');
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', wt], { cwd: repo, encoding: 'utf8' });
    fs.rmSync(holder, { recursive: true, force: true });
  }
});

test('篡改负控：归档文件、索引、manifest 任一被改动都判红', () => {
  const { repo, source } = fixture();
  const main = sh(repo, ['symbolic-ref', '--short', 'HEAD']).trim();
  const exported = exportOne(repo, { sources: [source] });
  assert.equal(exported.status, 0);
  const original = refSha(repo);
  releaseCommit = source;
  tag(repo, 'v0.10.0', message('R-001', 'v0.10.0', original), releaseCommit);

  const tamper = (rel, content) => {
    sh(repo, ['checkout', '-q', 'docs-archive']);
    fs.writeFileSync(path.join(repo, rel), content);
    sh(repo, ['add', '--', rel]);
    sh(repo, ['commit', '-qm', `tamper ${rel}`]);
    sh(repo, ['checkout', '-q', main]);
  };
  tamper('R-001/spec.md', '# tampered\n');
  const badFile = archiveCli(repo, ['verify', '--tag', 'v0.10.0', '--json']);
  assert.equal(badFile.status, 1);
  assert.match(badFile.data.code, /^ARCHIVE_/);

  sh(repo, ['update-ref', REF, original]);
  const manifest = JSON.parse(gitShow(repo, original, 'R-001/manifest.json'));
  const originalIndex = gitShow(repo, original, 'index.json');
  tamper('index.json', originalIndex.replace('v0.10.0', 'v0.9.9'));
  const badIndex = archiveCli(repo, ['verify', '--tag', 'v0.10.0', '--json']);
  assert.equal(badIndex.status, 1);
  assert.equal(badIndex.data.code, 'ARCHIVE_INDEX_MISMATCH');

  sh(repo, ['update-ref', REF, original]);
  manifest.files[0].sha256 = '0'.repeat(64);
  tamper('R-001/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
  const badManifest = archiveCli(repo, ['verify', '--tag', 'v0.10.0', '--json']);
  assert.equal(badManifest.status, 1);
  assert.match(badManifest.data.code, /^ARCHIVE_/);
});

test('Docs-Commit 缺失、不可解析、不在归档历史、指向旧提交均判红', () => {
  const { repo, source } = fixture();
  const exported = exportOne(repo, { sources: [source] });
  assert.equal(exported.status, 0);
  const docs1 = exported.data.docsCommit;
  releaseCommit = source;

  tag(repo, 'v0.10.0', message('R-001', 'v0.10.0'), source);
  const missing = archiveCli(repo, ['verify', '--tag', 'v0.10.0', '--json']);
  assert.equal(missing.status, 1);
  assert.equal(missing.data.code, 'DOCS_COMMIT_MISSING');

  sh(repo, ['tag', '-d', 'v0.10.0']);
  tag(repo, 'v0.10.0', message('R-001', 'v0.10.0', 'f'.repeat(40)), source);
  const unresolved = archiveCli(repo, ['verify', '--tag', 'v0.10.0', '--json']);
  assert.equal(unresolved.status, 1);
  assert.equal(unresolved.data.code, 'DOCS_COMMIT_UNRESOLVED');

  sh(repo, ['tag', '-d', 'v0.10.0']);
  tag(repo, 'v0.10.0', message('R-001', 'v0.10.0', source), source);
  const notArchived = archiveCli(repo, ['verify', '--tag', 'v0.10.0', '--json']);
  assert.equal(notArchived.status, 1);
  assert.equal(notArchived.data.code, 'DOCS_COMMIT_NOT_ARCHIVED');

  // 先归档 R-001 的旧提交，再归档 R-002 的新提交；让 R-002 的 tag 误指只含 R-001 的旧归档提交。
  const repo2 = makeRepo();
  const first = commit(
    repo2,
    { 'docs/specs/R-001.md': '# one\n', 'docs/reviews/R-001.md': '# one review\n' },
    'R-001 docs',
  );
  const oldExport = exportOne(repo2, { card: 'R-001', version: 'v0.9.0', sources: [first] });
  assert.equal(oldExport.status, 0, oldExport.stderr || oldExport.stdout);
  const later = commit(
    repo2,
    { 'docs/specs/R-002.md': '# R-002\n', 'docs/reviews/R-002.md': '# R-002 review\n' },
    'R-002 docs',
  );
  const r2 = exportOne(repo2, { card: 'R-002', version: 'v0.10.0', sources: [later] });
  assert.equal(r2.status, 0, r2.stderr || r2.stdout);
  releaseCommit = later;
  tag(repo2, 'v0.10.0', message('R-002', 'v0.10.0', oldExport.data.docsCommit), later);
  const old = archiveCli(repo2, ['verify', '--tag', 'v0.10.0', '--json']);
  assert.equal(old.status, 1);
  assert.equal(old.data.code, 'DOCS_COMMIT_RECORD_MISSING');
});

test('版本不符与源提交不是 tag 祖先均判红', () => {
  const repo = makeRepo();
  const s1 = commit(repo, { 'docs/specs/R-001.md': '# v1\n', 'docs/reviews/R-001.md': '# r1\n' }, 's1');
  const s2 = commit(repo, { 'docs/specs/R-001.md': '# v2\n' }, 's2');
  const exported = exportOne(repo, { version: 'v0.10.0', sources: [s2] });
  assert.equal(exported.status, 0);
  releaseCommit = s1;
  tag(repo, 'v0.10.0', message('R-001', 'v0.10.0', exported.data.docsCommit), s1);
  const notAncestor = archiveCli(repo, ['verify', '--tag', 'v0.10.0', '--json']);
  assert.equal(notAncestor.status, 1);
  assert.equal(notAncestor.data.code, 'SOURCE_NOT_ANCESTOR');

  const repo2 = fixture();
  const older = exportOne(repo2.repo, { version: 'v0.9.0', sources: [repo2.source] });
  assert.equal(older.status, 0);
  releaseCommit = repo2.source;
  tag(repo2.repo, 'v0.10.0', message('R-001', 'v0.10.0', older.data.docsCommit), repo2.source);
  const wrongVersion = archiveCli(repo2.repo, ['verify', '--tag', 'v0.10.0', '--json']);
  assert.equal(wrongVersion.status, 1);
  assert.equal(wrongVersion.data.code, 'ARCHIVE_VERSION_MISMATCH');
});

test('空归档与用法：list 空成功、缺必填退出 2、--help 退出 0', () => {
  const repo = makeRepo();
  commit(repo, { 'README.md': '# x\n' }, 'init');
  const listed = archiveCli(repo, ['list', '--json']);
  assert.equal(listed.status, 0);
  assert.equal(listed.data.exists, false);
  assert.deepEqual(listed.data.records, []);
  assert.equal(listed.data.tip, null);

  const missing = archiveCli(repo, ['export', '--card', 'R-001', '--json']);
  assert.equal(missing.status, 2);
  const badVersion = archiveCli(repo, ['export', '--card', 'R-001', '--version', '0.10', '--source', 'HEAD']);
  assert.equal(badVersion.status, 2);
  const help = archiveCli(repo, ['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /archive\.mjs/);
  const badCard = archiveCli(repo, ['show', '--card', 'R-1']);
  assert.equal(badCard.status, 2);
});

test('审查回归 M1：verify --all 拒绝空归档与缺记录的旧 tip', () => {
  const repo = makeRepo();
  const s1 = commit(
    repo,
    { 'docs/specs/R-001.md': '# one\n', 'docs/reviews/R-001.md': '# one review\n' },
    's1',
  );
  const r1 = exportOne(repo, { card: 'R-001', version: 'v0.1.0', sources: [s1] });
  assert.equal(r1.status, 0, r1.stderr || r1.stdout);
  releaseCommit = s1;
  tag(repo, 'v0.1.0', message('R-001', 'v0.1.0'), s1);
  const s2 = commit(
    repo,
    { 'docs/specs/R-002.md': '# two\n', 'docs/reviews/R-002.md': '# two review\n' },
    's2',
  );
  const r2 = exportOne(repo, { card: 'R-002', version: 'v0.2.0', sources: [s2] });
  assert.equal(r2.status, 0, r2.stderr || r2.stdout);
  releaseCommit = s2;
  tag(repo, 'v0.2.0', message('R-002', 'v0.2.0'), s2);
  assert.equal(archiveCli(repo, ['verify', '--all', '--json']).status, 0);

  sh(repo, ['update-ref', REF, r1.data.docsCommit, r2.data.docsCommit]);
  const rolled = archiveCli(repo, ['verify', '--all', '--json']);
  assert.equal(rolled.status, 1);
  assert.equal(rolled.data.code, 'ARCHIVE_RECORD_MISSING');

  const emptyRepo = makeRepo();
  const main = sh(emptyRepo, ['symbolic-ref', '--short', 'HEAD']).trim();
  commit(emptyRepo, { 'README.md': '# x\n' }, 'init');
  sh(emptyRepo, ['checkout', '-q', '--orphan', 'docs-archive']);
  sh(emptyRepo, ['rm', '-rf', '-q', '.']);
  writeFile(emptyRepo, 'index.json', '{"format":1,"records":[]}\n');
  sh(emptyRepo, ['add', 'index.json']);
  sh(emptyRepo, ['commit', '-qm', 'empty archive']);
  sh(emptyRepo, ['checkout', '-q', main]);
  const empty = archiveCli(emptyRepo, ['verify', '--all', '--json']);
  assert.equal(empty.status, 1);
  assert.equal(empty.data.code, 'ARCHIVE_EMPTY');
});

test('审查回归 M2：verify --all 拒绝重复版本记录，不把别卡 tag 当自己通过', () => {
  const repo = makeRepo();
  const s1 = commit(
    repo,
    { 'docs/specs/R-001.md': '# one\n', 'docs/reviews/R-001.md': '# one review\n' },
    's1',
  );
  const r1 = exportOne(repo, { card: 'R-001', version: 'v0.1.0', sources: [s1] });
  assert.equal(r1.status, 0);
  releaseCommit = s1;
  tag(repo, 'v0.1.0', message('R-001', 'v0.1.0'), s1);
  const s2 = commit(
    repo,
    { 'docs/specs/R-002.md': '# two\n', 'docs/reviews/R-002.md': '# two review\n' },
    's2',
  );
  const r2 = exportOne(repo, { card: 'R-002', version: 'v0.2.0', sources: [s2] });
  assert.equal(r2.status, 0);
  releaseCommit = s2;
  tag(repo, 'v0.2.0', message('R-002', 'v0.2.0'), s2);
  const main = sh(repo, ['symbolic-ref', '--short', 'HEAD']).trim();
  sh(repo, ['checkout', '-q', 'docs-archive']);
  const m2 = JSON.parse(gitShow(repo, 'HEAD', 'R-002/manifest.json'));
  m2.version = 'v0.1.0';
  writeFile(repo, 'R-002/manifest.json', JSON.stringify(m2, null, 2) + '\n');
  const idx = JSON.parse(gitShow(repo, 'HEAD', 'index.json'));
  idx.records.find((entry) => entry.card === 'R-002').version = 'v0.1.0';
  writeFile(repo, 'index.json', JSON.stringify(idx, null, 2) + '\n');
  sh(repo, ['add', '--', 'R-002/manifest.json', 'index.json']);
  sh(repo, ['commit', '-qm', 'tamper version']);
  sh(repo, ['checkout', '-q', main]);
  const verified = archiveCli(repo, ['verify', '--all', '--json']);
  assert.equal(verified.status, 1);
  assert.equal(verified.data.code, 'ARCHIVE_VERSION_DUPLICATE');
});

test('审查回归 M3：非 UTF-8 源按原始 Buffer 归档与校验，show --file 原样输出字节', () => {
  const repo = makeRepo();
  const specBytes = Buffer.from([0x23, 0x20, 0x52, 0x2d, 0x30, 0x31, 0x30, 0x20, 0xff, 0xfe, 0x41, 0x0a]);
  fs.mkdirSync(path.join(repo, 'docs/specs'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'docs/reviews'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'docs/specs/R-010.md'), specBytes);
  fs.writeFileSync(path.join(repo, 'docs/reviews/R-010.md'), '# review\n');
  sh(repo, ['add', '-A']);
  sh(repo, ['commit', '-qm', 'binary spec bytes']);
  const source = headSha(repo);
  const exported = exportOne(repo, { card: 'R-010', sources: [source] });
  assert.equal(exported.status, 0, exported.stderr || exported.stdout);
  const docs = exported.data.docsCommit;
  const archived = spawnSync('git', ['show', `${docs}:R-010/spec.md`], { cwd: repo }).stdout;
  assert.ok(Buffer.isBuffer(archived));
  assert.ok(archived.equals(specBytes));
  const manifest = JSON.parse(sh(repo, ['show', `${docs}:R-010/manifest.json`]));
  const entry = manifest.files.find((file) => file.path === 'spec.md');
  assert.equal(entry.bytes, specBytes.length);
  assert.equal(entry.sha256, crypto.createHash('sha256').update(specBytes).digest('hex'));
  releaseCommit = source;
  tag(repo, 'v0.10.0', message('R-010', 'v0.10.0', docs), source);
  const verified = archiveCli(repo, ['verify', '--tag', 'v0.10.0', '--json']);
  assert.equal(verified.status, 0, verified.stderr || verified.stdout);
  const shown = spawnSync(process.execPath, [ARCHIVE, 'show', '--card', 'R-010', '--file', 'spec.md', '--cwd', repo]);
  assert.equal(shown.status, 0);
  assert.ok(shown.stdout.equals(specBytes));
});

test('审查回归 M4：已有他卡 tag 的版本不能被新卡复用；同卡回填仍允许', () => {
  const { repo, source } = fixture();
  releaseCommit = source;
  tag(repo, 'v0.9.0', message('R-009', 'v0.9.0'), source);
  const r = exportOne(repo, { card: 'R-001', version: 'v0.9.0', sources: [source] });
  assert.equal(r.status, 1);
  assert.equal(r.data.code, 'ARCHIVE_VERSION_CONFLICT');
  assert.equal(refSha(repo), null);

  const same = makeRepo();
  const s = commit(
    same,
    { 'docs/specs/R-010.md': '# ten\n', 'docs/reviews/R-010.md': '# review\n' },
    's',
  );
  releaseCommit = s;
  tag(same, 'v0.9.0', message('R-010', 'v0.9.0'), s);
  const backfill = exportOne(same, { card: 'R-010', version: 'v0.9.0', sources: [s] });
  assert.equal(backfill.status, 0, backfill.stderr || backfill.stdout);
  assert.equal(archiveCli(same, ['verify', '--tag', 'v0.9.0', '--json']).status, 0);
});

test('审查回归 S1：可执行位与根层未登记杂项都会判红', () => {
  const { repo, source } = fixture();
  const main = sh(repo, ['symbolic-ref', '--short', 'HEAD']).trim();
  const exported = exportOne(repo, { sources: [source] });
  assert.equal(exported.status, 0);
  const original = refSha(repo);
  releaseCommit = source;
  tag(repo, 'v0.10.0', message('R-001', 'v0.10.0', original), source);
  sh(repo, ['checkout', '-q', 'docs-archive']);
  sh(repo, ['update-index', '--chmod=+x', 'R-001/spec.md']);
  sh(repo, ['commit', '-qm', 'chmod spec']);
  sh(repo, ['checkout', '-q', main]);
  const mode = archiveCli(repo, ['verify', '--tag', 'v0.10.0', '--json']);
  assert.equal(mode.status, 1);
  assert.equal(mode.data.code, 'ARCHIVE_MODE_INVALID');

  sh(repo, ['update-ref', REF, original]);
  sh(repo, ['checkout', '-q', 'docs-archive']);
  writeFile(repo, 'stray.txt', 'x\n');
  sh(repo, ['add', '--', 'stray.txt']);
  sh(repo, ['commit', '-qm', 'stray root file']);
  sh(repo, ['checkout', '-q', main]);
  const stray = archiveCli(repo, ['verify', '--tag', 'v0.10.0', '--json']);
  assert.equal(stray.status, 1);
  assert.equal(stray.data.code, 'ARCHIVE_UNEXPECTED_ROOT_ENTRY');
});

test('审查回归 S2：含 .. 的额外审查文件名导出前拒绝，不产生自判非法 tip', () => {
  const repo = makeRepo();
  const s = commit(
    repo,
    {
      'docs/specs/R-001.md': '# one\n',
      'docs/reviews/R-001.md': '# review\n',
      'docs/reviews/R-001-v1..2.md': '# bad suffix\n',
    },
    'unsafe suffix',
  );
  const r = exportOne(repo, { card: 'R-001', version: 'v0.10.0', sources: [s] });
  assert.equal(r.status, 1);
  assert.equal(r.data.code, 'ARCHIVE_SOURCE_NAME_INVALID');
  assert.equal(refSha(repo), null);
});

test('审查回归 S3：fixture 子进程不受全局 commit.gpgsign=true 影响', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-global-gitconfig-'));
  const globalConfig = path.join(dir, 'global.gitconfig');
  fs.writeFileSync(globalConfig, '[commit]\n\tgpgsign = true\n[tag]\n\tgpgsign = true\n');
  const previous = process.env.GIT_CONFIG_GLOBAL;
  process.env.GIT_CONFIG_GLOBAL = globalConfig;
  try {
    const repo = makeRepo();
    writeFile(repo, 'a.txt', 'x\n');
    sh(repo, ['add', '--', 'a.txt']);
    sh(repo, ['commit', '-qm', 'must not invoke gpg']);
    assert.ok(headSha(repo));
  } finally {
    if (previous === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
