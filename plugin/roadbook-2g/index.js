// plugin/roadbook-2g/index.js · R-009 核心 Host 行：注册 roadbook skill、自动加载与极短常驻提示
import {
  BANNER_NAME,
  CORE_MARKER,
  CORE_SKILL,
  bannerForContext,
  createInjectionMessage,
  findGitRoot,
  hasGesture,
  hasSkillInvocation,
  historyHasInjection,
  isSubagentHeader,
  matchIntent,
  normalizeConfig,
  pickUserText,
  resolveSessionCwd,
  surfaceState,
} from './lib/autoload.mjs';
import { registerBundledSkill } from './lib/skills.mjs';

export const name = 'roadbook-2g';
export const inject = ['skills'];

/** 只读 cwd / 可见面 / 本轮用户消息与随包技能；失败只降级为不注入，绝不打断会话。 */
export function createPreStepHandler(ctx, config) {
  return async (payload, next) => {
    let decision;
    try {
      decision = await next();
    } catch (error) {
      throw error;
    }
    try {
      if (!decision || decision.kind !== 'enter' || !Array.isArray(decision.messages)) return decision;
      if (config.mode === 'off') return decision;
      const session = payload?.agent?.session;
      const header = session?.header;
      // 原始 header 标识初始项目；Host move / enter_worktree 之后的当前目录由 workingDirectory 投影决定。
      const cwd = resolveSessionCwd(session, ctx);
      if (typeof cwd !== 'string' || cwd.length === 0 || findGitRoot(cwd) === null) return decision;
      if (!config.includeSubagents && isSubagentHeader(header)) return decision;
      const messages = decision.messages;
      const text = pickUserText(messages);
      if (text === undefined) return decision;
      if (hasGesture(text, [CORE_SKILL]) || hasSkillInvocation(messages, CORE_SKILL)) return decision;
      const surface = surfaceState(session, CORE_SKILL);
      if (surface === 'present') return decision;
      if (surface === 'unavailable' && historyHasInjection(session, CORE_SKILL)) return decision;
      if (matchIntent(text, config) === undefined) return decision;
      let skill;
      try {
        skill = await ctx.skills.get(CORE_SKILL, { cwd, signal: payload?.signal, scope: payload?.agent });
      } catch {
        return decision;
      }
      if (!skill || typeof skill.content !== 'string' || !skill.content.includes(CORE_MARKER)) return decision;
      return { ...decision, messages: [...messages, createInjectionMessage(skill)] };
    } catch {
      return decision;
    }
  };
}

function registerBanner(ctx, config) {
  const section = {
    name: BANNER_NAME,
    order: 700,
    interpolate: false,
    text: (context) => bannerForContext(context, config, ctx),
  };
  const usable = (service) => service !== undefined && service !== null && typeof service.section === 'function';
  const attach = (scope, service) => {
    try {
      if (typeof scope?.effect === 'function') {
        scope.effect(() => service.section(section), 'roadbook-2g:banner');
      } else {
        service.section(section);
      }
    } catch {
      // systemPrompt 是可选服务：缺失/抛错只丢常驻提示，不影响 skill 注册与 pre-step 注入。
    }
  };
  if (typeof ctx.inject === 'function') {
    try {
      ctx.inject(['systemPrompt'], (scope) => {
        let service;
        try {
          service = scope?.systemPrompt ?? (typeof scope?.get === 'function' ? scope.get('systemPrompt') : undefined);
        } catch {
          return;
        }
        if (usable(service)) attach(scope, service);
      });
    } catch {
      // 同上：注入失败只丢提示。
    }
    return;
  }
  let service;
  try {
    service = typeof ctx.get === 'function' ? ctx.get('systemPrompt') : ctx.systemPrompt;
  } catch {
    return;
  }
  if (usable(service)) attach(ctx, service);
}

/** DSH Host 插件入口：apply 前无副作用；只注册技能、pre-step 与常驻提示。 */
export function apply(ctx, rawConfig = {}) {
  const config = normalizeConfig(rawConfig);
  registerBundledSkill(ctx, 'core');
  registerBanner(ctx, config);
  ctx.on('agent/pre-step', createPreStepHandler(ctx, config));
}
