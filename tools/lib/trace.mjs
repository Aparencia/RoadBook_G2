// tools/lib/trace.mjs · 圈迹派生：七段、门禁、历史圈（只读）
// 数据全部来自 git；不写盘、不联网、不改历史。契约见 docs/specs/R-003.md。
import { git, messageOf, parseTrailers, revList } from './git.mjs';

export const SEGMENT_KEYS = Object.freeze([
  'idea',
  'requirement',
  'build',
  'review',
  'release',
  'version',
  'next',
]);

const SKELETON = ['AGENTS.md', 'PROCESS.md', 'tools/gate.mjs', 'tools/lib/receipts.mjs'];
const CARD_RE = /^R-\d+$/;
const TAG_RE = /^v\d+\.\d+\.\d+$/;

const shortOf = (sha) => (sha ? sha.slice(0, 7) : null);
const trunc = (value, limit) =>
  typeof value === 'string' && value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
const escapeRe = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function showFile(root, rev, file) {
  if (!rev) return null;
  const r = git(['show', `${rev}:${file}`], { cwd: root });
  return r.code === 0 ? r.out : null;
}

function dateOf(root, rev) {
  const r = git(['log', '-1', '--format=%cs', rev], { cwd: root });
  return r.code === 0 ? r.out.trim() : null;
}

function readCommits(root) {
  const shas = revList(root, 'HEAD') ?? [];
  return shas.map((sha) => {
    const message = messageOf(root, sha);
    const pairs = parseTrailers(root, message);
    const trailers = {};
    for (const { key, value } of pairs) {
      if (key.startsWith('Roadbook-')) trailers[key] = value;
    }
    const t = git(['log', '-1', '--format=%ct', sha], { cwd: root });
    const time = Number(t.out.trim()) || 0;
    const subject = (message.split(/\r?\n/, 1)[0] || '').trim();
    return { sha, short: shortOf(sha), subject, trailers, time };
  });
}

function readTags(root) {
  const r = git(
    [
      'for-each-ref',
      '--format=%(refname:short)%09%(objecttype)%09%(objectname)%09%(*objectname)',
      'refs/tags',
    ],
    { cwd: root },
  );
  const tags = [];
  for (const line of r.out.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [name, type, object, peeled] = line.split('\t');
    if (!name || !TAG_RE.test(name)) continue;
    const commit = peeled || object;
    const d = git(['log', '-1', '--format=%cs %ct', commit], { cwd: root });
    const [date, timeRaw] = d.out.trim().split(/\s+/);
    tags.push({ name, annotated: type === 'tag', commit, date: date || null, time: Number(timeRaw) || 0 });
  }
  tags.sort((a, b) => a.time - b.time);
  return tags;
}

function readGroups(commits) {
  const groups = new Map();
  for (const commit of commits) {
    const card = commit.trailers['Roadbook-Card'];
    if (!card || !CARD_RE.test(card)) continue;
    if (!groups.has(card)) groups.set(card, []);
    groups.get(card).push(commit);
  }
  return groups;
}

export function readRepo(root) {
  const commits = readCommits(root);
  return { commits, groups: readGroups(commits), tags: readTags(root) };
}

function parseStatus(text) {
  const line = text
    .split(/\r?\n/)
    .map((row) => row.trim())
    .find((row) => /^状态[:：]/.test(row));
  if (!line) return null;
  const rest = line.replace(/^状态[:：]\s*/, '');
  const m = /^([A-Za-z][A-Za-z-]*)/.exec(rest);
  if (!m) return null;
  return { token: m[1].toLowerCase(), quote: extractQuote(rest) };
}

function extractQuote(text) {
  const m = /["“]([^"”]+)["”]/.exec(text) || /「([^」]+)」/.exec(text);
  if (!m) return null;
  const head = m[1].split(/[：:，,。；;、\s]/)[0].trim();
  return head || null;
}

function formatStatus(status) {
  return status.quote ? `${status.token}("${status.quote}")` : status.token;
}

function formatStatusHistory(statuses) {
  return statuses.map((status) => `${status.short} ${formatStatus(status)}`).join(' → ');
}

function specTitle(text, card) {
  const m = /^#\s+(.+)$/m.exec(text);
  if (!m) return null;
  const title = m[1].trim().replace(new RegExp(`^${card}\\s+`), '').trim();
  return title || null;
}

function specSource(text) {
  const m = /^来源[:：]\s*(.+)$/m.exec(text);
  return m ? m[1].trim() : null;
}

function readSpec(root, card) {
  const path = `docs/specs/${card}.md`;
  const log = git(['log', '--reverse', '--format=%H', '--', path], { cwd: root });
  const shas = log.out.split(/\r?\n/).filter(Boolean);
  const addLog = git(['log', '--reverse', '--format=%H', '--diff-filter=A', '--', path], {
    cwd: root,
  });
  const addSha = addLog.out.split(/\r?\n/).filter(Boolean)[0] || null;

  let text = addSha ? showFile(root, addSha, path) : null;
  if (text === null) {
    for (const sha of shas) {
      const candidate = showFile(root, sha, path);
      if (candidate !== null) {
        text = candidate;
        break;
      }
    }
  }

  const statuses = [];
  for (const sha of shas) {
    const candidate = showFile(root, sha, path);
    if (candidate === null) continue;
    const status = parseStatus(candidate);
    if (!status) continue;
    const prev = statuses[statuses.length - 1];
    if (prev && prev.token === status.token && prev.quote === status.quote) continue;
    statuses.push({ ...status, sha, short: shortOf(sha) });
  }

  return {
    path,
    addSha,
    addShort: shortOf(addSha),
    text,
    title: text ? specTitle(text, card) : null,
    source: text ? specSource(text) : null,
    statuses,
  };
}

function readReview(root, card) {
  const path = `docs/reviews/${card}.md`;
  const log = git(['log', '--reverse', '--format=%H', '--', path], { cwd: root });
  const shas = log.out.split(/\r?\n/).filter(Boolean);
  const addLog = git(['log', '--reverse', '--format=%H', '--diff-filter=A', '--', path], {
    cwd: root,
  });
  const addSha = addLog.out.split(/\r?\n/).filter(Boolean)[0] || null;

  // 审查单可能在 add 之后被修订；标题以最后一版为准。
  let latestSha = null;
  let text = null;
  for (const sha of shas) {
    const candidate = showFile(root, sha, path);
    if (candidate !== null) {
      latestSha = sha;
      text = candidate;
    }
  }
  if (text === null && addSha) {
    latestSha = addSha;
    text = showFile(root, addSha, path);
  }
  const headings = text
    ? text
        .split(/\r?\n/)
        .filter((line) => /^##\s+/.test(line))
        .map((line) => line.replace(/^##\s+/, '').trim())
    : [];
  return {
    path,
    addSha,
    addShort: shortOf(addSha),
    latestSha,
    latestShort: shortOf(latestSha),
    text,
    headings,
  };
}

const IDEA_QUOTE_RE = /「([^「」]*)」|“([^“”]*)”|"([^"]*)"/g;

/** 引号与空白不该割裂同一条想法：两侧都去掉引号再比。 */
function normalizeIdeaText(value) {
  return String(value)
    .replace(/[「」“”"`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function ideaRows(ideas) {
  const rows = [];
  for (const line of ideas.split(/\r?\n/)) {
    if (!/^\|/.test(line)) continue;
    if (/^\|\s*:?-/.test(line)) continue;
    if (/\|\s*想法\s*\|/.test(line)) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length < 4) continue;
    rows.push({ text: cells[1], status: cells[2], dest: cells[3] });
  }
  return rows;
}

function findIdea(root, spec) {
  if (!spec.addSha || !spec.source) return null;
  const ideas = showFile(root, spec.addSha, 'IDEAS.md');
  if (!ideas) return null;
  const rows = ideaRows(ideas);
  if (rows.length === 0) return null;

  return pickIdeas(rows, spec.source);
}

export function pickIdeas(rows, input) {
  if (/[「」“”"]/.test(input.replace(IDEA_QUOTE_RE, ''))) return null;
  // 来源里成对引号引的每一条都要命中；任一条落空就不猜，整段记缺失。
  const tokens = [...input.matchAll(IDEA_QUOTE_RE)]
    .map(match => (match[1] ?? match[2] ?? match[3]).trim());
  if (tokens.some(token => !token)) return null;
  if (tokens.length > 0) {
    const picked = [];
    for (const token of tokens) {
      const needle = normalizeIdeaText(token);
      const row = needle ? rows.find((entry) => normalizeIdeaText(entry.text).includes(needle)) : null;
      if (!row) return null;
      if (!picked.includes(row)) picked.push(row);
    }
    return { rows: picked };
  }

  const source = input
    .replace(/^`?IDEAS\.md`?\s*/, '')
    .replace(/^\d{4}-\d{2}-\d{2}\s*/, '')
    .trim();
  const byIndex = /^第\s*(\d+)\s*条$/.exec(source);
  if (byIndex) {
    const row = rows[Number(byIndex[1]) - 1];
    return row ? { rows: [row] } : null;
  }
  const needle = normalizeIdeaText(source.replace(/^[「“"]/, '').replace(/[」”"]?行$/, ''));
  if (!needle) return null;
  const row = rows.find((entry) => normalizeIdeaText(entry.text).includes(needle));
  return row ? { rows: [row] } : null;
}

function ideaArtifact(rows, short) {
  const body =
    rows.length === 1
      ? `「${trunc(rows[0].text, 60)}」`
      : rows.map((row) => `「${trunc(row.text, 40)}」`).join('');
  return `IDEAS.md${body}@${short}`;
}

function findBuild(group) {
  return group.find((commit) => /^\S+\s+(feat|fix|test)\b/.test(commit.subject)) ?? null;
}

/** 取 STATE 某个顶层字段（`- 标题：`）到下一个顶层字段之间的行。 */
function sectionLines(text, heading) {
  const lines = text.split(/\r?\n/);
  const pattern = new RegExp(`^-\\s*${heading}[:：]`);
  const start = lines.findIndex((line) => pattern.test(line.trim()));
  if (start < 0) return [];
  const out = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^-\s*\S/.test(line) && !/^\s/.test(line)) break;
    out.push(line);
  }
  return out;
}

function findLaunch(root, group, tag) {
  if (!tag) return null;
  const index = group.findIndex((commit) => commit.sha === tag.commit);
  const after = index >= 0 ? group.slice(index + 1) : group.slice();
  for (const commit of after) {
    const text = showFile(root, commit.sha, 'STATE.md');
    if (!text) continue;
    const line = sectionLines(text, '最近完成')
      .map((row) => row.trim())
      .find((row) => /干净副本/.test(row));
    if (line) return { short: commit.short, time: commit.time, line };
  }
  return null;
}

function findNext(root, last) {
  const text = showFile(root, last.sha, 'STATE.md');
  if (!text) return null;
  const line = text
    .split(/\r?\n/)
    .map((row) => row.trim())
    .find((row) => /^-\s*下一步[:：]/.test(row));
  return line ? { short: last.short, time: last.time, line } : null;
}

function parseRatios(value) {
  const m = /^(\d+)\s*\/\s*(\d+)$/.exec(String(value).trim());
  if (!m) return null;
  return { a: Number(m[1]), b: Number(m[2]) };
}

export function parseGate(value) {
  if (!value) return null;
  let exitCode = null;
  let tests = null;
  let receipts = null;
  for (const part of String(value).split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim().toLowerCase();
    const raw = part.slice(idx + 1).trim();
    if (key === 'gate' || key === 'exit' || key === 'exitcode') {
      const n = Number(raw);
      if (Number.isFinite(n)) exitCode = n;
    } else if (key === 'tests') {
      const p = parseRatios(raw);
      if (p) tests = { passed: p.a, failed: Math.max(0, p.b - p.a), total: p.b };
    } else if (key === 'verify' || key === 'receipts') {
      const p = parseRatios(raw);
      if (p) receipts = { ok: p.a, warn: 0, red: Math.max(0, p.b - p.a), total: p.b };
    }
  }
  if (exitCode === null && !tests && !receipts) return null;
  return { exitCode, ok: exitCode === null ? null : exitCode === 0, tests, receipts };
}

function gateOf(commit) {
  return parseGate(commit.trailers['Roadbook-Gate']);
}

function gateTests(group) {
  const out = [];
  for (const commit of group) {
    const gate = gateOf(commit);
    if (gate?.tests) out.push(gate.tests);
  }
  return out;
}

export function findVersion(root, group, tags) {
  const tag =
    tags
      .filter((entry) => group.some((commit) => commit.sha === entry.commit))
      .sort((a, b) => b.time - a.time)[0] ?? null;
  if (!tag) return { tag: null, state: 'missing', artifact: null, at: null, time: null };
  const version = tag.name.replace(/^v/, '');
  const changelog = showFile(root, tag.commit, 'CHANGELOG.md');
  const hasSection = changelog
    ? new RegExp(`^##\\s*\\[${escapeRe(version)}\\]`, 'm').test(changelog)
    : false;
  return {
    tag,
    state: hasSection ? 'artifact' : 'declared',
    artifact: `${tag.name} @${shortOf(tag.commit)}${hasSection ? ` · CHANGELOG §${version}` : ''}`,
    at: shortOf(tag.commit),
    time: tag.time,
  };
}

function timeOf(group, sha) {
  return group.find((commit) => commit.sha === sha)?.time ?? null;
}

function stateClaim(line, dropPrefix = false) {
  let text = line.replace(/^-\s*/, '').trim();
  if (!dropPrefix) {
    const idx = text.indexOf('：');
    if (idx >= 0) text = text.slice(idx + 1).trim();
  }
  return trunc(text, 80);
}

function buildSegments(root, card, group, spec, review, build, version, launch, next) {
  const idea = findIdea(root, spec);
  const history = formatStatusHistory(spec.statuses);
  const buildGate = build ? gateOf(build) : null;
  const reviewHead = review.headings.length ? `「${review.headings.join(' · ')}」` : '';

  const items = [
    {
      key: 'idea',
      state: idea ? 'artifact' : 'missing',
      artifact: idea ? ideaArtifact(idea.rows, spec.addShort) : null,
      at: spec.addShort ?? null,
      _time: spec.addSha ? timeOf(group, spec.addSha) : null,
      _index: 0,
    },
    {
      key: 'requirement',
      state: spec.addSha ? 'artifact' : 'missing',
      artifact: spec.addSha
        ? `docs/specs/${card}.md @${spec.addShort} · ${history || '未识别'}`
        : null,
      at: spec.addShort ?? null,
      _time: spec.addSha ? timeOf(group, spec.addSha) : null,
      _index: 1,
    },
    {
      key: 'build',
      state: build ? 'artifact' : 'missing',
      artifact: build
        ? `${build.short}${buildGate?.tests ? ` · gate ${buildGate.tests.passed}/${buildGate.tests.total}` : ''}`
        : null,
      at: build ? build.short : null,
      _time: build ? build.time : null,
      _index: 2,
    },
    {
      key: 'review',
      state: review.addSha ? 'artifact' : 'missing',
      artifact: review.addSha
        ? `docs/reviews/${card}.md @${review.latestShort ?? review.addShort}${reviewHead}`
        : null,
      at: review.addShort ?? null,
      _time: review.addSha ? timeOf(group, review.addSha) : null,
      _index: 3,
    },
    {
      key: 'release',
      state: launch ? 'declared' : 'missing',
      artifact: launch ? `STATE.md @${launch.short}「${stateClaim(launch.line)}」` : null,
      at: launch ? launch.short : null,
      _time: launch ? launch.time : null,
      _index: 4,
    },
    {
      key: 'version',
      state: version.state,
      artifact: version.artifact,
      at: version.at,
      _time: version.time,
      _index: 5,
    },
    {
      key: 'next',
      state: next ? 'artifact' : 'missing',
      artifact: next
        ? `STATE.md @${next.short}「${stateClaim(next.line, true)}」`
        : null,
      at: next ? next.short : null,
      _time: next ? next.time : null,
      _index: 6,
    },
  ];

  const present = items
    .filter((item) => item._time !== null)
    .sort((a, b) => a._time - b._time || a._index - b._index);
  const order = new Map();
  present.forEach((item, index) => order.set(item.key, index + 1));
  items
    .filter((item) => item._time === null)
    .sort((a, b) => a._index - b._index)
    .forEach((item, index) => order.set(item.key, present.length + index + 1));

  return items.map(({ key, state, artifact, at }) => ({
    key,
    state,
    artifact: artifact ?? null,
    at: at ?? null,
    order: order.get(key),
  }));
}

function skeletonDelta(root, repo, tag) {
  if (!tag) return null;
  const prev =
    repo.tags
      .filter((entry) => entry.time < tag.time && entry.commit !== tag.commit)
      .sort((a, b) => b.time - a.time)[0] ?? null;
  if (!prev) return null;
  const r = git(['diff', '--numstat', `${prev.commit}..${tag.commit}`, '--', ...SKELETON], {
    cwd: root,
  });
  if (r.code !== 0) return null;
  let files = 0;
  let added = 0;
  let deleted = 0;
  for (const line of r.out.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [add, del] = line.split('\t');
    const na = Number(add);
    const nd = Number(del);
    if (!Number.isFinite(na) || !Number.isFinite(nd)) continue;
    files += 1;
    added += na;
    deleted += nd;
  }
  return { files, added, deleted };
}

function summarize(root, repo, id, group) {
  const spec = readSpec(root, id);
  const review = readReview(root, id);
  const build = findBuild(group);
  const version = findVersion(root, group, repo.tags);
  const tests = gateTests(group);
  const first = group[0];
  const last = group[group.length - 1];
  const status = version.tag
    ? 'released'
    : review.addSha
      ? 'review'
      : build
        ? 'building'
        : spec.addSha
          ? 'draft'
          : 'idea';
  return {
    id,
    title: spec.title,
    status,
    version: version.tag?.name ?? null,
    date: version.tag?.date ?? dateOf(root, last.sha),
    batches: group.length,
    durationMinutes: Math.round((last.time - first.time) / 60),
    gateStart: tests[0] ? `${tests[0].passed}/${tests[0].total}` : null,
    gateEnd: tests.length ? `${tests[tests.length - 1].passed}/${tests[tests.length - 1].total}` : null,
    tag: version.tag?.name ?? null,
    skeleton: skeletonDelta(root, repo, version.tag),
  };
}

function buildCycle(root, repo, id, group) {
  const spec = readSpec(root, id);
  const review = readReview(root, id);
  const build = findBuild(group);
  const version = findVersion(root, group, repo.tags);
  const launch = findLaunch(root, group, version.tag);
  const last = group[group.length - 1];
  const next = findNext(root, last);
  const segments = buildSegments(root, id, group, spec, review, build, version, launch, next);
  const gate = gateOf(last);
  const first = group[0];
  const tests = gateTests(group);
  const status = version.tag
    ? 'released'
    : review.addSha
      ? 'review'
      : build
        ? 'building'
        : spec.addSha
          ? 'draft'
          : 'idea';
  const date = version.tag?.date ?? dateOf(root, last.sha);

  const history = [...repo.groups.entries()]
    .filter(([other, commits]) => other !== id && commits[0].time < first.time)
    .sort((a, b) => b[1][0].time - a[1][0].time)
    .map(([other, commits]) => summarize(root, repo, other, commits));

  return {
    round: {
      id,
      title: spec.title,
      status,
      version: version.tag?.name ?? null,
      date,
    },
    segments,
    gate,
    history,
    meta: {
      batches: group.length,
      durationMinutes: Math.round((last.time - first.time) / 60),
      gateStart: tests[0] ? `${tests[0].passed}/${tests[0].total}` : null,
      gateEnd: tests.length ? `${tests[tests.length - 1].passed}/${tests[tests.length - 1].total}` : null,
      date,
    },
  };
}

function currentCycleId(root, repo) {
  const state = showFile(root, 'HEAD', 'STATE.md');
  const m = /^-\s*当前需求[:：]\s*(R-\d+)/m.exec(state || '');
  if (m && repo.groups.has(m[1])) return m[1];
  const ids = [...repo.groups.keys()].sort((a, b) => {
    const ga = repo.groups.get(a);
    const gb = repo.groups.get(b);
    return gb[gb.length - 1].time - ga[ga.length - 1].time;
  });
  return ids[0] ?? null;
}

/** 单圈圈迹；cycle 为空时取 STATE 当前需求，取不到取最新一圈。 */
export function buildTrace(root, { cycle = null } = {}) {
  const repo = readRepo(root);
  if (repo.groups.size === 0) {
    return { ok: true, round: null, segments: [], gate: null, history: [], meta: null };
  }
  const id = cycle ?? currentCycleId(root, repo);
  const group = id ? repo.groups.get(id) : null;
  if (!group) {
    return { ok: false, code: 'CYCLE_NOT_FOUND', message: `没有找到圈 ${id ?? ''}`.trim() };
  }
  return { ok: true, ...buildCycle(root, repo, id, group) };
}

/** 全部圈的摘要；按首笔提交时间升序。 */
export function buildAll(root) {
  const repo = readRepo(root);
  const ids = [...repo.groups.keys()].sort(
    (a, b) => repo.groups.get(a)[0].time - repo.groups.get(b)[0].time,
  );
  return {
    ok: true,
    rounds: ids.map((id) => summarize(root, repo, id, repo.groups.get(id))),
  };
}
