// plugin/roadbook-2g/diagram.js · R-009 可选行：只注册图导 skill，不挂任何注入/拦截
import { registerBundledSkill } from './lib/skills.mjs';

export const name = 'roadbook-2g-diagram';
export const inject = ['skills'];

export function apply(ctx) {
  registerBundledSkill(ctx, 'diagram');
}
