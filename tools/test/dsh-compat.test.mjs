import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import preview from '../../plugin/roadbook-2g-preview/client.js';
import { apply } from '../../plugin/roadbook-2g-review/index.js';
import { scriptPath } from './helpers.mjs';

test('两个独立包只声明已核对接口的 alpha.1 和 alpha.2', () => {
  for (const name of ['preview','review']) {
    const pkg = JSON.parse(fs.readFileSync(scriptPath('../plugin/roadbook-2g-'+name+'/package.json'), 'utf8'));
    assert.deepEqual(pkg.engines.dsh.split(' || '), ['0.4.0-alpha.1','0.4.0-alpha.2']);
    assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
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
