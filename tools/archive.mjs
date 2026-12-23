#!/usr/bin/env node
// tools/archive.mjs · R-010 归档分支入口：export / show / list / verify
import path from 'node:path';
import { assertGit, repoRoot } from './lib/git.mjs';
import {
  ARCHIVE_BRANCH,
  exportArchive,
  listArchive,
  readArchiveFile,
  readArchiveRecord,
  verifyAllArchives,
  verifyArchiveTag,
} from './lib/archive.mjs';

const USAGE = `用法：
  node tools/archive.mjs export --card R-xxx --version vX.Y.Z --source <rev> [--source <rev>...] [--cwd <dir>] [--json]
  node tools/archive.mjs show   --card R-xxx [--file spec.md|review.md|review-<后缀>.md|manifest.json] [--cwd <dir>] [--json]
  node tools/archive.mjs list   [--cwd <dir>] [--json]
  node tools/archive.mjs verify (--tag vX.Y.Z | --all) [--cwd <dir>] [--json]

  export  从已提交的源快照取定稿需求单/审查单，追加写入孤儿分支 docs-archive；不切分支、不碰主索引与工作树
  show    只读查看一条归档（默认列出全部文件；--file 原样输出单文件）
  list    只读列出归档记录
  verify  只读核对 tag / 归档提交 / 源文件 / manifest / index；--all 核对全部记录

只读命令不改 refs、索引、工作树；export 只更新 refs/heads/docs-archive，失败不移动 ref。
退出码：0 成功（含幂等 NOOP）；1 判据不符；2 环境或用法。`;

class UsageError extends Error {}
const CARD_RE = /^R-\d{3}$/;
const VERSION_RE = /^v\d+\.\d+\.\d+$/;

function parseArgs(argv) {
  const out = {
    command: null,
    card: null,
    version: null,
    sources: [],
    file: null,
    tag: null,
    all: false,
    cwd: null,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--json') out.json = true;
    else if (arg === '--all') out.all = true;
    else if (['--card', '--version', '--source', '--file', '--tag', '--cwd'].includes(arg)) {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${arg} 缺值`);
      if (arg === '--source') out.sources.push(value);
      else if (arg === '--card') out.card = value;
      else if (arg === '--version') out.version = value;
      else if (arg === '--file') out.file = value;
      else if (arg === '--tag') out.tag = value;
      else out.cwd = value;
    } else if (!arg.startsWith('-') && out.command === null) out.command = arg;
    else throw new UsageError(`未知参数：${arg}`);
  }
  return out;
}

function fail(code, message, exit, json) {
  if (json) process.stdout.write(JSON.stringify({ ok: false, code, message }) + '\n');
  else process.stderr.write(`[红] ${code}：${message}\n`);
  process.exitCode = exit;
}

function checkShape(opts) {
  const c = opts.command;
  const unexpected = (flag, present) => {
    if (present) throw new UsageError(`${c} 不接受 ${flag}`);
  };
  if (c === 'export') {
    if (!opts.card) throw new UsageError('export 缺 --card');
    if (!opts.version) throw new UsageError('export 缺 --version');
    if (opts.sources.length === 0) throw new UsageError('export 缺 --source');
    if (!CARD_RE.test(opts.card)) throw new UsageError(`需求号应形如 R-010：${opts.card}`);
    if (!VERSION_RE.test(opts.version)) throw new UsageError(`版本号应形如 v0.10.0：${opts.version}`);
    unexpected('--file', opts.file !== null);
    unexpected('--tag', opts.tag !== null);
    unexpected('--all', opts.all);
  } else if (c === 'show') {
    if (!opts.card) throw new UsageError('show 缺 --card');
    if (!CARD_RE.test(opts.card)) throw new UsageError(`需求号应形如 R-010：${opts.card}`);
    unexpected('--version', opts.version !== null);
    unexpected('--source', opts.sources.length > 0);
    unexpected('--tag', opts.tag !== null);
    unexpected('--all', opts.all);
  } else if (c === 'list') {
    unexpected('--card', opts.card !== null);
    unexpected('--version', opts.version !== null);
    unexpected('--source', opts.sources.length > 0);
    unexpected('--file', opts.file !== null);
    unexpected('--tag', opts.tag !== null);
    unexpected('--all', opts.all);
  } else if (c === 'verify') {
    if ((opts.tag === null) === !opts.all) throw new UsageError('verify 必须且只能给 --tag 或 --all 之一');
    unexpected('--card', opts.card !== null);
    unexpected('--version', opts.version !== null);
    unexpected('--source', opts.sources.length > 0);
    unexpected('--file', opts.file !== null);
  } else if (c === '--help' || c === '-h') {
    opts.help = true;
  } else {
    throw new UsageError(`未知子命令：${c}`);
  }
}

function printFailure(result, opts) {
  fail(result.code ?? 'ARCHIVE_FAILED', result.message ?? '归档操作失败', 1, opts.json);
}

export function main(argv) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    process.stderr.write(`${err.message}\n\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }
  if (opts.help) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  if (!opts.command) {
    process.stderr.write(`缺子命令\n\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }
  try {
    checkShape(opts);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    process.stderr.write(`${err.message}\n\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }

  const cwd = opts.cwd ? path.resolve(opts.cwd) : process.cwd();
  let root;
  try {
    assertGit(cwd);
    root = repoRoot(cwd);
  } catch (err) {
    fail(err.code ?? 'GIT_ERROR', err.message, 2, opts.json);
    return;
  }
  if (!root) {
    fail('NOT_A_REPO', `${cwd} 不在 git 工作树里`, 2, opts.json);
    return;
  }

  if (opts.command === 'export') {
    const result = exportArchive(root, { card: opts.card, version: opts.version, sources: opts.sources });
    if (!result.ok) {
      printFailure(result, opts);
      return;
    }
    if (opts.json) {
      process.stdout.write(JSON.stringify(result) + '\n');
      return;
    }
    process.stdout.write(
      `archive export · ${result.card} · ${result.version}\n` +
        `${result.code === 'NOOP' ? '无需写入（同内容已归档）' : '已写入'} · docs-commit ${result.docsCommit} · ${result.manifest.files.length} 文件 · ${ARCHIVE_BRANCH}\n`,
    );
    return;
  }

  if (opts.command === 'show' && opts.file !== null) {
    const result = readArchiveFile(root, opts.card, opts.file);
    if (!result.ok) {
      printFailure(result, opts);
      return;
    }
    if (opts.json) {
      process.stdout.write(
        JSON.stringify({ ok: true, card: opts.card, file: opts.file, content: result.content.toString('utf8') }) + '\n',
      );
    }
    else process.stdout.write(result.content);
    return;
  }

  if (opts.command === 'show') {
    const result = readArchiveRecord(root, opts.card);
    if (!result.ok) {
      printFailure(result, opts);
      return;
    }
    if (opts.json) {
      process.stdout.write(
        JSON.stringify({
          ok: true,
          card: opts.card,
          branch: result.branch,
          docsCommit: result.tip,
          manifest: result.manifest,
          files: result.files.map((file) => ({ path: file.path, content: file.content.toString('utf8') })),
        }) + '\n',
      );
      return;
    }
    const lines = [
      `archive show · ${opts.card} · ${result.manifest.version} · ${ARCHIVE_BRANCH}@${result.tip.slice(0, 12)}`,
      `文件：${result.manifest.files.map((entry) => entry.path).join('、')}`,
    ];
    const order = (name) => (name === 'spec.md' ? '0' : name === 'review.md' ? '1' : `2-${name}`);
    for (const file of [...result.files].sort((a, b) => order(a.path).localeCompare(order(b.path)))) {
      lines.push(`----- ${file.path} -----`);
      lines.push(file.content.toString('utf8').replace(/\r?\n$/, ''));
    }
    process.stdout.write(`${lines.join('\n')}\n`);
    return;
  }

  if (opts.command === 'list') {
    const result = listArchive(root);
    if (!result.ok) {
      printFailure(result, opts);
      return;
    }
    if (opts.json) {
      process.stdout.write(JSON.stringify(result) + '\n');
      return;
    }
    if (!result.exists) {
      process.stdout.write(`archive list · ${ARCHIVE_BRANCH} · （无归档）\n`);
      return;
    }
    const lines = [`archive list · ${ARCHIVE_BRANCH} @ ${result.tip.slice(0, 12)} · ${result.records.length} 条`];
    for (const manifest of result.records) {
      lines.push(`${manifest.card}  ${manifest.version}  ${manifest.files.length} 文件  ${manifest.sourceCommits.map((s) => s.slice(0, 7)).join('+')}`);
    }
    process.stdout.write(`${lines.join('\n')}\n`);
    return;
  }

  const result = opts.all ? verifyAllArchives(root) : verifyArchiveTag(root, opts.tag);
  if (!result.ok) {
    printFailure(result, opts);
    return;
  }
  if (opts.json) {
    process.stdout.write(JSON.stringify(result) + '\n');
    return;
  }
  if (opts.all) {
    process.stdout.write(`archive verify · 全部 ${result.records} 条 · 绿 · ${ARCHIVE_BRANCH}@${result.tip.slice(0, 12)}\n`);
  } else {
    const link = result.backfilled ? '回填（旧 tag 不强求 Docs-Commit）' : `docs-commit ${result.docsCommit.slice(0, 12)}`;
    process.stdout.write(`archive verify · ${result.version} · 绿 · ${result.card} · ${link}\n`);
  }
}

if (import.meta.main) main(process.argv.slice(2));
