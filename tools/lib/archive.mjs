// tools/lib/archive.mjs · R-010 归档分支：docs-archive 的只读核对、派生索引与追加写入
// 约定：归档分支与主分支无共同历史；写操作只用 git 对象/临时索引/update-ref，不切分支、不碰主索引与工作树。
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { absoluteGitDir, git, gitBuffer, gitZ, resolveCommit } from './git.mjs';

export const ARCHIVE_REF = 'refs/heads/docs-archive';
export const ARCHIVE_BRANCH = 'docs-archive';
export const ARCHIVE_FORMAT = 1;

const CARD_RE = /^R-\d{3}$/;
const VERSION_RE = /^v(\d+)\.(\d+)\.(\d+)$/;
const HEX40_RE = /^[0-9a-f]{40}$/;
const SHA256_RE = /^[0-9a-f]{64}$/;

export function canonicalJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function sha256(value) {
  return crypto.createHash('sha256').update(Buffer.isBuffer(value) ? value : Buffer.from(value, 'utf8')).digest('hex');
}

export function parseVersion(value) {
  const m = VERSION_RE.exec(String(value ?? ''));
  return m ? { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) } : null;
}

/** v0.10.0 起（含）才要求 tag 注解带 Docs-Commit；旧版本按回填记录核对。 */
export function requiresDocsCommit(value) {
  const v = parseVersion(value);
  return Boolean(v && (v.major > 0 || (v.major === 0 && v.minor >= 10)));
}

function safeReviewSuffix(suffix) {
  return Boolean(suffix) && /^[A-Za-z0-9._-]+$/.test(suffix) && !suffix.includes('..');
}

/** 归档内简单文件名 → 原始 docs 路径；不认识返回 null。 */
export function sourcePathForArchive(card, archivePath) {
  if (archivePath === 'spec.md') return `docs/specs/${card}.md`;
  if (archivePath === 'review.md') return `docs/reviews/${card}.md`;
  if (typeof archivePath !== 'string' || !/^[A-Za-z0-9._-]+$/.test(archivePath) || archivePath.includes('..')) return null;
  const m = /^review-([A-Za-z0-9._-]+)\.md$/.exec(archivePath);
  return m && safeReviewSuffix(m[1]) ? `docs/reviews/${card}-${m[1]}.md` : null;
}

function archivePathForSource(card, sourcePath) {
  if (sourcePath === `docs/specs/${card}.md`) return 'spec.md';
  if (sourcePath === `docs/reviews/${card}.md`) return 'review.md';
  const m = new RegExp(`^docs/reviews/${card}-([A-Za-z0-9._-]+)\\.md$`).exec(sourcePath);
  return m && safeReviewSuffix(m[1]) ? `review-${m[1]}.md` : null;
}

function fail(code, message, extra = {}) {
  return { ok: false, code, message, ...extra };
}

function validateManifest(manifest, card) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return fail('ARCHIVE_MANIFEST_INVALID', 'manifest 不是对象');
  }
  if (manifest.format !== ARCHIVE_FORMAT) return fail('ARCHIVE_MANIFEST_INVALID', `manifest.format 不是 ${ARCHIVE_FORMAT}`);
  if (manifest.card !== card) return fail('ARCHIVE_MANIFEST_INVALID', `manifest.card=${manifest.card} 与 ${card} 不符`);
  if (!VERSION_RE.test(String(manifest.version ?? ''))) return fail('ARCHIVE_MANIFEST_INVALID', 'manifest.version 不合法');
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    return fail('ARCHIVE_MANIFEST_INVALID', 'manifest.files 为空');
  }
  const seen = new Set();
  let last = '';
  for (const entry of manifest.files) {
    if (!entry || typeof entry !== 'object') return fail('ARCHIVE_MANIFEST_INVALID', 'files 条目不是对象');
    const expectedSource = sourcePathForArchive(card, entry.path);
    if (!expectedSource || entry.sourcePath !== expectedSource) {
      return fail('ARCHIVE_MANIFEST_INVALID', `文件来源映射不合法：${entry.path} → ${entry.sourcePath}`);
    }
    if (seen.has(entry.path)) return fail('ARCHIVE_MANIFEST_INVALID', `重复文件：${entry.path}`);
    if (last && entry.path < last) return fail('ARCHIVE_MANIFEST_INVALID', 'manifest.files 未按 path 排序');
    last = entry.path;
    if (!HEX40_RE.test(String(entry.sourceCommit ?? ''))) {
      return fail('ARCHIVE_MANIFEST_INVALID', `sourceCommit 不合法：${entry.path}`);
    }
    if (!Number.isSafeInteger(entry.bytes) || entry.bytes < 0) {
      return fail('ARCHIVE_MANIFEST_INVALID', `bytes 不合法：${entry.path}`);
    }
    if (!SHA256_RE.test(String(entry.sha256 ?? ''))) {
      return fail('ARCHIVE_MANIFEST_INVALID', `sha256 不合法：${entry.path}`);
    }
    seen.add(entry.path);
  }
  if (!seen.has('spec.md') || !seen.has('review.md')) {
    return fail('ARCHIVE_MANIFEST_INVALID', 'manifest 缺 spec.md 或 review.md');
  }
  const commits = [...new Set(manifest.files.map((entry) => entry.sourceCommit))].sort();
  if (!Array.isArray(manifest.sourceCommits) || manifest.sourceCommits.length !== commits.length
    || manifest.sourceCommits.some((value, index) => value !== commits[index])) {
    return fail('ARCHIVE_MANIFEST_INVALID', 'sourceCommits 与文件来源不一致');
  }
  return { ok: true };
}

function indexEntry(manifest) {
  return {
    card: manifest.card,
    version: manifest.version,
    manifest: `${manifest.card}/manifest.json`,
    files: manifest.files.length,
  };
}

export function buildIndex(manifests) {
  return {
    format: ARCHIVE_FORMAT,
    records: [...manifests]
      .sort((a, b) => (a.card < b.card ? -1 : a.card > b.card ? 1 : 0))
      .map(indexEntry),
  };
}

function cardDirsAt(root, rev) {
  const r = gitZ(['ls-tree', '-d', '--name-only', '-z', rev], { cwd: root });
  if (r.code !== 0) return { ok: false, code: 'ARCHIVE_TREE_FAILED', message: r.err.trim() || `读不到 ${rev} 的树` };
  return { ok: true, cards: r.parts.filter((name) => CARD_RE.test(name)).sort() };
}

function readManifestAt(root, rev, card) {
  const r = git(['show', `${rev}:${card}/manifest.json`], { cwd: root });
  if (r.code !== 0) return fail('ARCHIVE_RECORD_MISSING', `归档缺 ${card}/manifest.json`);
  try {
    return { ok: true, manifest: JSON.parse(r.out), text: r.out };
  } catch {
    return fail('ARCHIVE_MANIFEST_INVALID', `${card}/manifest.json 不是合法 JSON`);
  }
}

/** 读归档分支 tip 的全部记录；不存在分支时返回空集，存在但损坏时返回失败。 */
function readArchiveState(root) {
  const tip = resolveCommit(root, ARCHIVE_REF);
  if (!tip) return { ok: true, exists: false, tip: null, manifests: [] };
  const dirs = cardDirsAt(root, tip);
  if (!dirs.ok) return dirs;
  const manifests = [];
  for (const card of dirs.cards) {
    const read = readManifestAt(root, tip, card);
    if (!read.ok) return read;
    const valid = validateManifest(read.manifest, card);
    if (!valid.ok) return valid;
    manifests.push(read.manifest);
  }
  return { ok: true, exists: true, tip, manifests };
}

export function listArchive(root) {
  const state = readArchiveState(root);
  if (!state.ok) return state;
  return {
    ok: true,
    branch: ARCHIVE_BRANCH,
    exists: state.exists,
    tip: state.tip,
    records: state.manifests,
  };
}

function parseTreeEntries(parts) {
  const entries = [];
  for (const part of parts) {
    const m = /^(\d+) (\w+) ([0-9a-f]+)\t([\s\S]+)$/.exec(part);
    if (!m) return null;
    entries.push({ mode: m[1], type: m[2], oid: m[3], path: m[4] });
  }
  return entries;
}

export function verifyRecordTree(root, rev, card, manifest) {
  const expected = new Set(['manifest.json', ...manifest.files.map((entry) => entry.path)]);
  const listing = gitZ(['ls-tree', '-r', '-z', rev, '--', card], { cwd: root });
  if (listing.code !== 0) return fail('ARCHIVE_TREE_FAILED', listing.err.trim() || `读不到 ${rev}:${card}`);
  const entries = parseTreeEntries(listing.parts);
  if (entries === null) return fail('ARCHIVE_TREE_FAILED', `${rev}:${card} 的树条目无法解析`);
  const prefix = `${card}/`;
  const actual = new Map();
  for (const entry of entries) {
    if (!entry.path.startsWith(prefix)) return fail('ARCHIVE_UNEXPECTED_FILE', `${rev}:${entry.path} 不在 ${card} 下`);
    const rel = entry.path.slice(prefix.length);
    if (actual.has(rel)) return fail('ARCHIVE_TREE_INVALID', `${rev}:${entry.path} 重复`);
    actual.set(rel, entry);
    if (!expected.has(rel)) return fail('ARCHIVE_UNEXPECTED_FILE', `${rev}:${entry.path} 不在 manifest 中`);
    if (entry.mode !== '100644' || entry.type !== 'blob') {
      return fail('ARCHIVE_MODE_INVALID', `${rev}:${entry.path} 不是普通 100644 blob（${entry.mode} ${entry.type}）`);
    }
  }
  for (const rel of expected) {
    if (!actual.has(rel)) return fail('ARCHIVE_FILE_MISSING', `${rev}:${card}/${rel} 缺失`);
  }
  if (!actual.has('manifest.json')) return fail('ARCHIVE_FILE_MISSING', `${rev}:${card}/manifest.json 缺失`);
  for (const entry of manifest.files) {
    const shown = gitBuffer(['show', `${rev}:${card}/${entry.path}`], { cwd: root });
    if (shown.code !== 0) return fail('ARCHIVE_FILE_MISSING', `${rev}:${card}/${entry.path} 缺失`);
    if (shown.out.length !== entry.bytes || sha256(shown.out) !== entry.sha256) {
      return fail('ARCHIVE_FILE_MISMATCH', `${rev}:${card}/${entry.path} 与 manifest 不符`);
    }
  }
  return { ok: true };
}

function verifyRootTree(root, tip, manifests) {
  const listing = gitZ(['ls-tree', '-z', tip], { cwd: root });
  if (listing.code !== 0) return fail('ARCHIVE_TREE_FAILED', listing.err.trim() || `读不到 ${tip} 的根树`);
  const entries = parseTreeEntries(listing.parts);
  if (entries === null) return fail('ARCHIVE_TREE_FAILED', `${tip} 的根树条目无法解析`);
  const allowedCards = new Set(manifests.map((entry) => entry.card));
  const names = new Set();
  for (const entry of entries) {
    const name = entry.path;
    if (names.has(name)) return fail('ARCHIVE_ROOT_MISMATCH', `根树重复条目：${name}`);
    names.add(name);
    if (name === 'index.json') {
      if (entry.mode !== '100644' || entry.type !== 'blob') {
        return fail('ARCHIVE_ROOT_MISMATCH', `index.json 不是 100644 blob（${entry.mode} ${entry.type}）`);
      }
    } else if (allowedCards.has(name)) {
      if (entry.mode !== '040000' || entry.type !== 'tree') {
        return fail('ARCHIVE_ROOT_MISMATCH', `${name} 不是目录树（${entry.mode} ${entry.type}）`);
      }
    } else {
      return fail('ARCHIVE_UNEXPECTED_ROOT_ENTRY', `归档根多出未登记条目：${name}`);
    }
  }
  if (!names.has('index.json')) return fail('ARCHIVE_INDEX_MISSING', `${tip}:index.json 缺失`);
  for (const card of allowedCards) {
    if (!names.has(card)) return fail('ARCHIVE_TREE_FAILED', `归档根缺记录目录：${card}`);
  }
  return { ok: true };
}

export function verifyIndex(root, tip, manifests) {
  const rootCheck = verifyRootTree(root, tip, manifests);
  if (!rootCheck.ok) return rootCheck;
  const expected = canonicalJson(buildIndex(manifests));
  const shown = gitBuffer(['show', `${tip}:index.json`], { cwd: root });
  if (shown.code !== 0) return fail('ARCHIVE_INDEX_MISSING', `${tip}:index.json 缺失`);
  if (shown.out.toString('utf8') !== expected) return fail('ARCHIVE_INDEX_MISMATCH', 'index.json 与各 manifest 的派生结果不一致');
  return { ok: true };
}

/** 核对一个 tag 对应的归档记录：文件、index、源快照，以及新版本必需的 Docs-Commit。 */
export function verifyArchiveTag(root, tag) {
  const kind = git(['cat-file', '-t', `refs/tags/${tag}`], { cwd: root });
  if (kind.code !== 0) return fail('TAG_MISSING', `tag 不存在：${tag}`);
  if (kind.out.trim() !== 'tag') return fail('TAG_NOT_ANNOTATED', `tag 不是注解 tag：${tag}`);
  const releaseCommit = resolveCommit(root, tag);
  if (!releaseCommit) return fail('TAG_UNRESOLVED', `tag 不能解析为提交：${tag}`);
  const annotation = git(['for-each-ref', `refs/tags/${tag}`, '--format=%(contents)'], { cwd: root });
  if (annotation.code !== 0) return fail('TAG_ANNOTATION_UNREADABLE', `读不到 ${tag} 注解`);
  const text = annotation.out;
  const firstLine = (text.split(/\r?\n/)[0] ?? '').trim();
  const cardMatch = /R-\d{3}/.exec(firstLine);
  if (!cardMatch) return fail('TAG_CARD_MISSING', `tag 注解首行缺 R-xxx：${tag}`);
  const card = cardMatch[0];

  const state = readArchiveState(root);
  if (!state.ok) return state;
  if (!state.exists) return fail('ARCHIVE_MISSING', `归档分支不存在：${ARCHIVE_BRANCH}`);
  const manifestRead = readManifestAt(root, state.tip, card);
  if (!manifestRead.ok) return manifestRead;
  const manifest = manifestRead.manifest;
  const valid = validateManifest(manifest, card);
  if (!valid.ok) return valid;
  if (manifest.version !== tag) {
    return fail('ARCHIVE_VERSION_MISMATCH', `manifest.version=${manifest.version} 与 tag ${tag} 不符`);
  }
  const indexCheck = verifyIndex(root, state.tip, state.manifests);
  if (!indexCheck.ok) return indexCheck;
  const recordCheck = verifyRecordTree(root, state.tip, card, manifest);
  if (!recordCheck.ok) return recordCheck;

  for (const entry of manifest.files) {
    if (!resolveCommit(root, entry.sourceCommit)) {
      return fail('ARCHIVE_SOURCE_MISMATCH', `源提交不可解析：${entry.sourceCommit}`);
    }
    const ancestor = git(['merge-base', '--is-ancestor', entry.sourceCommit, tag], { cwd: root });
    if (ancestor.code !== 0) {
      return fail('SOURCE_NOT_ANCESTOR', `${entry.sourceCommit.slice(0, 7)} 不是 ${tag} 的祖先（${entry.sourcePath}）`);
    }
    const original = gitBuffer(['show', `${entry.sourceCommit}:${entry.sourcePath}`], { cwd: root });
    if (original.code !== 0
      || original.out.length !== entry.bytes
      || sha256(original.out) !== entry.sha256) {
      return fail('ARCHIVE_SOURCE_MISMATCH', `${entry.sourceCommit.slice(0, 7)}:${entry.sourcePath} 与归档 ${entry.path} 不一致`);
    }
  }

  const docsLines = [...text.matchAll(/^Docs-Commit:\s*(.+?)\s*$/gm)].map((m) => m[1]);
  if (docsLines.length > 1) return fail('DOCS_COMMIT_INVALID', 'tag 注解有多个 Docs-Commit');
  const docsCommit = docsLines[0] ?? null;
  if (docsCommit === null) {
    if (requiresDocsCommit(tag)) return fail('DOCS_COMMIT_MISSING', `${tag} 的 tag 注解缺 Docs-Commit`);
  } else {
    if (!HEX40_RE.test(docsCommit)) return fail('DOCS_COMMIT_INVALID', 'Docs-Commit 不是 40 位小写十六进制提交');
    if (!resolveCommit(root, docsCommit)) return fail('DOCS_COMMIT_UNRESOLVED', `Docs-Commit 不可解析：${docsCommit}`);
    const ancestor = git(['merge-base', '--is-ancestor', docsCommit, state.tip], { cwd: root });
    if (ancestor.code !== 0) {
      return fail('DOCS_COMMIT_NOT_ARCHIVED', `Docs-Commit ${docsCommit.slice(0, 7)} 不在 ${ARCHIVE_BRANCH} 历史中`);
    }
    const recorded = git(['show', `${docsCommit}:${card}/manifest.json`], { cwd: root });
    if (recorded.code !== 0) return fail('DOCS_COMMIT_RECORD_MISSING', `Docs-Commit ${docsCommit.slice(0, 7)} 缺 ${card}/manifest.json`);
    if (recorded.out !== manifestRead.text) return fail('DOCS_COMMIT_RECORD_MISMATCH', `Docs-Commit 的 ${card} manifest 与当前记录不一致`);
    const pinned = verifyRecordTree(root, docsCommit, card, manifest);
    if (!pinned.ok) return pinned;
  }

  return {
    ok: true,
    code: 'OK',
    card,
    version: tag,
    docsCommit: docsCommit ?? null,
    backfilled: docsCommit === null,
    branch: ARCHIVE_BRANCH,
    tip: state.tip,
    files: manifest.files.length,
  };
}

/** 全量核对：索引一致，且每条归档都能按 manifest.version 对应到真实 tag。 */
export function verifyAllArchives(root) {
  const state = readArchiveState(root);
  if (!state.ok) return state;
  if (!state.exists) return fail('ARCHIVE_MISSING', `归档分支不存在：${ARCHIVE_BRANCH}`);
  if (state.manifests.length === 0) return fail('ARCHIVE_EMPTY', '归档分支没有任何记录，不能以空归档判成功');
  const byVersion = new Map();
  for (const manifest of state.manifests) {
    if (byVersion.has(manifest.version)) {
      return fail('ARCHIVE_VERSION_DUPLICATE', `版本 ${manifest.version} 同时出现在 ${byVersion.get(manifest.version).card} 与 ${manifest.card}`);
    }
    byVersion.set(manifest.version, manifest);
  }
  const indexCheck = verifyIndex(root, state.tip, state.manifests);
  if (!indexCheck.ok) return indexCheck;
  const tagList = git(['for-each-ref', '--format=%(refname:short)', 'refs/tags'], { cwd: root });
  if (tagList.code !== 0) return fail('TAG_LIST_FAILED', tagList.err.trim() || '无法列出 tag');
  const tags = tagList.out
    .split(/\r?\n/)
    .map((name) => name.trim())
    .filter((name) => VERSION_RE.test(name))
    .sort();
  for (const tag of tags) {
    const checked = verifyArchiveTag(root, tag);
    if (!checked.ok) return checked;
    const expected = byVersion.get(tag);
    if (!expected) return fail('ARCHIVE_RECORD_MISSING', `tag ${tag} 没有对应的归档记录`);
    if (checked.card !== expected.card) {
      return fail('ARCHIVE_RECORD_CARD_MISMATCH', `tag ${tag} 指向 ${checked.card}，记录却是 ${expected.card}`);
    }
  }
  const tagSet = new Set(tags);
  for (const manifest of state.manifests) {
    if (!tagSet.has(manifest.version)) {
      return fail('TAG_MISSING', `${manifest.card} 的归档版本 ${manifest.version} 没有对应 tag`);
    }
    if (byVersion.get(manifest.version).card !== manifest.card) {
      return fail('ARCHIVE_RECORD_CARD_MISMATCH', `${manifest.card} 的版本 ${manifest.version} 归属错误`);
    }
  }
  return { ok: true, code: 'OK', records: state.manifests.length, branch: ARCHIVE_BRANCH, tip: state.tip };
}

/** 读取一条归档及全部文件内容，供 show 使用。 */
export function readArchiveRecord(root, card) {
  if (!CARD_RE.test(card)) return fail('CARD_INVALID', `需求号不合法：${card}`);
  const tip = resolveCommit(root, ARCHIVE_REF);
  if (!tip) return fail('ARCHIVE_MISSING', `归档分支不存在：${ARCHIVE_BRANCH}`);
  const read = readManifestAt(root, tip, card);
  if (!read.ok) return read;
  const valid = validateManifest(read.manifest, card);
  if (!valid.ok) return valid;
  const files = [];
  for (const entry of read.manifest.files) {
    const shown = gitBuffer(['show', `${tip}:${card}/${entry.path}`], { cwd: root });
    if (shown.code !== 0) return fail('ARCHIVE_FILE_MISSING', `${tip}:${card}/${entry.path} 缺失`);
    files.push({ path: entry.path, content: shown.out });
  }
  return { ok: true, tip, branch: ARCHIVE_BRANCH, manifest: read.manifest, files };
}

/** 读一条归档的单个文件（Buffer 原样返回，不额外加换行；manifest.json 也是存档原文）。 */
export function readArchiveFile(root, card, archivePath) {
  const record = readArchiveRecord(root, card);
  if (!record.ok) return record;
  if (archivePath === 'manifest.json') {
    const raw = gitBuffer(['show', `${record.tip}:${card}/manifest.json`], { cwd: root });
    if (raw.code !== 0) return fail('ARCHIVE_FILE_MISSING', `${record.tip}:${card}/manifest.json 缺失`);
    return { ok: true, content: raw.out };
  }
  const found = record.files.find((file) => file.path === archivePath);
  if (!found) return fail('ARCHIVE_FILE_NOT_FOUND', `${card} 没有归档文件：${archivePath}`);
  return { ok: true, content: found.content };
}

/** flow 定位用：仅有当归档版本等于已交付版本时返回定位，不参与阶段判定。 */
export function findArchiveLocator(root, card, version) {
  const tip = resolveCommit(root, ARCHIVE_REF);
  if (!tip) return null;
  const read = readManifestAt(root, tip, card);
  if (!read.ok || !validateManifest(read.manifest, card).ok) return null;
  if (version && read.manifest.version !== version) return null;
  const added = git(
    ['log', '--format=%H', '--diff-filter=A', ARCHIVE_REF, '--', `${card}/manifest.json`],
    { cwd: root },
  );
  const recordCommit = added.code === 0 ? (added.out.split(/\r?\n/).find(Boolean) ?? tip) : tip;
  return { ref: ARCHIVE_BRANCH, path: card, docsCommit: recordCommit, version: read.manifest.version };
}

function archiveCheckedOut(root) {
  const head = git(['symbolic-ref', '-q', 'HEAD'], { cwd: root });
  if (head.code === 0 && head.out.trim() === ARCHIVE_REF) return true;
  const list = git(['worktree', 'list', '--porcelain'], { cwd: root });
  if (list.code !== 0) return false;
  return list.out.split(/\r?\n/).some((line) => line.trim() === `branch ${ARCHIVE_REF}`);
}

function tagOwnerCard(root, version) {
  const exists = git(['rev-parse', '--verify', '--quiet', `refs/tags/${version}`], { cwd: root });
  if (exists.code !== 0) return { exists: false, card: null };
  const kind = git(['cat-file', '-t', `refs/tags/${version}`], { cwd: root });
  if (kind.code !== 0 || kind.out.trim() !== 'tag') return { exists: true, card: null };
  const annotation = git(['for-each-ref', `refs/tags/${version}`, '--format=%(contents)'], { cwd: root });
  if (annotation.code !== 0) return { exists: true, card: null };
  const firstLine = (annotation.out.split(/\r?\n/)[0] ?? '').trim();
  const card = /R-\d{3}/.exec(firstLine)?.[0] ?? null;
  return { exists: true, card };
}

/**
 * 从已提交的源快照生成一条不可变归档，并前移 docs-archive。
 * 可重复 --source；同一归档路径出现不同内容即冲突。写失败不更新 ref。
 */
export function exportArchive(root, { card, version, sources = [] } = {}, reflogMessage) {
  if (!CARD_RE.test(String(card ?? ''))) return fail('CARD_INVALID', `需求号应形如 R-001：${card}`);
  if (!VERSION_RE.test(String(version ?? ''))) return fail('VERSION_INVALID', `版本号应形如 v0.10.0：${version}`);
  if (!Array.isArray(sources) || sources.length === 0) return fail('SOURCE_REQUIRED', '至少给一个 --source 提交');
  if (archiveCheckedOut(root)) return fail('ARCHIVE_CHECKED_OUT', `${ARCHIVE_BRANCH} 正被工作树检出，拒绝更新归档 ref`);

  const resolved = [];
  for (const source of sources) {
    const sha = resolveCommit(root, source);
    if (!sha) return fail('ARCHIVE_SOURCE_UNRESOLVED', `源提交不可解析：${source}`);
    if (!resolved.includes(sha)) resolved.push(sha);
  }

  const collected = new Map();
  for (const sha of resolved) {
    const listing = gitZ(['ls-tree', '-r', '--name-only', '-z', sha, '--', 'docs/specs', 'docs/reviews'], { cwd: root });
    if (listing.code !== 0) return fail('ARCHIVE_SOURCE_UNRESOLVED', `读不到源树 ${sha.slice(0, 7)}：${listing.err.trim()}`);
    for (const sourcePath of listing.parts) {
      const archivePath = archivePathForSource(card, sourcePath);
      if (!archivePath) {
        if (sourcePath.startsWith(`docs/reviews/${card}-`) && sourcePath.endsWith('.md')) {
          return fail('ARCHIVE_SOURCE_NAME_INVALID', `额外审查材料的归档后缀不合法：${sourcePath}`);
        }
        continue;
      }
      const shown = gitBuffer(['show', `${sha}:${sourcePath}`], { cwd: root });
      if (shown.code !== 0) return fail('ARCHIVE_SOURCE_MISMATCH', `读不到 ${sha.slice(0, 7)}:${sourcePath}`);
      const existing = collected.get(archivePath);
      if (existing && !existing.content.equals(shown.out)) {
        return fail('ARCHIVE_SOURCE_CONFLICT', `${archivePath} 在多个源提交/路径中内容不同`);
      }
      if (!existing) collected.set(archivePath, { path: archivePath, sourceCommit: sha, sourcePath, content: shown.out });
    }
  }
  const missing = ['spec.md', 'review.md'].filter((name) => !collected.has(name));
  if (missing.length > 0) return fail('ARCHIVE_SOURCE_INCOMPLETE', `源提交缺定稿文件：${missing.join('、')}`);

  const files = [...collected.values()]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((entry) => ({
      path: entry.path,
      sourceCommit: entry.sourceCommit,
      sourcePath: entry.sourcePath,
      bytes: entry.content.length,
      sha256: sha256(entry.content),
    }));
  const manifest = {
    format: ARCHIVE_FORMAT,
    card,
    version,
    sourceCommits: [...new Set(files.map((entry) => entry.sourceCommit))].sort(),
    files,
  };
  const manifestCheck = validateManifest(manifest, card);
  if (!manifestCheck.ok) return manifestCheck;
  const manifestText = canonicalJson(manifest);
  const oldTip = resolveCommit(root, ARCHIVE_REF);

  let existingRecords = [];
  if (oldTip) {
    const state = readArchiveState(root);
    if (!state.ok) return state;
    existingRecords = state.manifests;
    const existing = existingRecords.find((entry) => entry.card === card);
    if (existing) {
      const existingText = canonicalJson(existing);
      if (existingText === manifestText) {
        return {
          ok: true,
          code: 'NOOP',
          card,
          version,
          docsCommit: oldTip,
          branch: ARCHIVE_BRANCH,
          manifest,
        };
      }
      return fail('ARCHIVE_CONFLICT', `${card} 已归档且内容不同；归档只追加，不改写既有条目`);
    }
    const clash = existingRecords.find((entry) => entry.version === version);
    if (clash) return fail('ARCHIVE_VERSION_CONFLICT', `版本 ${version} 已属于 ${clash.card}`);
  }
  const tagged = tagOwnerCard(root, version);
  if (tagged.exists && tagged.card !== card) {
    return fail(
      'ARCHIVE_VERSION_CONFLICT',
      `版本 ${version} 已有 tag（归属 ${tagged.card ?? '未识别'}），不能归档为 ${card}`,
    );
  }

  const nextRecords = [...existingRecords, manifest];
  const indexText = canonicalJson(buildIndex(nextRecords));
  const gitDir = absoluteGitDir(root);
  if (!gitDir) return fail('GIT_DIR_UNREADABLE', '读不到 git 目录');
  const tempIndex = path.join(gitDir, `archive-index-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`);
  const env = { GIT_INDEX_FILE: tempIndex };
  const blobEntries = [
    ...files.map((entry) => ({ archivePath: `${card}/${entry.path}`, content: collected.get(entry.path).content })),
    { archivePath: `${card}/manifest.json`, content: manifestText },
    { archivePath: 'index.json', content: indexText },
  ];
  try {
    let r = git(oldTip ? ['read-tree', oldTip] : ['read-tree', '--empty'], { cwd: root, env });
    if (r.code !== 0) return fail('ARCHIVE_TREE_FAILED', r.err.trim() || '临时索引初始化失败');
    for (const entry of blobEntries) {
      const input = Buffer.isBuffer(entry.content) ? entry.content : Buffer.from(entry.content, 'utf8');
      const blob = git(['hash-object', '-w', '--stdin'], { cwd: root, input });
      if (blob.code !== 0) return fail('ARCHIVE_WRITE_FAILED', blob.err.trim() || '写 blob 失败');
      const blobSha = blob.out.trim();
      r = git(['update-index', '--add', '--cacheinfo', `100644,${blobSha},${entry.archivePath}`], { cwd: root, env });
      if (r.code !== 0) return fail('ARCHIVE_WRITE_FAILED', r.err.trim() || `临时索引写 ${entry.archivePath} 失败`);
    }
    const tree = git(['write-tree'], { cwd: root, env });
    if (tree.code !== 0) return fail('ARCHIVE_WRITE_FAILED', tree.err.trim() || 'write-tree 失败');
    const args = ['commit-tree', tree.out.trim()];
    if (oldTip) args.push('-p', oldTip);
    args.push('-m', `archive(${card}): ${version}`);
    const commit = git(args, { cwd: root });
    if (commit.code !== 0) return fail('ARCHIVE_COMMIT_FAILED', commit.err.trim() || 'commit-tree 失败');
    const docsCommit = commit.out.trim();
    const expectedOld = oldTip ?? '0'.repeat(40);
    const logArgs = reflogMessage ? ['--create-reflog', '-m', reflogMessage] : [];
    const updated = git(['update-ref', ...logArgs, ARCHIVE_REF, docsCommit, expectedOld], { cwd: root });
    if (updated.code !== 0) {
      return fail('ARCHIVE_REF_UPDATE_FAILED', updated.err.trim() || `${ARCHIVE_REF} 更新失败（可能被并发改动）`);
    }
    return {
      ok: true,
      code: 'CREATED',
      card,
      version,
      docsCommit,
      branch: ARCHIVE_BRANCH,
      parent: oldTip,
      manifest,
    };
  } finally {
    fs.rmSync(tempIndex, { force: true });
    fs.rmSync(`${tempIndex}.lock`, { force: true });
  }
}
