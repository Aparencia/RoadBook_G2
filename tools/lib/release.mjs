// tools/lib/release.mjs · 发布证据链：只读核对 tag 的发布事实
// 规范见 docs/specs/R-004.md。不写真实仓库、不建 worktree；带 --bundle 时只在系统临时目录建隔离 bare 库，finally 清理。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { git, gitZ, resolveCommit } from './git.mjs';
import { requiresDocsCommit, verifyArchiveTag } from './archive.mjs';

const INTEGRATION_FILES = new Set(['CHANGELOG.md', 'STATE.md', 'README.md', 'IDEAS.md']);

/** 发布提交相对审查头允许出现的整合路径 */
export function isIntegrationPath(p) {
  return p.startsWith('docs/') || INTEGRATION_FILES.has(p);
}

const pass = (key, detail) => ({ key, state: 'pass', detail });
const fail = (key, detail) => ({ key, state: 'fail', detail });
const skip = (key, detail) => ({ key, state: 'skip', detail });

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 版本号按完整 token 命中，避免 v1.0.0 命中 v1.0.0-rc1 */
function containsVersion(text, version) {
  let from = 0;
  while (true) {
    const i = text.indexOf(version, from);
    if (i < 0) return false;
    const before = i > 0 ? text[i - 1] : '';
    const after = text[i + version.length] ?? '';
    if (!/[A-Za-z0-9_.-]/.test(before) && !/[A-Za-z0-9_.-]/.test(after)) return true;
    from = i + 1;
  }
}

function checkTag(root, tag) {
  const type = git(['cat-file', '-t', `refs/tags/${tag}`], { cwd: root });
  if (type.code !== 0) return { ...fail('tag', `不存在：${tag}`), releaseCommit: null, card: null };
  const kind = type.out.trim();
  if (kind !== 'tag') return { ...fail('tag', `轻量 tag（${kind}），不是注解 tag`), releaseCommit: null, card: null };

  const releaseCommit = resolveCommit(root, tag);
  if (!releaseCommit) return { ...fail('tag', `无法解析 ${tag}^{commit}`), releaseCommit: null, card: null };

  const annotation = git(['for-each-ref', `refs/tags/${tag}`, '--format=%(contents)'], { cwd: root });
  if (annotation.code !== 0) {
    return { ...fail('tag', `读不到 tag 注解：${annotation.err.trim()}`), releaseCommit, card: null };
  }
  const text = annotation.out;
  const firstLine = (text.split(/\r?\n/)[0] ?? '').trim();
  const cardMatch = /R-\d{3}/.exec(firstLine);
  if (!cardMatch) return { ...fail('tag', 'tag 注解首行缺 R-xxx'), releaseCommit, card: null };
  if (!text.includes(releaseCommit)) return { ...fail('tag', 'tag 注解缺发布提交全哈希'), releaseCommit, card: cardMatch[0] };
  if (!text.includes('git revert')) return { ...fail('tag', 'tag 注解缺回滚命令'), releaseCommit, card: cardMatch[0] };

  return {
    ...pass('tag', `annotated; ${cardMatch[0]}; ${releaseCommit.slice(0, 7)}`),
    releaseCommit,
    card: cardMatch[0],
  };
}

/** 归档要求只在仓库已有归档工具且版本 >= v0.10.0 时启用；旧 tag 与旧夹具不触发。 */
export function archiveRequiredForTag(root, tag) {
  return requiresDocsCommit(tag) && fs.existsSync(path.join(root, 'tools', 'archive.mjs'));
}

function docsCommitInTag(root, tag) {
  const annotation = git(['for-each-ref', `refs/tags/${tag}`, '--format=%(contents)'], { cwd: root });
  if (annotation.code !== 0) return null;
  const m = /^Docs-Commit:\s*(\S+)\s*$/m.exec(annotation.out);
  return m ? m[1] : null;
}

function checkArchive(root, tag) {
  const r = verifyArchiveTag(root, tag);
  if (!r.ok) return fail('archive', `${r.code}：${r.message}`);
  return pass(
    'archive',
    `${r.card} ${r.version}；Docs-Commit ${r.docsCommit.slice(0, 7)}；${r.files} 文件`,
  );
}

function checkProcess(root, tag) {
  const r = gitZ(['ls-tree', '-r', '--name-only', '-z', tag, '--', 'docs/specs', 'docs/reviews'], { cwd: root });
  if (r.code !== 0) return fail('process', `ls-tree 失败：${r.err.trim()}`);
  if (r.parts.length > 0) return fail('process', `非空：${r.parts.join(', ')}`);
  return pass('process', 'docs/specs、docs/reviews 为空');
}

function checkChangelog(root, tag) {
  const r = git(['show', `${tag}:CHANGELOG.md`], { cwd: root });
  if (r.code !== 0) return fail('changelog', 'tag 树没有 CHANGELOG.md');

  const version = tag.replace(/^v/, '');
  const lines = r.out.split(/\r?\n/);
  const heading = new RegExp(`^## \\[${escapeRe(version)}\\]`);
  const start = lines.findIndex((line) => heading.test(line));
  if (start < 0) return fail('changelog', `缺 ## [${version}] 节`);

  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^## \[/.test(lines[i])) {
      end = i;
      break;
    }
  }
  const section = lines.slice(start, end).join('\n');
  if (!section.includes('### 回滚')) return fail('changelog', `## [${version}] 缺「### 回滚」`);
  if (!section.includes('git revert')) return fail('changelog', `## [${version}] 回滚节缺 git revert`);
  return pass('changelog', `## [${version}] + 回滚`);
}

function checkReviewHead(root, tag, reviewedHead) {
  const head = resolveCommit(root, reviewedHead);
  if (!head) return fail('review-head', `不可解析：${reviewedHead}`);

  const ancestor = git(['merge-base', '--is-ancestor', head, tag], { cwd: root });
  if (ancestor.code !== 0) return fail('review-head', `${head.slice(0, 7)} 不是 ${tag} 的祖先`);

  const diff = gitZ(['diff', '--name-only', '--no-renames', '-z', `${head}..${tag}`], { cwd: root });
  if (diff.code !== 0) return fail('review-head', `diff 失败：${diff.err.trim()}`);

  const outside = diff.parts.filter((p) => !isIntegrationPath(p));
  if (outside.length > 0) return fail('review-head', `越界 ${outside.length}：${outside.join(', ')}`);
  return pass('review-head', `${head.slice(0, 7)}..${tag}：0 code paths`);
}

function checkState(root, tag) {
  const r = git(['show', `${tag}:STATE.md`], { cwd: root });
  if (r.code !== 0) return fail('state', 'tag 树没有 STATE.md');
  const text = r.out;

  const nextMatch = /^-\s*下一步：\s*(.+)$/m.exec(text);
  if (!nextMatch) return fail('state', 'STATE 缺「下一步」');
  const next = nextMatch[1].trim();
  if (!/^R-\d{3}/.test(next) && !next.startsWith('待意图')) return fail('state', `下一步不合法：${next}`);

  const version = tag.startsWith('v') ? tag : `v${tag}`;
  const versionMatch = /^-\s*版本：\s*(.+)$/m.exec(text);
  const anchorMatch = /^-\s*锚点：\s*(.+)$/m.exec(text);
  if (!versionMatch || !containsVersion(versionMatch[1], version)) return fail('state', `「版本」不含 ${version}`);
  if (!anchorMatch || !containsVersion(anchorMatch[1], version)) return fail('state', `「锚点」不含 ${version}`);

  return pass('state', `下一步 ${next}；版本/锚点 ${version}`);
}

function checkBundle(root, tag, bundle, requireArchive = false) {
  if (!bundle) return skip('bundle', '未给 --bundle');
  if (!fs.existsSync(bundle)) return fail('bundle', `文件不存在：${bundle}`);

  let isolated;
  try {
    isolated = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-bundle-check-'));
  } catch (err) {
    return fail('bundle', `无法创建临时隔离目录：${err.code ?? err.message}`);
  }
  try {
    const bare = path.join(isolated, 'repo.git');
    const init = git(['init', '--bare', '-q', bare], { cwd: isolated });
    if (init.code !== 0) return fail('bundle', `无法建隔离校验仓库：${(init.err || init.out).trim()}`);
    // 在空对象库中 verify：带 prerequisite / 依赖外层仓库对象的 thin bundle 会在这里失败。
    const verify = git(['bundle', 'verify', bundle], { cwd: bare });
    if (verify.code !== 0) {
      const detail = `${verify.err || verify.out}`.replace(/\s+/g, ' ').trim();
      return fail('bundle', `隔离 verify 失败（不完整、非自包含或损坏）：${detail}`);
    }

    const heads = git(['bundle', 'list-heads', bundle], { cwd: bare });
    if (heads.code !== 0) return fail('bundle', `list-heads 失败：${(heads.err || heads.out).trim()}`);
    const entries = heads.out
      .split(/\r?\n/)
      .map((line) => line.trim().split(/\s+/))
      .filter((cols) => cols.length >= 2);
    const refs = entries.map((cols) => cols.slice(1).join(' '));
    if (!refs.includes(`refs/tags/${tag}`)) return fail('bundle', `不含 refs/tags/${tag}`);
    if (requireArchive) {
      const archiveHead = entries.find((cols) => cols.slice(1).join(' ') === 'refs/heads/docs-archive')?.[0];
      if (!archiveHead) return fail('bundle', '不含 refs/heads/docs-archive');
      const docsCommit = docsCommitInTag(root, tag);
      if (!docsCommit) return fail('bundle', 'tag 注解缺 Docs-Commit，无法核对归档备份');
      const unpack = git(['bundle', 'unbundle', bundle], { cwd: bare });
      if (unpack.code !== 0) return fail('bundle', `隔离还原失败：${(unpack.err || unpack.out).trim()}`);
      const exists = git(['cat-file', '-e', `${docsCommit}^{commit}`], { cwd: bare });
      if (exists.code !== 0) return fail('bundle', `bundle 不包含 Docs-Commit 对象 ${docsCommit.slice(0, 7)}`);
      const ancestor = git(['merge-base', '--is-ancestor', docsCommit, archiveHead], { cwd: bare });
      if (ancestor.code !== 0) {
        return fail('bundle', `bundle 内 docs-archive 头 ${archiveHead.slice(0, 7)} 不包含 Docs-Commit ${docsCommit.slice(0, 7)}`);
      }
      return pass('bundle', `verify ok（隔离对象库）；refs/tags/${tag}；docs-archive ${archiveHead.slice(0, 7)}`);
    }

    return pass('bundle', `verify ok；refs/tags/${tag}`);
  } finally {
    fs.rmSync(isolated, { recursive: true, force: true });
  }
}

/**
 * 核对一个发布 tag 的发布证据。
 * @param {string} root 仓库根
 * @param {{tag:string, reviewedHead:string, bundle?:string|null}} opts
 */
export function checkRelease(root, { tag, reviewedHead, bundle = null }) {
  const tagResult = checkTag(root, tag);
  const checks = [];
  const { releaseCommit, card, ...tagCheck } = tagResult;
  checks.push(tagCheck);
  const requireArchive = archiveRequiredForTag(root, tag);

  if (tagResult.state === 'pass') {
    checks.push(checkProcess(root, tag));
    checks.push(checkChangelog(root, tag));
    checks.push(checkReviewHead(root, tag, reviewedHead));
    if (requireArchive) checks.push(checkArchive(root, tag));
    checks.push(checkState(root, tag));
    checks.push(checkBundle(root, tag, bundle, requireArchive));
  } else {
    const keys = ['process', 'changelog', 'review-head', ...(requireArchive ? ['archive'] : []), 'state', 'bundle'];
    for (const key of keys) {
      checks.push(skip(key, 'tag 不可用'));
    }
  }

  return {
    ok: checks.every((check) => check.state !== 'fail'),
    tag,
    releaseCommit: releaseCommit ?? null,
    card: card ?? null,
    checks,
  };
}
