// tools/lib/receipts.mjs · 回执语法：Scope-Sha 规范化、trailer 判定
// 规范见 design/git-commit.md §4。这里只做只读判定，不写任何东西。
import { createHash } from 'node:crypto';
import { parseTrailers } from './git.mjs';

export const RECEIPT_KEYS = [
  'Roadbook-Card',
  'Roadbook-Batch',
  'Roadbook-Anchor',
  'Roadbook-Scope-Sha',
  'Roadbook-Gate',
];

export const MAX_VALUE = 160;

const utf8 = (s) => Buffer.from(s, 'utf8');

export function normalizePath(p) {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

/** 排序口径：UTF-8 字节序（不是 locale 序），去重 */
export function canonicalPaths(paths) {
  const uniq = [...new Set(paths.map(normalizePath))];
  uniq.sort((a, b) => utf8(a).compare(utf8(b)));
  return uniq;
}

/** sha256(\n 连接的规范路径) 前 12 位小写 */
export function scopeSha(paths) {
  const payload = canonicalPaths(paths).join('\n');
  return createHash('sha256').update(payload, 'utf8').digest('hex').slice(0, 12);
}

/**
 * 判定单个提交。
 * @param {{sha:string, message:string, parents:string[], changed:{status:string,path:string}[]}} commit
 * @param {Map<string,string>} seen  Card+Batch → sha（跨提交查重）
 */
export function inspectCommit(commit, seen = new Map()) {
  const problems = [];
  const red = (code, detail) => problems.push({ level: 'red', code, detail });
  const warn = (code, detail) => problems.push({ level: 'warn', code, detail });

  const subject = (commit.message.split('\n')[0] || '').trim();
  const pairs = parseTrailersSafe(commit, red);

  const values = {};
  for (const { key, value } of pairs) {
    if (!RECEIPT_KEYS.includes(key)) continue;
    if (key in values) red('DUPLICATE_TRAILER', `${key} 出现两次`);
    else values[key] = value;
  }
  for (const key of RECEIPT_KEYS) if (!(key in values)) red('MISSING_TRAILER', key);
  for (const [key, value] of Object.entries(values)) {
    if (value === '') red('EMPTY_TRAILER', key);
    else if (value.length > MAX_VALUE) red('VALUE_TOO_LONG', `${key} 长 ${value.length}`);
  }

  const anchorRaw = (values['Roadbook-Anchor'] || '').toLowerCase();
  const merge = commit.parents.length > 1;
  if (merge) {
    warn('MERGE_UNSUPPORTED', `合并提交（父 ${commit.parents.length} 个）：Anchor/Scope 规范未定义，跳过判定`);
  } else {
    if (anchorRaw && !anchorMatches(anchorRaw, commit.parents)) {
      const expected = commit.parents.length === 0 ? 'root' : commit.parents[0];
      red('ANCHOR_MISMATCH', `trailer=${anchorRaw} 实际=${expected}`);
    }
    const declared = (values['Roadbook-Scope-Sha'] || '').toLowerCase();
    if (declared) {
      const actual = scopeSha(commit.changed.map((c) => c.path));
      if (declared !== actual) red('SCOPE_MISMATCH', `trailer=${declared} 实际=${actual}`);
    }
  }

  const card = values['Roadbook-Card'];
  const batch = values['Roadbook-Batch'];
  if (card && batch) {
    const key = `${card}|${batch}`;
    if (seen.has(key)) red('DUPLICATE_BATCH', `${key} 已在 ${seen.get(key).slice(0, 7)} 出现`);
    else seen.set(key, commit.sha);
  }

  return { sha: commit.sha, subject, values, problems };
}

function anchorMatches(anchor, parents) {
  if (parents.length === 0) return anchor === 'root';
  const parent = parents[0].toLowerCase();
  return anchor === parent || (anchor.length >= 7 && parent.startsWith(anchor));
}

function parseTrailersSafe(commit, red) {
  try {
    return parseTrailers(commit.cwd ?? process.cwd(), commit.message);
  } catch (err) {
    red('TRAILER_PARSE_FAILED', err.message);
    return [];
  }
}
