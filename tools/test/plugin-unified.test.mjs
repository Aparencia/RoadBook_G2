// tools/test/plugin-unified.test.mjs · R-014 收尾 + R-016 + R-019：一个本地 bundle、八行独立开关与可读元数据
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
  ['roadbook-2g-preview', 'roadbook-2g-preview'],
  ['roadbook-2g-review', 'roadbook-2g/review'],
  ['roadbook-2g-trace', 'roadbook-2g-trace'],
  ['roadbook-2g-sync', 'roadbook-2g-sync'],
];
const PARTS = ['', 'clarify', 'diagram', 'tools', 'preview', 'review', 'trace', 'sync'];
const FORWARDERS = {
  'roadbook-2g-preview': 'preview',
  'roadbook-2g-trace': 'trace',
  'roadbook-2g-sync': 'sync',
};

function inventory(dir, prefix = '') {
  const entries = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    entries.push(rel);
    if (entry.isDirectory()) entries.push(...inventory(path.join(dir, entry.name), rel));
  }
  return entries.sort();
}

test('统一包：唯一安装入口、八行顺序与默认值、统一版本与单一源码目录', () => {
  const pkg = readJson('package.json');
  assert.equal(pkg.name, 'roadbook-2g');
  assert.equal(pkg.version, '0.4.0');
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml');
  assert.equal(pkg.dsh?.client, undefined, '客户端清单在 preview/trace 的嵌套 package.json');
  assert.deepEqual(pkg.dependencies, {
    'roadbook-2g-preview': 'file:./preview',
    'roadbook-2g-sync': 'file:./sync',
    'roadbook-2g-trace': 'file:./trace',
  }, '只声明三个第一方内部子包，供 DSH bundle 子插件机制绑定裸包名');
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.scripts, undefined);
  for (const part of ['tools', 'preview', 'review', 'trace', 'sync']) {
    assert.ok(pkg.files.includes(part), `files 缺 ${part}`);
  }
  assert.equal(
    pkg.files.some((entry) => entry === 'node_modules' || entry.startsWith('node_modules/')),
    false,
    'files 不承诺 npm pack 携带 node_modules 转发子包（仅本地目录/link 安装）',
  );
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
  assert.equal(new Set(rows.map((row) => row.id)).size, 8);
  for (const row of rows) {
    if (row.id === 'roadbook-2g-review') {
      assert.match(row.body, /^\s{6}disabled: true$/m, '审查行默认禁用');
      assert.match(row.body, /^\s{8}enabled: false$/m, '审查入口配置默认关闭');
      assert.match(row.body, /^\s{8}roadbookRoot: ""$/m, '审查根目录默认留空');
    } else if (row.id === 'roadbook-2g-sync') {
      assert.match(row.body, /^\s{6}disabled: true$/m, '同步行默认关闭');
      assert.doesNotMatch(row.body, /enabled: false/, '同步行通过行开关启用，不额外要求配置');
    } else {
      assert.doesNotMatch(row.body, /^\s+disabled: true$/m, `${row.id} 应默认启用`);
      assert.doesNotMatch(row.body, /enabled: false/, `${row.id} 不应关闭`);
    }
  }
  assert.match(rows[3].body, /^\s{8}allowWrites: false$/m, '工具行默认只读');
  assert.doesNotMatch(rows[3].body, /allowWrites: true/);

  for (const part of ['preview', 'trace', 'sync']) {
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
  assert.deepEqual(inventory(path.join(pkgDir, 'node_modules')), [
    'roadbook-2g-preview',
    'roadbook-2g-preview/icon.svg',
    'roadbook-2g-preview/index.js',
    'roadbook-2g-preview/locale',
    'roadbook-2g-preview/locale/en.json',
    'roadbook-2g-preview/locale/zh.json',
    'roadbook-2g-preview/package.json',
    'roadbook-2g-trace',
    'roadbook-2g-trace/icon.svg',
    'roadbook-2g-trace/index.js',
    'roadbook-2g-trace/locale',
    'roadbook-2g-trace/locale/en.json',
    'roadbook-2g-trace/locale/zh.json',
    'roadbook-2g-trace/package.json',
    'roadbook-2g-sync',
    'roadbook-2g-sync/icon.svg',
    'roadbook-2g-sync/index.js',
    'roadbook-2g-sync/locale',
    'roadbook-2g-sync/locale/en.json',
    'roadbook-2g-sync/locale/zh.json',
    'roadbook-2g-sync/package.json',
  ].sort(), 'node_modules 只含三个第一方转发子包及其 5 个文件，不含第三方依赖、隐藏目录或额外残留');
  for (const [name, part] of Object.entries(FORWARDERS)) {
    const dir = path.join(pkgDir, 'node_modules', name);
    const fwd = readJson(`node_modules/${name}/package.json`);
    const canonical = readJson(`${part}/package.json`);
    assert.equal(fwd.name, name);
    assert.equal(fwd.version, pkg.version, `${name} 版本须与根包一致`);
    assert.equal(fwd.private, true);
    assert.equal(fwd.engines?.dsh, pkg.engines.dsh);
    assert.equal(fwd.dsh?.bundle, undefined, `${name} 不是单独的 bundle`);
    assert.equal(fwd.devDependencies, undefined);
    assert.equal(fwd.dependencies, undefined, `${name} 不引入第三方依赖`);
    assert.equal(fwd.scripts, undefined);
    assert.deepEqual(fwd.dsh?.client, canonical.dsh?.client, `${name} 的客户端清单与 ${part} 一致`);
    assert.equal(
      path.resolve(dir, fwd.exports['./client']),
      path.join(pkgDir, part, 'client.js'),
      `${name} 客户端仍指向 ${part}/client.js（DSH 直接读取 exports 字符串并拼到包目录）`,
    );
    for (const file of ['icon.svg', 'locale/zh.json', 'locale/en.json']) {
      assert.ok(fs.existsSync(path.join(dir, file)), `${name} 缺 ${file}`);
      assert.deepEqual(
        fs.readFileSync(path.join(dir, file)),
        fs.readFileSync(path.join(pkgDir, part, file)),
        `${name}/${file} 须与 ${part}/${file} 逐字节一致`,
      );
    }
    const entry = read(`node_modules/${name}/index.js`);
    if (part === 'preview') assert.match(entry, /require\(['"]\.\.\/\.\.\/preview\/index\.js['"]\)/);
    else assert.match(entry, new RegExp("export \\* from ['\"]\\.\\./\\.\\./" + part + "/index\\.js['\"]"));
  }
  for (const part of ['tools', 'review', 'sync']) {
    assert.ok(fs.existsSync(path.join(pkgDir, part, 'index.js')));
  }
});

test('统一包：八行 locale 与图标经行模块名可解析，preview/trace/sync 行名为裸包名', () => {
  // DSH 0.4.0-rc.1 的 readPluginMeta 只接受裸包名/子路径：preview/trace 行改用裸包名
  // roadbook-2g-preview / roadbook-2g-trace，由根包声明的内部依赖绑定到 bundle 内子包；
  // 子包导出 locale/icon 且与规范目录逐字节一致。见 design/plugin.md 第 10 节。
  const pkg = readJson('package.json');
  const rootRequire = createRequire(path.join(pkgDir, 'package.json'));
  const rows = parseRows(read('cordis.patch.yml'));
  for (const row of rows) {
    assert.doesNotMatch(row.name, /^\.|^file:|^[A-Za-z]:|^\//, `${row.id} 不得再用相对路径或 file URL 作模块名`);
  }
  for (const [name, part] of Object.entries(FORWARDERS)) {
    const row = rows.find((item) => item.id === `roadbook-2g-${part}`);
    assert.equal(row.name, name);
    assert.ok(Object.hasOwn(pkg.dependencies, name), `${name} 须由根包 dependencies 声明`);
    assert.equal(
      rootRequire.resolve(`${name}/package.json`),
      path.join(pkgDir, 'node_modules', name, 'package.json'),
      `${name} 须解析到 bundle 内子包`,
    );
    assert.equal(typeof rootRequire(name).apply, 'function', `${name} Host 入口可加载`);
  }
  for (const locale of ['zh', 'en']) {
    const titles = new Set();
    for (const row of rows) {
      // 复刻 DSH readPluginMeta 的资源定位：从行模块名解析 locale/icon。
      const metaPath = rootRequire.resolve(`${row.name}/locale/${locale}.json`);
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')).meta;
      assert.ok(meta?.title?.length > 0, `${row.id}（${row.name}）缺 ${locale} 标题`);
      assert.ok(meta?.description?.length > 20, `${row.id}（${row.name}）的 ${locale} 描述太薄`);
      titles.add(meta.title);
      const svgPath = rootRequire.resolve(`${row.name}/icon`);
      const svg = fs.readFileSync(svgPath, 'utf8');
      assert.ok(Buffer.byteLength(svg, 'utf8') <= 256 * 1024, `${row.id} icon 超 256 KiB`);
      assert.match(svg, /<svg\b[^>]*viewBox="0 0 \d+ \d+"/, `${row.id} icon 应有 viewBox`);
      assert.doesNotMatch(svg, /<script|<style|<image|<foreignObject|<text\b|onload=|onclick=|href=/i, `${row.id} icon 必须自包含纯几何`);
      if (meta.detail) {
        assert.ok(fs.existsSync(path.resolve(path.dirname(metaPath), meta.detail)), `${row.id} 的 detail 文件不存在：${meta.detail}`);
      }
    }
    assert.equal(titles.size, 8, `${locale} 八行标题须各自可辨`);
  }
  const readme = read('README.md');
  for (const needle of ['一个安装入口', '八行', 'roadbook-2g-tools', 'roadbook-2g-preview', 'roadbook-2g-review', 'roadbook-2g-trace', 'roadbook-2g-sync']) {
    assert.ok(readme.includes(needle), `统一包 README 缺 ${needle}`);
  }
  assert.ok(read('trace/README.md').includes('roadbook-2g-trace'));
  assert.ok(read('sync/README.md').includes('roadbook-2g-sync'));
  assert.ok(read('docs/DETAIL.md').trim().length > 100);
});

test('统一包：四个新入口可导入，且不声明仅宿主私有的 Config', async () => {
  const require = createRequire(import.meta.url);
  const rootRequire = createRequire(path.join(pkgDir, 'package.json'));
  const previewHost = require(path.join(pkgDir, 'preview', 'index.js'));
  assert.equal(typeof previewHost.apply, 'function');
  assert.equal(typeof rootRequire('roadbook-2g-preview').apply, 'function');
  const traceForward = await import(`${pathToFileURL(rootRequire.resolve('roadbook-2g-trace')).href}?t=${Date.now()}`);
  assert.equal(traceForward.name, 'roadbook-2g-trace');
  assert.equal(typeof traceForward.apply, 'function');
  assert.equal(typeof traceForward.locateRepo, 'function');
  for (const [file, expectedName] of [
    ['tools/index.js', 'roadbook-2g-tools'],
    ['review/index.js', 'roadbook-2g-review'],
    ['trace/index.js', 'roadbook-2g-trace'],
    ['sync/index.js', 'roadbook-2g-sync'],
  ]) {
    const mod = await import(`${pathToFileURL(path.join(pkgDir, file)).href}?t=${Date.now()}`);
    assert.equal(mod.name, expectedName, file);
    assert.equal(typeof mod.apply, 'function', file);
    assert.equal(typeof mod.Config, 'undefined', `${file} 不依赖 DSH 私有 schema`);
  }
});
