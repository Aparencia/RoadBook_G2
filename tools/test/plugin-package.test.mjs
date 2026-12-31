// tools/test/plugin-package.test.mjs · R-009 包结构、元数据、清单与三份技能正文（纯离线）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadSkillDefinition, SKILL_META } from '../../plugin/roadbook-2g/lib/skills.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgDir = path.resolve(here, '../../plugin/roadbook-2g');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(pkgDir, rel), 'utf8'));
const readText = (rel) => fs.readFileSync(path.join(pkgDir, rel), 'utf8');

test('R-009 bundle：package.json 是私有纯 ESM 本地包，仅两个第一方子包依赖、无第三方依赖与安装脚本', () => {
  const pkg = readJson('package.json');
  assert.equal(pkg.name, 'roadbook-2g');
  assert.equal(pkg.private, true);
  assert.equal(pkg.type, 'module');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml');
  assert.equal(pkg.engines?.dsh, '^0.4.0-alpha.1');
  assert.deepEqual(pkg.dependencies, {
    'roadbook-2g-preview': 'file:./preview',
    'roadbook-2g-sync': 'file:./sync',
    'roadbook-2g-trace': 'file:./trace',
  }, 'R-016/R-019：根包只声明三个第一方 bundle 子插件依赖');
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.scripts, undefined);
  assert.equal(pkg.dsh?.client, undefined, '根包不装客户端 UI；客户端清单在 preview/trace 的嵌套 package.json');
  for (const key of ['.', './clarify', './diagram', './package.json', './locale/*.json', './icon', './clarify/locale/*.json', './clarify/icon', './diagram/locale/*.json', './diagram/icon', './tools', './tools/locale/*.json', './tools/icon', './review', './review/locale/*.json', './review/icon']) {
    assert.ok(pkg.exports && key in pkg.exports, `exports 缺 ${key}`);
  }
  for (const value of Object.values(pkg.exports)) {
    const rel = value.replace(/^\.\//, '').replace('*', 'zh');
    assert.ok(fs.existsSync(path.join(pkgDir, rel)), `export 目标不存在：${value}`);
  }
  for (const required of ['index.js', 'clarify.js', 'diagram.js', 'cordis.patch.yml', 'lib', 'skills', 'locale', 'icon.svg', 'docs', 'README.md', 'tools', 'preview', 'review', 'trace', 'sync']) {
    assert.ok(pkg.files?.includes(required), `files 缺 ${required}`);
  }
  for (const required of ['index.js', 'clarify.js', 'diagram.js', 'cordis.patch.yml', 'lib/skills.mjs', 'skills/roadbook/SKILL.md', 'skills/roadbook-clarify/SKILL.md', 'skills/roadbook-diagram/SKILL.md', 'locale/zh.json', 'locale/en.json', 'icon.svg', 'docs/DETAIL.md', 'README.md']) {
    assert.ok(fs.existsSync(path.join(pkgDir, required)), `包文件缺 ${required}`);
  }
});

test('R-009 bundle：cordis.patch.yml 八行保留原行 ID，preview/trace/sync 用 bundle 子包名', () => {
  const yaml = readText('cordis.patch.yml');
  assert.match(yaml, /^-\s+insert:\s*$/m);
  const rows = [...yaml.matchAll(/^\s{4}-\s+id:\s*(\S+)\s*\n\s{6}name:\s*(\S+)/gm)].map((match) => [match[1], match[2]]);
  assert.deepEqual(rows, [
    ['roadbook-2g', 'roadbook-2g'],
    ['roadbook-2g-clarify', 'roadbook-2g/clarify'],
    ['roadbook-2g-diagram', 'roadbook-2g/diagram'],
    ['roadbook-2g-tools', 'roadbook-2g/tools'],
    ['roadbook-2g-preview', 'roadbook-2g-preview'],
    ['roadbook-2g-review', 'roadbook-2g/review'],
    ['roadbook-2g-trace', 'roadbook-2g-trace'],
    ['roadbook-2g-sync', 'roadbook-2g-sync'],
  ]);
  assert.doesNotMatch(yaml.split("    - id: roadbook-2g-tools")[0], /disabled\s*:\s*true|enabled\s*:\s*false/, '三行默认启用，可独立关');
  assert.equal((yaml.match(/\bid:\s*/g) ?? []).length, 8);
});

test('R-009 bundle：中英 locale、三行图标保留与插件 README/DETAIL 有效且有实质内容', () => {
  for (const locale of ['zh', 'en']) {
    const root = readJson(`locale/${locale}.json`);
    assert.ok(root.meta?.title?.length > 0 && root.meta?.description?.length > 50);
    assert.equal(root.meta.detail, undefined, '不声明仅图片的 detail 文档，走 README 说明');
    for (const sub of ['clarify', 'diagram']) {
      const meta = readJson(`${sub}/locale/${locale}.json`);
      assert.ok(meta.meta?.title?.length > 0 && meta.meta?.description?.length > 30);
    }
  }
  assert.notEqual(readJson('locale/zh.json').meta.title, readJson('locale/en.json').meta.title);
  const titles = ['locale/zh.json', 'clarify/locale/zh.json', 'diagram/locale/zh.json'].map((rel) => readJson(rel).meta.title);
  assert.equal(new Set(titles).size, 3, '三行标题各自可辨');
  for (const icon of ['icon.svg', 'clarify/icon.svg', 'diagram/icon.svg']) {
    const svg = readText(icon);
    assert.ok(Buffer.byteLength(svg, 'utf8') <= 256 * 1024, `${icon} 超 256 KiB`);
    assert.match(svg, /<svg[^>]*width="36"[^>]*height="36"[^>]*viewBox="0 0 36 36"/);
    assert.doesNotMatch(svg, /<script|<style|<image|<foreignObject|<text\b|onload=|onclick=|href=/i, `${icon} 必须自包含纯几何`);
  }
  const readme = readText('README.md');
  for (const needle of ['install_bundle', 'mode', 'includeSubagents', 'banner', '停用', '卸载', '不拦截']) {
    assert.ok(readme.includes(needle), `README 缺 ${needle}`);
  }
  assert.ok(readText('docs/DETAIL.md').trim().length > 100);
});

test('R-009 skills：三份正文自包含、元数据与关键协议齐全且互不重复', () => {
  const metaNames = Object.keys(SKILL_META);
  assert.deepEqual(metaNames.sort(), ['clarify', 'core', 'diagram']);
  const core = loadSkillDefinition('core');
  const clarify = loadSkillDefinition('clarify');
  const diagram = loadSkillDefinition('diagram');
  assert.equal(core.name, 'roadbook');
  assert.equal(clarify.name, 'roadbook-clarify');
  assert.equal(diagram.name, 'roadbook-diagram');
  for (const skill of [core, clarify, diagram]) {
    assert.match(skill.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(skill.description.length > 20 && skill.whenToUse.length > 10);
    assert.ok(skill.content.trim().length > 250, `${skill.name} 正文过薄`);
    assert.ok(skill.content.length < 12000, `${skill.name} 不应是一本全文手册`);
    assert.doesNotMatch(skill.content, /\]\((?!https?:)[^)]*\.md(?:#[^)]*)?\)/, `${skill.name} 不能把仓库相对文档当唯一依据`);
  }
  assert.ok(core.content.includes('<!-- roadbook-2g:core -->'));
  for (const needle of ['AGENTS.md', 'STATE.md', 'flow.mjs', '目标', '验收', '非目标', '小步', '独立审查', 'must-fix', '人']) {
    assert.ok(core.content.includes(needle), `核心 skill 缺 ${needle}`);
  }
  for (const needle of ['直通', '标准', '探索', '≤3', '## 澄清', '四条硬条件', '通用', '界面', '插件', 'CLI', '合法借鉴', '可视化确认', '头脑风暴', '原型', '已问已答', '采用假设', '待决']) {
    assert.ok(clarify.content.includes(needle), `澄清 skill 缺 ${needle}`);
  }
  for (const needle of ['需求/分析', '总体/架构设计', '详细/程序设计', '数据库设计', '测试/维护辅助', '先选图', 'diagram.mjs', '## 图示', '不画', '理由']) {
    assert.ok(diagram.content.includes(needle), `图导 skill 缺 ${needle}`);
  }
  assert.equal(new Set([core.content, clarify.content, diagram.content]).size, 3);
  assert.ok(!core.content.includes('## 澄清\n') && !clarify.content.includes('<!-- roadbook-2g:core -->'));
});

test('R-009 entries：三个入口无 import 副作用，导出 apply/name/inject 且可重复导入', async () => {
  for (const [file, expectedName, expectedInject] of [
    ['index.js', 'roadbook-2g', ['skills']],
    ['clarify.js', 'roadbook-2g-clarify', ['skills']],
    ['diagram.js', 'roadbook-2g-diagram', ['skills']],
  ]) {
    const mod = await import(`${pathToFileURL(path.join(pkgDir, file)).href}?t=${Date.now()}`);
    assert.equal(typeof mod.apply, 'function', file);
    assert.equal(mod.name, expectedName, file);
    assert.deepEqual(mod.inject, expectedInject, file);
    assert.equal(typeof mod.Config, 'undefined', `${file} 不依赖 DSH 私有 schema；自行校验回退并在 README 记录`);
  }
});
