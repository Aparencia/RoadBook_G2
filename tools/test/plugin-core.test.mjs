// tools/test/plugin-core.test.mjs · R-009 核心注册、加载矩阵、抗压缩、只读与可选服务降级
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apply } from '../../plugin/roadbook-2g/index.js';
import {
  DEFAULT_KEYWORDS,
  DEFAULT_SUPPRESS,
  normalizeConfig,
  findGitRoot,
  matchIntent,
  hasGesture,
  pickUserText,
  isSubagentHeader,
  surfaceState,
  resolveSessionCwd,
  renderSkillContent,
  CORE_MARKER,
  BANNER_MAX,
} from '../../plugin/roadbook-2g/lib/autoload.mjs';
import {
  FakeCtx,
  makeGitProject,
  makeNonGitDir,
  makeSession,
  userMessage,
  injectedEvent,
  preStep,
  enterDecision,
  payloadFor,
  calledKinds,
} from './plugin-helpers.mjs';

test('R-009 core 注册：apply 只注册 roadbook 运行时 skill、一个 pre-step 与一个微提示；dispose 后干净可重装', async (t) => {
  const { cwd } = makeGitProject(t);
  const ctx = new FakeCtx();
  apply(ctx, {});
  assert.deepEqual([...ctx.skillRegistry.keys()], ['roadbook']);
  const skill = ctx.skillRegistry.get('roadbook');
  assert.equal(skill.source, 'bundled');
  assert.deepEqual(skill.invocation, { modelInvocable: true, userInvocable: true });
  assert.ok(skill.description.length > 20 && skill.whenToUse.length > 10);
  assert.ok(skill.content.includes(CORE_MARKER));
  assert.equal(skill.path, path.resolve('plugin/roadbook-2g/skills/roadbook/SKILL.md'));
  assert.deepEqual(ctx.get('x'), undefined);
  assert.deepEqual([...ctx.listeners.keys()], ['agent/pre-step']);
  assert.equal(ctx.listeners.get('agent/pre-step').length, 1);
  assert.deepEqual(ctx.sections.map((section) => section.name), ['roadbook-2g']);
  assert.equal(ctx.sections[0].order, 700);
  assert.equal(ctx.sections[0].interpolate, false);
  assert.deepEqual(calledKinds(ctx).sort(), ['effect', 'inject', 'on', 'skills.register', 'systemPrompt.section'].sort());
  assert.ok(!ctx.calls.some((call) => call[0] === 'tools.pre-execute' || call[0] === 'tools.register' || call[0] === 'systemPrompt.assemble'));

  const session = makeSession(cwd);
  const original = [userMessage('帮我修复登录 bug')];
  const result = await preStep(ctx, payloadFor(session, original), enterDecision(original));
  assert.equal(result.messages.length, 2);
  assert.equal(result.messages[0], original[0], '保留用户原消息对象');
  ctx.dispose();
  assert.equal(ctx.skillRegistry.size, 0);
  assert.equal(ctx.listeners.size, 0);
  assert.equal(ctx.sections.length, 0);
  apply(ctx, {});
  assert.deepEqual([...ctx.skillRegistry.keys()], ['roadbook']);
  assert.equal(ctx.listeners.get('agent/pre-step').length, 1);
  assert.equal(ctx.sections.length, 1);
  ctx.dispose();
});

test('R-009 core 意图：keyword 命中代表性的修复/实现/审查/插件/接口/测试/需求；闲聊、翻译、抑制词不命中', () => {
  const config = normalizeConfig({});
  assert.ok(DEFAULT_KEYWORDS.length >= 15 && DEFAULT_SUPPRESS.length >= 8);
  for (const text of ['帮我修复登录 bug', '实现一个 CSV 导入命令', '帮我审查这次改动', '给这个项目加个插件', '补一个接口', '补写测试', '处理这个需求', 'Fix the bug in parser', 'Please refactor this module']) {
    assert.ok(matchIntent(text, config), `应命中开发意图：${text}`);
  }
  for (const text of ['今天天气怎么样', '翻译一下这句话', '讲个笑话', '只讨论一下，不改代码', '不用流程，帮我修复一下', '先别写代码，聊聊重构', 'What is the capital of France?', 'Show me the latest weather forecast', 'Please translate: fix the bug', 'Could you explain this? We are just discussing; no workflow needed', 'Translating this bug report into Chinese', 'I am just explaining this bug']) {
    assert.equal(matchIntent(text, config), undefined, `不应注入：${text}`);
  }
  assert.ok(matchIntent('Please fix the parser bug', config));
  assert.ok(matchIntent('Can you review the API changes and add tests?', config));
  // 独立屈折形正控：每条只靠一个词族命中，不被 review/API 等其它关键词掩盖。
  for (const text of ['Add tests for the parser', 'Please add unit tests', 'Run the tests before merging', 'Testing is needed for this parser', 'I am refactoring the parser', 'Plugins are not loading', 'We are debugging a parser issue', 'The feature was migrated yesterday']) {
    assert.ok(matchIntent(text, config), `英文屈折形应命中：${text}`);
  }
  assert.equal(matchIntent('按 always 处理天气', normalizeConfig({ mode: 'always' })), 'always');
  assert.equal(matchIntent('帮我修复', normalizeConfig({ mode: 'off' })), undefined);
  assert.equal(matchIntent('请帮我做这个', normalizeConfig({ keywords: ['做这个'], suppressKeywords: ['算了'] })), '做这个');
  assert.equal(matchIntent('做这个？算了', normalizeConfig({ keywords: ['做这个'], suppressKeywords: ['算了'] })), undefined);
  assert.ok(hasGesture('先 /roadbook 开始', ['roadbook']));
  assert.ok(hasGesture('/roadbook', ['roadbook']));
  assert.ok(!hasGesture('/roadbook-clarify 开始', ['roadbook']));
  assert.ok(!hasGesture('https://example.test/roadbook', ['roadbook']));
  assert.ok(!hasGesture('/roadbook，帮我修复', ['roadbook']), '与宿主一致：中文标点后不是显式手势，插件不能让路');
  assert.equal(pickUserText([userMessage('  修复这个 '), userMessage('插件正文', { kind: 'skill-invocation' })]), '  修复这个 ');
  assert.equal(pickUserText([injectedEvent(1).data, userMessage('自动正文', { kind: 'skill-invocation' })]), undefined);
});

test('R-009 core 配置：缺省/非法值回退到安全默认，不会静默把核心变 off', () => {
  for (const raw of [undefined, null, {}, { mode: 'bogus' }, { mode: 1, includeSubagents: 'yes', banner: 0, keywords: 'x', suppressKeywords: [42, ''] }, { keywords: ['做这个', 42], suppressKeywords: ['算了', null] }, { keywords: [], suppressKeywords: [''] }]) {
    const config = normalizeConfig(raw);
    assert.equal(config.mode, 'keyword');
    assert.equal(config.includeSubagents, false);
    assert.equal(config.banner, true);
    assert.deepEqual(config.keywords, DEFAULT_KEYWORDS);
    assert.deepEqual(config.suppressKeywords, DEFAULT_SUPPRESS);
  }
  const custom = normalizeConfig({ mode: 'always', includeSubagents: true, banner: false, keywords: ['做这个'], suppressKeywords: ['算了'] });
  assert.deepEqual({ ...custom, keywords: undefined, suppressKeywords: undefined }, { mode: 'always', includeSubagents: true, banner: false, keywords: undefined, suppressKeywords: undefined });
  assert.deepEqual(custom.keywords, ['做这个']);
  assert.deepEqual(custom.suppressKeywords, ['算了']);
});

test('R-009 core git 根：嵌套目录命中最近项目根；非 git/不存在/家目录 dotfiles 不当作项目', (t) => {
  const { root, cwd } = makeGitProject(t);
  assert.equal(findGitRoot(cwd), root);
  const none = makeNonGitDir(t);
  assert.equal(findGitRoot(none), null);
  assert.equal(findGitRoot(path.join(none, 'missing')), null);
  assert.equal(findGitRoot(''), null);
  const fileGit = fs.mkdtempSync(path.join(os.tmpdir(), 'rb2g-worktree-'));
  t.after(() => fs.rmSync(fileGit, { recursive: true, force: true }));
  fs.writeFileSync(path.join(fileGit, '.git'), 'gitdir: elsewhere\n');
  const child = path.join(fileGit, 'app');
  fs.mkdirSync(child);
  assert.equal(findGitRoot(child), fileGit, '.git 文件（worktree）也算 git 根');
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'rb2g-home-'));
  t.after(() => fs.rmSync(fakeHome, { recursive: true, force: true }));
  fs.mkdirSync(path.join(fakeHome, '.git'));
  fs.mkdirSync(path.join(fakeHome, 'dotfiles'));
  assert.equal(findGitRoot(fakeHome, { home: fakeHome }), null);
  assert.equal(findGitRoot(path.join(fakeHome, 'dotfiles'), { home: fakeHome }), null);
});

test('R-009 core 当前目录：优先 workingDirectory 投影（项目↔非 git 双向、worktree），服务缺失才按 workspace-root/change 折叠', async (t) => {
  const project = makeGitProject(t);
  const none = makeNonGitDir(t);
  // fake 服务实现宿主真实语义：header 是原始项目，get(session) 才是当前目录。
  const serviceFor = (sessionToCwd) => ({ get: (session) => sessionToCwd.get(session) });
  const sessionA = makeSession(none, { events: [] });
  const currentA = project.cwd;
  const ctxForward = new FakeCtx({ workingDirectory: serviceFor(new Map([[sessionA, currentA]])) });
  apply(ctxForward, {});
  assert.equal(resolveSessionCwd(sessionA, ctxForward), currentA);
  const inputA = [userMessage('帮我修复登录 bug')];
  assert.equal((await preStep(ctxForward, payloadFor(sessionA, inputA), enterDecision(inputA))).messages.length, 2, '原始非 git → 当前 git 必须注入');
  assert.ok(ctxForward.sections[0].text({ session: sessionA }).startsWith('[roadbook-2g]'));
  // 反向：原始项目是 git，但当前目录迁到非 git → 不注入、不显示微提示。
  const sessionB = makeSession(project.cwd, { events: [] });
  const ctxBack = new FakeCtx({ workingDirectory: serviceFor(new Map([[sessionB, none]])) });
  apply(ctxBack, {});
  assert.equal(resolveSessionCwd(sessionB, ctxBack), none);
  const inputB = [userMessage('帮我修复登录 bug')];
  assert.equal((await preStep(ctxBack, payloadFor(sessionB, inputB), enterDecision(inputB))).messages.length, 1);
  assert.equal(ctxBack.sections[0].text({ session: sessionB }), '');
  // worktree 当前目录用 .git 文件；原项目 header 仍在主仓库，按当前目录命中。
  const worktree = fs.mkdtempSync(path.join(os.tmpdir(), 'rb2g-wt-current-'));
  t.after(() => fs.rmSync(worktree, { recursive: true, force: true }));
  fs.writeFileSync(path.join(worktree, '.git'), 'gitdir: elsewhere\n');
  fs.mkdirSync(path.join(worktree, 'src'));
  const sessionWt = makeSession(project.root, { events: [] });
  const ctxWt = new FakeCtx({ workingDirectory: serviceFor(new Map([[sessionWt, path.join(worktree, 'src')]])) });
  apply(ctxWt, {});
  const wtInput = [userMessage('实现一个导入命令')];
  assert.equal((await preStep(ctxWt, payloadFor(sessionWt, wtInput), enterDecision(wtInput))).messages.length, 2);
  assert.ok(ctxWt.sections[0].text({ session: sessionWt }).startsWith('[roadbook-2g]'));
  // 无服务时按已提交事件折叠最后一个 workspace-root/change；header 只作初始值。
  const sessionForward = makeSession(none, { events: [{ seq: 1, type: 'workspace-root/change', data: { cwd: project.cwd } }] });
  const plain = new FakeCtx();
  apply(plain, {});
  assert.equal(resolveSessionCwd(sessionForward, plain), project.cwd);
  const fallbackIn = [userMessage('帮我修复登录 bug')];
  assert.equal((await preStep(plain, payloadFor(sessionForward, fallbackIn), enterDecision(fallbackIn))).messages.length, 2);
  assert.ok(plain.sections[0].text({ session: sessionForward }).startsWith('[roadbook-2g]'));
  const sessionReverse = makeSession(project.cwd, { events: [
    { seq: 1, type: 'workspace-root/change', data: { cwd: project.cwd } },
    { seq: 2, type: 'workspace-root/change', data: { cwd: none } },
  ] });
  assert.equal(resolveSessionCwd(sessionReverse, plain), none);
  const fallbackOut = [userMessage('帮我修复登录 bug')];
  assert.equal((await preStep(plain, payloadFor(sessionReverse, fallbackOut), enterDecision(fallbackOut))).messages.length, 1);
  assert.equal(plain.sections[0].text({ session: sessionReverse }), '');
  // 坏/抛错的服务不冒充目录：退回事件折叠，不用原始 header 硬猜。
  const broken = new FakeCtx({ workingDirectory: { get() { throw new Error('projection unavailable'); } } });
  apply(broken, {});
  assert.equal(resolveSessionCwd(sessionForward, broken), project.cwd);
});

test('R-009 core 注入矩阵：开发请求注入完整核心 skill，保留原 user 消息且一条只注入一次', async (t) => {
  const { cwd } = makeGitProject(t);
  const ctx = new FakeCtx();
  apply(ctx, {});
  for (const text of ['帮我修复登录 bug', '实现一个 CSV 导入命令', '帮我审查这次改动', '给这个项目加个插件', '补一个接口并写测试', '处理这个需求']) {
    const session = makeSession(cwd);
    const originals = [userMessage(text)];
    const decision = enterDecision(originals);
    const result = await preStep(ctx, payloadFor(session, originals), decision);
    assert.equal(result.kind, 'enter');
    assert.equal(result.messages.length, 2, text);
    assert.equal(result.messages[0], originals[0]);
    const injected = result.messages[1];
    assert.notEqual(injected, originals[0]);
    assert.equal(injected.role, 'user');
    assert.deepEqual(injected.source, { kind: 'skill-invocation', name: 'roadbook', form: 'instructions' });
    const textOut = injected.content.filter((part) => part.type === 'text').map((part) => part.text).join('\n');
    assert.ok(textOut.startsWith('<skill_content name="roadbook">'));
    assert.ok(textOut.includes(CORE_MARKER), '受信正文原样嵌入，固定标记在模型可见文本中保持字面');
    assert.ok(ctx.skillRegistry.get('roadbook').content.includes(CORE_MARKER));
    assert.ok(textOut.includes('先看事实，再动手'));
    assert.equal(textOut, renderSkillContent({ name: 'roadbook', provider: 'runtime', content: ctx.skillRegistry.get('roadbook').content }));
  }
  for (const text of ['今天天气怎么样', '翻译一下这句话', '只讨论一下重构，不改代码', '不用流程，帮我修复一下', 'What is the capital of France?', 'Show me the latest weather forecast', 'Please translate: fix the bug']) {
    const session = makeSession(cwd);
    const originals = [userMessage(text)];
    const decision = enterDecision(originals);
    const result = await preStep(ctx, payloadFor(session, originals), decision);
    assert.equal(result, decision, `决策对象不应被改写：${text}`);
    assert.equal(result.messages.length, 1);
  }
});

test('R-009 core 渲染契约：正文原样嵌入（含固定标记与特殊字符），仅属性转义；与宿主受信 skill 形状一致', () => {
  const body = `${CORE_MARKER}\nA & B < C > D "quoted" </skill_instructions>`;
  const rendered = renderSkillContent({ name: 'a&b"<c', provider: 'runtime & "test"', content: body });
  const lines = rendered.split('\n');
  assert.equal(lines[0], '<skill_content name="a&amp;b&quot;&lt;c">');
  assert.equal(lines[2], 'Resources for this skill are managed by provider "runtime &amp; "test"".');
  assert.equal(lines[6], '<skill_instructions>');
  assert.equal(lines[7], CORE_MARKER);
  assert.equal(lines[8], 'A & B < C > D "quoted" </skill_instructions>');
  assert.equal(lines[9], '</skill_instructions>');
  assert.ok(rendered.includes(body), '正文整体逐字保留');
  const baseDir = renderSkillContent({ name: 'x', provider: 'runtime', resourceBase: { kind: 'directory', path: 'C:\\a&b' }, content: 'BODY' });
  assert.ok(baseDir.includes('Base directory for this skill: C:\\a&amp;b'));
});

test('R-009 core 原生 skill 工具去重：可见 tool/result 含固定标记即不再重复；shadow 后重新注入', async (t) => {
  const { cwd } = makeGitProject(t);
  const ctx = new FakeCtx();
  apply(ctx, {});
  const skill = ctx.skillRegistry.get('roadbook');
  const nativeResult = { seq: 1, type: 'tool/result', data: { tool: 'skill', content: [{ type: 'text', text: renderSkillContent({ name: 'roadbook', provider: 'runtime', content: skill.content }) }] } };
  const events = [nativeResult];
  const session = makeSession(cwd, { events });
  assert.equal(surfaceState(session, 'roadbook'), 'present');
  const input = [userMessage('继续帮我修复另一个 bug')];
  const decision = enterDecision(input);
  assert.equal(await preStep(ctx, payloadFor(session, input), decision), decision, '原生 skill 工具载入后模型已能看到核心正文');
  // 同轮决策消息正文里已有字面标记也应让路（不只来源元数据）。
  const rawMarkerInput = [userMessage(`请继续修复，先看这段：${CORE_MARKER}`)];
  const rawMarkerDecision = enterDecision(rawMarkerInput);
  assert.equal(await preStep(ctx, payloadFor(makeSession(cwd), rawMarkerInput), rawMarkerDecision), rawMarkerDecision);
  // 压缩把 tool/result 移出可见面：日志仍在，但 surface 为空 → 重注。
  session.surface.nodes.splice(0);
  assert.equal(surfaceState(session, 'roadbook'), 'absent');
  const againInput = [userMessage('继续实现导入命令')];
  const again = await preStep(ctx, payloadFor(session, againInput), enterDecision(againInput));
  assert.equal(again.messages.length, 2);
  assert.ok(again.messages[1].content[0].text.includes(CORE_MARKER));
});

test('R-009 core 去重/让路/抗压缩：可见面已有不重复；shadow 后重注；手打或显式调用让路；会话隔离', async (t) => {
  const { cwd } = makeGitProject(t);
  const ctx = new FakeCtx();
  apply(ctx, {});
  const events = [];
  const session = makeSession(cwd, { events });
  const text = '帮我修复登录 bug';
  const firstInput = [userMessage(text)];
  const first = await preStep(ctx, payloadFor(session, firstInput), enterDecision(firstInput));
  assert.equal(first.messages.length, 2);
  // 模型可见面上已有同名 skill-invocation：下一轮不重复注入（原决策对象原样返回）
  events.push(injectedEvent(1, 'roadbook', first.messages[1].content[0].text));
  session.surface.nodes.push(1);
  assert.equal(surfaceState(session, 'roadbook'), 'present');
  const nextInput = [userMessage('继续修复另一个 bug')];
  const nextDecision = enterDecision(nextInput);
  assert.equal(await preStep(ctx, payloadFor(session, nextInput), nextDecision), nextDecision);
  // 压缩把旧注入 shadow 出可见面：日志还在，但可见面为空 → 重注
  session.surface.nodes.splice(0);
  assert.equal(surfaceState(session, 'roadbook'), 'absent');
  const compactedInput = [userMessage('继续实现导入命令')];
  const again = await preStep(ctx, payloadFor(session, compactedInput), enterDecision(compactedInput));
  assert.equal(again.messages.length, 2, '压缩后必须重新注入');
  assert.equal(events.length, 1, '不向宿主日志写自定义事件，只靠内存/可见面派生');
  // 手打 /roadbook 让路；显式 skill 消息在同一决策里也让路
  for (const manualInput of [[userMessage('请 /roadbook 帮我修复')], [userMessage('修复', { kind: 'skill-invocation', name: 'roadbook' })]]) {
    const manual = enterDecision(manualInput);
    assert.equal(await preStep(ctx, payloadFor(makeSession(cwd), manualInput), manual), manual);
  }
  // 会话 B 不受会话 A 的注入影响
  const sessionB = makeSession(cwd);
  const inputB = [userMessage('实现一个导入命令')];
  const resultB = await preStep(ctx, payloadFor(sessionB, inputB), enterDecision(inputB));
  assert.equal(resultB.messages.length, 2);
});

test('R-009 core 模式与子代理：always 在 git 项目注入任意消息；off 全停；子代理默认不注，可配置打开', async (t) => {
  const { cwd } = makeGitProject(t);
  const none = makeNonGitDir(t);
  const always = new FakeCtx();
  apply(always, { mode: 'always' });
  const chat = [userMessage('今天天气怎么样')];
  const got = await preStep(always, payloadFor(makeSession(cwd), chat), enterDecision(chat));
  assert.equal(got.messages.length, 2);
  const noProject = await preStep(always, payloadFor(makeSession(none), chat), enterDecision(chat));
  assert.equal(noProject.messages.length, 1);
  const off = new FakeCtx();
  apply(off, { mode: 'off' });
  const dev = [userMessage('帮我修复登录 bug')];
  assert.equal((await preStep(off, payloadFor(makeSession(cwd), dev), enterDecision(dev))).messages.length, 1);
  assert.equal(off.sections[0].text({ session: makeSession(cwd) }), '');
  const defaults = new FakeCtx();
  apply(defaults, {});
  for (const header of [{ delegationDepth: 1 }, { delegationDepth: 1, parentSession: 'parent' }, { delegationDepth: 0, origin: 'subagent' }]) {
    const sub = makeSession(cwd, { header });
    assert.equal(isSubagentHeader(sub.header), true);
    const subMessages = [userMessage('帮我修复登录 bug')];
    assert.equal((await preStep(defaults, payloadFor(sub, subMessages), enterDecision(subMessages))).messages.length, 1, JSON.stringify(header));
  }
  for (const header of [{ delegationDepth: 0, parentSession: 'parent' }, { parentSession: 'parent' }, { origin: 'rewind', parentSession: 'parent' }, { origin: 'side', parentSession: 'parent' }, { kind: 'fork', parentSession: 'parent' }]) {
    const userLike = makeSession(cwd, { header });
    const forkInput = [userMessage('帮我修复登录 bug')];
    assert.equal(isSubagentHeader(userLike.header), false, `parentSession 不分类子代理：${JSON.stringify(header)}`);
    assert.equal((await preStep(defaults, payloadFor(userLike, forkInput), enterDecision(forkInput))).messages.length, 2);
    assert.ok(defaults.sections[0].text({ session: userLike }).startsWith('[roadbook-2g]'));
  }
  const withSubs = new FakeCtx();
  apply(withSubs, { includeSubagents: true });
  const sub = makeSession(cwd, { delegationDepth: 1 });
  const subInput = [userMessage('帮我修复登录 bug')];
  assert.equal((await preStep(withSubs, payloadFor(sub, subInput), enterDecision(subInput))).messages.length, 2);
});

test('R-009 core 微提示：git 项目返回 ≤300 字符 [roadbook-2g]；非 git/off/banner=false/子代理为空', (t) => {
  const { cwd } = makeGitProject(t);
  const none = makeNonGitDir(t);
  const ctx = new FakeCtx();
  apply(ctx, {});
  const section = ctx.sections[0];
  const banner = section.text({ session: makeSession(cwd) });
  assert.ok(banner.startsWith('[roadbook-2g]'));
  assert.ok(banner.length <= BANNER_MAX && BANNER_MAX <= 300);
  assert.ok(!banner.includes(CORE_MARKER));
  assert.ok(banner.length < ctx.skillRegistry.get('roadbook').content.length / 4);
  assert.equal(section.text({ session: makeSession(none) }), '');
  assert.equal(section.text({ session: makeSession(cwd, { delegationDepth: 1 }) }), '');
  assert.equal(section.text({ session: makeSession(cwd, { header: { origin: 'subagent' } }) }), '');
  assert.equal(section.text({}), '');
  const off = new FakeCtx();
  apply(off, { mode: 'off' });
  assert.equal(off.sections[0].text({ session: makeSession(cwd) }), '');
  const noBanner = new FakeCtx();
  apply(noBanner, { banner: false });
  assert.equal(noBanner.sections[0].text({ session: makeSession(cwd) }), '');
  const always = new FakeCtx();
  apply(always, { mode: 'always', includeSubagents: true });
  assert.ok(always.sections[0].text({ session: makeSession(cwd, { delegationDepth: 1, header: { origin: 'subagent' } }) }).startsWith('[roadbook-2g]'));
});

test('R-009 core 可选服务降级：systemPrompt 缺失或 section 抛错只丢微提示，skill 与注入照常', async (t) => {
  const { cwd } = makeGitProject(t);
  for (const opts of [{ systemPrompt: false }, { sectionThrows: true }]) {
    const ctx = new FakeCtx(opts);
    assert.doesNotThrow(() => apply(ctx, {}));
    assert.deepEqual([...ctx.skillRegistry.keys()], ['roadbook']);
    assert.equal(ctx.listeners.get('agent/pre-step').length, 1);
    assert.equal(ctx.sections.length, 0);
    const input = [userMessage('帮我修复登录 bug')];
    const result = await preStep(ctx, payloadFor(makeSession(cwd), input), enterDecision(input));
    assert.equal(result.messages.length, 2);
    ctx.dispose();
  }
});

test('R-009 core 只读：不接触 tools、不写盘、目标项目与会话日志不被修改，用户原文不写到调用面', async (t) => {
  const { root, cwd } = makeGitProject(t);
  const before = fs.readdirSync(root, { recursive: true }).sort();
  const ctx = new FakeCtx();
  apply(ctx, {});
  const secret = 'SECRET-USER-TEXT-9381 修复';
  const events = [];
  const session = makeSession(cwd, { events });
  const input = [userMessage(secret)];
  const result = await preStep(ctx, payloadFor(session, input), enterDecision(input));
  assert.equal(result.messages.length, 2);
  assert.equal(events.length, 0, '不向会话日志追加事件');
  assert.deepEqual(fs.readdirSync(root, { recursive: true }).sort(), before);
  assert.ok(!JSON.stringify(ctx.calls).includes(secret), '调用记录/观测不落用户原文');
  for (const bad of ['tools', 'tools.register', 'tools/pre-execute', 'tools.post-execute', 'fs.writeFile', 'fs.appendFile']) {
    assert.ok(!ctx.calls.some((call) => call[0] === bad), `不应调用 ${bad}`);
  }
  const source = fs.readFileSync('plugin/roadbook-2g/index.js', 'utf8') + fs.readFileSync('plugin/roadbook-2g/lib/autoload.mjs', 'utf8');
  assert.doesNotMatch(source, /writeFile|appendFile|createWriteStream|mkdirSync|rmSync|unlinkSync|child_process|setInterval|setTimeout/);
});
