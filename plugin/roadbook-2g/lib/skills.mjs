// plugin/roadbook-2g/lib/skills.mjs · 随包技能正文与运行时注册（零第三方依赖）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL_META = Object.freeze({
  core: Object.freeze({
    name: 'roadbook',
    description: 'RoadBook 2G 核心开发工作法：先读事实和目标，需求有验收/非目标，小步实现并留可复跑证据，建设后独立审查、must-fix 清零，人保留最终裁决。',
    whenToUse: '在 git 项目里接到开发、修复、重构、审查、需求或测试任务时；由核心插件自动注入，或用户显式调用 /roadbook。',
    file: 'skills/roadbook/SKILL.md',
  }),
  clarify: Object.freeze({
    name: 'roadbook-clarify',
    description: 'RoadBook 2G 可选需求澄清技能：先分类并选直通/标准/探索档，规则问卷兜底、当前 agent 情境追问、人做裁决；每轮默认最多 3 个决策问题，写清可执行验收、非目标与批准。',
    whenToUse: '用户需求宽泛、含混、风险较高或方向未定时；用户显式调用 /roadbook-clarify，或模型从技能目录按需加载时。',
    file: 'skills/roadbook-clarify/SKILL.md',
  }),
  diagram: Object.freeze({
    name: 'roadbook-diagram',
    description: 'RoadBook 2G 可选图导技能：按开发阶段和问题先选图，能画则写清图种/目的/源码，不画就写理由；让图跟实现和审查一致，不为凑数全画。',
    whenToUse: '在需求分析、设计、实现、审查、归档前需要决定画什么图或明确不画时；用户显式调用 /roadbook-diagram，或模型从技能目录按需加载时。',
    file: 'skills/roadbook-diagram/SKILL.md',
  }),
});

export function loadSkillDefinition(kind) {
  const meta = SKILL_META[kind];
  if (!meta) throw new Error(`unknown bundled skill kind: ${String(kind)}`);
  const filePath = fileURLToPath(new URL(`../${meta.file}`, import.meta.url));
  const content = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').trim();
  if (content.length === 0) throw new Error(`bundled skill is empty: ${meta.name}`);
  return { name: meta.name, description: meta.description, whenToUse: meta.whenToUse, content, path: filePath };
}

/** 用当前 ctx.effect 拥有注册；关闭插件行时由宿主撤销，dispose 后同名 skill 从目录消失。 */
export function registerBundledSkill(ctx, kind) {
  const skill = loadSkillDefinition(kind);
  const register = () =>
    ctx.skills.register({
      name: skill.name,
      description: skill.description,
      whenToUse: skill.whenToUse,
      content: skill.content,
      path: skill.path,
      source: 'bundled',
      invocation: { modelInvocable: true, userInvocable: true },
    });
  if (typeof ctx.effect === 'function') return ctx.effect(register, `roadbook-2g:skill:${skill.name}`);
  return register();
}
