import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { apply, plan, rollback, read, locate, targetId } from '../lib/sync/store.mjs';
import { protectedDelete } from '../lib/sync/guard.mjs';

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
  await refused('BAD_BACKUP');
  fs.rmdirSync(path.dirname(r.manifest));
  const before = snapshot();
  await assert.rejects(apply(options,assert.fail), { code: 'CONFLICT' });
  await assert.rejects(rollback(target,'../unrelated'), { code: 'UNSAFE_PATH' });
  assert.throws(() => locate(target,path.join(root,'outside'),'dsh'), { code: 'UNSAFE_PATH' });
  assert.deepEqual(snapshot(),before);
});

test('Sync · lock contention, failed conversion, publication failure, junction and file limit', async t => {
  const { options, snapshot, target, root } = setup(t);
  const before = snapshot();
  await assert.rejects(apply(options,async () => {
    await assert.rejects(apply(options,assert.fail), { code: 'LOCKED' });
    throw Error('conversion');
  }), /conversion/);
  assert.deepEqual(snapshot(),before);
  const rename = fs.linkSync;
  t.mock.method(fs,'linkSync',(a,b) => {
    assert.equal(path.dirname(a),path.dirname(b));
    if (b.endsWith('.zstd')) throw Error('publish');
    return rename(a,b);
  });
  await assert.rejects(apply(options,async () => Buffer.from('x')),/publish/);
  assert.deepEqual(snapshot(),before);
  assert.deepEqual(fs.readdirSync(target),['unrelated']);
  const other = path.join(root,'other');
  fs.mkdirSync(other);
  const linked = path.join(root,'linked');
  fs.symlinkSync(other,linked,'junction');
  await assert.rejects(apply({ ...options, target: linked },assert.fail), { code: 'UNSAFE_PATH' });
  assert.deepEqual(fs.readdirSync(other),[]);
  assert.throws(() => read(path.join(target,'unrelated'),1), { code: 'LIMIT' });
});


import { sha } from '../lib/sync/model.mjs';
const native = async () => Buffer.from('native');
test('M1 late creator wins at both publication points', async t => {
  const {options,target} = setup(t);
  let suffix, occupied;
  for (const key of ['renameSync','linkSync']) {
    const original = fs[key];
    t.mock.method(fs,key,(a,b)=>{
      if (b.endsWith(suffix)) fs.writeFileSync(occupied=b,'third',{flag:'wx'});
      return original(a,b);
    });
  }
  for (suffix of ['.zstd','manifest.json']) {
    await assert.rejects(apply(options,native),{code:'CONFLICT'});
    assert.equal(fs.readFileSync(occupied,'utf8'),'third');
    assert.ok(!fs.readdirSync(target,{recursive:true}).some(x=>x.endsWith('.tmp')));
    fs.unlinkSync(occupied);
  }
});
for (const phase of ['rename','manifest','denied','replace','restore']) test('M2 rollback window '+phase,async t=>{
  const {target,options,snapshot} = setup(t);
  const r = await apply(options,native), before = snapshot();
  const rename = fs.renameSync, unlink = fs.unlinkSync;
  t.mock.method(fs,'renameSync',(a,b)=>{
    if (a===r.file && phase==='rename') fs.appendFileSync(a,'!');
    if (a===r.file && phase==='replace') {
      fs.renameSync(a+'.replacement',a);
    }
    return rename(a,b);
  });
  if (phase==='replace') fs.writeFileSync(r.file+'.replacement','native');
  if (phase==='restore') t.mock.method(fs,'linkSync',()=>{throw Error('blocked');});
  t.mock.method(fs,'unlinkSync',f=>{
    if (f===r.manifest) {
      if (phase==='manifest') fs.appendFileSync(r.file,'!');
      if (phase==='denied' || phase==='restore') throw Object.assign(Error('deny'),{code:'EPERM'});
    }
    return unlink(f);
  });
  await assert.rejects(rollback(target,r.runId),{code:phase==='restore'?'RECOVERY_REQUIRED':phase==='denied'?'EPERM':'CONFLICT'});
  assert.ok(fs.existsSync(r.manifest));
  if (phase==='denied') assert.deepEqual(snapshot(),before);
  else if (phase==='replace') assert.equal(fs.readFileSync(r.file,'utf8'),'native');
  else if (phase==='restore') assert.ok(snapshot().some(([f])=>f.endsWith('.held')));
  else assert.ok(fs.readFileSync(r.file,'utf8').endsWith('!'));
});
test('M3 unlock failure preserves committed outcome',async t=>{
  const {target,options} = setup(t);
  const unlink = fs.unlinkSync;
  t.mock.method(fs,'unlinkSync',f=>{
    if(f.endsWith('.lock')) throw Error('deny');
    unlink(f);
  });
  const r = await apply(options,native);
  assert.equal(r.warning,'LOCK_RETAINED');
  assert.equal(r.status,'APPLIED');
  assert.equal(fs.readFileSync(r.file,'utf8'),'native');
  unlink(r.lock);
  const back = await rollback(target,r.runId);
  assert.equal(back.warning,'LOCK_RETAINED');
  assert.equal(back.status,'ROLLED_BACK');
  assert.ok(fs.existsSync(back.lock) && !fs.existsSync(r.file) && !fs.existsSync(r.manifest));
});
test('M4 same identity blocks other generations',async t=>{
  const {options,snapshot} = setup(t);
  const dir = path.dirname(plan(options).file);
  fs.mkdirSync(dir,{recursive:true});
  for (const name of ['session.v4.jsonl','session.v9.unknown','other']) {
    const f = path.join(dir,name);
    fs.writeFileSync(f,'third');
    const before = snapshot();
    await assert.rejects(apply(options,native),{code:'CONFLICT'});
    assert.deepEqual(snapshot(),before);
    fs.unlinkSync(f);
  }
});
test('M5 resigned manifest cannot escape sessions',async t=>{
  const {target,options,snapshot} = setup(t);
  const r = await apply(options,native);
  const {checksum,...m} = JSON.parse(fs.readFileSync(r.manifest));
  m.file = path.join(target,r.targetId,path.basename(r.file));
  fs.mkdirSync(path.dirname(m.file));
  fs.writeFileSync(m.file,'third');
  m.digest = sha('third');
  for(const workspace of ['..','a/../b','.','nul','x ','x.','x?']) {
    m.workspace = workspace;
    fs.writeFileSync(r.manifest,JSON.stringify({...m,checksum:sha(JSON.stringify(m))}));
    const before = snapshot();
    await assert.rejects(rollback(target,r.runId),{code:'UNSAFE_PATH'});
    assert.deepEqual(snapshot(),before);
  }
});


const denied = () => { throw Object.assign(Error('denied'),{code:'EPERM'}); };
test('R2-M1 outstanding writer survives refused deletion',async t=>{
  const {target,options}=setup(t), r=await apply(options,native);
  const fd=fs.openSync(r.file,'a'), unlink=fs.unlinkSync;
  let wrote=false;
  function append() { fs.writeSync(fd,'!'); fs.fsyncSync(fd); wrote=true; }
  t.mock.method(fs,'unlinkSync',f=>{
    if(f.endsWith('.held') && !wrote) append();
    return unlink(f);
  });
  try {
    await assert.rejects(rollback(target,r.runId),{code:'CONFLICT'});
    if (!wrote) append();
  } finally { fs.closeSync(fd); }
  assert.equal(fs.readFileSync(r.file,'utf8'),'native!');
  assert.ok(fs.existsSync(r.manifest));
});
test('R2-M2 failed held delete and failed manifest republish retain retry copy',async t=>{
  const {target,options}=setup(t), r=await apply(options,native);
  const unlink=fs.unlinkSync, link=fs.linkSync;
  let fault=true;
  t.mock.method(fs,'unlinkSync',f=>{
    if (fault && f.endsWith('.held')) {fault=false;denied();}
    unlink(f);
  });
  t.mock.method(fs,'linkSync',(a,b)=>b===r.manifest?denied():link(a,b));
  await assert.rejects(rollback(target,r.runId),e=>e.code==='RECOVERY_REQUIRED' &&
    e.primary==='EPERM' && e.runId===r.runId && fs.existsSync(e.recovery));
  assert.equal(fs.readFileSync(r.file,'utf8'),'native');
  t.mock.restoreAll();
  assert.equal((await rollback(target,r.runId)).status,'ROLLED_BACK');
  assert.equal(fs.existsSync(path.dirname(r.manifest)),false);
});
test('R2-M2 apply abort retains explicit recovery and retry',async t=>{
  const {target,options,snapshot}=setup(t), before=snapshot();
  const unlink=fs.unlinkSync, link=fs.linkSync;
  t.mock.method(fs,'linkSync',(a,b)=>b.endsWith('.zstd')?denied():link(a,b));
  t.mock.method(fs,'unlinkSync',f=>f.endsWith('manifest.json')?denied():unlink(f));
  let id;
  await assert.rejects(apply(options,native),e=>{
    id=e.runId;
    return e.code==='RECOVERY_REQUIRED' && e.primary==='CONFLICT' && fs.existsSync(e.manifest);
  });
  t.mock.restoreAll();
  await rollback(target,id);
  assert.deepEqual(snapshot(),before);
});
test('R2-M5 registration race compensates only our generation',async t=>{
  const {options,snapshot}=setup(t), link=fs.linkSync;
  t.mock.method(fs,'linkSync',(a,b)=>{
    if(b.endsWith('.zstd')) fs.writeFileSync(b.slice(0,-5),'third',{flag:'wx'});
    link(a,b);
  });
  await assert.rejects(apply(options,native),{code:'CONFLICT'});
  assert.deepEqual(snapshot().map(([f,b])=>[path.basename(f),Buffer.from(b,'hex').toString()]),
    [['session.v4.jsonl','third'],['unrelated','keep']]);
});
test('R2-S1 primary failure and combined cleanup warnings',async t=>{
  const {target,options}=setup(t), unlink=fs.unlinkSync;
  t.mock.method(fs,'unlinkSync',f=>f.endsWith('.lock') || (f.includes('.zstd.') && f.endsWith('.tmp'))?denied():unlink(f));
  await assert.rejects(apply(options,async()=>{throw Object.assign(Error('host'),{code:'HOST_PROTOCOL'});}),
    e=>e.code==='HOST_PROTOCOL' && e.cleanup[0].code==='EPERM' && fs.existsSync(e.lock));
  unlink(path.join(target,'.roadbook-sync.lock'));
  const r=await apply(options,native);
  assert.equal(r.status,'APPLIED');
  assert.deepEqual(r.warnings,['TEMP_RETAINED','LOCK_RETAINED']);
  for(const file of [r.temp,r.lock,r.file,r.manifest]) assert.ok(fs.existsSync(file));
  unlink(r.temp); unlink(r.lock);
  assert.equal((await apply(options,assert.fail)).status,'NOOP');
});


test('R2-S1 CLI JSON preserves primary and committed cleanup states',async t=>{
  const {cli}=await import('../sync.mjs');
  const {target,root,options}=setup(t);
  const src=path.join(root,'src');
  fs.mkdirSync(src);
  fs.writeFileSync(path.join(src,'input'),'x');
  const homes={HOME:root,USERPROFILE:root,DSH_HOME:path.join(root,'dsh'),CODEX_HOME:path.join(root,'cx')};
  const previous=Object.keys(homes).map(key=>[key,process.env[key]]);
  Object.assign(process.env,homes);
  t.mock.method(os,'homedir',()=>root);
  t.after(()=>{
    for(const [key,value] of previous) {
      if(value===undefined) delete process.env[key];
      else process.env[key]=value;
    }
  });
  const args=['apply','--json','--direction',options.direction,'--source-profile',src,
    '--target-profile',target,'--session','input','--allow-version'];
  const host={inspect:()=>options.versions,workspace:()=>options.workspace,decode:()=>options.source,
    convert:()=>{throw Object.assign(Error('host'),{code:'HOST_PROTOCOL'});}};
  const unlink=fs.unlinkSync;
  t.mock.method(fs,'unlinkSync',f=>f.endsWith('.lock') || (f.includes('.zstd.') && f.endsWith('.tmp'))?denied():unlink(f));
  let result;
  const run=()=>cli(args,host,line=>{result=JSON.parse(line);});
  assert.equal(await run(),1);
  assert.equal(result.code,'HOST_PROTOCOL');
  assert.equal(result.cleanup[0].code,'EPERM');
  unlink(result.lock);
  host.convert=(_,s,p)=>({bytes:Buffer.from('native'),restored:{...s,id:p.targetId}});
  assert.equal(await run(),0);
  assert.deepEqual(result.warnings,['TEMP_RETAINED','LOCK_RETAINED']);
  unlink(result.temp); unlink(result.lock);
  t.mock.restoreAll();
  assert.equal(await run(),0);
  assert.equal(result.status,'NOOP');
});
test('R2-M1 new writer is denied during final unlink',async t=>{
  const {target,options}=setup(t), r=await apply(options,native);
  const unlink=fs.unlinkSync;
  let checked=false;
  t.mock.method(fs,'unlinkSync',f=>{
    if (f.endsWith('.held')) {
      assert.throws(()=>fs.appendFileSync(f,'!'),e=>['EBUSY','EPERM','EACCES'].includes(e.code));
      checked=true;
    }
    unlink(f);
  });
  assert.equal((await rollback(target,r.runId)).status,'ROLLED_BACK');
  assert.ok(checked);
});

for(const when of ['before','after']) test('R3-M2 dsh-to-codex rejects same-ID generation '+when,async t=>{
  const {target,options,snapshot}=setup(t);
  const o={...options,direction:'dsh-to-codex'}; delete o.workspace;
  const id=targetId('dsh-to-codex',options.source.id), link=fs.linkSync;
  let sibling;
  t.mock.method(fs,'linkSync',(a,b)=>{
    if(b.endsWith('.jsonl')){
      const sib=path.join(path.dirname(b),'rollout-1999-01-01T00-00-00-'+id+'.jsonl');
      if(when==='before'){ fs.writeFileSync(sib,'third',{flag:'wx'}); sibling=sib; link(a,b); }
      else { link(a,b); fs.writeFileSync(sib,'third',{flag:'wx'}); sibling=sib; }
      return;
    }
    return link(a,b);
  });
  await assert.rejects(apply(o,native),{code:'CONFLICT'});
  t.mock.restoreAll();
  assert.ok(sibling && fs.readFileSync(sibling,'utf8')==='third');
  assert.equal(fs.existsSync(path.join(target,'.roadbook-sync')),false);
  assert.deepEqual(snapshot().map(([f,b])=>[path.basename(f),Buffer.from(b,'hex').toString()]).sort(),
    [[path.basename(sibling),'third'],['unrelated','keep']].sort());
});

async function recoveryOnly(options){
  const r=await apply(options,native);
  fs.copyFileSync(r.manifest,r.manifest+'.recovery');
  fs.unlinkSync(r.manifest);
  return r;
}
test('R3-S1 recovery replay ignores no temp and retries to completion',async t=>{
  const {target,options,snapshot}=setup(t), before=snapshot();
  const r=await recoveryOnly(options), unlink=fs.unlinkSync;
  let tempFault=true;
  t.mock.method(fs,'unlinkSync',f=>{
    if(tempFault && f.includes('manifest.json.') && f.endsWith('.tmp')){tempFault=false;denied();}
    return unlink(f);
  });
  const back=await rollback(target,r.runId);
  t.mock.restoreAll();
  assert.equal(back.status,'ROLLED_BACK');
  assert.equal(fs.existsSync(r.file),false);
  assert.equal(fs.existsSync(path.dirname(r.manifest)),false);
  assert.deepEqual(snapshot(),before);
});
test('R3-S1 recovery replay reports persistent temp residue then succeeds on retry',async t=>{
  const {target,options}=setup(t);
  const r=await recoveryOnly(options), unlink=fs.unlinkSync;
  t.mock.method(fs,'unlinkSync',f=>{
    if(f.includes('manifest.json.') && f.endsWith('.tmp')) denied();
    return unlink(f);
  });
  let err;
  await assert.rejects(rollback(target,r.runId),e=>{err=e;return e.code==='RECOVERY_REQUIRED';});
  assert.equal(err.primary,'EPERM');
  assert.ok(err.warnings?.includes('TEMP_RETAINED'));
  assert.ok(typeof err.temp==='string' && err.temp.endsWith('.tmp') && fs.existsSync(err.temp));
  assert.ok(err.cleanup.some(c=>c.file===err.temp && c.code==='EPERM'));
  assert.equal(err.manifest,r.manifest);
  assert.equal(err.recovery,r.manifest+'.recovery');
  assert.ok('held' in err);
  t.mock.restoreAll();
  const back=await rollback(target,r.runId);
  t.mock.restoreAll();
  assert.equal(back.status,'ROLLED_BACK');
  assert.equal(fs.existsSync(path.dirname(r.manifest)),false);
});
test('R3-S2 temp cleanup failure plus post-publish conflict compensates',async t=>{
  const {target,options,snapshot}=setup(t);
  const link=fs.linkSync, unlink=fs.unlinkSync;
  let ownFile,sibling,tempFault=true;
  t.mock.method(fs,'linkSync',(a,b)=>{
    if(b.endsWith('.zstd')){ ownFile=b; sibling=b.slice(0,-5); fs.writeFileSync(sibling,'third',{flag:'wx'}); }
    return link(a,b);
  });
  t.mock.method(fs,'unlinkSync',f=>{
    if(tempFault && f.includes('.zstd.') && f.endsWith('.tmp')){tempFault=false;denied();}
    return unlink(f);
  });
  await assert.rejects(apply(options,native),{code:'CONFLICT'});
  t.mock.restoreAll();
  assert.ok(ownFile && sibling);
  assert.equal(fs.readFileSync(sibling,'utf8'),'third');
  assert.equal(fs.existsSync(ownFile),false);
  assert.equal(fs.existsSync(path.join(target,'.roadbook-sync')),false);
  assert.deepEqual(snapshot().map(([f,b])=>[path.basename(f),Buffer.from(b,'hex').toString()]).sort(),
    [[path.basename(sibling),'third'],['unrelated','keep']].sort());
});
test('R3-S2 persistent temp residue reports recovery paths and retry rollback',async t=>{
  const {target,options,snapshot}=setup(t);
  const link=fs.linkSync, unlink=fs.unlinkSync;
  let ownFile,sibling;
  t.mock.method(fs,'linkSync',(a,b)=>{
    if(b.endsWith('.zstd')){ ownFile=b; sibling=b.slice(0,-5); fs.writeFileSync(sibling,'third',{flag:'wx'}); }
    return link(a,b);
  });
  t.mock.method(fs,'unlinkSync',f=>{
    if(f.includes('.zstd.') && f.endsWith('.tmp')) denied();
    return unlink(f);
  });
  let err;
  await assert.rejects(apply(options,native),e=>{err=e;return e.code==='RECOVERY_REQUIRED';});
  t.mock.restoreAll();
  assert.equal(err.primary,'CONFLICT');
  assert.ok(err.temp && err.temp.endsWith('.tmp') && fs.existsSync(err.temp));
  assert.ok(err.recovery && fs.existsSync(err.recovery));
  assert.ok('held' in err);
  assert.ok(err.cleanup.some(c=>c.file===err.temp && c.code==='EPERM'));
  assert.equal(fs.readFileSync(sibling,'utf8'),'third');
  assert.ok(fs.existsSync(ownFile));
  const back=await rollback(target,err.runId);
  t.mock.restoreAll();
  assert.equal(back.status,'ROLLED_BACK');
  assert.equal(fs.existsSync(ownFile),false);
  assert.equal(fs.existsSync(path.join(target,'.roadbook-sync')),false);
  assert.deepEqual(snapshot().map(([f,b])=>[path.basename(f),Buffer.from(b,'hex').toString()]).sort(),
    [[path.basename(sibling),'third'],['unrelated','keep']].sort());
});
test('R3-S3 cleanup lists run directory and plan skips residue',async t=>{
  const {target,options,snapshot}=setup(t), before=snapshot();
  const r=await apply(options,native), unlink=fs.unlinkSync;
  let fault=true;
  t.mock.method(fs,'unlinkSync',f=>{
    if(fault && f.endsWith('manifest.json.recovery')){fault=false;denied();}
    return unlink(f);
  });
  const back=await rollback(target,r.runId);
  t.mock.restoreAll();
  assert.equal(back.status,'ROLLED_BACK');
  assert.ok(back.warnings?.includes('RECOVERY_RETAINED'));
  assert.ok(back.cleanup.some(c=>c.directory && c.file===path.dirname(r.manifest)));
  const recoveryFile=back.cleanup.find(c=>c.file.endsWith('.recovery')).file;
  assert.ok(fs.existsSync(recoveryFile));
  unlink(recoveryFile);
  assert.deepEqual(snapshot(),before);
  assert.ok(fs.existsSync(path.dirname(r.manifest)));
  assert.equal(plan(options).status,'CREATE');
  fs.rmdirSync(path.dirname(r.manifest));
  assert.equal(plan(options).status,'CREATE');
  await assert.rejects(rollback(target,r.runId),{code:'BAD_BACKUP'});
});
test('R3-S3 aborted manifest temp lists directory and plan recovers',async t=>{
  const {target,options}=setup(t), unlink=fs.unlinkSync;
  let fault=true;
  t.mock.method(fs,'unlinkSync',f=>{
    if(fault && f.includes('manifest.json.') && f.endsWith('.tmp')){fault=false;denied();}
    return unlink(f);
  });
  let err;
  await assert.rejects(apply(options,native),e=>{err=e;return e.code==='TEMP_RETAINED';});
  t.mock.restoreAll();
  assert.ok(err.temp && fs.existsSync(err.temp));
  const dir=path.dirname(err.temp);
  assert.ok(err.cleanup.some(c=>c.file===err.temp));
  assert.ok(err.cleanup.some(c=>c.directory && c.file===dir));
  unlink(err.temp);
  assert.equal(plan(options).status,'CREATE');
  fs.rmdirSync(dir);
  assert.equal(plan(options).status,'CREATE');
});
test('R3-N1 missing or invalid SystemRoot yields stable PROTECTION_UNAVAILABLE',async t=>{
  const {target,options,snapshot}=setup(t);
  const file=path.join(target,'guard-file'); fs.writeFileSync(file,'guard');
  const root=process.env.SystemRoot;
  t.after(()=>{ if(root===undefined) delete process.env.SystemRoot; else process.env.SystemRoot=root; });
  for(const value of [undefined,'','relative-root']){
    if(value===undefined) delete process.env.SystemRoot; else process.env.SystemRoot=value;
    await assert.rejects(protectedDelete(file,()=>fs.unlinkSync(file)),{code:'PROTECTION_UNAVAILABLE'});
    assert.equal(fs.readFileSync(file,'utf8'),'guard');
  }
  const r=await apply(options,native), after=snapshot();
  delete process.env.SystemRoot;
  await assert.rejects(rollback(target,r.runId),{code:'PROTECTION_UNAVAILABLE'});
  assert.equal(fs.readFileSync(r.file,'utf8'),'native');
  assert.ok(fs.existsSync(r.manifest));
  assert.deepEqual(snapshot(),after);
  process.env.SystemRoot=root;
  assert.equal((await rollback(target,r.runId)).status,'ROLLED_BACK');
});
test('R3-N2 manifest restore failure keeps raw EPERM and destination path',async t=>{
  const {target,options}=setup(t), r=await apply(options,native);
  const unlink=fs.unlinkSync, link=fs.linkSync;
  let heldFault=true;
  t.mock.method(fs,'unlinkSync',f=>{
    if(heldFault && f.endsWith('.held')){heldFault=false;denied();}
    return unlink(f);
  });
  t.mock.method(fs,'linkSync',(a,b)=>{
    if(b===r.manifest) throw Object.assign(Error('denied'),{code:'EPERM',path:a,dest:b});
    return link(a,b);
  });
  let err;
  await assert.rejects(rollback(target,r.runId),e=>{err=e;return e.code==='RECOVERY_REQUIRED';});
  t.mock.restoreAll();
  assert.equal(err.primary,'EPERM');
  assert.ok(err.recovery===r.manifest+'.recovery' && fs.existsSync(err.recovery));
  assert.ok(err.cleanup.some(c=>c.code==='EPERM' && c.file===r.manifest),JSON.stringify(err.cleanup));
  assert.equal((await rollback(target,r.runId)).status,'ROLLED_BACK');
});
test('R3-N2 recovery manifest replay failure keeps raw EPERM and path',async t=>{
  const {target,options}=setup(t), r=await recoveryOnly(options);
  const link=fs.linkSync;
  t.mock.method(fs,'linkSync',(a,b)=>{
    if(b===r.manifest) throw Object.assign(Error('denied'),{code:'EPERM',path:a,dest:b});
    return link(a,b);
  });
  let err;
  await assert.rejects(rollback(target,r.runId),e=>{err=e;return e.code==='RECOVERY_REQUIRED';});
  t.mock.restoreAll();
  assert.equal(err.primary,'EPERM');
  assert.equal(err.manifest,r.manifest);
  assert.equal(err.recovery,r.manifest+'.recovery');
  assert.ok(err.cleanup.some(c=>c.code==='EPERM' && c.file===r.manifest),JSON.stringify(err.cleanup));
  assert.equal(fs.readFileSync(r.file,'utf8'),'native');
  assert.equal((await rollback(target,r.runId)).status,'ROLLED_BACK');
});
test('R3-N4 CLI failure envelope includes warning and note hint',async t=>{
  const {cli}=await import('../sync.mjs');
  const {target,root,options}=setup(t);
  const src=path.join(root,'src'); fs.mkdirSync(src);
  fs.writeFileSync(path.join(src,'input'),'x');
  const homes={HOME:root,USERPROFILE:root,DSH_HOME:path.join(root,'dsh'),CODEX_HOME:path.join(root,'cx')};
  const previous=Object.keys(homes).map(key=>[key,process.env[key]]);
  Object.assign(process.env,homes);
  t.mock.method(os,'homedir',()=>root);
  t.after(()=>{
    for(const [key,value] of previous){
      if(value===undefined) delete process.env[key];
      else process.env[key]=value;
    }
  });
  const host={inspect:()=>options.versions,workspace:()=>options.workspace,decode:()=>options.source,
    convert:()=>{throw Object.assign(Error('host'),{code:'HOST_PROTOCOL'});}};
  const unlink=fs.unlinkSync;
  t.mock.method(fs,'unlinkSync',f=>f.endsWith('.lock')?denied():unlink(f));
  let result;
  const code=await cli(['apply','--json','--direction',options.direction,'--source-profile',src,
    '--target-profile',target,'--session','input','--allow-version'],host,line=>{result=JSON.parse(line);});
  t.mock.restoreAll();
  assert.equal(code,1);
  assert.equal(result.code,'HOST_PROTOCOL');
  assert.deepEqual(result.warnings,['LOCK_RETAINED']);
  assert.equal(result.warning,'LOCK_RETAINED');
  assert.equal(result.hint,'停止后续操作，保全清单和残留文件，人工核查路径及锁归属');
  assert.ok(result.cleanup.some(c=>c.file===result.lock && c.code==='EPERM'));
  unlink(result.lock);
});
