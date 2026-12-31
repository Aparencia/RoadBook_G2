import { git, parseTrailers, readCommits, resolveCommit } from './git.mjs';
import { hasClarification, hasDiagramDecision, hasTakeCards } from './flow.mjs';

export function requireA1(ok, code) {
  if (!ok) throw Object.assign(new Error(code), { code });
}

export const text = value => typeof value === 'string' && value.trim().length > 0;

// 仅比较标识，不声称能验证现实身份或上下文隔离。
export const actor = name => text(name) ? name.normalize('NFKC').trim().toLowerCase() : '';

export function readGit(cwd, ...args) {
  const r = git(args, { cwd });
  requireA1(r.code === 0, 'GIT_ERROR');
  return r.out;
}

export function snapshot(root) {
  requireA1(!readGit(root, 'status', '--porcelain=v1', '-z', '--untracked-files=all',
    '--ignore-submodules=none'), 'DIRTY');
  const branch = readGit(root, 'symbolic-ref', 'HEAD').trim();
  const head = resolveCommit(root, 'HEAD');
  requireA1(head && branch.startsWith('refs/heads/feature/'), 'FEATURE_REQUIRED');
  return { branch, head };
}

// A1 v0 只允许普通文件，拒绝通配、配置、评测与运行器自身。
function allowed(file) {
  if (!text(file) || file.split('/').some(part => !/^[\p{L}\p{N}_-][\p{L}\p{N}_. -]*$/u.test(part)
    || /[. ]$/.test(part) || /^(node_modules|vendor|tests?)$/i.test(part))) return false;
  if (['tools/diagram.mjs', 'tools/lib/diagrams.mjs', 'tools/docs.mjs'].includes(file)) return true;
  return file === 'README.md' || file === 'STATE.md' || /^(design|docs\/guides)\/.+\.md$/.test(file)
    || (/^src\/.+\.(?:[cm]?[jt]sx?|css|html)$/.test(file) && !/\.(test|spec)\./i.test(file));
}

export function authorize(root, id, m) {
  requireA1(text(m?.approval), 'NOT_APPROVED');
  const fields = ['id', 'card', 'base', 'approval', 'author', 'human', 'goal', 'acceptance', 'files', 'expires', 'maxCommits'];
  requireA1(Object.keys(m).every(key => fields.includes(key)), 'INVALID_MANDATE');
  requireA1(m.id === id && typeof m.card === 'string' && /^R-\d{3}$/.test(m.card)
    && [m.goal, m.acceptance, m.author, m.human, m.base].every(text)
    && actor(m.human) !== actor(m.author) && /^[a-f0-9]{40}$/.test(m.base)
    && Array.isArray(m.files) && m.files.length && Number.isSafeInteger(m.expires)
    && Number.isSafeInteger(m.maxCommits) && m.maxCommits > 0 && m.maxCommits <= 100, 'INVALID_MANDATE');
  requireA1(m.files.every(allowed), 'PROTECTED_PATH');
  requireA1(m.expires > Date.now(), 'EXPIRED');
  const { branch, head } = snapshot(root);
  requireA1(head === m.base, 'BASE_MISMATCH');
  const spec = readGit(root, 'show', head + ':docs/specs/' + m.card + '.md');
  const state = readGit(root, 'show', head + ':STATE.md');
  const status = spec.split(/\r?\n/).find(line => line.trim() && !line.startsWith('# '));
  requireA1(/^状态[:：][ \t]*(approved|building)(?:[（( \t]|$)/.test(status)
    && /^- 当前需求：[ \t]*(R-\d{3})(?![a-zA-Z0-9])/m.exec(state)?.[1] === m.card, 'NOT_APPROVED');
  requireA1(hasClarification(spec) && hasDiagramDecision(spec) && hasTakeCards(spec), 'MISSING_PLAN');
  return { branch, spec };
}

function checkState(root, base, head) {
  const header = sha => {
    const s = readGit(root, 'show', sha + ':STATE.md');
    const at = s.indexOf('\n## 记录区');
    requireA1(at > 0, 'PROTECTED_PATH');
    return s.slice(0, at);
  };
  requireA1(header(base) === header(head), 'PROTECTED_PATH');
}

export function inspectRange(root, m, head) {
  const ids = readGit(root, 'rev-list', '--max-count=' + (m.maxCommits + 1), m.base + '..' + head)
    .trim().split(/\s+/).filter(Boolean).reverse();
  requireA1(ids.length <= m.maxCommits, 'BUDGET_EXHAUSTED');
  requireA1(ids.length && readGit(root, 'merge-base', m.base, head).trim() === m.base, 'BASE_MISMATCH');
  for (const commit of readCommits(root, ids)) {
    requireA1(commit.parents.length === 1, 'MERGE_BLOCKED');
    for (const { path, status } of commit.changed) {
      requireA1(m.files.includes(path), 'OUT_OF_SCOPE');
      requireA1(['A', 'M'].includes(status) &&
        readGit(root, 'ls-tree', commit.sha, '--', path).startsWith('100644 blob '), 'UNSAFE_CHANGE');
      if (path === 'STATE.md') checkState(root, m.base, commit.sha);
    }
    const cards = parseTrailers(root, commit.message).filter(p => p.key === 'Roadbook-Card');
    requireA1(cards.length === 1 && cards[0].value === m.card, 'WRONG_CARD');
  }
  const diff = readGit(root, 'diff', '--no-ext-diff', '--no-textconv', '--binary', m.base, head);
  requireA1(diff && readGit(root, 'diff', '--name-only', '-z', m.base, head)
    .split('\0').some(file => file && file !== 'STATE.md'), 'NO_PROGRESS');
  return { diff, commits: ids };
}
