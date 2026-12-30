import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeRepo, headSha, sh, writeFile, scriptPath } from './helpers.mjs';

async function fixture(t) {
  const { handoff } = await import('../../plugin/roadbook-2g/review/review.js');
  const root = makeRepo();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const file of ['verify.mjs','receipt.mjs','stage.mjs','commit.mjs','lib/commit.mjs','lib/audit.mjs','lib/batch.mjs','lib/stage.mjs','lib/git.mjs','lib/receipts.mjs']) {
    writeFile(root, 'tools/' + file, fs.readFileSync(scriptPath(file)));
  }
  writeFile(root, 'AGENTS.md');
  writeFile(root, 'tools/gate.mjs', `import {execFileSync} from 'node:child_process';
    const head=execFileSync('git',['rev-parse','--short=7','HEAD'],{encoding:'utf8'}).trim();
    console.log('gate · fixture @ '+head+'\\n[绿] tests 1/1\\n[绿] receipts 1/1\\ngate = 0');`);
  function commit() { sh(root, ['add', '-A']); sh(root, ['commit', '-qm', 'fixture']); return headSha(root); }
  const base = commit();
  writeFile(root, 'docs/specs/R-014.md', '状态：approved\n');
  writeFile(root, 'x.js', 'broken\n');
  const head = commit();
  const seen = [];
  const finding = { severity: 'must-fix', file: 'x.js', line: 1, reproduce: 'read x', expected: 'fixed' };
  const run = (changes = {}) => handoff({
    root, base, head, card: 'R-014', enabled: () => true,
    gate: undefined,
    review: async (cwd, payload) => {
      assert.notEqual(cwd, root);
      assert.deepEqual(Object.keys(payload).sort(), ['diff','gate','spec']);
      seen.push('review');
      return { head: headSha(cwd), findings: seen.length === 1 ? [finding] : [], evidence: 'node --test, exit 0' };
    },
    decide: async report => report.findings.length ? '修复 1' : '确认清零',
    repair: async (cwd, approved) => {
      seen.push('repair');
      assert.deepEqual(approved, [finding]);
      writeFile(cwd, 'x.js', 'fixed\n');
    }, ...changes,
  });
  return { root, head, run, seen, finding };
}

test('显式交接、独立审查、人工裁决、限定修复、回执和新头复审', async t => {
  const { root, run, seen } = await fixture(t);
  const result = await run();
  assert.equal(result.phase, 'confirmed', JSON.stringify(result));
  assert.deepEqual(seen, ['review','repair','review']);
  assert.equal(sh(root, ['status', '--porcelain']), '');
  assert.equal(fs.readFileSync(path.join(root, 'x.js'), 'utf8'), 'fixed\n');
  assert.match(fs.readFileSync(path.join(root, 'docs/reviews/R-014.md'), 'utf8'), /must-fix/);
  assert.match(sh(root, ['log', '-2', '--format=%B']), /Roadbook-Gate: gate=0/);
});

test('关闭、脏树、失败门禁及错误审查头不得派发', async t => {
  const { root, run, seen } = await fixture(t);
  await assert.rejects(run({ enabled: () => false }), /DISABLED/);
  await assert.rejects(run({ head: '0'.repeat(40) }), /HEAD_CHANGED/);
  writeFile(root, 'dirty');
  await assert.rejects(run(), /DIRTY/);
  fs.unlinkSync(path.join(root, 'dirty'));
  await assert.rejects(run({ gate: async () => '' }), /GATE/);
  assert.deepEqual(seen, []);
});

test('待裁决重启与重复交接不重发，未授权不得写项目', async t => {
  const { root, run, seen, head } = await fixture(t);
  for (let i=0; i<2; i++) assert.equal((await run({ decide: async () => '暂停' })).phase, 'waiting');
  assert.deepEqual(seen, ['review']);
  assert.equal(headSha(root), head);
  assert.equal(sh(root, ['status','--porcelain']), '');
  await assert.rejects(run({ decide: async () => {
    sh(root, ['switch','-qc','other']); return '修复 1';
  } }), /HEAD_CHANGED/);
  assert.deepEqual(seen, ['review']);
});

test('新发现、重复问题和达到轮次上限均停止，取消后不再派发', async t => {
  const { run, seen, head, finding } = await fixture(t);
  const { nextPhase } = await import('../../plugin/roadbook-2g/review/review.js');
  assert.equal(nextPhase(2, [finding], [finding]), 'repeated');
  assert.equal(nextPhase(2, [finding], [{ ...finding, line: 2 }]), 'new-findings');
  assert.equal(nextPhase(3, [finding], [finding]), 'limit');
  assert.equal((await run({ decide: async () => '取消' })).phase, 'cancelled');
  assert.equal((await run()).phase, 'cancelled');
  assert.deepEqual(seen, ['review']);
});

test('派发失败不自审，重复请求只回报中断', async t => {
  const { run, seen } = await fixture(t);
  await assert.rejects(run({ review: async () => { throw Error('offline'); } }), /offline/);
  assert.equal((await run()).phase, 'interrupted');
  assert.deepEqual(seen, []);
});

test('DSH 适配器默认关闭，拒绝继承会话的提供方', async t => {
  const { apply } = await import('../../plugin/roadbook-2g/review/index.js');
  const { root } = await fixture(t);
  let tool;
  const ctx = { tools: { register: x => { tool = x; } }, effect: fn => fn(),
    workingDirectory: { get: () => root }, subagents: { getProvider: () => ({ inheritsParentContext: true }) } };
  apply(ctx, {});
  assert.equal(tool, undefined);
  apply(ctx, { enabled: true, roadbookRoot: root });
  await assert.rejects(tool.execute({}, { signal: new AbortController().signal, agent: { session: {} } }), /INDEPENDENT_CONTEXT/);
});

test('修复子会话修改了未获批文件时丢弃副本，不改项目', async t => {
  const { run, root, head } = await fixture(t);
  await assert.rejects(run({ repair: async dir => {
    writeFile(dir, 'x.js', 'fixed\n');
    writeFile(dir, 'AGENTS.md', 'unexpected\n');
  } }), /UNAPPROVED_FILE/);
  assert.equal(headSha(root), head);
  assert.equal(sh(root, ['status','--porcelain']), '');
});

test('复审出现新发现交还人工，同一新头再次交接不重复派发', async t => {
  const { run, root, finding } = await fixture(t);
  let reviews = 0, decisions = 0;
  const result = await run({
    review: async dir => ({
      head: headSha(dir), evidence: 'fixture',
      findings: [{ ...finding, line: ++reviews }],
    }),
    decide: async () => { decisions++; return '修复 1'; },
  });
  assert.equal(result.phase, 'new-findings');
  assert.equal(decisions, 1);
  assert.equal(reviews, 2);
  assert.equal(result.head, headSha(root));
  assert.equal((await run({ head: result.head, decide: async () => '暂停',
    review: async () => assert.fail('duplicate') })).phase, 'waiting');
});

test('DSH 本机会话经工具交接，两次提问之间只派发获批修复，复审不继承作者消息', async t => {
  const { apply } = await import('../../plugin/roadbook-2g/review/index.js');
  const { root, head, finding } = await fixture(t);
  const base = sh(root, ['rev-parse','HEAD^']).trim();
  const agent = { session: { id: 'author', messages: ['AUTHOR_ONLY_MARKER'] } };
  const signal = new AbortController().signal;
  const provider = { inheritsParentContext: false };
  let tool;
  const events = [];
  const answers = ['修复 1','确认清零'];
  const ctx = {
    effect: fn => fn(), tools: { register: definition => { tool = definition; } },
    workingDirectory: { get: () => root, host: () => undefined },
    subagents: {
      getProvider: providerName => providerName === 'spawn' ? provider : null,
      startActivation: async request => {
        assert.equal(request.provider, 'spawn');
        assert.equal(request.delivery, 'caller');
        assert.notEqual(request.cwd, root);
        assert.doesNotMatch(request.prompt[0].text, /AUTHOR_ONLY_MARKER/);
        const childId = 'child-' + events.length;
        let text = 'done';
        if (request.label.includes('修复')) {
          events.push('repair');
          assert.match(request.prompt[0].text, /read x/);
          writeFile(request.cwd, 'x.js', 'fixed\n');
        } else {
          events.push('review');
          const sha = headSha(request.cwd);
          text = JSON.stringify({ head: sha, evidence: 'checked x.js', findings: sha === head ? [finding] : [] });
        }
        return { childId, result: Promise.resolve({ stopReason: 'completed', output: [{ type: 'text', text }] }) };
      },
    },
    userQuestions: { ask: async request => {
      assert.equal(request.agent, agent);
      assert.equal(request.questions[0].id, 'decision');
      events.push('ask');
      return { answers: [{ id: 'decision', custom: answers.shift() }] };
    } },
  };
  apply(ctx, { enabled: true, roadbookRoot: root });
  const response = await tool.execute({ card: 'R-014', base, head }, { signal, agent });
  assert.equal(JSON.parse(response.result).phase, 'confirmed');
  assert.deepEqual(events, ['review','ask','repair','review','ask']);
  assert.equal(sh(root,['status','--porcelain']), '');
});

test('R018fix M1 handoff 只接受合法的五行门禁', async t => {
  const { run, seen, head } = await fixture(t);
  const output = cards => 'gate · fixture @ ' + head.slice(0, 7) +
    '\n[绿] tests 1/1\n[绿] receipts 1/1\n' + cards + '\ngate = 0\n';
  for (const cards of ['[红] cards 1/1', '[绿] cards 1/2', '[绿] cards x/x', '[绿] cards 1/1\nextra', '']) {
    await assert.rejects(run({ gate: async () => output(cards) }), /GATE_FAILED/);
  }
  assert.deepEqual(seen, []);
  const result = await run({ gate: async () => output('[绿] cards 17/17'), decide: async () => '暂停' });
  assert.equal(result.phase, 'waiting');
  assert.deepEqual(seen, ['review']);
});
