import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { commitBatch } from '../lib/commit.mjs';
import { makeRepo, scriptPath, sh, writeFile } from './helpers.mjs';

const load = () => import('../lib/batch.mjs');

test('范围白名单：规则、公共层、混合、删除、未知一律全量，读真仓库的图导不可复用', async () => {
  const { classify } = await load();
  const plan = (...paths) => classify(paths.map(file => ({ path: file, status: 'M' })));
  for (const file of ['AGENTS.md', 'PROCESS.md', 'CHANGELOG.md', 'tools/lib/git.mjs',
    'tools/gate.mjs', 'tools/batch.mjs', 'tools/test/docs.test.mjs', 'x.md', 'cards/4-1.md']) {
    assert.equal(plan(file).scope, 'full', file);
  }
  assert.equal(plan('README.md', 'tools/docs.mjs').scope, 'full');
  assert.equal(plan('tools/diagram.mjs', 'tools/docs.mjs').scope, 'full');
  assert.equal(classify([{ path: 'README.md', status: 'D' }]).scope, 'full');
  assert.equal(plan('README.md', 'docs/specs/R-014.md').scope, 'docs');
  assert.equal(plan('tools/docs.mjs').scope, 'doctor');
  const diagram = plan('tools/diagram.mjs', 'tools/lib/diagrams.mjs');
  assert.equal(diagram.scope, 'diagram');
  assert.equal(diagram.reusable, false);
});

test('证据限时、校验完整性，绑定父提交、树、环境、分支、检查范围和回执', async () => {
  const { seal, accepts } = await load();
  const binding = { base: 'a', tree: 'b', environment: 'c', branch: 'main', plan: { scope: 'doctor' } };
  const checks = { ok: true, passed: 2, total: 2, failed: 0, exit: 0 };
  const now = Date.now();
  const receipt = 'batch=doctor;tests=2/2;receipts=1/1';
  const record = seal({ binding, checks, receipt, time: now });
  const good = (r, b = binding, at = now) => accepts(r, b, receipt, at);
  assert.ok(good(record));
  for (const key of Object.keys(binding)) assert.equal(good(record, { ...binding, [key]: 'other' }), false);
  assert.equal(accepts(record, binding, 'gate=0', now), false);
  for (const r of [null, {}, { ...record, time: now - 1 }, { ...record, checks: { ...checks, passed: 3 } },
    seal({ binding, receipt, time: now, checks: { ok: true } }),
    seal({ binding, receipt, time: now, checks: { ...checks, passed: 0 } })]) assert.equal(good(r), false);
  assert.equal(good(record, binding, now - 1), false);
  assert.equal(good(record, binding, now + 3600001), false);
});

// 真实 Git 历史，缩小测试目录，用额外的必败测试识别全量回退。
function fixture(t) {
  const root = makeRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const file of ['batch.mjs', 'gate.mjs', 'verify.mjs', 'lib/git.mjs', 'lib/batch.mjs', 'lib/audit.mjs', 'lib/receipts.mjs']) {
    writeFile(root, 'tools/' + file, fs.readFileSync(scriptPath(file)));
  }
  writeFile(root, 'tools/test/sentinel.test.mjs', "throw new Error('full suite ran');\n");
  for (const name of ['docs', 'tool-reads', 'diagram', 'flow-diagrams']) {
    writeFile(root, 'tools/test/' + name + '.test.mjs',
      "import test from 'node:test'; import fs from 'node:fs';\n" +
      "test('isolated', () => { if (fs.existsSync('.git/fail')) throw Error('ran'); });\n");
  }
  writeFile(root, 'STATE.md', 'R-014\n');
  let batch = 0;
  function commit(gate) {
    const result = commitBatch(root, { card: 'R-014', batch: 'R-014.' + ++batch,
      type: 'test', scope: 'fixture', summary: 'fixture', gate }, sh(root, ['write-tree']).trim());
    assert.ok(result.ok, JSON.stringify(result));
  }
  sh(root, ['add', '-A']);
  commit('fixture');
  function stage(file, body) {
    writeFile(root, file, body);
    sh(root, ['add', '--', file]);
  }
  function run(phase, status = 0) {
    const r = spawnSync(process.execPath, ['tools/batch.mjs', phase], { cwd: root, encoding: 'utf8' });
    assert.equal(r.status, status, r.stderr + r.stdout);
    return JSON.parse(r.stdout);
  }
  return { root, run, stage, commit, cache: path.join(root, '.git/roadbook-batch-v1.json') };
}

test('文档前后核验新回执；脏树、坏文档拒绝出证，损坏或缺失时实跑全量', t => {
  const { root, run, stage, commit, cache } = fixture(t);
  assert.equal(run('--skip-tests', 2).code, 'USAGE');
  assert.equal(run('pre', 2).code, 'EMPTY_STAGE');
  stage('README.md', '   \n');
  assert.equal(run('pre', 1).checks.ok, false);
  stage('README.md', '# hello\n');
  writeFile(root, 'README.md', 'unstaged\n');
  assert.equal(run('pre', 2).code, 'DIRTY');
  assert.ok(!fs.existsSync(cache));
  stage('README.md', '# hello\n');
  const pre = run('pre');
  assert.equal(pre.scope, 'docs');
  assert.equal(pre.checks.documents, 1);
  assert.match(pre.receipt, /^batch=docs;documents=1;tests=none;receipts=1\/1$/);
  commit(pre.receipt);
  const post = run('post');
  assert.equal(post.reused, true);
  assert.equal(post.receipts.total, 2);
  assert.equal(post.executed, false);
  for (const broken of ['{', null]) {
    if (broken) fs.writeFileSync(cache, broken);
    else fs.unlinkSync(cache);
    const fallback = run('post', 1);
    assert.equal(fallback.scope, 'full');
    assert.equal(fallback.checks.code, 'TESTS_FAILED');
  }
  stage('IDEAS.md', '# pending\n');
  const next = run('pre');
  sh(root, ['commit', '-qm', 'invalid receipt\n\nRoadbook-Gate: ' + next.receipt]);
  const red = run('post', 1);
  assert.equal(red.reused, true);
  assert.equal(red.receipts.ok, false);
  assert.ok(red.receipts.red > 0);
});

test('专项按模块选择，历史相关实跑，失败清空旧证据；默认 gate 始终全量', t => {
  const { root, run, stage, commit, cache } = fixture(t);
  stage('tools/docs.mjs');
  const pre = run('pre');
  assert.equal(pre.scope, 'doctor');
  assert.equal(pre.checks.passed, 2);
  commit(pre.receipt);
  writeFile(root, '.git/fail');
  assert.equal(run('post').reused, true);
  const gate = spawnSync(process.execPath, ['tools/gate.mjs', '--json'], { cwd: root, encoding: 'utf8' });
  assert.equal(gate.status, 1, gate.stderr);
  assert.equal(JSON.parse(gate.stdout).tests.failed, 5);
  fs.unlinkSync(path.join(root, '.git/fail'));
  stage('tools/diagram.mjs');
  const diagram = run('pre');
  assert.equal(diagram.scope, 'diagram');
  commit(diagram.receipt);
  writeFile(root, '.git/fail');
  const post = run('post', 1);
  assert.equal(post.reused, false);
  assert.equal(post.checks.failed, 3);
  stage('tools/docs.mjs', 'two\n');
  assert.equal(run('pre', 1).receipt, null);
  assert.ok(!fs.existsSync(cache));

  // 仅在夹具内制造有两位父提交的历史，校验黄灯能单独拦下成功的文档检查。
  const message = ['merge', '', 'Roadbook-Card: R-014', 'Roadbook-Batch: R-014.90',
    'Roadbook-Anchor: root', 'Roadbook-Scope-Sha: fixture', 'Roadbook-Gate: fixture'].join('\n');
  const merge = sh(root, ['commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-p', 'HEAD^', '-m', message]).trim();
  sh(root, ['update-ref', 'HEAD', merge]);
  stage('tools/docs.mjs', 'x\n');
  stage('README.md', 'ok\n');
  const warn = run('pre', 1);
  assert.equal(warn.checks.ok, true);
  assert.equal(warn.receipts.warn, 1);
  assert.equal(warn.receipts.red, 0);
  assert.equal(warn.receipt, null);
  assert.ok(!fs.existsSync(cache));
});

test('R018fix M3 同树 DIRTY 后不可凭旧回执通过 post，重新 pre 可替换证据', t => {
  const { root, stage, run, commit } = fixture(t);
  stage('README.md', '# hello\n');
  // 让旧实现的全量回退也能通过，隔离审计证据缺失。
  stage('tools/test/sentinel.test.mjs', "import test from 'node:test'; test('ok', () => {});\n");
  const old = run('pre');
  writeFile(root, 'dirty');
  assert.equal(run('pre', 2).code, 'DIRTY');
  fs.unlinkSync(path.join(root, 'dirty'));
  commit(old.receipt);
  assert.equal(run('post', 1).code, 'EVIDENCE_MISSING');
  assert.equal(fs.existsSync(old.evidence), false);

  stage('README.md', '# retry\n');
  const first = run('pre');
  fs.writeFileSync(first.evidence, 'stale');
  const retry = run('pre');
  assert.equal(retry.evidence, first.evidence);
  assert.equal(JSON.parse(fs.readFileSync(first.evidence)).receipt, retry.receipt);
  commit(retry.receipt);
  assert.equal(run('post').ok, true);
});

for (const posted of [false, true]) {
  test('R018R2 M1 空暂存 pre 保留既成证据，首次 post ' + (posted ? '之后' : '之前'), t => {
    const { stage, run, commit } = fixture(t);
    if (posted) stage('tools/test/sentinel.test.mjs', "import test from 'node:test'; test('ok', () => {});\n");
    else stage('README.md', '# docs\n');
    const pre = run('pre');
    const bytes = fs.readFileSync(pre.evidence);
    commit(pre.receipt);
    if (posted) assert.equal(run('post').ok, true);
    assert.equal(run('pre', 2).code, 'EMPTY_STAGE');
    assert.deepEqual(fs.readFileSync(pre.evidence), bytes);
    assert.equal(run('post').ok, true);
    assert.deepEqual(fs.readFileSync(pre.evidence), bytes);
  });
}
