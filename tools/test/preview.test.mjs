import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scriptPath } from './helpers.mjs';

const load = async () => (await import('../../plugin/roadbook-2g-preview/client.js')).default;

test('图文顺序、标题、行号和刷新，嵌套示例不作图', async () => {
  const { parse } = await load();
  const rows = ['# 说明','正文','````md','```mermaid','```','````','## 过程',
    '~~~mermaid','flowchart LR','A --> B','~~~','文字','```mermaid','bad','```'];
  const figures = text => parse(text).filter(b => b.kind === 'figure');
  assert.deepEqual(figures(rows.join('\r\n')).map(b => [b.title,b.index,b.line]), [['过程',1,8],['过程',2,13]]);
  assert.equal(figures('# 空').length, 0);
  assert.equal(figures(rows.slice(0,11).join('\n')).length, 1);
  assert.equal(figures(rows.slice(0,-1).join('\n'))[1].closed, false);
});

test('SVG 标签仅作文字，拒绝外部指令与错误语法', async () => {
  const { render } = await load();
  const svg = render('flowchart LR\nA["<img src=x onerror=1>"] -->|通过| B{结果}');
  assert.match(svg, /<svg /);
  assert.match(svg, /&lt;img/);
  assert.doesNotMatch(svg, /<img|href=|<script|<foreignObject/);
  for (const code of ['flowchart LR\nclick A "https://example.org"','flowchart LR\nA -->','bad','%%{init: {}}%%','flowchart LR\nA[错误} --> B']) {
    assert.throws(() => render(code));
  }
});

test('实际设计文档里的流程、时序和状态图可生成 SVG', async () => {
  const { parse, render } = await load();
  const kinds = new Set();
  for (const file of ['archive','batch','plugin','timing','residual','tool-layer']) {
    const blocks = parse(fs.readFileSync(scriptPath('../design/'+file+'.md'),'utf8'));
    for (const b of blocks.filter(b => b.kind === 'figure')) {
      assert.match(render(b.source), /<svg /, file);
      kinds.add(b.source.split(/\s/)[0]);
    }
  }
  assert.deepEqual([...kinds].sort(), ['flowchart','sequenceDiagram','stateDiagram-v2']);
});

test('宿主只注册和卸载独立 Markdown 预览器', async () => {
  const { factory } = await load();
  const cleanup = [];
  let slot, definition;
  const ctx = {
    effect: fn => cleanup.push(fn()),
    documentPreviews: { register(d) { definition = d; return () => { definition = null; }; } },
    slots: { inject: (_,fn) => fn(), register(s) { slot = s; return () => { slot = null; }; } },
  };
  factory(name => { assert.equal(name, 'react'); return {}; }).apply(ctx);
  assert.equal(slot.name, 'sidebar.right.tab.document');
  assert.equal(slot.key, definition.id);
  assert.equal(definition.loading, 'text-pages');
  cleanup.reverse().forEach(fn => fn());
  assert.equal(slot, null);
  assert.equal(definition, null);
});

test('切换工作目录即失效，不接受越界路径和外链', async () => {
  const { relativeFile } = await load();
  assert.equal(relativeFile('D:/a', 'd:/a/docs/a.md'), 'docs/a.md');
  for (const path of ['D:/ab/a.md','D:/a/../b/a.md','https://example.org/t.md','D:/a/x.png']) {
    assert.equal(relativeFile('D:/a',path), null);
  }
  assert.equal(relativeFile('D:/b', 'D:/a/doc.md'), null);
});
