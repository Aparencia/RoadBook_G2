// tools/lib/commit.mjs · 提交（G1b 写面的另一半）
// 规范见 design/git-commit.md §3 第 4 段与 §4：消息由字段拼、树哈希绑定、提交后回读、失败保留现场。
import fs from 'node:fs';
import path from 'node:path';
import {
  absoluteGitDir,
  changedPaths,
  git,
  messageOf,
  parentsOf,
  parseTrailers,
  resolveCommit,
  shortSha,
} from './git.mjs';
import { MAX_VALUE, RECEIPT_KEYS, scopeSha } from './receipts.mjs';
import { differences } from './audit.mjs';
import { stagedChanges } from './stage.mjs';

export const TYPES = ['feat', 'fix', 'docs', 'chore', 'style', 'refactor', 'test'];

export function buildSubject({ batch, type, scope, summary }) {
  return `${batch} ${type}(${scope}): ${summary}`;
}

export function buildMessage(fields, receipt) {
  const lines = [buildSubject(fields)];
  const body = (fields.body ?? '').replace(/\s+$/, '');
  if (body) lines.push('', body);
  lines.push('', ...RECEIPT_KEYS.map((key) => `${key}: ${receipt[key]}`));
  return lines.join('\n') + '\n';
}

/** 字段校验：空、换行、NUL、超长、非法 type */
export function validateFields(fields) {
  const problems = [];
  const bad = (detail) => problems.push({ code: 'MESSAGE_INVALID', detail });
  for (const key of ['card', 'batch', 'type', 'scope', 'summary', 'gate']) {
    const value = fields[key];
    if (typeof value !== 'string' || value.trim() === '') bad(`--${key} 为空`);
    else if (/[\r\n\0]/.test(value)) bad(`--${key} 含换行或 NUL`);
  }
  if (typeof fields.type === 'string' && fields.type && !TYPES.includes(fields.type)) {
    bad(`--type 只能是 ${TYPES.join('/')}`);
  }
  if (typeof fields.summary === 'string' && fields.summary.length > 120) {
    bad(`--summary 超过 120 字符（${fields.summary.length}）`);
  }
  for (const key of ['card', 'batch', 'gate']) {
    if (typeof fields[key] === 'string' && fields[key].length > MAX_VALUE) {
      bad(`${key} 超过 ${MAX_VALUE} 字符`);
    }
  }
  return problems;
}

function trailersOf(root, message) {
  const out = {};
  for (const { key, value } of parseTrailers(root, message)) out[key] = value;
  return out;
}

function treeOfRev(root, rev) {
  const r = git(['rev-parse', `${rev}^{tree}`], { cwd: root });
  return r.code === 0 ? r.out.trim() : null;
}

// write-tree 会更新 cache-tree。证据判定期间只允许刷新副本。
function candidateTree(root) {
  const index = git(['rev-parse', '--git-path', 'index'], { cwd: root });
  if (index.code !== 0) return null;
  const source = path.resolve(root, index.out.trimEnd());
  const dir = fs.mkdtempSync(path.join(absoluteGitDir(root), 'receipt-index-'));
  const copy = path.join(dir, 'index');
  try {
    fs.copyFileSync(source, copy);
    const result = git(['write-tree'], { cwd: root, env: { GIT_INDEX_FILE: copy } });
    return result.code === 0 ? result.out.trim() : null;
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * 提交一批。返回 { ok, code, commit?, tree?, receipt?, problems? }
 * expectTree 必须来自 stage 的输出：它把"比对过的那份内容"绑进提交。
 */
export function commitBatch(root, fields, expectTree, evidence) {
  if (!/^[0-9a-f]{40}$/.test(expectTree ?? '')) {
    return { ok: false, code: 'INVALID_TREE', detail: '--expect-tree 必须是 40 位小写十六进制树哈希' };
  }

  const head = resolveCommit(root, 'HEAD');
  const headTree = head ? treeOfRev(root, head) : null;
  const mismatch = { ok: false, code: 'EVIDENCE_MISMATCH', detail: '证据与父提交、候选树或门禁读数不符' };
  let tree = evidence === undefined ? git(['write-tree'], { cwd: root }).out.trim() : null;

  // 幂等：HEAD 已是同一 Card+Batch
  if (head) {
    const message = messageOf(root, head);
    const trailers = trailersOf(root, message);
    if (trailers['Roadbook-Card'] === fields.card && trailers['Roadbook-Batch'] === fields.batch) {
      if (headTree === expectTree) {
        if (evidence !== undefined) {
          const parents = parentsOf(root, head);
          const gate = trailers['Roadbook-Gate'];
          if (parents?.length !== 1 || gate !== fields.gate ||
              message.trimEnd() !== buildMessage(fields, trailers).trimEnd() ||
              differences(evidence, parents[0], headTree, gate)?.length !== 0) return mismatch;
          tree = headTree;
        }
        return { ok: true, code: 'NOOP', commit: head, short: shortSha(root, head), tree, message: '已提交，跳过' };
      }
      return {
        ok: false,
        code: 'CONFLICT',
        commit: head,
        detail: `同批已提交为 ${head.slice(0, 7)}，但树 ${headTree?.slice(0, 7)} ≠ 预演树 ${expectTree.slice(0, 7)}`,
      };
    }
  }

  if (evidence !== undefined) {
    tree = candidateTree(root);
    if (tree !== expectTree || differences(evidence, head, tree, fields.gate)?.length !== 0) return mismatch;
  }
  if (tree !== expectTree) {
    return {
      ok: false,
      code: 'STAGED_CHANGED',
      detail: `索引树 ${tree.slice(0, 7)} ≠ 预演树 ${expectTree.slice(0, 7)}：暂存之后索引被改过，或混入了别的暂存`,
    };
  }
  if (tree === headTree) {
    return { ok: false, code: 'NO_CHANGES', detail: '索引与 HEAD 相同，没有可提交的改动' };
  }

  const changes = stagedChanges(root, head);
  if (!changes || changes.length === 0) {
    return { ok: false, code: 'NO_CHANGES', detail: '读不到索引与 HEAD 的差异清单' };
  }

  const receipt = {
    'Roadbook-Card': fields.card,
    'Roadbook-Batch': fields.batch,
    'Roadbook-Anchor': head ?? 'root',
    'Roadbook-Scope-Sha': scopeSha(changes.map((c) => c.path)),
    'Roadbook-Gate': fields.gate,
  };
  const subject = buildSubject(fields);
  const message = buildMessage(fields, receipt);

  const parseProblems = [];
  const parsed = trailersOf(root, message);
  for (const key of RECEIPT_KEYS) {
    if (parsed[key] !== receipt[key]) {
      parseProblems.push({ code: 'MESSAGE_INVALID', detail: `${key} 预解析不一致：${parsed[key] ?? '(无)'}` });
    }
    if ((receipt[key] ?? '').length > MAX_VALUE) {
      parseProblems.push({ code: 'MESSAGE_INVALID', detail: `${key} 超过 ${MAX_VALUE} 字符` });
    }
  }
  if (parseProblems.length > 0) return { ok: false, code: 'MESSAGE_INVALID', problems: parseProblems };

  const gitDir = absoluteGitDir(root);
  const msgFile = path.join(gitDir, 'receipt-msg.txt');
  fs.writeFileSync(msgFile, message, 'utf8');
  try {
    const r = git(['commit', '-F', msgFile, '--cleanup=verbatim'], { cwd: root });
    if (r.code !== 0) {
      return {
        ok: false,
        code: 'COMMIT_REJECTED',
        detail: (r.err || r.out).trim() || `git commit 退出 ${r.code}`,
        message: '索引保持原样（失败保留现场）',
      };
    }
  } finally {
    fs.rmSync(msgFile, { force: true });
  }

  const after = resolveCommit(root, 'HEAD');
  const readback = readbackCommit(root, after, head, receipt, subject);
  if (!readback.ok) {
    return { ok: false, code: 'POST_COMMIT_MISMATCH', commit: after, problems: readback.problems };
  }
  return {
    ok: true,
    code: 'OK',
    commit: after,
    short: shortSha(root, after),
    tree,
    changes,
    receipt,
    subject,
  };
}

/** 提交后回读：父提交、五个 trailer、Scope-Sha、标题 */
export function readbackCommit(root, sha, before, receipt, subject) {
  const problems = [];
  if (!sha) return { ok: false, problems: [{ code: 'POST_COMMIT_MISMATCH', detail: '提交后读不到 HEAD' }] };
  if (sha === before) problems.push({ code: 'HEAD_UNCHANGED', detail: 'HEAD 没有前进' });

  const parents = parentsOf(root, sha) ?? [];
  const expectedParents = before ? [before] : [];
  if (parents.length !== expectedParents.length || parents.some((p, i) => p !== expectedParents[i])) {
    problems.push({ code: 'PARENT_MISMATCH', detail: `父提交 ${parents.join(',') || '(无)'} ≠ ${expectedParents.join(',') || '(无)'}` });
  }

  const message = messageOf(root, sha);
  const got = trailersOf(root, message);
  for (const key of RECEIPT_KEYS) {
    if (got[key] !== receipt[key]) {
      problems.push({ code: 'TRAILER_MISMATCH', detail: `${key}: 写入 ${receipt[key]}，读回 ${got[key] ?? '(无)'}` });
    }
  }

  const changed = changedPaths(root, sha);
  const actualScope = scopeSha(changed.map((c) => c.path));
  if (actualScope !== receipt['Roadbook-Scope-Sha']) {
    problems.push({ code: 'SCOPE_MISMATCH', detail: `写入 ${receipt['Roadbook-Scope-Sha']}，复算 ${actualScope}` });
  }

  const firstLine = (message.split('\n')[0] ?? '').trim();
  if (firstLine !== subject) {
    problems.push({ code: 'SUBJECT_MISMATCH', detail: `写入「${subject}」，读回「${firstLine}」` });
  }

  return { ok: problems.length === 0, problems, changed };
}
