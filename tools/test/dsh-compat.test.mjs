import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import preview from '../../plugin/roadbook-2g/preview/client.js';
import { apply } from '../../plugin/roadbook-2g/review/index.js';
import { scriptPath } from './helpers.mjs';

test('单一安装入口声明 DSH 兼容范围，客户端不另装 bundle', () => {
  const pkg = JSON.parse(fs.readFileSync(scriptPath('../plugin/roadbook-2g/package.json'), 'utf8'));
  assert.equal(pkg.engines.dsh, '^0.4.0-alpha.1');
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
  for (const name of ['preview', 'trace', 'sync']) {
    const sub = JSON.parse(fs.readFileSync(scriptPath('../plugin/roadbook-2g/'+name+'/package.json'), 'utf8'));
    assert.equal(sub.engines.dsh,pkg.engines.dsh);
    assert.equal(sub.dsh.bundle,undefined);
    assert.equal(sub.exports['./client'],'./client.js');
    const forwarder = JSON.parse(fs.readFileSync(scriptPath(`../plugin/roadbook-2g/node_modules/roadbook-2g-${name}/package.json`), 'utf8'));
    assert.equal(forwarder.name, `roadbook-2g-${name}`);
    assert.equal(forwarder.version, pkg.version);
    assert.equal(forwarder.engines.dsh, pkg.engines.dsh);
    assert.equal(forwarder.dsh.bundle, undefined);
    assert.deepEqual(forwarder.dsh.client, sub.dsh.client);
    assert.equal(forwarder.exports['./client'], `../../${name}/client.js`, 'DSH clientExportOf 读取字符串并相对转发包目录拼接');
    assert.equal(forwarder.exports['./locale/*.json'], './locale/*.json');
    assert.equal(forwarder.exports['./icon'], './icon.svg');
  }
});

test('alpha.2 切换到非本机执行环境，即使目录同名也要清空预览', () => {
  const root = {
    children: ['old'],
    replaceChildren() { this.children = []; },
    append(child) { this.children.push(child); },
    ownerDocument: { createElement: () => ({ style: {} }) },
  };
  let Body;
  const runtime = {
    useRef: () => ({ current: root }),
    useLayoutEffect: fn => fn(),
    createElement: () => null,
  };
  preview.factory(() => runtime).apply({
    effect: fn => fn(),
    documentPreviews: { register: () => () => {} },
    slots: { inject: (_, fn) => fn(), register: (_, component) => { Body = component; } },
  });
  Body({
    useSession: fn => fn({ cwd: 'D:/a' }),
    useProjection: key => key === 'workingDirectoryHost' ? { id: 'other', cwd: 'D:/a' } : 'D:/a',
    useResource: () => ({ value: { absolutePath: 'D:/a/README.md' } }),
    content: { kind: 'text', text: 'remote document', eof: true },
  });
  assert.equal(root.children.length, 1);
  assert.match(root.children[0].textContent, /仅支持本机/);
});

test('alpha.2 工作目录指向其他执行主机时不派发，即使工具参数没有 host', async () => {
  let tool;
  const ctx = {
    effect: fn => fn(), tools: { register: definition => { tool = definition; } },
    workingDirectory: { host: () => ({ id: 'other' }), get: () => assert.fail('remote cwd') },
  };
  apply(ctx, { enabled: true, roadbookRoot: process.cwd() });
  await assert.rejects(tool.execute({}, { agent: { session: {} }, signal: new AbortController().signal }), /NO_ADAPTER/);
});

test('Review 仅在启用且给出绝对 roadbookRoot 时注册工具，否则不注册', async () => {
  const { apply: applyReview } = await import('../../plugin/roadbook-2g/review/index.js');
  const registered = [];
  const ctx = { effect: fn => fn(), tools: { register: definition => { registered.push(definition); } } };
  for (const config of [undefined, {}, { enabled: false, roadbookRoot: process.cwd() }, { enabled: true }, { enabled: true, roadbookRoot: '' }, { enabled: true, roadbookRoot: 'relative/root' }]) {
    applyReview(ctx, config);
    assert.equal(registered.length, 0, JSON.stringify(config));
  }
  applyReview(ctx, { enabled: true, roadbookRoot: process.cwd() });
  assert.equal(registered.length, 1);
  assert.equal(registered[0].name, 'roadbook_review_handoff');
});
