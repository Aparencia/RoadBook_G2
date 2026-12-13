// tools/lib/release.mjs · 发布证据链：只读核对 tag 的发布事实
// 规范见 docs/specs/R-004.md。所有判定只读 git 对象；不写盘、不建 worktree。
import fs from 'node:fs';
import { git, gitZ, resolveCommit } from './git.mjs';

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

function checkBundle(root, tag, bundle) {
  if (!bundle) return skip('bundle', '未给 --bundle');
  if (!fs.existsSync(bundle)) return fail('bundle', `文件不存在：${bundle}`);

  const verify = git(['bundle', 'verify', bundle], { cwd: root });
  if (verify.code !== 0) return fail('bundle', `verify 失败：${(verify.err || verify.out).trim()}`);

  const heads = git(['bundle', 'list-heads', bundle], { cwd: root });
  if (heads.code !== 0) return fail('bundle', `list-heads 失败：${(heads.err || heads.out).trim()}`);
  const refs = heads.out
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/).pop())
    .filter(Boolean);
  if (!refs.includes(`refs/tags/${tag}`)) return fail('bundle', `不含 refs/tags/${tag}`);

  return pass('bundle', `verify ok；refs/tags/${tag}`);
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

  if (tagResult.state === 'pass') {
    checks.push(checkProcess(root, tag));
    checks.push(checkChangelog(root, tag));
    checks.push(checkReviewHead(root, tag, reviewedHead));
    checks.push(checkState(root, tag));
    checks.push(checkBundle(root, tag, bundle));
  } else {
    for (const key of ['process', 'changelog', 'review-head', 'state', 'bundle']) {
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
