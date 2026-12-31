import { git, parseTrailers, readCommits, resolveCommit } from './git.mjs';
import { scanMarkdown, hasA1Plan, hasClarification, hasDiagramDecision, hasTakeCards } from './flow.mjs';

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
    || /[. ]$/.test(part) || /^(node_modules|vendor|tests?|__tests__|__mocks__|specs?)$/i.test(part))) return false;
  if (['tools/diagram.mjs', 'tools/lib/diagrams.mjs', 'tools/docs.mjs'].includes(file)) return true;
  return file === 'README.md' || file === 'STATE.md' || /^(design|docs\/guides)\/.+\.md$/.test(file)
    || (/^src\/.+\.(?:[cm]?[jt]sx?|css|html)$/.test(file) && !/(?:^|[\/._-])(?:tests?|specs?)(?:[\/._-]|$)/i.test(file));
}

// 统一识别两区及其间的一级、二级标题。空标题和可能的 Setext 分界也不能跨过。
function stateBoundary(row) {
  if (row.kind !== 'text') return null;
  const line = row.text.replace(/^ {0,3}/, '').trimEnd();
  if (/^#{1,2}(?:[ \t]|$)/.test(line)) return line.replace(/[ \t]+#+$/, '');
  return /^(?:=+|-+)$/.test(line) ? line : null;
}

// 只接受 STATE 的字段格式。Markdown 扫描器用于排除完整围栏，不能靠删注释拼出授权。
function readStateCard(lines, rows, start, end, code) {
  let card;
  for (let i = 0; i <= end; i++) {
    const raw = lines[i];
    // 列表项会改变围栏的相对缩进。授权头只接受顶格开闭的围栏。
    if (rows[i].kind === 'fence') requireA1(!raw.startsWith(' '), code);
    if (rows[i].kind === 'fence' || rows[i].kind === 'fenceContent') continue;
    requireA1(raw === rows[i].text && !/[<\r\0]/.test(raw), code);
    if (i === start || i === end || /^[ \t]*$/.test(raw)) continue;
    if (i < start) {
      requireA1(/^(?: {0,3}#{1,2}[ \t]|> |- (?:项目|门禁|规约)：)/.test(raw), code);
      continue;
    }
    // 缩进代码不提供字段，注释等歧义已在上方拒绝。
    if (/^(?: {4}| {0,3}\t)/.test(raw)) continue;
    if (/^- (?:下一步|版本|锚点)：/.test(raw)) continue;
    const field = /^- 当前需求：[ \t]*(R-\d{3})[ \t]*(?:（[^）]*）|\([^)]*\))?[ \t]*$/.exec(raw);
    requireA1(field && !card, code);
    card = field[1];
  }
  requireA1(card, code);
  return card;
}

// 两区的顺序与唯一性决定授权边界。历史中的同名字段没有裁决权。
function stateAuthority(source, code) {
  const rows = scanMarkdown(source, { lists: false });
  const boundaries = rows.map(stateBoundary);
  const unique = pattern => {
    const positions = boundaries.flatMap((line, i) => line && pattern.test(line) ? [i] : []);
    requireA1(positions.length === 1, code);
    return positions[0];
  };
  const start = unique(/^##[ \t]+裁决区(?:（人）)?$/);
  const end = unique(/^##[ \t]+记录区(?:（agent）)?$/);
  requireA1(start < end && !boundaries.slice(start + 1, end).some(Boolean), code);
  const card = readStateCard(source.split(/\r?\n/), rows, start, end, code);
  return { card, header: source.split('\n').slice(0, end + 1).join('\n') };
}

// 始终读取授权时的提交，恢复时工作树可能已有实现提交。
export function authorizeBase(root, id, m) {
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
  const spec = readGit(root, 'show', m.base + ':docs/specs/' + m.card + '.md');
  const state = readGit(root, 'show', m.base + ':STATE.md');
  const status = spec.split(/\r?\n/).find(line => line.trim() && !line.startsWith('# '));
  requireA1(/^状态[:：][ \t]*(approved|building)(?:[（( \t]|$)/.test(status)
    && stateAuthority(state, 'NOT_APPROVED').card === m.card, 'NOT_APPROVED');
  requireA1(hasA1Plan(spec) && hasClarification(spec) && hasDiagramDecision(spec) && hasTakeCards(spec), 'MISSING_PLAN');
  return spec;
}

export function authorize(root, id, m) {
  const { branch, head } = snapshot(root);
  requireA1(head === m?.base, 'BASE_MISMATCH');
  return { branch, spec: authorizeBase(root, id, m) };
}

function checkState(root, base, head) {
  const header = sha => {
    const s = readGit(root, 'show', sha + ':STATE.md');
    return stateAuthority(s, 'PROTECTED_PATH').header;
  };
  requireA1(header(base) === header(head), 'PROTECTED_PATH');
}

export function inspectRange(root, m, head, observation = {}) {
  const ids = readGit(root, 'rev-list', '--max-count=' + (m.maxCommits + 1), m.base + '..' + head)
    .trim().split(/\s+/).filter(Boolean).reverse();
  observation.used = ids.length;
  observation.lowerBound = ids.length > m.maxCommits;
  requireA1(!observation.lowerBound, 'BUDGET_EXHAUSTED');
  requireA1(ids.length && readGit(root, 'merge-base', m.base, head).trim() === m.base, 'BASE_MISMATCH');
  for (const commit of readCommits(root, ids)) {
    observation.violation = { sha: commit.sha };
    requireA1(commit.parents.length === 1, 'MERGE_BLOCKED');
    for (const { path, status } of commit.changed) {
      observation.violation = { sha: commit.sha, path, status };
      requireA1(m.files.includes(path), 'OUT_OF_SCOPE');
      requireA1(['A', 'M'].includes(status) &&
        readGit(root, 'ls-tree', commit.sha, '--', path).startsWith('100644 blob '), 'UNSAFE_CHANGE');
      if (path === 'STATE.md') checkState(root, m.base, commit.sha);
    }
    observation.violation = { sha: commit.sha };
    const cards = parseTrailers(root, commit.message).filter(p => p.key === 'Roadbook-Card');
    requireA1(cards.length === 1 && cards[0].value === m.card, 'WRONG_CARD');
  }
  observation.violation = null;
  const diff = readGit(root, 'diff', '--no-ext-diff', '--no-textconv', '--binary', m.base, head);
  requireA1(diff && readGit(root, 'diff', '--name-only', '-z', m.base, head)
    .split('\0').some(file => file && file !== 'STATE.md'), 'NO_PROGRESS');
  return { diff, commits: ids };
}
