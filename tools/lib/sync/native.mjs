import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { check, codexLog, resumed, verify, utf8, json } from './model.mjs';
import { locate, read } from './store.mjs';
import { archive } from './archive.mjs';

const helper = fileURLToPath(new URL('./dsh.mjs',import.meta.url));
function sandbox(root) {
  const proxy = 'http://127.0.0.1:1';
  const { SystemRoot, PATH, ComSpec } = process.env;
  return { SystemRoot, PATH, ComSpec, HOME:root, USERPROFILE:root, APPDATA:root, LOCALAPPDATA:root,
    TEMP:root,TMP:root,DSH_HOME:path.join(root,'dsh'),CODEX_HOME:path.join(root,'cx'),
    CLAUDE_CONFIG_DIR:path.join(root,'.claude'),HTTP_PROXY:proxy,HTTPS_PROXY:proxy,ALL_PROXY:proxy,
    CODEX_SANDBOX_NETWORK_DISABLED:'1',DO_NOT_TRACK:'1' };
}
function invoke(exe,args,input,cwd) {
  const env = sandbox(cwd ?? path.join(os.tmpdir(),'rb019-'+randomUUID()));
  if (input) env.ELECTRON_RUN_AS_NODE = '1';
  const r = spawnSync(exe,args,{input,env,cwd:cwd ?? import.meta.dirname,windowsHide:true,
    timeout:25000,maxBuffer:16*1024*1024});
  check(r.status === 0,r.error?.code === 'ENOENT' ? 'DEPENDENCY_MISSING' : 'FORMAT_CHANGED');
  return utf8(r.stdout).trim();
}
function dsh(info,request,dir) {
  const reply = json(invoke(info.dsh,[helper],JSON.stringify(request),dir));
  check(!reply.error && reply.result != null,reply.error ?? 'FORMAT_CHANGED');
  return reply.result;
}
export function inspect(info) {
  for (const f of [info.dsh,info.codex])
    check(fs.statSync(f,{throwIfNoEntry:false})?.isFile(),'DEPENDENCY_MISSING');
  const version = invoke(info.codex,['--version']).match(/^codex-cli (\S+)$/)?.[1];
  check(version,'FORMAT_CHANGED');
  // Inspect RPC names without starting a server or creating a home in doctor/plan.
  const methods = new Set(['externalAgentConfig/detect','externalAgentConfig/import','thread/list','thread/resume']);
  const fd = fs.openSync(info.codex,'r'), buf = Buffer.alloc(1024*1024);
  try {
    let tail = Buffer.alloc(0), n;
    while (methods.size && (n = fs.readSync(fd,buf))) {
      const chunk = Buffer.concat([tail,buf.subarray(0,n)]);
      for (const method of methods) if (chunk.includes(method)) methods.delete(method);
      tail = chunk.subarray(-64);
    }
  } finally { fs.closeSync(fd); }
  check(!methods.size,'FORMAT_CHANGED');
  return {node:process.versions.node.split('.')[0], dsh:dsh(info,{mode:'inspect'}),codex:version};
}
export const workspace = (info,cwd,id) => dsh(info,{mode:'workspace',cwd,id});
export const decode = (info,bytes) => info.direction === 'codex-to-dsh' ? codexLog(utf8(bytes)) :
  dsh(info,{mode:'read',data:bytes.toString('base64')});

export async function server(exe,root,work) {
  fs.mkdirSync(path.join(root,'cx'),{recursive:true});
  const proc = spawn(exe,['app-server'],{cwd:root,env:sandbox(root),windowsHide:true,stdio:['pipe','pipe','ignore']});
  const done = once(proc,'close').catch(()=>[1]);
  const timeout = setTimeout(()=>proc.kill(),40000);
  proc.stdin.on('error',()=>proc.kill());
  const lines = createInterface({input:proc.stdout})[Symbol.asyncIterator]();
  const send = obj => proc.stdin.write(JSON.stringify(obj)+'\n');
  const pending = [];
  async function receive(accept) {
    const idx = pending.findIndex(accept);
    if (idx >= 0) return pending.splice(idx,1)[0];
    for (;;) {
      const line = await lines.next();
      check(!line.done,'HOST_DISCONNECTED');
      const obj = json(line.value);
      check(!obj.error && !(obj.method && obj.id != null),'HOST_PROTOCOL');
      if (accept(obj)) return obj;
      if (obj.method === 'externalAgentConfig/import/completed') pending.push(obj);
    }
  }
  async function call(method,params) {
    const id = randomUUID();
    send({id,method,params});
    return (await receive(o=>o.id === id)).result;
  }
  try {
    await call('initialize',{clientInfo:{name:'roadbook',version:'1'},capabilities:{experimentalApi:true}});
    send({method:'initialized'});
    const result = await work(call,receive);
    proc.stdin.end();
    check((await done)[0] === 0,'HOST_DISCONNECTED');
    return result;
  } finally {
    clearTimeout(timeout);
    if (proc.exitCode == null) proc.kill();
    await done;
  }
}
async function cold(info,root,id,source) {
  return server(info.codex,root,async call => {
    check((await call('thread/list',{})).data.some(t=>t.id === id),'NOT_LISTED');
    const {thread} = await call('thread/resume',{threadId:id});
    const restored = resumed(thread,source);
    check(restored.id === id,'VERIFY_FAILED');
    verify(source,restored);
    return restored;
  });
}
export async function toCodex(info,source,p,root) {
  const folder = path.join(root,'.claude/projects/roadbook');
  fs.mkdirSync(folder,{recursive:true});
  const sessionId = randomUUID(), cwd = source.cwd;
  const file = path.join(folder,sessionId+'.jsonl');
  let parentUuid = null;
  const rows = source.messages.map(([role,text])=>{
    const uuid = randomUUID();
    const row = {type:role,message:{role,content:[{type:'text',text}]},timestamp:p.time,
      cwd,sessionId,uuid,parentUuid,isSidechain:false};
    parentUuid = uuid;
    return JSON.stringify(row);
  });
  fs.writeFileSync(file,rows.join('\n')+'\n',{flag:'wx'});
  const id = await server(info.codex,root,async (call,receive)=>{
    const {items} = await call('externalAgentConfig/detect',{cwds:[cwd],includeHome:true});
    check(items.some(i=>JSON.stringify(i).includes(sessionId)),'NOT_DETECTED');
    const item = {itemType:'SESSIONS',description:'R019',cwd,
      details:{sessions:[{path:file,cwd,title:'RoadBook Sync'}]}};
    const {importId} = await call('externalAgentConfig/import',{migrationItems:[item]});
    const result = await receive(o=>o.method === 'externalAgentConfig/import/completed' && o.params.importId === importId);
    const [r] = result.params.itemTypeResults;
    check(!r.failures.length && r.successes.length === 1,'IMPORT_FAILED');
    return r.successes[0].target;
  });
  await cold(info,root,id,source);
  const raw = utf8(read(locate(path.join(root,'cx'),id,'codex')));
  verify(source,codexLog(raw));
  // Assign a stable destination ID only in metadata. Never substitute in user text.
  const records = raw.trimEnd().split('\n').map(json);
  records[0].payload.id = records[0].payload.session_id = p.targetId;
  for (const r of records) if (r.payload.thread_id === id) r.payload.thread_id = p.targetId;
  const bytes = Buffer.from(records.map(r=>JSON.stringify(r)).join('\n')+'\n');
  verify(source,codexLog(utf8(bytes)));
  const fresh = path.join(root,'cold');
  const target = path.join(fresh,'cx',path.relative(p.target,p.file));
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,bytes,{flag:'wx'});
  return {bytes,restored:await cold(info,fresh,p.targetId,source)};
}

export async function convert(info,source,p) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'rb019-'));
  try {
    if (info.direction === 'dsh-to-codex') return await toCodex(info,source,p,root);
    fs.writeFileSync(path.join(root,'input.zip'),archive(source.messages,p.time),{flag:'wx'});
    const data = dsh(info,{mode:'encode',cwd:source.cwd,id:p.targetId},root);
    const bytes = Buffer.from(data,'base64');
    fs.writeFileSync(path.join(root,'candidate'),bytes,{flag:'wx'});
    return {bytes,restored:dsh(info,{mode:'read',data:read(path.join(root,'candidate')).toString('base64')},root)};
  } finally { fs.rmSync(root,{recursive:true,force:true,maxRetries:3}); }
}
