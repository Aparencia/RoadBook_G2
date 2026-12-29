// R-013 · 按需读取归档和账本。归档内容只作数据，绝不进入命令行。
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { git, gitBuffer, gitZ } from './git.mjs';
import { listArchive, verifyArchiveTag, verifyIndex, verifyRecordTree } from './archive.mjs';
import { readLedger, buildReport } from './timing.mjs';

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function metadata(root) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(path.join(root, 'docs/knowledge.json'), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return { replacements: [] };
    fail('INVALID_METADATA', 'docs/knowledge.json：' + err.message);
  }
  if (!Array.isArray(data?.replacements)) fail('INVALID_METADATA', 'replacements 必须是数组');
  return data;
}

// Verify the same pinned tip for all commands, before filtering by card or query.
// Tag and timing evidence remain separate recipe checks.
function verifyCatalog(root, { tip, records }) {
  const origins = new Map();
  if (!tip) return origins;
  // A path-filtered log can omit a merge that restored a deleted manifest.
  // The archive has a single parent per append, so check ancestry without a path filter.
  const merge = git(['rev-list', '--merges', '--max-count=1', tip], { cwd: root });
  if (merge.code !== 0) fail('ARCHIVE_HISTORY_INVALID', '无法核对归档历史：' + merge.err);
  if (merge.out.trim()) fail('ARCHIVE_HISTORY_INVALID', '归档历史含多父提交 ' + merge.out.trim());
  const index = verifyIndex(root, tip, records);
  if (!index.ok) fail(index.code, index.message);
  // ls-tree -r and git diff both omit empty subtrees. Records are flat.
  const dirs = gitZ(['ls-tree', '-r', '-d', '-z', '--name-only', tip], { cwd: root });
  if (dirs.code !== 0) fail('ARCHIVE_TREE_FAILED', dirs.err);
  const nested = dirs.parts.find(name => name.includes('/'));
  if (nested) fail('ARCHIVE_UNEXPECTED_FILE', tip + ':' + nested + ' 不应包含子目录');
  for (const manifest of records) {
    const { card } = manifest;
    const checked = verifyRecordTree(root, tip, card, manifest);
    if (!checked.ok) fail(checked.code, checked.message);
    const location = card + '/manifest.json';
    // Follow the pinned history, without treating a later re-add as the origin.
    const added = git(['log', '--full-history', '--reverse', '--no-renames', '--format=%H',
      '--diff-filter=A', tip, '--', location], { cwd: root });
    const [docsCommit, readded] = added.out.trim().split('\n');
    if (added.code !== 0 || !docsCommit) fail('ARCHIVE_RECORD_MISSING', '无法定位 ' + location);
    if (readded) fail('ARCHIVE_FILE_MISMATCH', location + ' 在首次归档 ' + docsCommit + ' 后重复加入');
    if (docsCommit !== tip) {
      // Compare directory objects, including modes and empty subtrees.
      const trees = git(['rev-parse', docsCommit + ':' + card, tip + ':' + card], { cwd: root });
      const [first, current] = trees.out.trim().split('\n');
      if (trees.code !== 0 || !first || first !== current) {
        fail('ARCHIVE_FILE_MISMATCH', card + ' 与首次归档 ' + docsCommit + ' 不符');
      }
    }
    origins.set(card, docsCommit);
  }
  return origins;
}

// 同一次查询固定归档头，按需核对原始提交。
function catalog(root) {
  const archive = listArchive(root);
  if (!archive.ok) fail(archive.code, archive.message);
  const origins = verifyCatalog(root, archive);
  const records = new Map(archive.records.map(item => [item.card, item]));
  const cache = new Map();
  function read(card, file) {
    const key = card + '/' + file;
    if (cache.has(key)) return cache.get(key);
    const entry = records.get(card)?.files.find(f => f.path === file);
    if (!entry) fail('ARCHIVE_FILE_MISSING', key);
    const location = entry.sourceCommit + ':' + entry.sourcePath;
    const result = gitBuffer(['show', location], { cwd: root });
    if (result.code !== 0 || result.out.length !== entry.bytes ||
        createHash('sha256').update(result.out).digest('hex') !== entry.sha256) {
      fail('ARCHIVE_FILE_MISMATCH', location + ' 与 ' + card + '/manifest.json 不符');
    }
    const content = result.out.toString('utf8');
    cache.set(key, content);
    return content;
  }
  return { records, read, origins, tip: archive.tip, branch: archive.branch };
}

function relationships(catalog, replacements) {
  const next = new Map();
  for (const link of replacements) {
    const { from, to, source } = link ?? {};
    const bad = detail => fail('INVALID_REPLACEMENT', from + ' → ' + to + '：' + detail);
    if (!catalog.records.has(from) || !catalog.records.has(to)) bad('缺少归档卡');
    if (from === to || next.has(from)) bad('自引用或重复指定后继');
    if (![from, to].includes(source?.card)) bad('来源必须属于这两张卡之一');
    const entry = catalog.records.get(source.card).files.find(f => f.path === source.file);
    if (!entry || entry.sha256 !== source.sha256 || typeof source.quote !== 'string' ||
        !source.quote.trim() || !catalog.read(source.card, source.file).includes(source.quote)) {
      bad('无法核对来源或引文');
    }
    next.set(from, link);
  }
  const checked = new Set();
  for (const start of next.keys()) {
    const seen = new Set();
    let current = start;
    while (next.has(current) && !checked.has(current)) {
      if (seen.has(current)) fail('INVALID_REPLACEMENT', '替代关系成环：' + current);
      seen.add(current);
      current = next.get(current).to;
    }
    for (const id of seen) checked.add(id);
  }
  return next;
}

function section(text, name) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex(line => line.trimEnd() === '## ' + name);
  if (start < 0) return null;
  const body = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,2}\s/.test(line)) break;
    body.push(line);
  }
  return body.join('\n').trim() || null;
}

function timingRecipe(root, page, evidence) {
  if (page.card !== 'R-011') return null;
  const reasons = [];
  if (page.successor) reasons.push('该做法已替代，参见 ' + page.successor.to);
  if (page.version !== 'v0.11.0' || evidence?.version !== page.version ||
      !page.archive.files.every(f => evidence.hashes?.[f.path] === f.sha256)) {
    reasons.push('缺少匹配的版本或来源摘要');
  }
  const check = verifyArchiveTag(root, 'v0.11.0');
  if (!check.ok || check.card !== page.card || check.tip !== page.archive.tip) {
    reasons.push('发布归档未通过核对：' + (check.ok ? '卡号或归档头变化' : check.code));
  }
  const build = page.timing.phases.find(p => p.phase === 'build');
  if (!build || build.open || build.wallMs === null || build.toolGateMs === null) {
    reasons.push('缺少已闭合的 build 窗口或工具计时');
  }
  return {
    name: '核对阶段计时', verified: reasons.length === 0, reasons,
    scope: 'R-011 v0.11.0 的归档与当前账本 build 阶段。只验证报告可复核，不评价历史门禁结果。',
    prerequisite: '本地有 docs-archive、v0.11.0 注解标签和 R-011 阶段记录。',
    steps: reasons.length ? [] : [
      { command: 'node tools/archive.mjs verify --tag v0.11.0 --json', expect: '退出 0，card 为 R-011，docsCommit 可定位。' },
      { command: 'node tools/timing.mjs report --card R-011 --json', expect: '退出 0，build 已关闭，wallMs 和 toolGateMs 有数值。unknown 中的指标保持未知。' },
    ],
    onFailure: '停止复用，核对原始提交、归档标签与账本行。无记录时不要估算耗时。',
    evidence: { docsCommit: check.ok ? check.docsCommit : null, version: page.version, phase: build ?? null },
  };
}

export function knowledge(root, { command, card, query }) {
  const catalogData = catalog(root);
  const { records, read, branch, tip } = catalogData;
  const data = metadata(root);
  const next = relationships(catalogData, data.replacements);
  function summary(id) {
    const text = read(id, 'spec.md');
    const heading = /^#\s+(.+)$/m.exec(text)?.[1]?.trim() ?? id;
    const title = heading.startsWith(id + ' ') ? heading.slice(id.length + 1).trim() : heading;
    return { card: id, version: records.get(id).version, title, status: next.has(id) ? '已替代' : '未评定' };
  }
  if (command === 'list') {
    const all = [...records.keys()].sort().map(summary);
    const term = query?.toLowerCase();
    return { ok: true, records: term ? all.filter(item =>
      [item.card, item.title, item.version].some(v => v.toLowerCase().includes(term))) : all };
  }
  const manifest = records.get(card);
  if (!manifest) fail('CARD_NOT_FOUND', '未找到归档卡 ' + card);
  for (const entry of manifest.files) read(card, entry.path);
  const spec = read(card, 'spec.md');
  const location = card + '/manifest.json';
  const docsCommit = catalogData.origins.get(card);
  const ledger = readLedger(root);
  if (!ledger.ok) fail(ledger.code, ledger.message);
  const report = buildReport(ledger.records, card);
  const recordIds = ledger.records.filter(r => r.card === card).map(r => r.id);
  const page = {
    ok: true, ...summary(card), problem: section(spec, '现象'), goal: section(spec, '目标'),
    archive: { branch, tip, docsCommit, manifest: location, files: manifest.files },
    timing: { ledger: report.ledger, recordIds, phases: report.phases },
    successor: next.get(card) ?? null, predecessors: data.replacements.filter(link => link.to === card),
  };
  page.recipe = timingRecipe(root, page, data.timingEvidence);
  return page;
}
