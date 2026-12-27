// tools/test/plugin-trace.test.mjs · 统一包圈迹行的 Host 契约（离线假项目，不跑真实 45s trace）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scriptPath } from './helpers.mjs';
import {
  apply,
  locateRepo,
  name,
  TRACE_COMMAND,
  TRACE_ROUTE,
} from '../../plugin/roadbook-2g/trace/index.js';

function repo(t, scriptText = null) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-trace-plugin-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'AGENTS.md'), '# rules\n');
  fs.writeFileSync(path.join(root, 'STATE.md'), '# state\n');
  fs.mkdirSync(path.join(root, 'tools'));
  if (scriptText !== null) fs.writeFileSync(path.join(root, 'tools', 'trace.mjs'), scriptText);
  return root;
}

function mount(t, config) {
  let route = null;
  const cleanups = [];
  const scoped = {
    webServer: {
      register(definition) {
        assert.equal(definition.kind, 'exact');
        route = definition;
        return () => { route = null; };
      },
    },
    effect(fn) {
      const cleanup = fn();
      if (typeof cleanup === 'function') cleanups.push(cleanup);
      return cleanup;
    },
  };
  const ctx = {
    inject(deps, callback) {
      assert.deepEqual(deps, ['webServer']);
      callback(scoped);
    },
  };
  apply(ctx, config);
  return {
    call: (request) => route.resource(request),
    route: () => route,
    dispose: () => cleanups.splice(0).reverse().forEach((fn) => fn()),
  };
}

const PAYLOAD = {
  round: { id: 'R-TEST', title: '圈迹契约', status: 'building' },
  segments: [
    { key: 'idea', state: 'artifact', artifact: 'IDEAS.md' },
    { key: 'requirement', state: 'declared' },
    { key: 'build', state: 'missing' },
  ],
  gate: {
    exitCode: 0,
    ok: true,
    tests: { passed: 2, failed: 0, total: 2 },
    receipts: { ok: 5, warn: 0, red: 0, total: 5 },
  },
  history: [
    { id: 'R-OLD', title: '上一圈', status: 'released', version: 'v0.1.0' },
    { id: 'R-OLDER' },
  ],
};
const print = (value) => `process.stdout.write(${JSON.stringify(JSON.stringify(value))} + '\\n');\n`;

test('圈迹行：标识与路由固定，默认根指向本仓库，只接受可信 RoadBook 绝对路径', (t) => {
  assert.equal(name, 'roadbook-2g-trace');
  assert.equal(TRACE_ROUTE, '/roadbook-trace/trace');
  assert.equal(TRACE_COMMAND, 'node tools/trace.mjs --json');
  assert.equal(path.resolve(locateRepo({})), path.resolve(scriptPath('..')));
  const root = repo(t);
  assert.equal(locateRepo({ repoRoot: root }), root);
  assert.equal(locateRepo({ repoRoot: 'relative/path' }), null);
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-trace-empty-'));
  t.after(() => fs.rmSync(empty, { recursive: true, force: true }));
  assert.equal(locateRepo({ repoRoot: empty }), null);
  assert.equal(locateRepo({ repoRoot: path.join(root, 'missing') }), null);
});

test('圈迹路由：执行受信 trace 命令并把七段、门禁、历史归一化为只读负载，可卸载', async (t) => {
  const root = repo(t, print(PAYLOAD));
  const mounted = mount(t, { repoRoot: root });
  try {
    assert.equal(mounted.route().path, TRACE_ROUTE);
    const response = await mounted.call({ method: 'GET' });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const data = await response.json();
    assert.equal(data.ok, true);
    assert.equal(data.available, true);
    assert.equal(data.round.id, 'R-TEST');
    assert.equal(data.command, 'node tools/trace.mjs --json');
    assert.deepEqual(data.segments.map((segment) => segment.key), ['idea', 'requirement', 'build', 'review', 'release', 'version', 'next']);
    assert.deepEqual(data.segments.slice(0, 5).map((segment) => segment.state), ['artifact', 'declared', 'missing', 'unknown', 'unknown']);
    assert.equal(data.segments[0].artifact, 'IDEAS.md');
    assert.equal(data.gate.exitCode, 0);
    assert.equal(data.gate.ok, true);
    assert.deepEqual(data.gate.tests, { passed: 2, failed: 0, total: 2 });
    assert.deepEqual(data.gate.receipts, { ok: 5, warn: 0, red: 0, total: 5 });
    assert.equal(data.history.length, 2);
    assert.equal(data.history[0].id, 'R-OLD');
    assert.equal(data.history[0].version, 'v0.1.0');
    const head = await mounted.call({ method: 'HEAD' });
    assert.equal(head.status, 200);
    const rejected = await mounted.call({ method: 'POST' });
    assert.equal(rejected.status, 405);
    assert.equal(rejected.headers.get('allow'), 'GET, HEAD');
  } finally {
    mounted.dispose();
  }
  assert.equal(mounted.route(), null, '卸载须注销只读路由');
});

test('圈迹缺失、失败、不可读或目录不符时给出明确空态，不伪造成功', async (t) => {
  const cases = [
    [{ repoRoot: repo(t) }, 'TOOL_MISSING'],
    [{ repoRoot: repo(t, print({ ok: false, code: 'NO_DATA', message: 'no trace' })) }, 'NO_DATA'],
    [{ repoRoot: repo(t, "process.stdout.write('not json')\n") }, 'TOOL_UNREADABLE'],
    [{ repoRoot: path.join(repo(t), 'missing') }, 'REPO_NOT_FOUND'],
  ];
  for (const [config, expectedCode] of cases) {
    const mounted = mount(t, config);
    try {
      const data = await (await mounted.call({ method: 'GET' })).json();
      assert.equal(data.ok, false, expectedCode);
      assert.equal(data.available, false, expectedCode);
      assert.equal(data.code, expectedCode);
      assert.equal(data.round, null);
      assert.deepEqual(data.segments, []);
      assert.deepEqual(data.history, []);
    } finally {
      mounted.dispose();
    }
  }
});

test('圈迹客户端：加载工厂标识、注册左栏与主区槽位和语言字典，卸载时清理', async () => {
  let entry;
  const previousWindow = globalThis.window;
  globalThis.window = { __ModuleLoader__: { load(value) { entry = value; } } };
  try {
    await import(`../../plugin/roadbook-2g/trace/client.js?t=${Date.now()}`);
  } finally {
    globalThis.window = previousWindow;
  }
  assert.equal(entry.id, 'roadbook-2g-trace');
  const fakeReact = { createElement: (type, props, ...children) => ({ type, props, children }) };
  const client = entry.factory((name) => {
    assert.equal(name, 'react');
    return fakeReact;
  });
  assert.deepEqual(client.inject, ['slots', 'locale']);
  const slots = [], dictionaries = [], cleanups = [], disposed = [];
  const ctx = {
    get() { return undefined; },
    effect(fn) { const cleanup = fn(); if (typeof cleanup === 'function') cleanups.push(cleanup); return cleanup; },
    slots: {
      inject(name, fn) {
        assert.ok(['main', 'sidebar.panellist'].includes(name));
        const cleanup = fn();
        if (typeof cleanup === 'function') cleanups.push(cleanup);
      },
      register(options) {
        slots.push(options);
        return () => { disposed.push(`slot:${options.name}`); };
      },
    },
    locale: {
      bind(ns) { assert.equal(ns, 'roadbook-trace'); return (key) => key; },
      register(ns, language) {
        dictionaries.push([ns, language]);
        return () => { disposed.push(`locale:${ns}:${language}`); };
      },
      getSnapshot() { return { active: 'zh' }; },
    },
  };
  client.apply(ctx);
  assert.deepEqual(slots.map((slot) => [slot.name, slot.id ?? slot.key]), [
    ['main', 'view-fd73c2d8-roadbook-trace'],
    ['sidebar.panellist', 'view-fd73c2d8-roadbook-trace'],
  ]);
  assert.equal(slots[1].label(), 'sidebarLabel');
  assert.deepEqual(dictionaries.map(([, language]) => language), ['en', 'zh', 'zh-CN']);
  cleanups.reverse().forEach((fn) => fn());
  assert.deepEqual(disposed.sort(), [
    'locale:roadbook-trace:en',
    'locale:roadbook-trace:zh',
    'locale:roadbook-trace:zh-CN',
    'slot:main',
    'slot:sidebar.panellist',
  ]);
});
