// plugin/roadbook-2g/lib/autoload.mjs · R-009 核心自动加载的纯逻辑（不 import DSH 私有包，不写盘）
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const CORE_SKILL = 'roadbook';
export const CORE_MARKER = '<!-- roadbook-2g:core -->';
export const BANNER_NAME = 'roadbook-2g';
export const BANNER_MAX = 300;
export const BANNER_TEXT = '[roadbook-2g] 开发任务先按 RoadBook 核心流程：读项目事实与用户目标，宽泛需求先澄清并写可执行验收；小步实施、留可复跑证据；建设后独立审查、must-fix 清零；需求批准、裁决与发布由人定。无关时忽略，不拦截工具。';

/** 2G 自写的中英文开发意图词；不继承 v1 的清单。 */
export const DEFAULT_KEYWORDS = Object.freeze([
  '修复', '实现', '审查', '代码审查', '插件', '接口', '测试', '需求', '重构', '开发', '新增', '新增功能',
  '加功能', '排查', '报错', '优化', '迁移', '发布', '归档', '验收', '文档', '设计', '补丁', '改代码',
  '写测试', '补测试', '按流程', '走流程', '流程卡',
  'fix', 'bug', 'fix bug', 'bug fix', 'implement', 'refactor', 'review', 'code review', 'plugin', 'api', 'test',
  'add feature', 'write tests', 'migrate', 'debug', 'release', 'build feature',
]);

/** 命中即不自动注入：纯讨论、解释、明确不用流程或不动代码。 */
export const DEFAULT_SUPPRESS = Object.freeze([
  '只讨论', '只是讨论', '先讨论', '只回答', '不用流程', '不要按流程', '不用按流程', '不按流程', '别按流程',
  '跳过流程', '关闭流程', '不用管流程', '不改代码', '不要改代码', '不要动代码', '别动代码', '先别写代码',
  '别动手', '不要动手', '翻译', '天气', '讲个笑话', '闲聊', '只是聊聊', '是什么意思', '解释一下',
]);

const MODES = new Set(['keyword', 'always', 'off']);

function normalizeList(value, fallback) {
  if (!Array.isArray(value)) return Object.freeze([...fallback]);
  const list = value
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  return Object.freeze(list.length > 0 ? [...new Set(list)] : [...fallback]);
}

/** 缺省/非法配置回退到文档化默认；非法 mode 不会静默变成 off。 */
export function normalizeConfig(raw = {}) {
  const source = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return Object.freeze({
    mode: MODES.has(source.mode) ? source.mode : 'keyword',
    includeSubagents: typeof source.includeSubagents === 'boolean' ? source.includeSubagents : false,
    banner: typeof source.banner === 'boolean' ? source.banner : true,
    keywords: normalizeList(source.keywords, DEFAULT_KEYWORDS),
    suppressKeywords: normalizeList(source.suppressKeywords, DEFAULT_SUPPRESS),
  });
}

function samePath(left, right) {
  const a = path.resolve(left);
  const b = path.resolve(right);
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

/**
 * 找到包含 cwd 的最近 git 根（.git 目录或 worktree 的 .git 文件）。
 * 家目录自身不当作项目根，也不越过家目录向上找；读不到/不是目录返回 null。
 */
export function findGitRoot(cwd, { home = os.homedir() } = {}) {
  if (typeof cwd !== 'string' || cwd.trim().length === 0) return null;
  let dir;
  try {
    dir = fs.realpathSync(cwd);
  } catch {
    return null;
  }
  try {
    if (!fs.statSync(dir).isDirectory()) return null;
  } catch {
    return null;
  }
  let resolvedHome = null;
  if (typeof home === 'string' && home.trim().length > 0) {
    try {
      resolvedHome = fs.realpathSync(home);
    } catch {
      resolvedHome = path.resolve(home);
    }
  }
  for (;;) {
    if (resolvedHome !== null && samePath(dir, resolvedHome)) return null;
    if (fs.existsSync(path.join(dir, '.git'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** 返回命中的关键词、'always'，或不注入时 undefined。 */
export function matchIntent(text, config = {}) {
  const mode = config.mode ?? 'keyword';
  if (mode === 'off' || typeof text !== 'string' || text.trim().length === 0) return undefined;
  if (mode === 'always') return 'always';
  const source = text.toLowerCase();
  const suppress = Array.isArray(config.suppressKeywords) ? config.suppressKeywords : DEFAULT_SUPPRESS;
  for (const word of suppress) {
    if (typeof word === 'string' && word.length > 0 && source.includes(word.toLowerCase())) return undefined;
  }
  const keywords = Array.isArray(config.keywords) ? config.keywords : DEFAULT_KEYWORDS;
  let best;
  let bestIndex = Number.POSITIVE_INFINITY;
  for (const word of keywords) {
    if (typeof word !== 'string' || word.length === 0) continue;
    const index = source.indexOf(word.toLowerCase());
    if (index < 0) continue;
    if (index < bestIndex || (index === bestIndex && word.length > (best?.length ?? 0))) {
      best = word;
      bestIndex = index;
    }
  }
  return best;
}

/** 用户亲手发的消息文本；skill-invocation 等注入消息不算用户原话。 */
export function pickUserText(messages) {
  if (!Array.isArray(messages)) return undefined;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.source?.kind !== 'user') continue;
    if (!Array.isArray(message.content)) continue;
    const text = message.content
      .filter((part) => part?.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text)
      .join('\n');
    if (text.trim().length > 0) return text;
  }
  return undefined;
}

/** 用户手打 /roadbook 时让路；/roadbook-clarify 与 URL 不算。 */
export function hasGesture(text, names = [CORE_SKILL]) {
  const source = typeof text === 'string' ? text : '';
  for (const name of names) {
    if (typeof name !== 'string' || name.length === 0) continue;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?:^|[\\s\\u3000])/${escaped}(?=$|[\\s\\u3000，。！？；：、,.!?;:])`).test(source)) return true;
  }
  return false;
}

/** 真子代理默认不注入；depth 优先于 parentSession，fork/续接的用户会话 depth=0 不算子代理。 */
export function isSubagentHeader(header) {
  if (header === null || typeof header !== 'object') return false;
  for (const key of ['origin', 'kind']) {
    if (typeof header[key] === 'string' && header[key].toLowerCase() === 'subagent') return true;
  }
  if (typeof header.delegationDepth === 'number') return header.delegationDepth > 0;
  return typeof header.parentSession === 'string' && header.parentSession.length > 0;
}

function sourceOf(messageOrEvent) {
  return messageOrEvent?.data?.source ?? messageOrEvent?.data?.message?.source ?? messageOrEvent?.message?.source ?? messageOrEvent?.source;
}

export function hasSkillInvocation(messages, name = CORE_SKILL) {
  if (!Array.isArray(messages)) return false;
  return messages.some((message) => {
    const source = sourceOf(message);
    return source?.kind === 'skill-invocation' && source?.name === name;
  });
}

/** 模型可见面（session.surface）上是否仍有同名注入；日志历史不算可见。 */
export function surfaceState(session, name = CORE_SKILL) {
  const nodes = session?.surface?.nodes;
  if (!Array.isArray(nodes) || typeof session?.eventAt !== 'function') return 'unavailable';
  for (const seq of nodes) {
    let event;
    try {
      event = session.eventAt(seq);
    } catch {
      return 'unavailable';
    }
    if (event?.type !== 'user/message') continue;
    const source = sourceOf(event);
    if (source?.kind === 'skill-invocation' && source?.name === name) return 'present';
  }
  return 'absent';
}

/** 读不到 surface 时的保守去重：日志里注入过就暂不重复，避免旧宿主上刷屏。 */
export function historyHasInjection(session, name = CORE_SKILL) {
  let events;
  try {
    events = typeof session?.snapshotEvents === 'function' ? session.snapshotEvents() : session?.events;
  } catch {
    return false;
  }
  if (!Array.isArray(events)) return false;
  return events.some((event) => {
    const source = sourceOf(event);
    return source?.kind === 'skill-invocation' && source?.name === name;
  });
}

function escapeAttr(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
}

function escapeText(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/** 与宿主 skill 正文呈现同形；不 import DSH 私有包。 */
export function renderSkillContent(skill) {
  return [
    `<skill_content name="${escapeAttr(skill?.name)}">`,
    '<skill_resources>',
    'Resources for this skill are managed by provider "runtime".',
    'Load referenced resources only as needed.',
    '</skill_resources>',
    '',
    '<skill_instructions>',
    escapeText(skill?.content ?? ''),
    '</skill_instructions>',
    '</skill_content>',
  ].join('\n');
}

/** 自动注入是一条额外的 skill-invocation user 消息，不冒充用户原话。 */
export function createInjectionMessage(skill) {
  return {
    id: randomUUID(),
    role: 'user',
    source: { kind: 'skill-invocation', name: skill.name, form: 'instructions' },
    content: [{ type: 'text', text: renderSkillContent(skill) }],
  };
}

function cwdOfContext(context) {
  const session = context?.session ?? context?.agent?.session;
  const cwd = session?.header?.cwd;
  return typeof cwd === 'string' && cwd.length > 0 ? { session, cwd } : undefined;
}

/** systemPrompt section 的纯文本函数：只读 cwd/git 根与配置，不读用户正文。 */
export function bannerForContext(context, config) {
  if (config?.mode === 'off' || config?.banner === false) return '';
  const found = cwdOfContext(context);
  if (!found) return '';
  if (!config?.includeSubagents && isSubagentHeader(found.session?.header)) return '';
  if (!findGitRoot(found.cwd)) return '';
  return BANNER_TEXT;
}
