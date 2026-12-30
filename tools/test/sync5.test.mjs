import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { execute, known } from '../sync.mjs';
import { server, decode } from '../lib/sync/native.mjs';
import { archive } from '../lib/sync/archive.mjs';
import { verify } from '../lib/sync/model.mjs';

test('Sync CLI · JSON missing dependency without host startup', () => {
  const r = spawnSync(process.execPath,['tools/sync.mjs','doctor','--json','--dsh','missing.exe','--codex','missing.exe']);
  assert.equal(r.status,1);
  assert.equal(JSON.parse(r.stdout).code,'DEPENDENCY_MISSING');
});

test('Sync CLI · isolated plans, versions, refusal snapshots and both directions', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'rb019-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const src = path.join(root,'src'), dst = path.join(root,'dst');
  fs.mkdirSync(src); fs.mkdirSync(dst);
  const source = { id: randomUUID(), cwd: root, messages: [['user','中文 '+randomUUID()],['assistant','```js\n42\n```']] };
  const file = path.join(src,'sample');
  fs.writeFileSync(file,JSON.stringify(source));
  const host = {
    inspect: () => known,
    decode: (_,b) => JSON.parse(b),
    workspace: () => '--test--',
    convert: async (_,s,p) => {
      const bytes = Buffer.from(JSON.stringify({...s,id:p.targetId}));
      return { bytes, restored: JSON.parse(bytes) };
    }
  };
  const args = ['--source-profile',src,'--target-profile',dst,'--direction','dsh-to-codex','--session',file];
  const run = (cmd,extra=[],h=host) => execute([cmd,...args,...extra],h);
  assert.equal((await run('doctor')).versions.codex,known.codex);
  const drift = {...host,inspect:()=>({...known,dsh:'unknown'})};
  await assert.rejects(run('plan',[],drift),{code:'UNSUPPORTED_VERSION'});
  assert.equal((await run('plan',['--allow-version'],drift)).experimental,true);
  await assert.rejects(execute(['doctor','--allow-version'],drift),{code:'ISOLATION_REQUIRED'});
  await assert.rejects(run('doctor',['--allow-version'],{...host,inspect:()=>({...known,dsh:''})}),
    {code:'FORMAT_CHANGED'});
  await assert.rejects(run('plan',['--session',path.join(root,'escape')]),{code:'UNSAFE_PATH'});
  await assert.rejects(run('plan',['--cwd',dst]),{code:'CWD_MISMATCH'});
  assert.equal((await run('plan')).count,2);
  for (const bad of [source.messages.slice(1),source.messages.toReversed(),
    [['assistant','x'],source.messages[1]], [source.messages[0],['assistant','!']]]) {
    await assert.rejects(run('apply',[],{...host,convert:async()=>({restored:{...source,messages:bad}})}));
  }
  fs.writeFileSync(file,JSON.stringify({...source,messages:[['tool','x']]}));
  await assert.rejects(run('plan'),{code:'UNSUPPORTED_CONTENT'});
  fs.writeFileSync(file,JSON.stringify(source));
  assert.deepEqual(fs.readdirSync(dst),[]);
  await assert.rejects(run('apply',[],{...host,convert:async (...params)=>{
    fs.appendFileSync(file,' ');
    return host.convert(...params);
  }}),{code:'SOURCE_CHANGED'});
  assert.deepEqual(fs.readdirSync(dst),[]);
  for (const direction of ['dsh-to-codex','codex-to-dsh']) {
    args[5]=direction;
    const r = await run('apply');
    verify(source,JSON.parse(fs.readFileSync(r.file)));
    assert.equal((await run('apply')).status,'NOOP');
    await execute(['rollback','--target-profile',dst,'--run',r.runId],host);
    assert.ok(!fs.existsSync(r.file));
  }
});


test('Sync · cold fake RPC, isolated home and native rollout / ZIP boundaries', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'rb019-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.writeFileSync(path.join(root,'app-server'),[
    "const fs = require('node:fs');",
    "const file = process.env.CODEX_HOME+'/saved';",
    "require('node:readline').createInterface({input:process.stdin}).on('line',line=>{",
    " const {id,method,params} = JSON.parse(line); if (!id) return;",
    " if (method === 'externalAgentConfig/import') fs.writeFileSync(file,JSON.stringify(params));",
    " const result = method === 'thread/resume' ? JSON.parse(fs.readFileSync(file)) : process.env.HOME;",
    " console.log(JSON.stringify({id,result}));",
    "});"
  ].join('\n'));
  const msg = {role:'user',content:[{type:'input_text',text:'中文'+randomUUID()}]};
  const header = {id:randomUUID(),cwd:root};
  const raw = Buffer.from(JSON.stringify({type:'session_meta',payload:header})+'\n'+
    JSON.stringify({type:'response_item',payload:{...msg,type:'message'}}));
  const session = decode({direction:'codex-to-dsh'},raw);
  const zip = archive(session.messages,new Date().toISOString());
  assert.equal(zip.readUInt32LE(),0x04034b50);
  assert.ok(zip.includes(msg.content[0].text));
  assert.equal(await server(process.execPath,root,call=>call('externalAgentConfig/import',session)),root);
  verify(session,await server(process.execPath,root,call=>call('thread/resume',{})));
});
