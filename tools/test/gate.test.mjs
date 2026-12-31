// tools/test/gate.test.mjs · gate 的契约与负控
import assert from 'node:assert/strict';
import cp, { spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { repoRoot } from '../lib/git.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkCards } from '../gate.mjs';
import { scopeSha } from '../lib/receipts.mjs';
import { baseRepo, headSha, makeRepo, runCli, scriptPath, sh, writeFile } from './helpers.mjs';

const GATE = scriptPath('gate.mjs');

function commitWithReceipt(repo, { file = 'a.txt', content = 'one\n', batch = 'R-001.1', anchor = 'root', scope, card = 'R-001' } = {}) {
  if (anchor === 'root') writeFile(repo, 'STATE.md', 'R-001\n');
  writeFile(repo, file, content);
  sh(repo, ['add', '--', file]);
  const message =
    [
      `${batch} feat(test): fixture`,
      '',
      `Roadbook-Card: ${card}`,
      `Roadbook-Batch: ${batch}`,
      `Roadbook-Anchor: ${anchor}`,
      `Roadbook-Scope-Sha: ${scope ?? scopeSha([file])}`,
      'Roadbook-Gate: gate=0',
    ].join('\n') + '\n';
  const msgFile = path.join(repo, '.git', `message-${batch}.txt`);
  fs.writeFileSync(msgFile, message, 'utf8');
  sh(repo, ['commit', '-q', '-F', msgFile]);
  return headSha(repo);
}

test('gate 绿：合法回执仓库退出 0', () => {
  const repo = makeRepo();
  commitWithReceipt(repo);
  const r = runCli(GATE, ['--skip-tests', '--cwd', repo, '--json']);
  assert.equal(r.status, 0, r.stderr);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.receipts.total, 1);
  assert.equal(payload.receipts.red, 0);
});

test('全历史回执：根提交与后续提交重复批号必须判红', t => {
  const repo = makeRepo();
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const root = commitWithReceipt(repo);
  const next = commitWithReceipt(repo, { file: 'b.txt', anchor: root });
  const r = runCli(GATE, ['--skip-tests', '--cwd', repo, '--json']);
  const { receipts } = JSON.parse(r.stdout);
  assert.equal(r.status, 1, JSON.stringify(receipts));
  assert.equal(receipts.total, 2);
  assert.equal(receipts.okCount, 1);
  assert.equal(receipts.red, 1);
  assert.equal(receipts.problems[0].code, 'DUPLICATE_BATCH');
  assert.ok(next.startsWith(receipts.problems[0].sha));
  assert.ok(receipts.problems[0].detail.includes(root.slice(0, 7)));
});

test('gate 负控：缺 trailer 判红', () => {
  const repo = baseRepo();
  const r = runCli(GATE, ['--skip-tests', '--cwd', repo, '--json']);
  assert.equal(r.status, 1, r.stderr);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.ok, false);
  assert.ok(
    payload.receipts.problems.some((p) => p.code === 'MISSING_TRAILER'),
    JSON.stringify(payload.receipts.problems),
  );
});

test('gate 负控：Anchor 不符判红', () => {
  const repo = makeRepo();
  commitWithReceipt(repo);
  commitWithReceipt(repo, { file: 'b.txt', batch: 'R-001.2', anchor: '1234567', scope: scopeSha(['b.txt']) });
  const r = runCli(GATE, ['--skip-tests', '--cwd', repo, '--json']);
  assert.equal(r.status, 1, r.stderr);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.ok, false);
  assert.ok(
    payload.receipts.problems.some((p) => p.code === 'ANCHOR_MISMATCH'),
    JSON.stringify(payload.receipts.problems),
  );
});

test('gate 负控：测试数为 0 判红', () => {
  const repo = makeRepo();
  commitWithReceipt(repo);
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-empty-'));
  const r = runCli(GATE, ['--cwd', repo, '--test-dir', empty, '--json']);
  assert.equal(r.status, 1, r.stderr);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.ok, false);
  assert.equal(payload.tests.code, 'TESTS_EMPTY');
  assert.equal(payload.tests.total, 0);
  fs.rmSync(empty, { recursive: true, force: true });
});

test('gate 负控：测试失败判红', () => {
  const repo = makeRepo();
  commitWithReceipt(repo);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-fail-'));
  fs.writeFileSync(
    path.join(dir, 'fail.test.mjs'),
    "import test from 'node:test';\nimport assert from 'node:assert';\ntest('fails', () => assert.equal(1, 2));\n",
  );
  const r = runCli(GATE, ['--cwd', repo, '--test-dir', dir, '--json']);
  assert.equal(r.status, 1, r.stderr);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.ok, false);
  assert.equal(payload.tests.code, 'TESTS_FAILED');
  assert.ok(payload.tests.failed >= 1, JSON.stringify(payload.tests));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('gate 负控：全跳过判红', () => {
  const repo = makeRepo();
  commitWithReceipt(repo);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-skip-'));
  fs.writeFileSync(path.join(dir, 'skip.test.mjs'), "import test from 'node:test';\ntest.skip('skipped', () => {});\n");
  const r = runCli(GATE, ['--cwd', repo, '--test-dir', dir, '--json']);
  assert.equal(r.status, 1, r.stderr);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.ok, false);
  assert.equal(payload.tests.code, 'TESTS_ALL_SKIPPED');
  assert.equal(payload.tests.passed, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('gate 负控：merge 回执只报黄也判红', () => {
  const repo = makeRepo();
  const rootSha = commitWithReceipt(repo, { file: 'a.txt' });
  const branch = sh(repo, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  sh(repo, ['checkout', '-q', '-b', 'feature']);
  commitWithReceipt(repo, { file: 'b.txt', batch: 'R-001.2', anchor: rootSha });
  sh(repo, ['checkout', '-q', branch]);
  commitWithReceipt(repo, { file: 'c.txt', batch: 'R-001.3', anchor: rootSha });
  const message =
    [
      'Merge feature',
      '',
      'Roadbook-Card: R-001',
      'Roadbook-Batch: R-001.4',
      'Roadbook-Anchor: whatever',
      'Roadbook-Scope-Sha: whatever',
      'Roadbook-Gate: whatever',
    ].join('\n') + '\n';
  const msgFile = path.join(repo, '.git', 'merge-message.txt');
  fs.writeFileSync(msgFile, message, 'utf8');
  sh(repo, ['merge', '--no-ff', '-q', '-F', msgFile, 'feature']);
  const r = runCli(GATE, ['--skip-tests', '--cwd', repo, '--json']);
  assert.equal(r.status, 1, r.stderr);
  const payload = JSON.parse(r.stdout);
  assert.equal(payload.ok, false);
  assert.equal(payload.receipts.warn, 1);
  assert.equal(payload.receipts.red, 0);
});

test('R-018 gate 对账历史卡号，只认 STATE 完整 token', t => {
  const repo = makeRepo();
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const anchor = commitWithReceipt(repo, { card: 'R-999', batch: 'R-999.1' });
  commitWithReceipt(repo, { file: 'b.txt', anchor });
  const args = ['--cwd', repo, '--skip-tests'];
  writeFile(repo, 'STATE.md', 'R-001 XR-999 R-9990\n');
  const index = path.join(repo, '.git/index');
  const before = fs.readFileSync(index);
  const red = runCli(GATE, args);
  assert.equal(red.status, 1, red.stdout);
  assert.match(red.stdout, /\[红\] cards 1\/2.*R-999/);
  const json = JSON.parse(runCli(GATE, [...args, '--json']).stdout);
  assert.equal(json.receipts.ok, true);
  assert.deepEqual(json.cards.missing, ['R-999']);
  writeFile(repo, 'STATE.md', 'R-001、R-999.1\n');
  const green = runCli(GATE, args);
  assert.equal(green.status, 0, green.stdout);
  assert.match(green.stdout, /\[绿\] cards 2\/2/);
  assert.deepEqual(fs.readFileSync(index), before);
});

test('R018S2 自洽回执中的异常卡号不能由 STATE 放行', t => {
  const repo = makeRepo();
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  commitWithReceipt(repo, { card: 'R-9990' });
  const args = ['--skip-tests', '--cwd', repo];
  const r = runCli(GATE, [...args, '--json']);
  assert.equal(r.status, 1, r.stdout);
  const { receipts, cards } = JSON.parse(r.stdout);
  assert.equal(receipts.ok, true);
  assert.deepEqual(cards, { ok: false, total: 0, matched: 0, missing: [], invalid: ['R-9990'], legacy: [] });
  writeFile(repo, 'STATE.md', 'R-9990\n');
  const text = runCli(GATE, args);
  assert.equal(text.status, 1);
  assert.match(text.stdout, /\[红\] cards 0\/0，非法卡号 R-9990/);
  assert.deepEqual(checkCards(repo, new Set(['foo', 'R-15', 'G1a', 'G0', 'R-018a', 'R-018'])), {
    ok: false, total: 1, matched: 0, missing: ['R-018'],
    invalid: ['R-018a', 'R-15', 'foo'], legacy: ['G0', 'G1a'],
  });
});

test('R018S2 历史 G1a 不要求 STATE 登记且不计入需求卡数', t => {
  const repo = makeRepo();
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  commitWithReceipt(repo, { card: 'G1a' });
  const r = runCli(GATE, ['--skip-tests', '--cwd', repo, '--json']);
  assert.equal(r.status, 0, r.stdout);
  assert.deepEqual(JSON.parse(r.stdout).cards,
    { ok: true, total: 0, matched: 0, missing: [], invalid: [], legacy: ['G1a'] });
});

for (const json of [false, true]) {
  test('M3 测试期间 HEAD 推进使门禁失效 ' + (json ? 'JSON' : '文本'), t => {
    const repo = makeRepo();
    t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
    const head = commitWithReceipt(repo);
    writeFile(repo, 'drift.test.mjs', `
      import test from 'node:test';
      import { execFileSync } from 'node:child_process';
      test('advance', () => {
        execFileSync('git', ['commit', '--allow-empty', '-qm', 'move']);
      });
    `);
    const args = ['--cwd', repo, '--test-dir', 'drift.test.mjs'];
    const r = runCli(GATE, json ? [...args, '--json'] : args);
    const observedHead = headSha(repo);
    console.log({ head, observedHead, exit: r.status }, r.stdout.trim());
    assert.notEqual(observedHead, head);
    assert.equal(r.status, 1);
    if (json) {
      const result = JSON.parse(r.stdout);
      assert.equal(result.ok, false);
      assert.equal(result.code, 1);
      assert.equal(result.head, head);
      assert.equal(result.observedHead, observedHead);
      assert.equal(result.error, 'HEAD_CHANGED');
      assert.equal(result.tests.ok, true);
    } else {
      assert.ok(r.stdout.includes('@ ' + head.slice(0, 7)));
      assert.ok(r.stdout.includes(observedHead));
      assert.match(r.stdout, /\[红\] HEAD_CHANGED/);
      assert.match(r.stdout, /gate = 1/);
    }
  });
}

test('N1 帮助说明全历史共用批号表', () => {
  const r = runCli(GATE, ['--help']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /含根提交的固定历史共用批号表/);
  assert.doesNotMatch(r.stdout, /根提交单独校验/);
});

// R-041：目标仓库与工具分离。用独立的微型工具目录，避免默认测试递归运行门禁。
test('R-041 区分工具默认、显式目标文件、跳过和失败，并保留原报告格式', t => {
  const repo = makeRepo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-tools-'));
  t.after(() => {
    for (const dir of [repo, home]) fs.rmSync(dir, { recursive: true, force: true });
  });
  commitWithReceipt(repo);
  for (const file of ['gate.mjs', 'verify.mjs', 'lib/git.mjs', 'lib/receipts.mjs']) {
    writeFile(home, file, fs.readFileSync(scriptPath(file)));
  }
  const pass = "import test from 'node:test'; test('ok', () => {});";
  writeFile(home, 'test/tool.test.mjs', pass);
  writeFile(repo, 'site/test.mjs', pass + " test('two', () => {});");
  writeFile(repo, 'site/fail.mjs', "throw Error('site failure');");
  const cli = (...args) => runCli(path.join(home, 'gate.mjs'), ['--cwd', repo, ...args]);
  const before = sh(repo, ['status', '--porcelain']);
  for (const [args, source, expected, passed, status] of [
    [[], 'tool-default', path.join(home, 'test'), 1, 0],
    [['--test-dir', 'site/test.mjs'], 'explicit', path.join(repo, 'site/test.mjs'), 2, 0],
    [['--test-dir', 'site/fail.mjs'], 'explicit', path.join(repo, 'site/fail.mjs'), 0, 1],
    [['--skip-tests', '--test-dir', 'site/test.mjs'], 'skipped', null, null, 0],
  ]) {
    const r = cli(...args, '--json');
    assert.equal(r.status, status, r.stderr + r.stdout);
    const result = JSON.parse(r.stdout);
    assert.equal(result.tests.passed, passed);
    assert.equal(result.tests.source, source);
    assert.equal(result.tests.path, expected);
    const human = cli(...args);
    assert.equal(human.status, status);
    const line = human.stdout.split('\n')[0];
    assert.ok(line.includes(source), line);
    if (expected) assert.ok(line.includes(expected), line);
    else assert.ok(!line.includes('site/test.mjs'), line);
    assert.match(line, / @ [0-9a-f]{7,40}$/);
  }
  assert.equal(sh(repo, ['status', '--porcelain']), before);
});

// Git 自带测试开关只作用于子进程，不修改配置、所有权或系统 ACL。
test('R-041 所有权拒绝保留 Git 原因，不能被判为非仓库', t => {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_COUNT: '0', GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_TEST_ASSUME_DIFFERENT_OWNER: '1' };
  const result = spawnSync(process.execPath, [GATE, '--cwd', dir, '--json'], { env, encoding: 'utf8' });
  assert.equal(result.status, 2, result.stderr + result.stdout);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.code, 'GIT_ACCESS_DENIED');
  assert.match(payload.message, /dubious ownership/i);
  assert.doesNotMatch(payload.message, /--global/);
});

test('R2-S1 Git 主错误优先于日志权限警告，保留真正的拒绝原因', t => {
  const warning = "warning: could not open 'locked.log' for tracing: Permission denied";
  let stderr;
  const mock = t.mock.method(cp, 'spawnSync', () => ({ status: 128, stdout: '', stderr }));
  syncBuiltinESMExports();
  t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
  const locate = () => repoRoot('.', { diagnose: true });
  for (const order of [true, false]) {
    const lines = failure => (order ? [warning, failure] : [failure, warning]).join('\r\n');
    stderr = lines('fatal: not a git repository (or any of the parent directories): .git');
    assert.equal(locate(), null);
    stderr = lines("fatal: cannot change to 'missing': No such file or directory");
    assert.throws(locate, { code: 'GIT_ERROR', message: /^fatal: .*missing/ });
    for (const fatal of ["fatal: cannot change to 'private': Permission denied",
      "fatal: detected dubious ownership in repository at 'private'"]) {
      stderr = lines(fatal);
      assert.throws(locate, { code: 'GIT_ACCESS_DENIED', message: /^fatal: .*private/ });
    }
    stderr = lines('error: cannot open configuration file');
    assert.throws(locate, { code: 'GIT_ERROR', message: /^error: cannot open/ });
  }
});

for (const [entry, args] of [['gate', []], ['flow', ['--card', 'R-007']]]) {
  function diagnose(cwd, env = {}) {
    const r = spawnSync(process.execPath, [scriptPath(entry + '.mjs'), ...args, '--cwd', cwd, '--json'],
      { env: { ...process.env, ...env }, encoding: 'utf8' });
    assert.equal(r.status, 2, r.stderr + r.stdout);
    return JSON.parse(r.stdout);
  }

  test('R-041 S1 ' + entry + ' 跟踪日志不能遮挡 Git 失败原因', t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-trace-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    assert.equal(diagnose(dir, { GIT_TRACE: '1' }).code, 'NOT_A_REPO');
    const repo = makeRepo();
    t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
    const error = diagnose(repo, { GIT_TRACE: '1', GIT_CONFIG_COUNT: '0', GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null', GIT_TEST_ASSUME_DIFFERENT_OWNER: '1' });
    assert.equal(error.code, 'GIT_ACCESS_DENIED');
    assert.match(error.message, /dubious ownership/i);
    assert.doesNotMatch(error.message, /trace:|--global/i);
  });

  test('R-041 S2 ' + entry + ' 路径中的权限词不能改变错误类型', t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-path-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    for (const name of ['access denied demo', 'permission denied', 'dubious ownership', 'operation not permitted']) {
      const error = diagnose(path.join(dir, name));
      assert.equal(error.code, 'GIT_ERROR', name);
      assert.ok(error.message.includes(name));
    }
    assert.deepEqual(fs.readdirSync(dir), []);
  });
}

test('R-041 路径不存在不应误报 Git 未安装', t => {
  const repo = makeRepo();
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const result = runCli(GATE, ['--cwd', path.join(repo, 'missing-dir'), '--json']);
  assert.equal(result.status, 2);
  const error = JSON.parse(result.stdout);
  assert.equal(error.code, 'GIT_ERROR');
  assert.match(error.message, /missing-dir/);
});
