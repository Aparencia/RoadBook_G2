// tools/test/plugin-unified.test.mjs · R-014 收尾：一个本地 bundle、七行独立开关
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pkgDir = fileURLToPath(new URL('../../plugin/roadbook-2g/', import.meta.url));
const pluginDir = path.resolve(pkgDir, '..');
const read = (rel) => fs.readFileSync(path.join(pkgDir, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));

function parseRows(yaml) {
  return yaml.split(/^    - id: /m).slice(1).map((block) => {
    const [head, ...rest] = block.split(/\r?\n/);
    const body = rest.join('\n');
    return { id: head.trim(), name: /^      name: (.+)$/m.exec(body)?.[1], body };
  });
}

const ROWS = [
  ['roadbook-2g', 'roadbook-2g'],
  ['roadbook-2g-clarify', 'roadbook-2g/clarify'],
  ['roadbook-2g-diagram', 'roadbook-2g/diagram'],
  ['roadbook-2g-tools', 'roadbook-2g/tools'],
  ['roadbook-2g-preview', './preview/index.js'],
  ['roadbook-2g-review', 'roadbook-2g/review'],
  ['roadbook-2g-trace', './trace/index.js'],
];
const PARTS = ['', 'clarify', 'diagram', 'tools', 'preview', 'review', 'trace'];

test('统一包：唯一安装入口、七行顺序与默认值、统一版本与单一源码目录', () => {
  const pkg = readJson('package.json');
  assert.equal(pkg.name, 'roadbook-2g');
  assert.equal(pkg.version, '0.2.0');
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml');
  assert.equal(pkg.dsh?.client, undefined, '客户端清单在 preview/trace 的嵌套 package.json');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.scripts, undefined);
  for (const part of ['tools', 'preview', 'review', 'trace']) {
    assert.ok(pkg.files.includes(part), `files 缺 ${part}`);
  }
  for (const key of ['./tools', './tools/locale/*.json', './tools/icon', './review', './review/locale/*.json', './review/icon']) {
    assert.ok(key in pkg.exports, `exports 缺 ${key}`);
  }
  for (const value of Object.values(pkg.exports)) {
    const rel = value.replace(/^\.\//, '').replace('*', 'zh');
    assert.ok(fs.existsSync(path.join(pkgDir, rel)), `export 目标不存在：${value}`);
  }
  assert.deepEqual(
    fs.readdirSync(pluginDir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name),
    ['roadbook-2g'],
    '源码只保留统一包目录，旧独立分包不再并存',
  );

  const rows = parseRows(read('cordis.patch.yml'));
  assert.deepEqual(rows.map((row) => [row.id, row.name]), ROWS);
  assert.equal(new Set(rows.map((row) => row.id)).size, 7);
  for (const row of rows) {
    if (row.id === 'roadbook-2g-review') {
      assert.match(row.body, /^\s{6}disabled: true$/m, '审查行默认禁用');
      assert.match(row.body, /^\s{8}enabled: false$/m, '审查入口配置默认关闭');
      assert.match(row.body, /^\s{8}roadbookRoot: ""$/m, '审查根目录默认留空');
    } else {
      assert.doesNotMatch(row.body, /^\s+disabled: true$/m, `${row.id} 应默认启用`);
      assert.doesNotMatch(row.body, /enabled: false/, `${row.id} 不应关闭`);
    }
  }
  assert.match(rows[3].body, /^\s{8}allowWrites: false$/m, '工具行默认只读');
  assert.doesNotMatch(rows[3].body, /allowWrites: true/);

  for (const part of ['preview', 'trace']) {
    const sub = readJson(`${part}/package.json`);
    assert.equal(sub.name, `roadbook-2g-${part}`);
    assert.equal(sub.version, pkg.version, `${part} 版本须与根包一致`);
    assert.equal(sub.engines?.dsh, pkg.engines.dsh);
    assert.equal(sub.dsh?.bundle, undefined, `${part} 不是单独的 bundle`);
    assert.equal(sub.dsh?.client?.platform, 'web');
    assert.equal(sub.exports['./client'], './client.js');
    assert.ok(read(`${part}/client.js`).includes(sub.name), `${part} 客户端 id 与包名一致`);
    assert.ok(fs.existsSync(path.join(pkgDir, part, 'index.js')));
  }
  for (const part of ['tools', 'review']) {
    assert.ok(fs.existsSync(path.join(pkgDir, part, 'index.js')));
  }
});

test('统一包：七行内置 locale 与图标资源自洽（宿主对 preview/trace 行按模块名回退）', () => {
  // 只检查包内资源是否齐全安全。DSH 0.4.0-rc.1 的 readPluginMeta 对相对模块路径行返回
  // undefined；preview/trace 两行为了加载各自客户端必须保留路径模块，宿主插件页按模块名
  // 回退显示，不读取这里的嵌套 locale/icon。见 design/plugin.md 第 9 节。
  for (const locale of ['zh', 'en']) {
    const titles = new Set();
    for (const part of PARTS) {
      const dir = part ? `${part}/` : '';
      const meta = readJson(`${dir}locale/${locale}.json`).meta;
      assert.ok(meta?.title?.length > 0, `${dir || 'core'} 缺 ${locale} 标题`);
      assert.ok(meta?.description?.length > 20, `${dir || 'core'} 的 ${locale} 描述太薄`);
      titles.add(meta.title);
      if (meta.detail) {
        assert.ok(fs.existsSync(path.join(pkgDir, dir, meta.detail)), `${dir || 'core'} 的 detail 文件不存在：${meta.detail}`);
      }
    }
    assert.equal(titles.size, 7, `${locale} 七行标题须各自可辨`);
  }
  for (const part of PARTS) {
    const dir = part ? `${part}/` : '';
    const svg = read(`${dir}icon.svg`);
    assert.ok(Buffer.byteLength(svg, 'utf8') <= 256 * 1024, `${dir}icon.svg 超 256 KiB`);
    assert.match(svg, /<svg\b[^>]*viewBox="0 0 \d+ \d+"/, `${dir}icon.svg 应有 viewBox`);
    assert.doesNotMatch(svg, /<script|<style|<image|<foreignObject|<text\b|onload=|onclick=|href=/i, `${dir}icon.svg 必须自包含纯几何`);
  }
  const readme = read('README.md');
  for (const needle of ['一个安装入口', '七行', 'roadbook-2g-tools', 'roadbook-2g-preview', 'roadbook-2g-review', 'roadbook-2g-trace']) {
    assert.ok(readme.includes(needle), `统一包 README 缺 ${needle}`);
  }
  assert.ok(read('trace/README.md').includes('roadbook-2g-trace'));
  assert.ok(read('docs/DETAIL.md').trim().length > 100);
});

test('统一包：四个新入口可导入，且不声明仅宿主私有的 Config', async () => {
  const require = createRequire(import.meta.url);
  const previewHost = require(path.join(pkgDir, 'preview', 'index.js'));
  assert.equal(typeof previewHost.apply, 'function');
  for (const [file, expectedName] of [
    ['tools/index.js', 'roadbook-2g-tools'],
    ['review/index.js', 'roadbook-2g-review'],
    ['trace/index.js', 'roadbook-2g-trace'],
  ]) {
    const mod = await import(`${pathToFileURL(path.join(pkgDir, file)).href}?t=${Date.now()}`);
    assert.equal(mod.name, expectedName, file);
    assert.equal(typeof mod.apply, 'function', file);
    assert.equal(typeof mod.Config, 'undefined', `${file} 不依赖 DSH 私有 schema`);
  }
});
