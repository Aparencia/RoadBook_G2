import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeRepo, scriptPath, writeFile } from './helpers.mjs';
import { apply } from '../../plugin/roadbook-2g-tools/index.js';
import { getContract, invokeRoadbook } from '../lib/tool-layer.mjs';

function project(t) {
  const cwd = makeRepo();
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  writeFile(cwd, 'STATE.md');
  writeFile(cwd, 'AGENTS.md');
  writeFile(cwd, 'tools/roadbook.mjs', "throw Error('must not run code supplied by target')");
  writeFile(cwd, 'tools/contracts/roadbook.v1.json', JSON.stringify(getContract()));
  return cwd;
}
function mount(cwd, allowWrites) {
  const tools = new Map(), effects = [];
  const session = { header: { cwd: 'stale' } };
  const execution = { agent: { session }, signal: new AbortController().signal };
  apply({
    tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name); } },
    workingDirectory: { get(s) { assert.equal(s, session); return cwd; } },
    effect(fn) { effects.push(fn()); },
  }, { allowWrites, roadbookRoot: path.resolve(scriptPath('..')) });
  return { tools, execution, dispose: () => effects.forEach(fn => fn()) };
}
const query = { contractVersion: 1, action: 'timing.report', params: { card: 'R-012' } };
const write = { contractVersion: 1, action: 'timing.start', params: { card: 'R-012', phase: 'build' }, requestId: 'ptc-write' };

test('DSH desktop shape: default read only, projected cwd, CLI parity, no cross-tool dispatch', async t => {
  const cwd = project(t);
  for (const flag of [undefined, false, 'true']) {
    const { tools, execution, dispose } = mount(cwd, flag);
    assert.deepEqual([...tools.keys()], ['roadbook_query']);
    const tool = tools.get('roadbook_query');
    assert.deepEqual(tool.parameters.properties.action.enum, getContract().actions.filter(a => a.kind === 'read').map(a => a.name));
    const output = await tool.execute(query, execution);
    assert.deepEqual(output, invokeRoadbook(query, { cwd }).envelope);
    assert.deepEqual(JSON.parse(tool.output.render(query, output)[0].text), output);
    await assert.rejects(tool.execute(write, execution), { code: 'UNKNOWN_ACTION' });
    await assert.rejects(tool.execute({ ...query, action: 'gate.check', params: { testDir: 'outside' } }, execution), { code: 'INVALID_REQUEST' });
    dispose();
    assert.equal(tools.size, 0);
  }
  assert.equal(fs.existsSync(path.join(cwd, '.git/roadbook-2g')), false);
});

test('DSH explicit write reuses the v1 journal and refuses missing project, invalid id and contract drift', async t => {
  const cwd = project(t);
  const { tools, execution, dispose } = mount(cwd, true);
  assert.deepEqual([...tools.keys()], ['roadbook_query', 'roadbook_write']);
  const tool = tools.get('roadbook_write');
  assert.deepEqual(tool.parameters.properties.action.enum, getContract().actions.filter(a => a.kind === 'write').map(a => a.name));
  await assert.rejects(tool.execute(query, execution), { code: 'UNKNOWN_ACTION' });
  await assert.rejects(tool.execute(write, {}), { code: 'NOT_ROADBOOK_REPO' });
  await assert.rejects(tool.execute({ ...write, requestId: '' }, execution), { code: 'INVALID_REQUEST_ID' });
  writeFile(cwd, 'tools/contracts/roadbook.v1.json', '{"contractVersion":1,"actions":[]}');
  await assert.rejects(tool.execute(write, execution), { code: 'UNSUPPORTED_CONTRACT_VERSION' });
  assert.equal(fs.existsSync(path.join(cwd, '.git/roadbook-2g')), false);
  writeFile(cwd, 'tools/contracts/roadbook.v1.json', JSON.stringify(getContract()));
  await assert.rejects(tool.execute(write, { ...execution, host: { id: 'remote' } }), { code: 'NOT_ROADBOOK_REPO' });
  const first = await tool.execute(write, execution);
  assert.equal(first.replayed, false);
  assert.deepEqual(await tool.execute(write, execution), { ...first, replayed: true });
  assert.equal(fs.readFileSync(path.join(cwd, 'docs/timing/ledger.jsonl'), 'utf8').trim().split('\n').length, 1);
  dispose();
  assert.equal(tools.size, 0);
});
