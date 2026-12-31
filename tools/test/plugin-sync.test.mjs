// tools/test/plugin-sync.test.mjs · 统一包同步行的 Host 路由、输入校验、显式确认与客户端槽位契约（离线假项目）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scriptPath } from './helpers.mjs';
import {
  apply,
  buildArgs,
  locateRepo,
  name,
  SYNC_COMMAND,
  SYNC_ROUTES,
} from '../../plugin/roadbook-2g/sync/index.js';

function repo(t, scriptText = null) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-sync-plugin-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'AGENTS.md'), '# rules\n');
  fs.writeFileSync(path.join(root, 'STATE.md'), '# state\n');
  fs.mkdirSync(path.join(root, 'tools'));
  if (scriptText !== null) fs.writeFileSync(path.join(root, 'tools', 'sync.mjs'), scriptText);
  return root;
}

function mount(t, config) {
  const routes = new Map();
  const cleanups = [];
  const scoped = {
    webServer: {
      register(definition) {
        assert.equal(definition.kind, 'exact');
        routes.set(definition.path, definition);
        return () => { routes.delete(definition.path); };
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
    call: (action, request) => routes.get(SYNC_ROUTES[action]).resource(request),
    routes: () => routes,
    dispose: () => cleanups.splice(0).reverse().forEach((fn) => fn()),
  };
}

function post(body) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    method: 'POST',
    headers: { get: (key) => (String(key).toLowerCase() === 'content-length' ? String(Buffer.byteLength(text)) : null) },
    text: async () => text,
  };
}

const ECHO = "process.stdout.write(JSON.stringify({ok:true,argv:process.argv.slice(2)}) + '\\n');\n";
const PRINT = (value) => "process.stdout.write(" + JSON.stringify(JSON.stringify(value)) + " + '\\n');\n";
const UUID = '01234567-89ab-4cde-8f01-23456789abcd';
const INPUT = {
  direction: 'dsh-to-codex',
  sourceProfile: 'D:\\profiles\\source',
  targetProfile: 'D:\\profiles\\target',
  session: '01234567-89ab-4cde-8f01-23456789abcd',
};

test('同步行：标识、四条路由、默认仓库与受控参数构造', (t) => {
  assert.equal(name, 'roadbook-2g-sync');
  assert.equal(SYNC_COMMAND, 'node tools/sync.mjs');
  assert.deepEqual(SYNC_ROUTES, {
    doctor: '/roadbook-sync/doctor',
    plan: '/roadbook-sync/plan',
    apply: '/roadbook-sync/apply',
    rollback: '/roadbook-sync/rollback',
  });
  assert.equal(path.resolve(locateRepo({})), path.resolve(scriptPath('..')));
  const root = repo(t);
  assert.equal(locateRepo({ repoRoot: root }), root);
  assert.equal(locateRepo({ repoRoot: 'relative/path' }), null);
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-sync-empty-'));
  t.after(() => fs.rmSync(empty, { recursive: true, force: true }));
  assert.equal(locateRepo({ repoRoot: empty }), null);
  assert.equal(locateRepo({ repoRoot: path.join(root, 'missing') }), null);

  assert.deepEqual(buildArgs('doctor', undefined), { ok: true, args: ['doctor', '--json'] });
  const plan = buildArgs('plan', {
    ...INPUT,
    cwd: 'D:\\work',
    dsh: 'C:\\DSH\\DeepSeek Harness.exe',
    codex: 'C:\\Codex\\codex.exe',
    allowVersion: true,
  });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.args, [
    'plan', '--direction', 'dsh-to-codex', '--session', INPUT.session,
    '--source-profile', INPUT.sourceProfile, '--target-profile', INPUT.targetProfile,
    '--cwd', 'D:\\work', '--dsh', 'C:\\DSH\\DeepSeek Harness.exe', '--codex', 'C:\\Codex\\codex.exe',
    '--allow-version', '--json',
  ]);
  assert.equal(buildArgs('apply', INPUT).args[0], 'apply');
  assert.deepEqual(buildArgs('rollback', { targetProfile: 'D:\\profiles\\target', runId: UUID }), {
    ok: true,
    args: ['rollback', '--run', UUID, '--target-profile', 'D:\\profiles\\target', '--json'],
  });
  for (const [action, input] of [
    ['unknown', {}],
    ['plan', null],
    ['plan', { ...INPUT, direction: 'sideways' }],
    ['plan', { ...INPUT, sourceProfile: 'relative/source' }],
    ['plan', { ...INPUT, targetProfile: '' }],
    ['plan', { ...INPUT, session: '' }],
    ['plan', { ...INPUT, session: '-rf' }],
    ['plan', { ...INPUT, cwd: 'relative/work' }],
    ['plan', { ...INPUT, dsh: 'relative/dsh.exe' }],
    ['plan', { ...INPUT, allowVersion: 'yes' }],
    ['plan', { ...INPUT, confirm: 'yes' }],
    ['rollback', { targetProfile: 'D:\\profiles\\target', runId: UUID.toUpperCase() }],
    ['rollback', { targetProfile: 'relative', runId: UUID }],
    ['rollback', { targetProfile: 'D:\\profiles\\target', runId: 'not-a-uuid' }],
  ]) {
    const result = buildArgs(action, input);
    assert.equal(result.ok, false, action + ' ' + JSON.stringify(input));
    assert.ok(['BAD_REQUEST', 'BAD_ACTION'].includes(result.code));
  }
});

test('同步路由：doctor 只读 GET/HEAD，plan/apply/rollback 只收 POST 并传递受控参数；可卸载', async (t) => {
  const root = repo(t, ECHO);
  const mounted = mount(t, { repoRoot: root });
  try {
    assert.deepEqual([...mounted.routes().keys()].sort(), Object.values(SYNC_ROUTES).sort());
    const doctor = await mounted.call('doctor', { method: 'GET' });
    assert.equal(doctor.status, 200);
    assert.equal(doctor.headers.get('cache-control'), 'no-store');
    const doctorData = await doctor.json();
    assert.equal(doctorData.ok, true);
    assert.equal(doctorData.available, true);
    assert.equal(doctorData.action, 'doctor');
    assert.equal(doctorData.command, 'node tools/sync.mjs doctor --json');
    assert.deepEqual(doctorData.result.argv, ['doctor', '--json']);
    assert.equal((await mounted.call('doctor', { method: 'HEAD' })).status, 200);
    const doctorPost = await mounted.call('doctor', post({}));
    assert.equal(doctorPost.status, 405);
    assert.equal(doctorPost.headers.get('allow'), 'GET, HEAD');

    const plan = await mounted.call('plan', post(INPUT));
    assert.equal(plan.status, 200);
    const planData = await plan.json();
    assert.equal(planData.ok, true);
    assert.equal(planData.action, 'plan');
    assert.deepEqual(planData.result.argv, [
      'plan', '--direction', 'dsh-to-codex', '--session', INPUT.session,
      '--source-profile', INPUT.sourceProfile, '--target-profile', INPUT.targetProfile, '--json',
    ]);
    const planGet = await mounted.call('plan', { method: 'GET' });
    assert.equal(planGet.status, 405);
    assert.equal(planGet.headers.get('allow'), 'POST');

    const noConfirm = await mounted.call('apply', post(INPUT));
    assert.equal(noConfirm.status, 400);
    const noConfirmData = await noConfirm.json();
    assert.equal(noConfirmData.ok, false);
    assert.equal(noConfirmData.available, false);
    assert.equal(noConfirmData.code, 'CONFIRM_REQUIRED');
    assert.equal(noConfirmData.result, null);

    const applyResponse = await mounted.call('apply', post({ ...INPUT, confirm: true }));
    assert.equal(applyResponse.status, 200);
    const applyData = await applyResponse.json();
    assert.equal(applyData.ok, true);
    assert.equal(applyData.result.argv[0], 'apply');
    assert.equal(applyData.result.argv.at(-1), '--json');

    const rollbackNoConfirm = await mounted.call('rollback', post({ targetProfile: 'D:\\profiles\\target', runId: UUID }));
    assert.equal(rollbackNoConfirm.status, 400);
    assert.equal((await rollbackNoConfirm.json()).code, 'CONFIRM_REQUIRED');
    const rollbackResponse = await mounted.call('rollback', post({ targetProfile: 'D:\\profiles\\target', runId: UUID, confirm: true }));
    assert.equal(rollbackResponse.status, 200);
    const rollbackData = await rollbackResponse.json();
    assert.equal(rollbackData.ok, true);
    assert.deepEqual(rollbackData.result.argv, ['rollback', '--run', UUID, '--target-profile', 'D:\\profiles\\target', '--json']);
    const rollbackGet = await mounted.call('rollback', { method: 'GET' });
    assert.equal(rollbackGet.status, 405);
    assert.equal(rollbackGet.headers.get('allow'), 'POST');
  } finally {
    mounted.dispose();
  }
  assert.equal(mounted.routes().size, 0, '卸载须注销四条路由');
});

test('同步路由：坏请求被拒绝且不会执行 CLI；apply 未确认时不落盘', async (t) => {
  const marker = 'tools/ran.txt';
  const script = "import fs from 'node:fs';\nfs.writeFileSync('tools/ran.txt','1');\n" + ECHO;
  const root = repo(t, script);
  const mounted = mount(t, { repoRoot: root });
  try {
    const badJson = await mounted.call('plan', post('{not json'));
    assert.equal(badJson.status, 400);
    assert.equal((await badJson.json()).code, 'BAD_REQUEST');
    const arrayBody = await mounted.call('plan', post([]));
    assert.equal(arrayBody.status, 400);
    assert.equal((await arrayBody.json()).code, 'BAD_REQUEST');
    const emptyBody = await mounted.call('plan', post(''));
    assert.equal(emptyBody.status, 400);
    const badDirection = await mounted.call('plan', post({ ...INPUT, direction: 'nope' }));
    assert.equal(badDirection.status, 400);
    assert.equal((await badDirection.json()).code, 'BAD_REQUEST');
    const huge = 'x'.repeat(64 * 1024 + 1);
    const tooLarge = await mounted.call('plan', post({ ...INPUT, session: huge }));
    assert.equal(tooLarge.status, 400);
    assert.equal((await tooLarge.json()).code, 'BAD_REQUEST');
    assert.equal(fs.existsSync(path.join(root, marker)), false, '坏请求不得执行 CLI');

    const noConfirm = await mounted.call('apply', post(INPUT));
    assert.equal(noConfirm.status, 400);
    assert.equal((await noConfirm.json()).code, 'CONFIRM_REQUIRED');
    assert.equal(fs.existsSync(path.join(root, marker)), false, 'apply 未确认不得执行 CLI');
    const rollbackNoConfirm = await mounted.call('rollback', post({ targetProfile: 'D:\\profiles\\target', runId: UUID }));
    assert.equal(rollbackNoConfirm.status, 400);
    assert.equal(fs.existsSync(path.join(root, marker)), false, 'rollback 未确认不得执行 CLI');

    const ok = await mounted.call('plan', post(INPUT));
    assert.equal(ok.status, 200);
    assert.equal(fs.existsSync(path.join(root, marker)), true, '合法 plan 才执行 CLI');
  } finally {
    mounted.dispose();
  }
});

test('同步路由：缺失工具、CLI 失败、不可读与目录不符返回明确载荷', async (t) => {
  const cases = [
    [{ repoRoot: repo(t) }, 'doctor', null, 'TOOL_MISSING'],
    [{ repoRoot: repo(t, PRINT({ ok: false, code: 'UNSUPPORTED_VERSION', hint: 'isolate' }) + 'process.exitCode = 1;\n') }, 'doctor', null, 'UNSUPPORTED_VERSION'],
    [{ repoRoot: repo(t, "process.stdout.write('not json')\n") }, 'plan', post(INPUT), 'TOOL_UNREADABLE'],
    [{ repoRoot: path.join(repo(t), 'missing') }, 'doctor', null, 'REPO_NOT_FOUND'],
  ];
  for (const [config, action, request, expectedCode] of cases) {
    const mounted = mount(t, config);
    try {
      const response = await mounted.call(action, request || { method: 'GET' });
      assert.equal(response.status, 200, expectedCode);
      const data = await response.json();
      assert.equal(data.ok, false, expectedCode);
      assert.equal(data.code, expectedCode);
      if (expectedCode === 'UNSUPPORTED_VERSION') {
        assert.equal(data.available, true);
        assert.equal(data.exitCode, 1);
        assert.equal(data.result.code, expectedCode);
      } else {
        assert.equal(data.available, false);
        assert.equal(data.result, null);
      }
    } finally {
      mounted.dispose();
    }
  }
});

test('同步客户端：加载工厂标识、左栏与主区槽位、语言字典与卸载清理', async () => {
  let entry;
  const previousWindow = globalThis.window;
  globalThis.window = { __ModuleLoader__: { load(value) { entry = value; } } };
  try {
    await import('../../plugin/roadbook-2g/sync/client.js?t=' + Date.now());
  } finally {
    globalThis.window = previousWindow;
  }
  assert.equal(entry.id, 'roadbook-2g-sync');
  const fakeReact = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useEffect: () => {},
    useRef: (value) => ({ current: value }),
  };
  const client = entry.factory((moduleName) => {
    assert.equal(moduleName, 'react');
    return fakeReact;
  });
  assert.deepEqual(client.inject, ['slots', 'locale']);
  const slots = [];
  const dictionaries = [];
  const cleanups = [];
  const disposed = [];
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
        return () => { disposed.push('slot:' + options.name); };
      },
    },
    locale: {
      bind(ns) { assert.equal(ns, 'roadbook-sync'); return (key) => key; },
      register(ns, language) {
        dictionaries.push([ns, language]);
        return () => { disposed.push('locale:' + ns + ':' + language); };
      },
      getSnapshot() { return { active: 'zh' }; },
    },
  };
  client.apply(ctx);
  assert.deepEqual(slots.map((slot) => [slot.name, slot.id || slot.key]), [
    ['main', 'view-fd73c2d8-roadbook-sync'],
    ['sidebar.panellist', 'view-fd73c2d8-roadbook-sync'],
  ]);
  assert.equal(slots[1].label(), 'sidebarLabel');
  assert.deepEqual(dictionaries.map(([, language]) => language), ['en', 'zh', 'zh-CN']);
  cleanups.reverse().forEach((fn) => fn());
  assert.deepEqual(disposed.sort(), [
    'locale:roadbook-sync:en',
    'locale:roadbook-sync:zh',
    'locale:roadbook-sync:zh-CN',
    'slot:main',
    'slot:sidebar.panellist',
  ]);
});
