// tools/test/plugin-optional.test.mjs · R-009 两个可选扩展能独立注册/撤销，不碰核心加载面
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply as applyCore } from '../../plugin/roadbook-2g/index.js';
import { apply as applyClarify } from '../../plugin/roadbook-2g/clarify.js';
import { apply as applyDiagram } from '../../plugin/roadbook-2g/diagram.js';
import { FakeCtx, makeGitProject, makeSession, userMessage, preStep, enterDecision, payloadFor, calledKinds } from './plugin-helpers.mjs';

for (const [label, applyOptional, skillName] of [
  ['clarify', applyClarify, 'roadbook-clarify'],
  ['diagram', applyDiagram, 'roadbook-diagram'],
]) {
  test(`R-009 可选扩展 ${label}：只注册 ${skillName}，无监听/提示/工具；dispose 精确撤销且可重开`, () => {
    const ctx = new FakeCtx();
    applyOptional(ctx);
    assert.deepEqual([...ctx.skillRegistry.keys()], [skillName]);
    assert.equal(ctx.listeners.size, 0, '不挂 agent/pre-step');
    assert.equal(ctx.sections.length, 0, '不贡献系统提示');
    assert.deepEqual(calledKinds(ctx), ['effect', 'skills.register']);
    assert.ok(!ctx.calls.some((call) => call[0] === 'inject' || call[0] === 'get'));
    const skill = ctx.skillRegistry.get(skillName);
    assert.equal(skill.source, 'bundled');
    assert.equal(skill.invocation.modelInvocable, true);
    assert.equal(skill.invocation.userInvocable, true);
    assert.ok(skill.description.length > 20 && skill.whenToUse.length > 10);
    assert.ok(skill.content.length > 250);
    assert.ok(!skill.content.includes('<!-- roadbook-2g:core -->'));
    ctx.dispose();
    assert.equal(ctx.skillRegistry.size, 0);
    applyOptional(ctx);
    assert.deepEqual([...ctx.skillRegistry.keys()], [skillName]);
    ctx.dispose();
    assert.equal(ctx.skillRegistry.size, 0);
  });
}

test('R-009 三行任意组合：核心只多 roadbook + 一个注入器 + 一个提示；开关可选行不改变核心行为', async (t) => {
  const { cwd } = makeGitProject(t);
  const registry = new Map();
  const coreCtx = new FakeCtx({ skillRegistry: registry });
  applyCore(coreCtx, {});
  assert.deepEqual([...registry.keys()], ['roadbook'], '核心自己绝不上两个可选 skill');
  const coreSkill = registry.get('roadbook');
  const coreContent = coreSkill.content;
  const coreSectionText = coreCtx.sections[0].text({ session: makeSession(cwd) });
  const coreHandlers = coreCtx.listeners.get('agent/pre-step').slice();
  assert.equal(coreHandlers.length, 1);
  const optionalCtxs = [];
  for (const applyOptional of [applyClarify, applyDiagram]) {
    const optionalCtx = new FakeCtx({ skillRegistry: registry });
    const beforeCoreCalls = coreCtx.calls.length;
    applyOptional(optionalCtx);
    optionalCtxs.push(optionalCtx);
    assert.equal(coreCtx.calls.length, beforeCoreCalls, '可选扩展注册不触碰核心 ctx');
  }
  assert.deepEqual([...registry.keys()].sort(), ['roadbook', 'roadbook-clarify', 'roadbook-diagram']);
  assert.equal(registry.get('roadbook').content, coreContent);
  assert.equal(coreCtx.sections[0].text({ session: makeSession(cwd) }), coreSectionText);
  assert.deepEqual(coreCtx.listeners.get('agent/pre-step'), coreHandlers);
  const injectWithAll = async () => {
    const input = [userMessage('帮我修复登录 bug')];
    return preStep(coreCtx, payloadFor(makeSession(cwd), input), enterDecision(input));
  };
  const allOn = await injectWithAll();
  assert.equal(allOn.messages.length, 2);
  assert.ok(allOn.messages[1].content[0].text.includes('&lt;!-- roadbook-2g:core --&gt;'));
  assert.ok(!allOn.messages[1].content[0].text.includes('roadbook-clarify'));
  assert.ok(!allOn.messages[1].content[0].text.includes('roadbook-diagram'));
  // 关掉两个可选行：只有它们的注册被撤，核心注册/提示/注入完全不变
  for (const optionalCtx of optionalCtxs) optionalCtx.dispose();
  assert.deepEqual([...registry.keys()], ['roadbook'], '可选行关闭后两个 skill 从目录消失');
  assert.equal(coreCtx.listeners.get('agent/pre-step').length, 1);
  assert.equal(coreCtx.sections.length, 1);
  assert.equal(coreCtx.sections[0].text({ session: makeSession(cwd) }), coreSectionText);
  const off = await injectWithAll();
  assert.equal(off.messages.length, 2);
  assert.equal(off.messages[1].content[0].text, allOn.messages[1].content[0].text);
  // 独立重新打开 clarify：只回来 clarify，不连带 diagram
  const clarifyAgain = new FakeCtx({ skillRegistry: registry });
  applyClarify(clarifyAgain);
  assert.deepEqual([...registry.keys()].sort(), ['roadbook', 'roadbook-clarify']);
  clarifyAgain.dispose();
  const diagramAgain = new FakeCtx({ skillRegistry: registry });
  applyDiagram(diagramAgain);
  assert.deepEqual([...registry.keys()].sort(), ['roadbook', 'roadbook-diagram']);
  diagramAgain.dispose();
  coreCtx.dispose();
  assert.equal(registry.size, 0);
});
