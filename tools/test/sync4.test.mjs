import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { apply, plan, rollback, read, locate } from '../lib/sync/store.mjs';

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb019-'));
  t.after(() => fs.rmSync(root,{ recursive: true, force: true }));
  const target = path.join(root,'profile');
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(target,'unrelated'),'keep');
  const source = { id: randomUUID(), cwd: root, messages: [['user','中文'],['assistant','ok']] };
  const options = { target, source, direction: 'codex-to-dsh', versions: { node: process.version,
    dsh: 'test', codex: 'test' }, experimental: false, workspace: '--test--' };
  const snapshot = () => fs.readdirSync(target,{ recursive: true, withFileTypes: true })
    .filter(x => x.isFile()).map(x => [path.relative(target,path.join(x.parentPath,x.name)),
      fs.readFileSync(path.join(x.parentPath,x.name)).toString('hex')]).sort();
  return { options, snapshot, target, root };
}

test('Sync · plan, locked atomic create, manifest, NOOP and byte rollback', async t => {
  const { options, snapshot, target } = setup(t);
  const before = snapshot(), p = plan(options);
  assert.deepEqual(snapshot(),before);
  assert.deepEqual(p.roles,['user','assistant']);
  const result = await apply(options, async () => Buffer.from('native'));
  const after = snapshot();
  assert.equal(fs.readFileSync(p.file,'utf8'),'native');
  assert.equal(locate(target,p.targetId, 'dsh'),p.file);
  assert.equal(result.status,'APPLIED');
  const m = JSON.parse(fs.readFileSync(result.manifest));
  assert.equal(m.sourceId,options.source.id);
  assert.equal(m.original,null);
  assert.equal(m.sourceDigest,p.sourceDigest);
  assert.deepEqual(m.versions,options.versions);
  assert.equal((await apply(options,assert.fail)).status,'NOOP');
  assert.deepEqual(snapshot(),after);
  const changed = structuredClone(options);
  changed.source.messages[0][1] += 'x';
  await assert.rejects(apply(changed,assert.fail), { code: 'CONFLICT' });
  assert.deepEqual(snapshot(),after);
  await rollback(target,result.runId);
  assert.deepEqual(snapshot(),before);
});

test('Sync · changed target, corrupt backup, unmanaged file and escape refused without mutation', async t => {
  const { options, snapshot, target, root } = setup(t);
  const r = await apply(options, async () => Buffer.from('native'));
  async function refused(code) {
    const before = snapshot();
    await assert.rejects(rollback(target,r.runId), { code });
    assert.deepEqual(snapshot(),before);
  }
  fs.appendFileSync(r.file,'!');
  await refused('CONFLICT');
  fs.writeFileSync(r.file,'native');
  fs.writeFileSync(r.manifest,'{}');
  await refused('BAD_BACKUP');
  fs.unlinkSync(r.manifest);
  refused('BAD_BACKUP');
  fs.rmdirSync(path.dirname(r.manifest));
  const before = snapshot();
  await assert.rejects(apply(options,assert.fail), { code: 'CONFLICT' });
  await assert.rejects(rollback(target,'../unrelated'), { code: 'UNSAFE_PATH' });
  assert.throws(() => locate(target,path.join(root,'outside'),'dsh'), { code: 'UNSAFE_PATH' });
  assert.deepEqual(snapshot(),before);
});

test('Sync · lock contention, failed conversion, rename failure, junction and file limit', async t => {
  const { options, snapshot, target, root } = setup(t);
  const before = snapshot();
  await assert.rejects(apply(options,async () => {
    await assert.rejects(apply(options,assert.fail), { code: 'LOCKED' });
    throw Error('conversion');
  }), /conversion/);
  assert.deepEqual(snapshot(),before);
  const rename = fs.renameSync;
  t.mock.method(fs,'renameSync',(a,b) => {
    assert.equal(path.dirname(a),path.dirname(b));
    if (b.endsWith('.zstd')) throw Error('publish');
    return rename(a,b);
  });
  await assert.rejects(apply(options,async () => Buffer.from('x')),/publish/);
  assert.deepEqual(snapshot(),before);
  const other = path.join(root,'other');
  fs.mkdirSync(other);
  const linked = path.join(root,'linked');
  fs.symlinkSync(other,linked,'junction');
  await assert.rejects(apply({ ...options, target: linked },assert.fail), { code: 'UNSAFE_PATH' });
  assert.deepEqual(fs.readdirSync(other),[]);
  assert.throws(() => read(path.join(target,'unrelated'),1), { code: 'LIMIT' });
});
