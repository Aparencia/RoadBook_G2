// tools/lib/flow.mjs · G2 竖切 + 图导：按需求号只读派生交付阶段、缺口、下一步、适用卡与图类
// 数据来自工作树里的过程文档、git 历史与 tag。不写盘、不改索引、不碰 STATE。
import fs from 'node:fs';
import path from 'node:path';
import { git } from './git.mjs';
import { findVersion, readRepo } from './trace.mjs';
import { phasesForStage } from './diagrams.mjs';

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
  if (!text) return false;
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => /^##\s*取卡\s*$/.test(line.trim()));
  if (start < 0) return false;
  const body = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^##\s+/.test(lines[i])) break;
    body.push(lines[i]);
  }
  return body.join('\n').replace(/<!--[\s\S]*?-->/g, '').trim().length > 0;
}

/** `## 图示` 里一行正文是否承载实际内容；纯 Markdown 标题、分隔线、加粗标签不算。 */
function isDiagramProseLine(line) {
  const raw = line.trim();
  if (!raw) return false;
  if (/^#{1,6}(?:\s|$)/.test(raw)) return false;
  if (/^([-*_])(?:\s*\1){2,}$/.test(raw)) return false;
  if (/^=+\s*$/.test(raw)) return false;
  if (raw.includes('|') && raw.includes('-') && /^\|?[\s:|-]+\|?$/.test(raw)) return false;
  const content = raw
    .replace(/^(?:>\s*)+/, '')
    .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
    .replace(/^\[[ xX]\]\s+/, '')
    .trim();
  if ((raw.match(/\|/g) ?? []).length >= 2) return true; // 表格数据行
  const probe = content.replace(/[。；;，,！？!?：:\s]+$/, '').trim();
  if (!probe) return false;
  if (/^`[^`]+`$/.test(probe)) return false; // 整行只是行内代码标签
  const emphasisOnly = /^(\*\*|__|\*|_)[^*_]+\1$/.test(probe); // 整行被加粗/斜体包住
  const plain = probe.replace(/[*_~`]+/g, '').trim();
  if (!plain) return false;
  if (/[:：]\s*[^\s。；;，,！？!?：:]/.test(plain)) return true; // 标签：有正文（含「不画：理由」）
  if (/[。；;，,！？!?]/.test(content)) return [...plain].length >= 8; // 成句/理由，排除「用例图。」式空壳
  if (emphasisOnly) return false; // 没有冒号正文/句读的长加粗标签也不猜成正文
  return [...plain].length >= 24; // 只有较长散文才不依赖标点，短标签/小标题不算
}

/** 需求单 `## 图示` 是否有实际内容：有解释/理由/图内容；空行、HTML 注释、空代码围栏与纯标题/标签不算。 */
export function hasDiagramDecision(text) {
  if (!text) return false;
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => /^##\s*图示\s*$/.test(line.trim()));
  if (start < 0) return false;
  const body = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^##\s+/.test(lines[i])) break;
    body.push(lines[i]);
  }
  const visible = body.join('\n').replace(/<!--[\s\S]*?-->/g, '');
  let fence = null;
  for (const raw of visible.split(/\r?\n/)) {
    const trimmed = raw.trim();
    const marker = /^(`{3,}|~{3,})/.exec(trimmed);
    if (marker) {
      if (!fence) {
        fence = marker[1][0];
        continue;
      }
      if (fence === marker[1][0]) {
        fence = null;
        continue;
      }
    }
    if (fence) {
      if (trimmed !== '') return true; // 围栏内有真实图/代码内容
      continue;
    }
    if (isDiagramProseLine(trimmed)) return true;
  }
  return false;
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
    const version = findVersion(root, group, repo.tags);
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
    return { ok: false, code: 'CARD_NOT_FOUND', message: `没有找到需求 ${card}；不代拟新需求` };
  }

  const status = spec ? specStatus(spec.text) : null;
  const approved = status === 'approved';
  const took = spec ? hasTakeCards(spec.text) : false;
  const diagramDecided = spec ? hasDiagramDecision(spec.text) : false;
  const reviewed = Boolean(review);

  let stage;
  let next;
  if (release.delivered) {
    stage = '已交付';
    next = '无（已交付）；继续时从想法池取下一个需求';
  } else if (!approved) {
    stage = '需求';
    next = spec
      ? '请用户批需求单；批准后把状态改为 approved 并落裁决区'
      : '把意图写成需求单（现象/目标/验收/非目标/档位），提交用户批准';
  } else if (!took) {
    stage = '取卡';
    next = '读候选卡，在需求单 ## 取卡 写明所用卡号与理由';
  } else if (!reviewed) {
    stage = '建设';
    next = '按卡分批建设，每笔经 gate 与回执提交；完成后请独立审查';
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

  return { ok: true, card, stage, have, missing, next, cards: applicable, diagrams };
}
