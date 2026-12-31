// tools/lib/flow.mjs · G2 竖切 + 图导：按需求号只读派生交付阶段、缺口、下一步、适用卡与图类
// 数据来自工作树里的过程文档、git 历史与 tag。不写盘、不改索引、不碰 STATE。
import fs from 'node:fs';
import path from 'node:path';
import { git } from './git.mjs';
import { findVersion, readRepo } from './trace.mjs';
import { PHASES, phasesForStage } from './diagrams.mjs';
import { findArchiveLocator, verifyArchiveTag } from './archive.mjs';

export const CARD_RE = /^R-\d+$/;

const CARD_FIELDS = ['阶段', '触发', '产物', '出口', '出处'];

// 卡片的「阶段」到 flow 阶段可用的卡；取卡阶段列全部，已交付不再给卡。
const CARDS_FOR_STAGE = {
  需求: ['需求'],
  取卡: null,
  建设: ['建设'],
  审查: ['审查', '交付'],
  已交付: [],
};

/** 解析一张卡头部五字段（`字段：值`，中文或英文冒号）。 */
export function parseCard(text) {
  const fields = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^(阶段|触发|产物|出口|出处)[:：]\s*(.+?)\s*$/.exec(line);
    if (m && !(m[1] in fields)) fields[m[1]] = m[2];
  }
  const h1 = /^#\s+(.+?)\s*$/m.exec(text);
  return {
    title: h1 ? h1[1].replace(/^卡\s+\d+-\d+\s*[·・]\s*/, '').trim() : null,
    fields,
  };
}

/** 读 `cards/` 下全部能被识别的卡；缺目录返回空数组。 */
export function loadCards(root) {
  const dir = path.join(root, 'cards');
  let names;
  try {
    names = fs.readdirSync(dir).filter((name) => name.endsWith('.md'));
  } catch {
    return [];
  }
  const cards = [];
  for (const name of names) {
    const m = /^(\d+-\d+)/.exec(name);
    if (!m) continue;
    let text;
    try {
      text = fs.readFileSync(path.join(dir, name), 'utf8');
    } catch {
      continue;
    }
    const { title, fields } = parseCard(text);
    cards.push({
      id: m[1],
      title,
      path: `cards/${name}`,
      stage: fields['阶段'] ?? null,
      fields,
    });
  }
  cards.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  return cards;
}

/** 读一份过程文档：工作树里的当前版本优先，没有就取历史上最后一个存在的版本。 */
function readLatestDoc(root, rel) {
  try {
    const text = fs.readFileSync(path.join(root, rel), 'utf8');
    return { text, where: 'worktree' };
  } catch {
    // 发布后过程文档被删除：回 git 历史取最后一版
  }
  const log = git(['log', '--format=%H', '--', rel], { cwd: root });
  if (log.code !== 0) return null;
  for (const sha of log.out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
    const shown = git(['show', `${sha}:${rel}`], { cwd: root });
    if (shown.code === 0) return { text: shown.out, where: 'git', sha };
  }
  return null;
}

function readStateOrIdeas(root, rel) {
  const doc = readLatestDoc(root, rel);
  if (doc) return doc.text;
  const shown = git(['show', `HEAD:${rel}`], { cwd: root });
  return shown.code === 0 ? shown.out : null;
}

function specStatus(text) {
  const m = /^状态[:：]\s*([A-Za-z][A-Za-z-]*)/m.exec(text ?? '');
  return m ? m[1].toLowerCase() : null;
}

/** 需求单里 `## 取卡` 一节是否有非空内容。 */
export function hasTakeCards(text) {
  return sectionHasSubstance(text, '取卡');
}

const normalizeLabel = (value) => value.replace(/\s+/g, '').toLowerCase();

/** 图目录里的名称（含去括注、斜杠拆分）只是标签，不是图示取舍的正文。 */
const DIAGRAM_LABELS = (() => {
  const labels = new Set();
  for (const entry of PHASES) {
    for (const item of entry.diagrams) {
      for (const variant of [item.name, item.name.replace(/（[^）]*）/g, '')]) {
        const whole = normalizeLabel(variant);
        if (whole) labels.add(whole);
        for (const part of variant.split('/')) {
          const key = normalizeLabel(part);
          if (key) labels.add(key);
        }
      }
    }
  }
  return labels;
})();

/** 需求澄清的格式标签：整行只有这些词（可带句号/冒号）不算写了事实或决定。 */
const SECTION_LABELS = new Set(
  ['已知事实', '已问已答', '采用假设', '采用假设（默认）', '采用假设(默认)', '待决', '待决项', '假设', '类型', '澄清模式', '模式', '启用', '未启用', '事实', '问答', '已答'].map(normalizeLabel),
);

/** 某一节里一行正文是否承载实际内容；纯 Markdown 标题、分隔线、整行格式标签/加粗空壳不算。 */
function isSectionProseLine(line) {
  const raw = line.trim();
  if (!raw) return false;
  const unquoted = raw.replace(/^(?:>\s*)+/, '').trim();
  if (/^#{1,6}(?:\s|$)/.test(unquoted)) return false;
  if (/^(?:=+|-+)$/.test(raw)) return false;
  if (/^([-*_])(?:\s*\1){2,}$/.test(raw)) return false;
  const content = unquoted
    .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
    .replace(/^\[[ xX]\]\s+/, '')
    .trim();
  if (!content) return false;
  const probe = content.replace(/[。；;，,！？!?：:\s]+$/, '').trim();
  if (!probe) return false;

  const emphasis = /^(\*\*|__|\*|_)([^*_]+)\1$/.exec(probe);
  if (emphasis) {
    const inner = emphasis[2].replace(/[*_~`]+/g, '').trim();
    if (!inner) return false;
    if (/[:：]\s*[^\s。；;，,！？!?：:]/.test(inner)) return true; // **不画：理由**
    if (/[；;，,！？!?]/.test(inner)) return true; // **不画，因为…。**：内部句读
    return false; // 整行只是加粗/斜体的标签（含长标签、句号只在标签内）
  }

  const plain = content.replace(/[*_~`]+/g, '').trim();
  const plainNoEnd = plain.replace(/[。；;，,！？!?：:\s]+$/g, '').trim();
  if (!plainNoEnd) return false;
  const label = normalizeLabel(plainNoEnd);
  if (DIAGRAM_LABELS.has(label) || SECTION_LABELS.has(label)) return false; // 只写图名/格式标签
  if (/(?:[:：])[。；;，,！？!?]*\s*$/.test(plain) && !/[:：]\s*[^\s。；;，,！？!?：:]/.test(plain)) return false; // 「不画：」式空标签
  return true; // 其余非空正文都算写过取舍；质量由人判
}

function isTableLine(line) {
  const text = line.trim();
  return text.includes('|');
}

/** 只有表头+分隔线或空单元格的 Markdown 表不算；至少一行有内容的数据行才算。 */
function tableHasContent(rows) {
  const cells = rows.map((row) => row.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()));
  const separator = cells.findIndex((row) => row.length > 0 && row.every((cell) => /^:?-{3,}:?$/.test(cell)));
  if (separator < 1) return false;
  return cells
    .slice(separator + 1)
    .some((row) => row.some((cell) => cell.replace(/[*_~`]+/g, '').trim() !== '' && !/^:?-{3,}:?$/.test(cell)));
}

// 需求单按四列制表位计算列表正文起点，栈中保存每层的绝对列号。
function listLine(raw, offsets, fence, inComment) {
  let extra = 0;
  const line = raw.replace(/\t/g, (_, index) => {
    const width = 4 - (index + extra) % 4;
    extra += width - 1;
    return ' '.repeat(width);
  });
  const indent = line.search(/[^ ]/);
  if (indent < 0) return { line: '', left: false };
  const depth = offsets.length;
  while (offsets.length && indent < offsets.at(-1)) offsets.pop();
  const left = depth !== offsets.length;
  let start = offsets.at(-1) ?? 0;
  // 退出所属列表时围栏结束。HTML 注释则仍需显式闭合。
  if (!inComment && (!fence || left)) {
    while (start < line.length) {
      const rest = line.slice(start);
      // 分隔线优先于列表标记，包括列表内部的分隔线。
      if (/^ {0,3}([-*_])(?: *\1){2,} *$/.test(rest)) break;
      const marker = /^ {0,3}(?:[-+*]|\d{1,9}[.)])( +|$)/.exec(rest);
      if (!marker) break;
      const spaces = marker[1].length;
      start += marker[0].length - spaces + (spaces >= 1 && spaces <= 4 ? spaces : 1);
      offsets.push(start);
    }
  }
  return { line: line.slice(start), left };
}

/** 需求单以列表正文为缩进基准。STATE 授权头用严格的原行字段格式。 */
export function scanMarkdown(text, { lists = true } = {}) {
  const entries = [];
  const offsets = [];
  let fence = null;
  let inComment = false;
  for (const original of text.split(/\r?\n/)) {
    const { line: raw, left } = lists
      ? listLine(original, offsets, fence, inComment)
      : { line: original, left: false };
    if (left) fence = null;
    if (fence) {
      // 示例中的短围栏仍属于代码，只有同类且至少等长的标记才结束当前块。
      const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(raw);
      if (closing && closing[1].startsWith(fence)) {
        entries.push({ kind: 'fence', text: '' });
        fence = null;
      } else {
        entries.push({ kind: 'fenceContent', text: raw });
      }
      continue;
    }

    // 缩进代码里的标题、正文和注释标记均为示例。已开启的围栏仍按上面的规则处理。
    if (!inComment && /^(?: {4}| {0,3}\t)/.test(raw)) {
      entries.push({ kind: 'indented', text: raw });
      continue;
    }
    // 与闭围栏一样按原行认 0–3 个空格。去注释、去缩进都可能凭空制造围栏。
    const open = !inComment && /^ {0,3}(`{3,}|~{3,})/.exec(raw);
    if (open && (open[1][0] === '~' || !raw.slice(open[0].length).includes('`'))) {
      fence = open[1];
      entries.push({ kind: 'fence', text: '' });
      continue;
    }

    const heading = !inComment && !offsets.length && /^ {0,3}#{1,2}(?:[ \t]|$)/.test(raw);
    let out = '';
    let i = 0;
    while (i < raw.length) {
      if (inComment) {
        const end = raw.indexOf('-->', i);
        if (end < 0) {
          i = raw.length;
          break;
        }
        inComment = false;
        i = end + 3;
      } else {
        const start = raw.indexOf('<!--', i);
        if (start < 0) {
          out += raw.slice(i);
          break;
        }
        out += raw.slice(i, start);
        inComment = true;
        i = start + 4;
      }
    }

    // 章节只能来自列表外的原始标题，去除注释不能制造一个新标题。
    const entry = { kind: offsets.length ? 'list' : 'text', text: out };
    if (heading) entry.heading = raw.trim();
    // 单个连字符也能结束 Setext 标题，列表扫描可能已把它作为空项目吞掉。
    if (/^(?:=+|-+)$/.test(original.trim())) entry.underline = true;
    entries.push(entry);
  }
  return entries;
}

/** 需求单某二级节是否有实际内容：有解释/理由/图内容；空行、HTML 注释、空代码围栏与纯标题/标签不算。 */
function sectionHasSubstance(text, heading) {
  if (!text) return false;
  const entries = scanMarkdown(text);
  const headingRe = new RegExp(`^##[ \\t]+${heading}$`);
  const start = entries.findIndex(entry => entry.heading && headingRe.test(entry.heading));
  if (start < 0) return false;
  let end = entries.length;
  for (let i = start + 1; i < entries.length; i += 1) {
    if (entries[i].heading) {
      end = i;
      break;
    }
  }
  const body = entries.slice(start + 1, end);
  for (let i = 0; i < body.length; i += 1) {
    const entry = body[i];
    if (entry.kind === 'fenceContent') {
      if (entry.text.trim() !== '') return true; // 围栏内有真实图/代码内容
      continue;
    }
    if (entry.kind !== 'text' && entry.kind !== 'list') continue;
    const trimmed = entry.text.trim();
    if (!trimmed || entry.underline || body[i + 1]?.underline) continue;
    const next = body[i + 1]?.kind === entry.kind ? body[i + 1].text.trim() : '';
    if (isTableLine(trimmed) && ((trimmed.startsWith('|') && trimmed.endsWith('|')) ||
        /^\|?\s*:?-{3,}:?\s*\|/.test(next))) {
      const rows = [];
      let k = i;
      while (k < body.length && body[k].kind === entry.kind && isTableLine(body[k].text)) {
        rows.push(body[k].text);
        k += 1;
      }
      i = k - 1;
      if (tableHasContent(rows)) return true;
      continue;
    }
    if (isSectionProseLine(trimmed)) return true;
  }
  return false;
}

export function hasDiagramDecision(text) {
  return sectionHasSubstance(text, '图示');
}

export function hasClarification(text) {
  return sectionHasSubstance(text, '澄清');
}

// A1 只认原行上的明确声明。表格、图和嵌套列表仍可用于人工阅读。
export function hasA1Plan(text) {
  const lines = text.split(/\r?\n/);
  const rows = scanMarkdown(text, { lists: false });
  const required = new Set(['澄清', '取卡', '图示']);
  let fenced = false;
  for (const [i, row] of rows.entries()) {
    const raw = lines[i];
    if (row.kind === 'fenceContent') continue;
    if (row.kind === 'fence') {
      if (!/^(?:`{3}|~{3})[\w-]* *$/.test(raw)) return false;
      fenced = !fenced;
      continue;
    }
    // 不将去注释、去缩进后产生的字段或难以确定边界的块用于派发。
    if (row.text !== raw || /<[A-Za-z!/?]|\r|\0|`{3}|~{3}/.test(raw)) return false;
    const title = /^\s*##[ \t]+(澄清|取卡|图示)(?:[ \t]+#*)?\s*$/.exec(raw)?.[1];
    if (!title) continue;
    if (raw.trimEnd() !== '## ' + title || !required.delete(title)) return false;
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    const first = lines[j] ?? '';
    const next = lines[j + 1] ?? '';
    const statement = first.replace(/^- /, '');
    if (!/^`?[\p{L}\p{N}]/u.test(statement) || /^\d{1,9}[.)](?:\s|$)/.test(statement)
        || first.includes('|') || !isSectionProseLine(first)) return false;
    // 避免把多行标题、表头或列表续行的第一行单独当成正文。
    if (next.trim() && !/^(?:#{1,6} |- \S)/.test(next)) return false;
  }
  return !fenced && required.size === 0;
}

/** 已交付 = 该需求的提交被某个版本 tag 覆盖，且 tag 树 CHANGELOG 有本节（复用 trace 的 version 派生）。 */
function releaseOf(root, card) {
  try {
    // 没有任何版本 tag 时不读全部提交（快了十几秒）；tag 可能属于别的圈，仍需 readRepo 精确对账。
    const tags = git(['tag', '--list'], { cwd: root });
    const anyVersionTag = tags.code === 0 && tags.out.split(/\r?\n/).some((name) => /^v\d+\.\d+\.\d+$/.test(name.trim()));
    if (!anyVersionTag) return { delivered: false, tag: null, declared: false };
    const repo = readRepo(root);
    const group = repo.groups.get(card);
    if (!group) return { delivered: false, tag: null, declared: false };
    const annotated = repo.tags.filter(tag => tag.annotated);
    let version = findVersion(root, group, annotated);
    if (version.state !== 'artifact') {
      const locator = findArchiveLocator(root, card);
      const integration = locator && annotated.find(tag => tag.name === locator.version);
      if (integration && git(['merge-base', '--is-ancestor', integration.commit, 'HEAD'], { cwd: root }).code === 0) {
        const verified = verifyArchiveTag(root, integration.name);
        if (verified.ok && verified.card === card) {
          version = findVersion(root, [{ sha: integration.commit }], [integration]);
        }
      }
    }
    return {
      delivered: version.state === 'artifact',
      tag: version.tag?.name ?? null,
      declared: version.state === 'declared',
    };
  } catch {
    return { delivered: false, tag: null, declared: false };
  }
}

/**
 * 派生一个需求的状态。
 * 返回 { ok:true, card, stage, have, missing, next, cards, diagrams } 或 { ok:false, code:CARD_NOT_FOUND, message }。
 */
export function buildFlow(root, card) {
  if (!CARD_RE.test(card)) {
    return { ok: false, code: 'CARD_INVALID', message: `需求号应形如 R-006：${card}` };
  }

  const spec = readLatestDoc(root, `docs/specs/${card}.md`);
  const review = readLatestDoc(root, `docs/reviews/${card}.md`);
  const release = releaseOf(root, card);

  let mentioned = false;
  for (const rel of ['STATE.md', 'IDEAS.md']) {
    const text = readStateOrIdeas(root, rel);
    if (!text) continue;
    if (new RegExp(`(?:^|[^A-Za-z0-9-])${card}(?![0-9])`).test(text)) {
      mentioned = true;
      break;
    }
  }
  if (!spec && !review && !release.tag && !mentioned) {
    const hint = loadCards(root).length ? '' : '。请在目标仓库的 cards/ 放置流程卡';
    return { ok: false, code: 'CARD_NOT_FOUND', message: `没有找到需求 ${card}；不代拟新需求${hint}` };
  }

  const status = spec ? specStatus(spec.text) : null;
  const approved = ['approved', 'building', 'review', 'released'].includes(status);
  const took = spec ? hasTakeCards(spec.text) : false;
  const diagramDecided = spec ? hasDiagramDecision(spec.text) : false;
  const clarified = spec ? hasClarification(spec.text) : false;
  const reviewed = Boolean(review);

  let stage;
  let next;
  if (release.delivered) {
    stage = '已交付';
    next = '无（已交付）；继续时从想法池取下一个需求';
  } else if (!approved) {
    stage = '需求';
    if (!spec) {
      next = '先读 2-1 需求澄清，把意图问清并写成含 ## 澄清 的需求单（现象/目标/验收/非目标/档位），再提交用户批准';
    } else if (!clarified) {
      next = '先读 2-1 需求澄清与 design/requirements/ 对应问卷包，把澄清记录写进需求单 ## 澄清，再请用户批需求单';
    } else {
      next = '请用户批需求单；批准后把状态改为 approved 并落裁决区';
    }
  } else if (!took) {
    stage = '取卡';
    next = '读候选卡，在需求单 ## 取卡 写明所用卡号与理由';
  } else if (!reviewed) {
    stage = '建设';
    const gaps = [];
    if (!clarified) gaps.push('需求澄清（## 澄清）');
    if (!diagramDecided) gaps.push('图示取舍（## 图示）');
    next = gaps.length
      ? `先在需求单补齐${gaps.join('、')}，再运行 flow 核对`
      : '按卡分批建设，每笔经提交前后验证与回执提交；交接前跑全量 gate，再请独立审查';
    if (!gaps.length && !hasA1Plan(spec.text)) {
      next = '人工可按卡分批建设。A1 暂停，请按 design/a1.md 核对唯一顶格标题、首行正文和代码围栏';
    }
  } else {
    stage = '审查';
    next = '由人裁 must-fix；清零并放行后按 5-1 归档交付';
  }

  const have = [];
  const missing = [];
  if (spec && approved) have.push(`需求单已批准：docs/specs/${card}.md`);
  else if (spec) missing.push(`需求单获批（当前状态：${status ?? '未识别'}）`);
  else missing.push(`需求单 docs/specs/${card}.md，获人批准`);

  if (diagramDecided) have.push('图示取舍（需求单 ## 图示）');
  else missing.push('图示取舍（需求单 ## 图示：画什么 / 为何不画）');

  if (clarified) have.push('需求澄清（需求单 ## 澄清）');
  else missing.push('需求澄清（需求单 ## 澄清：类型 / 模式 / 已问已答 / 假设 / 待决）');

  if (took) have.push('取卡记录（需求单 ## 取卡）');
  else missing.push('取卡记录（需求单 ## 取卡：卡号与理由）');

  if (reviewed) have.push(`独立审查单 docs/reviews/${card}.md`);
  else missing.push(`独立审查单 docs/reviews/${card}.md`);

  if (release.delivered) have.push(`已发布版本 ${release.tag ?? ''}（tag + CHANGELOG 本节）`.replace('  ', ' '));
  else if (release.declared) missing.push(`已发布版本 CHANGELOG 本节（tag ${release.tag ?? ''} 缺本节）`.replace('  ', ' '));
  else missing.push('已发布版本（注解 tag + CHANGELOG 本节）');

  // 已交付是终点：历史需求不因后来的取卡、审查格式未追溯而报缺失。
  if (release.delivered) missing.length = 0;

  const allowed = CARDS_FOR_STAGE[stage];
  const applicable = loadCards(root)
    .filter((entry) => entry.stage && (allowed === null || allowed.includes(entry.stage)))
    .map((entry) => ({ id: entry.id, title: entry.title, path: entry.path, stage: entry.stage }));
  const diagrams = phasesForStage(stage) ?? [];
  if (!release.delivered && !applicable.length) {
    next += '。未找到适用流程卡，请检查目标仓库的 cards/ 目录和卡片阶段';
  }
  const archive = release.delivered && release.tag ? findArchiveLocator(root, card, release.tag) : null;

  return { ok: true, card, stage, have, missing, next, cards: applicable, diagrams, archive };
}
