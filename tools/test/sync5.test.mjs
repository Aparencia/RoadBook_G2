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
import { codexLog, utf8, verify } from '../lib/sync/model.mjs';

test.beforeEach(t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'r2-home-'));
  const values={HOME:home,USERPROFILE:home,DSH_HOME:path.join(home,'dsh'),CODEX_HOME:path.join(home,'cx')};
  const previous=Object.keys(values).map(key=>[key,process.env[key]]);
  Object.assign(process.env,values);
  t.mock.method(os,'homedir',()=>home);
  t.after(()=>{
    for(const [key,value] of previous) {
      if(value===undefined) delete process.env[key];
      else process.env[key]=value;
    }
    fs.rmSync(home,{recursive:true,force:true});
  });
});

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
  assert.equal((await execute(['doctor','--source-profile',src,'--target-profile',dst],host)).versions.codex,known.codex);
  const drift = {...host,inspect:()=>({...known,dsh:'unknown'})};
  await assert.rejects(run('plan',[],drift),{code:'UNSUPPORTED_VERSION'});
  assert.equal((await run('plan',['--allow-version'],drift)).experimental,true);
  await assert.rejects(execute(['doctor','--allow-version'],drift),{code:'ISOLATION_REQUIRED'});
  await assert.rejects(run('plan',['--allow-version'],{...host,inspect:()=>({...known,dsh:''})}),
    {code:'FORMAT_CHANGED'});
  await assert.rejects(run('plan',['--session',path.join(root,'escape')]),{code:'UNSAFE_PATH'});
  await assert.rejects(run('plan',['--cwd',dst]),{code:'CWD_MISMATCH'});
  assert.equal((await run('plan')).count,2);
  for (const bad of [source.messages.slice(1),source.messages.toReversed(),
    [['assistant','x'],source.messages[1]], [source.messages[0],['assistant','!']]]) {
    await assert.rejects(run('apply',[],{...host,convert:async (_,s,p)=>({
      bytes:Buffer.from('valid'),restored:{...s,id:p.targetId,messages:bad}
    })}),{code:'VERIFY_FAILED'});
    assert.deepEqual(fs.readdirSync(dst),[]);
  }
  for (const [patch,code] of [[{cwd:dst},'CWD_MISMATCH'],[{id:randomUUID()},'VERIFY_FAILED']]) {
    await assert.rejects(run('apply',[],{...host,convert:async (_,s,p)=>({
      bytes:Buffer.from('valid'),restored:{...s,id:p.targetId,...patch}
    })}),{code});
    assert.deepEqual(fs.readdirSync(dst),[]);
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


test('S1 configured temporary profiles are active',async t=>{
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'rb019-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const src=path.join(root,'src'), dst=path.join(root,'dst');
  fs.mkdirSync(src); fs.mkdirSync(dst);
  const old = process.env.DSH_HOME;
  try {
    process.env.DSH_HOME=src;
    await assert.rejects(execute(['doctor','--source-profile',src,'--target-profile',dst,'--allow-version'],
      {inspect:()=>known}),{code:'ISOLATION_REQUIRED'});
  } finally { if(old===undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME=old; }
});
test('S2 doctor states evidence limits',async()=>{
  const info = await execute(['doctor'],{inspect:()=>known});
  assert.equal(info.rootsConfirmed,false);
  assert.equal(info.codexRpc,'static-only');
});
test('N1 unrelated flags rejected',async()=>{
  for(const args of [['doctor','--session','x'],['rollback','--target-profile','x','--run','a','--cwd','x']])
    await assert.rejects(execute(args,{inspect:()=>known}),{code:'USAGE'});
});
test('S5 rehearsal records every operation',async()=>{
  const {rehearse} = await import('../sync-local.mjs');
  const log=[];
  await rehearse([],async ([cmd])=>({status:cmd==='plan'?'CREATE':cmd==='rollback'?'ROLLED_BACK':
    log.at(-1)?.status==='APPLIED'?'NOOP':'APPLIED',sourceDigest:'x',runId:'r',file:'f',versions:known}),r=>log.push(r));
  assert.deepEqual(log.map(r=>r.status),[...Array(3).fill(['CREATE','APPLIED','NOOP']).flat(),'ROLLED_BACK']);
  assert.ok(log.every(r=>r.exit===0 && r.versions.codex===known.codex));
});


test('S4 actual adapter with early completed, rewritten cold home, helper failures',async t=>{
  const {toCodex} = await import('../lib/sync/native.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'rb019-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const script = [
    "const fs=require('node:fs'), dir=process.env.CODEX_HOME+'/sessions';",
    "const calls=process.env.CODEX_HOME+'/calls.log';",
    "const id='11111111-1111-4111-8111-111111111111';",
    "function load(){return fs.readFileSync(dir+'/'+fs.readdirSync(dir,{recursive:true}).find(x=>x.endsWith('.jsonl')),'utf8').trim().split('\\n').map(JSON.parse)}",
    "const send=x=>console.log(JSON.stringify(x));",
    "require('node:readline').createInterface({input:process.stdin}).on('line',line=>{",
    " const q=JSON.parse(line); if(!q.id)return; let result={};",
    " switch(q.method){",
    " case 'initialize': break;",
    " case 'externalAgentConfig/detect': result={items:fs.readdirSync('.claude/projects/roadbook')};break;",
    " case 'externalAgentConfig/import': {",
    " const file=q.params.migrationItems[0].details.sessions[0].path;",
    " const [row]=fs.readFileSync(file,'utf8').trim().split('\\n').map(JSON.parse);",
    " fs.mkdirSync(dir); fs.writeFileSync(dir+'/rollout-'+id+'.jsonl',[{type:'session_meta',payload:{id,cwd:row.cwd}},{type:'response_item',payload:{type:'message',role:'user',content:[{type:'input_text',text:row.message.content[0].text}]}}].map(x=>JSON.stringify(x)).join('\\n'));",
    " result={importId:'job'}; send({method:'externalAgentConfig/import/completed',params:{...result,itemTypeResults:[{failures:[],successes:[{target:id}]}]}});break;}",
    " case 'thread/list': fs.appendFileSync(calls,'thread/list\\n'); result={data:[load()[0].payload]}; break;",
    " case 'thread/resume': fs.appendFileSync(calls,'thread/resume\\n'); {const [a,b]=load(); if(a.payload.id!==q.params.threadId)process.exit(1);",
    " result={thread:{...a.payload,turns:[{items:[{type:'userMessage',content:[{type:'text',text:b.payload.content[0].text}]}]}]}};break;}",
    " default:process.exit(2); } send({id:q.id,result});});"
  ].join('\n');
  fs.mkdirSync(path.join(root,'cold'));
  for(const dir of [root,path.join(root,'cold')]) fs.writeFileSync(path.join(dir,'app-server'),script);
  const source={id:randomUUID(),cwd:root,messages:[['user','中文'+randomUUID()]]};
  const targetId=randomUUID();
  const result=await toCodex({codex:process.execPath},source,{target:root,targetId,
    file:path.join(root,'sessions','rollout-'+targetId+'.jsonl'),time:new Date().toISOString()},root);
  verify(source,result.restored);
  assert.equal(result.restored.id,targetId);
  assert.equal(decode({direction:'codex-to-dsh'},result.bytes).id,targetId);
  for (const dir of [root,path.join(root,'cold')])
    assert.deepEqual(fs.readFileSync(path.join(dir,'cx','calls.log'),'utf8').trim().split('\n'),
      ['thread/list','thread/resume']);
  assert.throws(()=>decode({dsh:process.execPath},Buffer.from('bad')),{code:'FORMAT_CHANGED'});
  for (const omitted of ['first','cold']) {
    const dir=path.join(root,omitted+'-case');
    fs.mkdirSync(path.join(dir,'cold'),{recursive:true});
    for (const phase of ['first','cold']) {
      const dest=phase==='first'?dir:path.join(dir,'cold');
      fs.writeFileSync(path.join(dest,'app-server'),phase===omitted ?
        script.replace('data:[load()[0].payload]',"data:[{id:'different'}]") : script);
    }
    await assert.rejects(toCodex({codex:process.execPath},source,{target:dir,targetId,
      file:path.join(dir,'sessions','rollout-'+targetId+'.jsonl'),time:new Date().toISOString()},dir),
      {code:'NOT_LISTED'});
  }
  fs.writeFileSync(path.join(root,'app-server'),'process.exit(3)');
  await assert.rejects(server(process.execPath,root,assert.fail),{code:'HOST_DISCONNECTED'});
});


test('R2-M3 active and candidate junctions, parent and child aliases',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rb019-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const src=path.join(root,'src'), dst=path.join(root,'dst'), child=path.join(dst,'child');
  fs.mkdirSync(src); fs.mkdirSync(child,{recursive:true});
  const run=target=>execute(['doctor','--source-profile',src,'--target-profile',target,'--allow-version'],{inspect:()=>known});
  for (const physical of [dst,child,root]) {
    const alias=path.join(root,randomUUID());
    fs.symlinkSync(physical,alias,'junction');
    process.env.CODEX_HOME=alias;
    await assert.rejects(run(dst),{code:'ISOLATION_REQUIRED'});
    process.env.CODEX_HOME=physical;
    await assert.rejects(run(alias),{code:'ISOLATION_REQUIRED'});
    fs.unlinkSync(alias);
  }
});
test('R2-M4 plan and apply refuse nested rollout without writes',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rb019-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const src=path.join(root,'src'), dst=path.join(root,'dst');
  fs.mkdirSync(src); fs.mkdirSync(dst);
  const rows=[{type:'session_meta',payload:{id:randomUUID(),cwd:root}},{type:'response_item',
    payload:{type:'message',role:'assistant',phase:{attachment:'x'},content:[{type:'output_text',text:'ok'}]}}];
  fs.writeFileSync(path.join(src,'input'),rows.map(r=>JSON.stringify(r)).join('\n'));
  for(const cmd of ['plan','apply']) {
    await assert.rejects(execute([cmd,'--source-profile',src,'--target-profile',dst,
      '--direction','codex-to-dsh','--session','input'],{inspect:()=>known,decode,workspace:()=> 'w',convert:assert.fail}),
      {code:'UNSUPPORTED_CONTENT'});
    assert.deepEqual(fs.readdirSync(dst,{recursive:true}),[]);
  }
});

test('R3-M1 plan and apply refuse malformed thread settings and source',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rb019-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const src=path.join(root,'src'), dst=path.join(root,'dst');
  fs.mkdirSync(src); fs.mkdirSync(dst);
  const id=randomUUID(), cwd=root;
  const rows=[
    {type:'session_meta',payload:{id,cwd,source:'vscode'}},
    {type:'event_msg',payload:{type:'thread_settings_applied',thread_id:id,thread_settings:{
      model:'gpt-test',model_provider_id:'openai',approval_policy:'on-request',
      approvals_reviewer:'user',requested_approvals_reviewer:'user',
      permission_profile:{type:'managed',file_system:{type:'restricted',entries:[
        {path:{type:'special',value:{kind:'root'}},access:'read'}]},network:'restricted'},
      active_permission_profile:{id:':read-only'},cwd,runtime_workspace_roots:[cwd],
      collaboration_mode:{mode:'default',settings:{model:'gpt-test',reasoning_effort:null,
        developer_instructions:null}},
      disabled_plugin_ids:[],guardian_retention:{assistant_record_bytes:3600,user_record_bytes:3600},
    }}},
    {type:'response_item',payload:{type:'message',role:'user',
      content:[{type:'input_text',text:'hello'}]}},
  ];
  const host={inspect:()=>known,decode:(_,b)=>codexLog(utf8(b)),workspace:()=> '--test--',
    convert:assert.fail};
  const args=(cmd)=>[cmd,'--source-profile',src,'--target-profile',dst,
    '--direction','codex-to-dsh','--session','input'];
  fs.writeFileSync(path.join(src,'input'),rows.map(r=>JSON.stringify(r)).join('\n'));
  const valid=await execute(args('plan'),host);
  assert.equal(valid.status,'CREATE'); assert.equal(valid.count,1);
  assert.deepEqual(fs.readdirSync(dst),[]);
  const cases=[];
  const ts=rows[1].payload.thread_settings;
  for(const [field,value] of [['permission_profile',{attachment:'x'}],
    ['guardian_retention',[1]],['runtime_workspace_roots',{'roots':[cwd]}],
    ['collaboration_mode',{mode:'default',settings:{model:{x:1}}}]]){
    const bad=structuredClone(rows);
    bad[1].payload.thread_settings={...ts,[field]:value};
    cases.push([field+' '+JSON.stringify(value),bad]);
  }
  for(const source of [false,0,'']){
    const bad=structuredClone(rows); bad[0].payload.source=source;
    cases.push(['source '+JSON.stringify(source),bad]);
  }
  for(const [label,bad] of cases){
    fs.writeFileSync(path.join(src,'input'),bad.map(r=>JSON.stringify(r)).join('\n'));
    for(const cmd of ['plan','apply']){
      await assert.rejects(execute(args(cmd),host),{code:'UNSUPPORTED_CONTENT'},label+' '+cmd);
      assert.deepEqual(fs.readdirSync(dst),[],label+' '+cmd);
    }
  }
});
