// tools/test/plugin-helpers.mjs · R-009 插件契约测试的最小假 DSH ctx/session 夹具
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** 建一个临时 git 项目，返回项目根与嵌套开发目录；测试结束自动清理。 */
export function makeGitProject(t, { nested = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb2g-plugin-'));
  fs.mkdirSync(path.join(root, '.git'));
  const cwd = nested ? path.join(root, 'src', 'deep') : root;
  fs.mkdirSync(cwd, { recursive: true });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, cwd };
}

/** 建一个非 git 临时目录。 */
export function makeNonGitDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb2g-nogit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** 只实现本插件会碰到的 Host 面：skills / systemPrompt / effect / inject / get / on。 */
export class FakeCtx {
  constructor({ systemPrompt = true, sectionThrows = false, skillRegistry = new Map(), useInject = true, workingDirectory = undefined } = {}) {
    this.calls = [];
    this.listeners = new Map();
    this.sections = [];
    this.disposers = [];
    this.skillRegistry = skillRegistry;
    this.useInject = useInject;
    this.workingDirectory = workingDirectory;
    this.systemPrompt = systemPrompt
      ? {
          section: (section) => {
            this.calls.push(['systemPrompt.section', section.name]);
            if (sectionThrows) throw new Error('systemPrompt exploded');
            this.sections.push(section);
            return () => {
              const index = this.sections.indexOf(section);
              if (index >= 0) this.sections.splice(index, 1);
            };
          },
        }
      : undefined;
    this.skills = {
      register: (skill) => {
        this.calls.push(['skills.register', skill.name]);
        if (this.skillRegistry.has(skill.name)) {
          this.calls.push(['skills.duplicate', skill.name]);
          return () => {};
        }
        this.skillRegistry.set(skill.name, skill);
        return () => {
          if (this.skillRegistry.get(skill.name) === skill) this.skillRegistry.delete(skill.name);
        };
      },
      get: async (name, options) => {
        this.calls.push(['skills.get', name, options?.cwd ?? null]);
        return this.skillRegistry.get(name);
      },
    };
  }

  effect(fn, label = '') {
    this.calls.push(['effect', label]);
    const dispose = fn();
    if (typeof dispose === 'function') this.disposers.push(dispose);
    return dispose;
  }

  inject(deps, callback) {
    this.calls.push(['inject', ...deps]);
    if (this.systemPrompt) callback(this);
  }

  get(name) {
    if (name === 'systemPrompt') return this.systemPrompt;
    if (name === 'workingDirectory') return this.workingDirectory;
    return undefined;
  }

  on(event, handler) {
    this.calls.push(['on', event]);
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    const list = this.listeners.get(event);
    list.push(handler);
    const dispose = () => {
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    };
    this.disposers.push(dispose);
    return dispose;
  }

  dispose() {
    for (const dispose of this.disposers.splice(0).reverse()) {
      try {
        dispose();
      } catch {
        // fake 清理不掩盖测试断言
      }
    }
    this.listeners.clear();
    this.sections.length = 0;
  }
}

/** 独立 ctx 共享同一 skill 注册表。 */
export function makeSharedRegistry() {
  return new Map();
}

export function userMessage(text, source = { kind: 'user' }) {
  return { id: `u-${Math.random().toString(16).slice(2)}`, role: 'user', source, content: [{ type: 'text', text }] };
}

export function injectedEvent(seq, name = 'roadbook', text = '[[]]') {
  return { seq, type: 'user/message', data: { source: { kind: 'skill-invocation', name }, content: [{ type: 'text', text }] } };
}

/** 造一个尽量贴近已查宿主契约的 session；surface 可单独改来模拟压缩 shadow。 */
export function makeSession(cwd, { delegationDepth = 0, header = {}, events = [], withSurface = true } = {}) {
  const session = {
    header: { cwd, delegationDepth, ...header },
    events,
    snapshotEvents() {
      return events;
    },
  };
  if (withSurface) {
    session.surface = { nodes: events.map((event) => event.seq) };
    session.eventAt = (seq) => events.find((event) => event.seq === seq);
  }
  return session;
}

/** 模拟宿主 waterfall：插件先 await next() 再处理决策。 */
export async function preStep(ctx, payload, decision) {
  const handlers = ctx.listeners.get('agent/pre-step') ?? [];
  let next = async () => decision;
  for (let index = handlers.length - 1; index >= 0; index -= 1) {
    const handler = handlers[index];
    const downstream = next;
    next = () => handler(payload, downstream);
  }
  return next();
}

export function enterDecision(messages) {
  return { kind: 'enter', messages };
}

export function payloadFor(session, messages) {
  return { agent: { id: 'test-agent', session }, messages, turn: 1, step: 1, signal: new AbortController().signal };
}

/** FakeCtx 调用记录里不能出现写盘、工具注册/拦截或任意访问键。 */
export function calledKinds(ctx) {
  return [...new Set(ctx.calls.map((call) => call[0]))];
}
