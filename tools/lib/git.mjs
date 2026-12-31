// tools/lib/git.mjs · 唯一的 git 调用面
// 约定：参数走数组（不经 shell）、读取一律 -z、错误码化（不抛业务异常）、路径出入都是 `/` 分隔的仓库根相对路径。
import { spawnSync } from 'node:child_process';

export const MIN_GIT = { major: 2, minor: 25 };

const ENV = {
  GIT_TERMINAL_PROMPT: '0',
  GIT_PAGER: 'cat',
  GIT_EDITOR: 'true',
  GIT_OPTIONAL_LOCKS: '0', // 只读命令不抢索引锁
};

export class GitError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GitError';
    this.code = code;
  }
}

function run(args, { cwd, input, env } = {}) {
  const proc = spawnSync('git', args, {
    cwd,
    input,
    maxBuffer: 64 * 1024 * 1024,
    shell: false,
    windowsHide: true,
    env: { ...process.env, ...ENV, ...(env ?? {}) },
  });
  if (proc.error) {
    if (proc.error.code === 'ENOENT') throw new GitError('GIT_MISSING', 'git 不在 PATH 上');
    throw new GitError('GIT_SPAWN_FAILED', String(proc.error.message || proc.error));
  }
  const out = Buffer.isBuffer(proc.stdout) ? proc.stdout : Buffer.from(proc.stdout ?? '');
  const err = Buffer.isBuffer(proc.stderr) ? proc.stderr : Buffer.from(proc.stderr ?? '');
  return { code: proc.status ?? 1, out, err: err.toString('utf8') };
}

/** 文本输出 */
export function git(args, opts = {}) {
  const r = run(args, opts);
  return { code: r.code, out: r.out.toString('utf8'), err: r.err };
}

/** 原始字节输出（不经过 UTF-8 解码；归档逐字节校验用） */
export function gitBuffer(args, opts = {}) {
  return run(args, opts);
}

/** -z 输出：按 NUL 切成段，末尾空段丢弃 */
export function gitZ(args, opts = {}) {
  const r = run(args, opts);
  const parts = r.out.toString('utf8').split('\0');
  if (parts.length > 0 && parts[parts.length - 1] === '') parts.pop();
  return { code: r.code, parts, err: r.err };
}

export function version(cwd) {
  const r = git(['--version'], { cwd });
  const m = /git version (\d+)\.(\d+)/.exec(r.out);
  return m ? { major: Number(m[1]), minor: Number(m[2]), text: r.out.trim() } : null;
}

export function assertGit(cwd) {
  const v = version(cwd);
  if (!v) throw new GitError('GIT_VERSION_UNKNOWN', 'git --version 输出无法解析');
  const tooOld = v.major < MIN_GIT.major || (v.major === MIN_GIT.major && v.minor < MIN_GIT.minor);
  if (tooOld) throw new GitError('GIT_TOO_OLD', `git ${v.text} 低于 ${MIN_GIT.major}.${MIN_GIT.minor}`);
  return v;
}

export function repoRoot(cwd, { diagnose = false } = {}) {
  // 诊断模式让 Git 自己切换目录，避免 spawn 的 ENOENT 把不存在的 cwd 误判为缺 Git。
  const args = ['rev-parse', '--show-toplevel'];
  const r = diagnose
    ? git(['-C', cwd, ...args], { env: { LC_ALL: 'C' } })
    : git(args, { cwd });
  if (r.code === 0) return r.out.trim();
  if (!diagnose) return null;
  // 跟踪日志可以先于 fatal。只按 Git 诊断的固定前缀或末尾的系统原因判断权限。
  const lines = r.err.trim().split(/\r?\n/).filter(line => /^(?:fatal|error|warning): /i.test(line));
  // 跟踪文件不可写时 Git 仍会报告仓库定位结果。先选主错误，再判定原因。
  const reason = lines.find(line => /^fatal: /i.test(line))
    ?? lines.find(line => /^error: /i.test(line)) ?? lines[0] ?? '';
  if (/^fatal: detected dubious ownership in repository at /i.test(reason)
      || /: (?:permission denied|access (?:is )?denied|operation not permitted)\.?$/i.test(reason)) {
    throw new GitError('GIT_ACCESS_DENIED', reason + '。请核对目录所有权和访问权限。');
  }
  if (/^fatal: not a git repository(?: \(or any .*parent.*\))?: \.git$/i.test(reason)
      || /^fatal: not a git repository \(or any parent up to mount point /i.test(reason)) return null;
  throw new GitError('GIT_ERROR', reason || 'git rev-parse 退出 ' + r.code);
}

export function absoluteGitDir(cwd) {
  const r = git(['rev-parse', '--absolute-git-dir'], { cwd });
  return r.code === 0 ? r.out.trim() : null;
}

export function resolveCommit(cwd, rev) {
  const r = git(['rev-parse', '--verify', '--quiet', `${rev}^{commit}`], { cwd });
  return r.code === 0 ? r.out.trim() : null;
}

export function shortSha(cwd, rev) {
  const r = git(['rev-parse', '--short=7', rev], { cwd });
  return r.code === 0 ? r.out.trim() : null;
}

export function parentsOf(cwd, rev) {
  const r = git(['rev-list', '--parents', '-n', '1', rev], { cwd });
  if (r.code !== 0) return null;
  const cols = r.out.trim().split(/\s+/).filter(Boolean);
  return cols.slice(1);
}

export function messageOf(cwd, rev) {
  const r = git(['log', '-1', '--format=%B', rev], { cwd });
  if (r.code !== 0) throw new GitError('REV_MISSING', `读不到 ${rev} 的提交消息`);
  return r.out;
}

/** 单提交的变更清单（根提交用 --root 与空树比）；返回 [{ status, path }] */
export function changedPaths(cwd, rev) {
  const r = gitZ(
    ['diff-tree', '--root', '-r', '--no-commit-id', '--name-status', '-z', '--no-renames', rev],
    { cwd },
  );
  if (r.code !== 0) throw new GitError('DIFF_FAILED', r.err.trim() || `diff-tree ${rev} 失败`);
  const out = [];
  for (let i = 0; i + 1 < r.parts.length; i += 2) out.push({ status: r.parts[i], path: r.parts[i + 1] });
  return out;
}

/** rev-list：仅接受含 `..` 的区间或单个 rev（输出是换行分隔，不是 -z） */
export function revList(cwd, spec) {
  const r = git(['rev-list', '--reverse', spec], { cwd });
  if (r.code !== 0) return null;
  return r.out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

// 一组固定 OID 共用两次 Git 调用。严格校验边界，空消息和路径中的换行不作分隔符。
function readGroup(cwd, ids) {
  const options = { cwd, input: ids.join('\n') + '\n' };
  const log = git(['log', '--no-walk=unsorted', '--stdin', '-z', '--abbrev=7',
    '--no-notes', '--no-show-signature', '--format=%H%x00%h%x00%P%x00%B'], options);
  const fields = log.out.split('\0');
  if (log.code !== 0 || fields.pop() !== '' || fields.length !== ids.length * 4) return null;
  const commits = [];
  for (const [i, sha] of ids.entries()) {
    const [id, short, parents, body] = fields.slice(i * 4, i * 4 + 4);
    if (id !== sha || !short || !sha.startsWith(short)) return null;
    commits.push({ cwd, sha, short, parents: parents ? parents.split(' ') : [], message: body + '\n', changed: [] });
  }

  // --always 使空提交也有头；只有状态位可以是下一个提交头，路径位按原样消费。
  const diff = gitZ(['diff-tree', '--stdin', '--always', '--root', '-r', '--name-status',
    '-z', '--no-renames', '--no-abbrev'], options);
  if (diff.code !== 0) return null;
  let index = -1;
  for (let i = 0; i < diff.parts.length; i++) {
    const token = diff.parts[i];
    if (token === ids[index + 1]) {
      index++;
    } else {
      const file = diff.parts[++i];
      if (index < 0 || !/^[ADMTUXB]$/.test(token) || !file) return null;
      commits[index].changed.push({ status: token, path: file });
    }
  }
  return index + 1 === ids.length ? commits : null;
}

export function* readCommits(cwd, shas) {
  for (let offset = 0; offset < shas.length; offset += 256) {
    const ids = shas.slice(offset, offset + 256);
    let group;
    if (ids.length > 1) {
      try {
        group = readGroup(cwd, ids);
      } catch (error) {
        if (error.code !== 'GIT_SPAWN_FAILED') throw error;
      }
    }
    if (group) {
      yield* group;
      continue;
    }
    // 单笔、超出缓冲上限或不兼容的 Git 输出：沿用逐笔路径，不能跳过提交。
    for (const sha of ids) {
      yield {
        cwd, sha, parents: parentsOf(cwd, sha) ?? [], message: messageOf(cwd, sha),
        changed: changedPaths(cwd, sha), short: shortSha(cwd, sha) ?? sha.slice(0, 7),
      };
    }
  }
}

/** git 权威解析：返回 [{ key, value }]，与 verify 的口径一致 */
export function parseTrailers(cwd, message) {
  const r = git(['interpret-trailers', '--parse'], { cwd, input: message });
  if (r.code !== 0) throw new GitError('TRAILER_PARSE_FAILED', r.err.trim() || 'interpret-trailers 失败');
  const pairs = [];
  for (const line of r.out.split('\n')) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    pairs.push({ key: line.slice(0, idx).trim(), value: line.slice(idx + 1).trim() });
  }
  return pairs;
}
