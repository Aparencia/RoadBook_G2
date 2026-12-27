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
  'fix', 'bug', 'fix bug', 'bug fix', 'implement', 'refactor', 'review', 'code review', 'plugin', 'api', 'test', 'feature',
  'add feature', 'write tests', 'migrate', 'debug', 'release', 'build feature',
]);

/** 命中即不自动注入：纯讨论、解释、明确不用流程或不动代码。 */
export const DEFAULT_SUPPRESS = Object.freeze([
  '只讨论', '只是讨论', '先讨论', '只回答', '不用流程', '不要按流程', '不用按流程', '不按流程', '别按流程',
  '跳过流程', '关闭流程', '不用管流程', '不改代码', '不要改代码', '不要动代码', '别动代码', '先别写代码',
  '别动手', '不要动手', '翻译', '天气', '讲个笑话', '闲聊', '只是聊聊', '是什么意思', '解释一下',
  'translate', 'translation', 'weather', 'forecast', 'joke', 'small talk', 'just chat', 'just chatting',
  'explain', 'explanation', 'discussion only', 'just discussing', 'do not change', "don't change", 'no workflow',
  'skip workflow', 'without workflow', 'not a coding task', 'what is the capital',
]);

const MODES = new Set(['keyword', 'always', 'off']);

function normalizeList(value, fallback) {
  if (!Array.isArray(value) || value.length === 0) return Object.freeze([...fallback]);
  // 严格校验整个字段：任何空串/非字符串都让该字段回退默认，不把混合非法数组“修一半”。
  if (value.some((item) => typeof item !== 'string' || item.trim().length === 0)) return Object.freeze([...fallback]);
  return Object.freeze([...new Set(value.map((item) => item.trim()))]);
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

const ASCII_TERM = /^[a-z0-9]+(?:[ _-][a-z0-9]+)*$/;

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function doubledFinal(word) {
  // 短动词重读闭音节：debug→debugging/debugged；refactor 等多音节词不双写。
  return word.length >= 3 && word.length <= 5 && /[^aeiou][aeiou][^aeiouwxy]$/.test(word);
}

/** ASCII 单 token 的常见屈折形（复数/三单、过去式、进行式）；只做保守规则，不退回无边界子串。 */
function inflectedForms(token) {
  if (!/^[a-z0-9]+$/.test(token)) return [token];
  const forms = new Set([token]);
  if (/(s|x|z|ch|sh)$/.test(token)) forms.add(`${token}es`);
  else if (/[^aeiou]y$/.test(token)) forms.add(`${token.slice(0, -1)}ies`);
  else forms.add(`${token}s`);
  if (token.endsWith('e')) forms.add(`${token}d`);
  else if (/[^aeiou]y$/.test(token)) forms.add(`${token.slice(0, -1)}ied`);
  else if (doubledFinal(token)) forms.add(`${token}${token.slice(-1)}ed`);
  else forms.add(`${token}ed`);
  if (token.endsWith('ie')) forms.add(`${token.slice(0, -2)}ying`);
  else if (token.endsWith('e') && !token.endsWith('ee')) forms.add(`${token.slice(0, -1)}ing`);
  else if (doubledFinal(token)) forms.add(`${token}${token.slice(-1)}ing`);
  else forms.add(`${token}ing`);
  return [...forms];
}

/** ASCII 词/短语按完整 token 边界匹配；单 token 展开常见屈折形，短语只做原形边界匹配。中文仍用包含匹配。 */
function termIndex(source, word) {
  const lower = word.toLowerCase();
  if (ASCII_TERM.test(lower)) {
    const variants = /^[a-z0-9]+$/.test(lower) ? inflectedForms(lower) : [lower];
    let best = -1;
    for (const variant of variants) {
      const pattern = escapeRegExp(variant).replace(/ /g, '\\s+');
      const match = new RegExp(`(?<![a-z0-9])${pattern}(?![a-z0-9])`).exec(source);
      if (match && (best < 0 || match.index < best)) best = match.index;
    }
    return best;
  }
  return source.indexOf(lower);
}

/** 返回命中的关键词、'always'，或不注入时 undefined。 */
export function matchIntent(text, config = {}) {
  const mode = config.mode ?? 'keyword';
  if (mode === 'off' || typeof text !== 'string' || text.trim().length === 0) return undefined;
  if (mode === 'always') return 'always';
  const source = text.toLowerCase();
  const suppress = Array.isArray(config.suppressKeywords) ? config.suppressKeywords : DEFAULT_SUPPRESS;
  for (const word of suppress) {
    if (typeof word === 'string' && word.length > 0 && termIndex(source, word) >= 0) return undefined;
  }
  // 默认词表避免普通英文中的过去分词误触发。用户指定的词表照旧。
  const candidate = Array.isArray(config.keywords) ? source : source.replace(/\b(?:featured|tested)\b/g, ' ');
  const keywords = Array.isArray(config.keywords) ? config.keywords : DEFAULT_KEYWORDS;
  let best;
  let bestIndex = Number.POSITIVE_INFINITY;
  for (const word of keywords) {
    if (typeof word !== 'string' || word.length === 0) continue;
    const index = termIndex(candidate, word);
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

/** 与宿主 SKILL_GESTURE 对齐：只有行首/空白后的 /roadbook 且后为空白或行尾才让路。 */
export function hasGesture(text, names = [CORE_SKILL]) {
  const source = typeof text === 'string' ? text : '';
  for (const name of names) {
    if (typeof name !== 'string' || name.length === 0) continue;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?:^|[\\s\\u3000])/${escaped}(?=$|[\\s\\u3000])`).test(source)) return true;
  }
  return false;
}

/** 真子代理默认不注入：只认显式 origin/kind='subagent' 或 delegationDepth>0；parentSession 不参与分类。 */
export function isSubagentHeader(header) {
  if (header === null || typeof header !== 'object') return false;
  for (const key of ['origin', 'kind']) {
    if (typeof header[key] === 'string' && header[key].toLowerCase() === 'subagent') return true;
  }
  if (typeof header.delegationDepth === 'number') return header.delegationDepth > 0;
  return false;
}

function sourceOf(messageOrEvent) {
  return messageOrEvent?.data?.source ?? messageOrEvent?.data?.message?.source ?? messageOrEvent?.message?.source ?? messageOrEvent?.source;
}

function containsMarker(value, marker, depth = 0) {
  if (depth > 8) return false;
  if (typeof value === 'string') return value.includes(marker);
  if (Array.isArray(value)) return value.some((item) => containsMarker(item, marker, depth + 1));
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) {
      if (containsMarker(child, marker, depth + 1)) return true;
    }
  }
  return false;
}

function readSessionEvents(session) {
  try {
    const events = typeof session?.snapshotEvents === 'function' ? session.snapshotEvents() : session?.events;
    return Array.isArray(events) ? events : [];
  } catch {
    return [];
  }
}

function workingDirectoryService(hostCtx) {
  if (hostCtx === undefined || hostCtx === null) return undefined;
  try {
    const service = typeof hostCtx.get === 'function' ? hostCtx.get('workingDirectory') : undefined;
    if (service !== undefined && service !== null && typeof service.get === 'function') return service;
  } catch {
    // 读不到可选服务就退回事件投影回放。
  }
  try {
    const service = hostCtx.workingDirectory;
    if (service !== undefined && service !== null && typeof service.get === 'function') return service;
  } catch {
    // 同上。
  }
  return undefined;
}

/**
 * 当前有效工作目录：优先宿主 workingDirectory.get(session)（含 Host move / enter_worktree 的投影）。
 * 服务缺失时按已提交事件折叠最后一个 workspace-root/change，初始值才用 header.cwd；原始 header 不是当前目录。
 */
export function resolveSessionCwd(session, hostCtx) {
  if (session === undefined || session === null) return undefined;
  const service = workingDirectoryService(hostCtx);
  if (service !== undefined) {
    try {
      const current = service.get(session);
      if (typeof current === 'string' && current.length > 0) return current;
    } catch {
      // 服务暂不可读则退回事件折叠，不猜 header 就是当前目录。
    }
  }
  let cwd = session?.header?.cwd;
  for (const event of readSessionEvents(session)) {
    if (event?.type === 'workspace-root/change' && typeof event.data?.cwd === 'string' && event.data.cwd.length > 0) {
      cwd = event.data.cwd;
    }
  }
  return typeof cwd === 'string' && cwd.length > 0 ? cwd : undefined;
}

export function hasSkillInvocation(messages, name = CORE_SKILL, marker = CORE_MARKER) {
  if (!Array.isArray(messages)) return false;
  return messages.some((message) => {
    const source = sourceOf(message);
    if (source?.kind === 'skill-invocation' && source?.name === name) return true;
    return containsMarker(message?.content, marker);
  });
}

/** 模型可见面（session.surface）上是否仍有同名注入或原始固定标记；日志历史不算可见。 */
export function surfaceState(session, name = CORE_SKILL, marker = CORE_MARKER) {
  const nodes = session?.surface?.nodes;
  if (!Array.isArray(nodes) || typeof session?.eventAt !== 'function') return 'unavailable';
  for (const seq of nodes) {
    let event;
    try {
      event = session.eventAt(seq);
    } catch {
      return 'unavailable';
    }
    if (event?.type === 'user/message') {
      const source = sourceOf(event);
      if (source?.kind === 'skill-invocation' && source?.name === name) return 'present';
    }
    // 原生 skill 工具载入后是可见 tool/result，正文含原始固定标记；不只看来源元数据。
    if (containsMarker(event?.data ?? event, marker)) return 'present';
  }
  return 'absent';
}

/** 读不到 surface 时的保守去重：日志里注入过就暂不重复，避免旧宿主上刷屏。 */
export function historyHasInjection(session, name = CORE_SKILL, marker = CORE_MARKER) {
  const events = readSessionEvents(session);
  return events.some((event) => {
    const source = sourceOf(event);
    if (source?.kind === 'skill-invocation' && source?.name === name) return true;
    return containsMarker(event?.data ?? event, marker);
  });
}

function escapeAttr(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
}

function escapeText(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/** 与安装版 DSH renderSkillContent 同形：name 属性转义，受信 skill 正文原样嵌入，资源提示才转义。 */
export function renderSkillContent(skill) {
  const provider = skill?.provider ?? 'runtime';
  const base = skill?.resourceBase;
  let hint;
  if (base === undefined) {
    hint = [`Resources for this skill are managed by provider "${escapeText(provider)}".`, 'Load referenced resources only as needed.'];
  } else if (base?.kind === 'directory') {
    const host = base.host === undefined ? '' : ` on host ${escapeText(JSON.stringify(base.host))}`;
    hint = [
      `Base directory for this skill: ${escapeText(base.path)}${host}`,
      'Resolve relative paths mentioned by this skill against the base directory before using them. Load referenced resources only as needed.',
    ];
  } else if (base?.kind === 'url') {
    hint = [
      `Base URL for this skill: ${escapeText(base.url)}`,
      'Resolve relative URLs mentioned by this skill against the base URL before using them. Load referenced resources only as needed.',
    ];
  } else {
    hint = [`Resources for this skill: ${escapeText(base?.description ?? '')}`, 'Load referenced resources only as needed.'];
  }
  return [
    `<skill_content name="${escapeAttr(skill?.name)}">`,
    '<skill_resources>',
    ...hint,
    '</skill_resources>',
    '',
    '<skill_instructions>',
    skill?.content ?? '',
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

function cwdOfContext(context, hostCtx) {
  const session = context?.session ?? context?.agent?.session;
  const cwd = resolveSessionCwd(session, hostCtx);
  return typeof cwd === 'string' && cwd.length > 0 ? { session, cwd } : undefined;
}

/** systemPrompt section 的纯文本函数：读当前工作目录/git 根与配置，不读用户正文。 */
export function bannerForContext(context, config, hostCtx) {
  if (config?.mode === 'off' || config?.banner === false) return '';
  const found = cwdOfContext(context, hostCtx);
  if (!found) return '';
  if (!config?.includeSubagents && isSubagentHeader(found.session?.header)) return '';
  if (!findGitRoot(found.cwd)) return '';
  return BANNER_TEXT;
}
