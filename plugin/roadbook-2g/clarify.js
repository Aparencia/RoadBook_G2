// plugin/roadbook-2g/clarify.js · R-009 可选行：只注册需求澄清 skill，不挂任何注入/拦截
import { registerBundledSkill } from './lib/skills.mjs';

export const name = 'roadbook-2g-clarify';
export const inject = ['skills'];

export function apply(ctx) {
  registerBundledSkill(ctx, 'clarify');
}
