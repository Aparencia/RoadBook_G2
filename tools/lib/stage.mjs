// tools/lib/stage.mjs · 预演与暂存（G1b 写面的一半）
// 规范见 design/git-commit.md §3：清单只收文件；预演走临时索引；暂存后读回比对；不齐即回滚。
import fs from 'node:fs';
import path from 'node:path';
import { absoluteGitDir, git, gitZ } from './git.mjs';

const TEMP_INDEX = 'index.receipt.dry';

/** 解析清单文本：一行一个路径；# 注释、空行跳过；去重保序 */
export function parseManifest(text) {
  const problems = [];
  const seen = new Set();
  const paths = [];
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.includes('\0')) {
      problems.push({ code: 'MANIFEST_INVALID', detail: '含 NUL 字符' });
      continue;
    }
    if (line.startsWith('/') || /^[A-Za-z]:[\\/]/.test(line)) {
      problems.push({ code: 'ABSOLUTE_PATH', path: line, detail: '清单只收仓库根相对路径' });
      continue;
    }
    const normalized = line.replace(/\\/g, '/');
    if (normalized.split('/').some((seg) => seg === '..')) {
      problems.push({ code: 'PARENT_TRAVERSAL', path: line, detail: '路径不得含 ..' });
      continue;
    }
    const cleaned = normalized.replace(/^\.\//, '').replace(/\/+$/, '');
    if (!cleaned || cleaned === '.') {
      problems.push({ code: 'MANIFEST_INVALID', path: line, detail: '规范化后为空' });
      continue;
    }
    if (seen.has(cleaned)) continue;
    seen.add(cleaned);
    paths.push(cleaned);
  }
  if (paths.length === 0 && problems.length === 0) {
    problems.push({ code: 'EMPTY_MANIFEST', detail: '清单里没有文件路径' });
  }
  return { paths, problems };
}

/** 逐条确认文件在库里（已跟踪）或在磁盘上（未跟踪且未被忽略） */
export function validatePaths(root, paths) {
  const tracked = new Set(gitZ(['ls-files', '-z'], { cwd: root }).parts);
  const others = new Set(
    gitZ(['ls-files', '--others', '--exclude-standard', '-z'], { cwd: root }).parts,
  );
  const lower = new Map([...tracked].map((p) => [p.toLowerCase(), p]));
  const problems = [];
  for (const p of paths) {
    if (tracked.has(p) || others.has(p)) continue;
    const abs = path.join(root, p);
    if (fs.existsSync(abs)) {
      if (fs.statSync(abs).isDirectory()) {
        problems.push({ code: 'DIR_NOT_SUPPORTED', path: p, detail: '清单只收文件，不收目录' });
      } else {
        problems.push({ code: 'IGNORED_PATH', path: p, detail: '被 .gitignore 排除：要提交请显式改写清单' });
      }
      continue;
    }
    const hit = lower.get(p.toLowerCase());
    if (hit) problems.push({ code: 'CASE_MISMATCH', path: p, detail: `库里的大小写是 ${hit}` });
    else problems.push({ code: 'PATH_NOT_FOUND', path: p, detail: '既不在索引里，也不在磁盘上' });
  }
  return { ok: problems.length === 0, problems };
}

/** 索引必须整体干净，否则回滚无法证明正确 */
export function indexIsClean(root, head) {
  if (!head) return gitZ(['ls-files', '-z'], { cwd: root }).parts.length === 0;
  return git(['diff', '--cached', '--quiet', 'HEAD'], { cwd: root }).code === 0;
}

function pathspecInput(paths) {
  return paths.map((p) => `:(literal)${p}`).join('\0') + '\0';
}

// Git's diff.orderFile is presentation only. Keep every entry, including duplicates.
export function orderedChanges(changes) {
  return [...changes].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

function diffCached(root, head, env) {
  const args = ['diff', '--cached', '--name-status', '-z', '--no-renames'];
  if (head) args.push(head);
  const r = gitZ(args, { cwd: root, env });
  if (r.code !== 0) return null;
  const changes = [];
  for (let i = 0; i + 1 < r.parts.length; i += 2) changes.push({ status: r.parts[i], path: r.parts[i + 1] });
  return orderedChanges(changes);
}

/** 暂存对比 HEAD 的变更清单；读不到返回 null */
export function stagedChanges(root, head) {
  return diffCached(root, head);
}

function withTempIndex(root, fn) {
  const gitDir = absoluteGitDir(root);
  if (!gitDir) return { ok: false, code: 'NOT_A_REPO', detail: '找不到 .git 目录' };
  const temp = path.join(gitDir, TEMP_INDEX);
  fs.rmSync(temp, { force: true });
  try {
    return fn({ GIT_INDEX_FILE: temp });
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

/** 预演：临时索引里算一遍，真实索引零改动 */
export function planStage(root, paths, head) {
  return withTempIndex(root, (env) => {
    const readTree = git(head ? ['read-tree', head] : ['read-tree', '--empty'], { cwd: root, env });
    if (readTree.code !== 0) {
      return { ok: false, code: 'PREVIEW_FAILED', detail: readTree.err.trim() };
    }
    const add = git(['add', '--pathspec-from-file=-', '--pathspec-file-nul'], {
      cwd: root,
      env,
      input: pathspecInput(paths),
    });
    if (add.code !== 0) return { ok: false, code: 'PREVIEW_FAILED', detail: add.err.trim() };
    const tree = git(['write-tree'], { cwd: root, env }).out.trim();
    const changes = diffCached(root, head, env);
    if (!changes) return { ok: false, code: 'PREVIEW_FAILED', detail: '读不到预演变更清单' };
    return { ok: true, tree, changes };
  });
}

/** 暂存：写真实索引 → 读回比对 → 不齐回滚 */
export function applyStage(root, paths, head, expectTree) {
  const add = git(['add', '--pathspec-from-file=-', '--pathspec-file-nul'], {
    cwd: root,
    input: pathspecInput(paths),
  });
  if (add.code !== 0) {
    return { ok: false, code: 'ADD_FAILED', detail: add.err.trim() || `git add 退出 ${add.code}` };
  }

  const changes = diffCached(root, head);
  if (!changes) {
    rollbackStage(root, paths, head);
    return { ok: false, code: 'STAGE_FAILED', detail: '读不到暂存后的变更清单' };
  }
  const tree = git(['write-tree'], { cwd: root }).out.trim();
  const result = checkStage(paths, changes, tree, expectTree);
  if (!result.ok) {
    rollbackStage(root, paths, head);
    return result;
  }
  return { ...result, blobs: stagedBlobs(root, paths) };
}

/** 正常暂存与崩溃恢复共用同一判定，只有写入方负责回滚。 */
export function checkStage(paths, changes, tree, expectTree) {
  const declared = new Set(paths);
  const actual = new Set(changes.map((c) => c.path));
  const extra = [...actual].filter((p) => !declared.has(p)).sort();
  const missing = [...declared].filter((p) => !actual.has(p)).sort();
  const treeChanged = expectTree && tree !== expectTree;

  if (extra.length > 0 || missing.length > 0 || treeChanged) {
    return {
      ok: false,
      code: treeChanged ? 'STAGED_CHANGED' : 'STAGE_MISMATCH',
      extra,
      missing,
      tree,
      expectTree: expectTree ?? null,
      detail: treeChanged
        ? `索引树 ${tree} 与预演树 ${expectTree} 不同`
        : `越界 ${extra.length} 个、无变化 ${missing.length} 个`,
    };
  }

  return { ok: true, tree, changes };
}

/** 回滚：把清单内路径的索引条目还原到 HEAD（无 HEAD 时从索引移除） */
export function rollbackStage(root, paths, head) {
  if (head) return git(['reset', '-q', '--', ...paths], { cwd: root });
  return git(['rm', '-q', '--cached', '--ignore-unmatch', '--', ...paths], { cwd: root });
}

/** 读回 blob：提交前把"内容"固定成哈希，而不是路径 */
export function stagedBlobs(root, paths) {
  const literal = paths.map((p) => `:(literal)${p}`);
  const r = gitZ(['ls-files', '-s', '-z', '--', ...literal], { cwd: root });
  const blobs = new Map();
  for (const entry of r.parts) {
    const m = /^(\d{6}) ([0-9a-f]+) (\d)\t([\s\S]+)$/.exec(entry);
    if (!m) continue;
    blobs.set(m[4], { mode: m[1], blob: m[2] });
  }
  return blobs;
}
