import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runCli, scriptPath } from './helpers.mjs';

test('共享错误输出保留业务退出码 1 和 JSON 转义', () => {
  const url = new URL('../lib/cli-error.mjs', import.meta.url);
  const message = '第一行\n"第二行"';
  const source = `import { fail } from '${url.href}'; fail('BAD', ${JSON.stringify(message)}, 1, true)`;
  const r = runCli('--input-type=module', ['--eval', source]);
  assert.equal(r.stderr, '');
  assert.equal(r.status, 1);
  assert.equal(r.stdout, JSON.stringify({ ok: false, code: 'BAD', message }) + '\n');
});

const entries = [
  ['archive', 'list'],
  ['flow', '--card', 'R-020'],
  ['release', 'check', '--tag', 'v0.18.0', '--reviewed-head', 'f2d5da9'],
  ['timing', 'report', '--card', 'R-020'],
  ['trace', '--cycle', 'R-020'],
];

for (const [name, ...args] of entries) {
  test(name + ' 非仓库错误：文本只写 stderr，JSON 只写 stdout', t => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-cli-error-'));
    t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
    const message = cwd + ' 不在 git 工作树里' +
      (name === 'flow' ? '。核对 --cwd；新项目可先 git init，再在目标仓库准备 cards/、STATE.md 和需求单，用 receipt.mjs stage 和 receipt.mjs commit 创建根提交。' : '');
    const script = scriptPath(name + '.mjs');
    const text = runCli(script, [...args, '--cwd', cwd]);
    assert.equal(text.status, 2);
    assert.equal(text.stdout, '');
    assert.equal(text.stderr, '[红] NOT_A_REPO：' + message + '\n');
    const json = runCli(script, [...args, '--cwd', cwd, '--json']);
    assert.equal(json.status, 2);
    assert.equal(json.stderr, '');
    assert.equal(json.stdout, JSON.stringify({ ok: false, code: 'NOT_A_REPO', message }) + '\n');
  });
}
