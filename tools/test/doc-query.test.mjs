import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { baseRepo, sh, writeFile, runCli, scriptPath } from './helpers.mjs';
import { catalog, navigation, search } from '../lib/doc-catalog.mjs';
import { compare, impact, reminders, takeover } from '../lib/doc-changes.mjs';
import { indexed, offline, snapshot } from '../lib/doc-storage.mjs';
import { exportArchive } from '../lib/archive.mjs';
import { releaseSource } from '../lib/doc-changes.mjs';

const cli = scriptPath('doc-query.mjs');
const doc = scriptPath('docs.mjs');
const save = (r,objects,extra={}) => writeFile(r,'sample.rb-doc.json',JSON.stringify({objects,...extra}));
function fixture(t) {
  const r = baseRepo();
  t.after(()=>fs.rmSync(r,{recursive:true,force:true}));
  return r;
}
function commit(r) {
  sh(r,['add','-A']);
  sh(r,['commit','-qm','fixture']);
  return sh(r,['rev-parse','HEAD']).trim();
}
function state(r) {
  const entries = fs.readdirSync(r,{recursive:true}).filter(f=>f.split(path.sep)[0]!=='.git');
  return [sh(r,['rev-parse','HEAD']),fs.readFileSync(path.join(r,'.git/index')),
    entries.map(f=>[f,fs.statSync(path.join(r,f)).isFile()?fs.readFileSync(path.join(r,f)):null])];
}
function doctor(r,extra=[]) {
  const result=runCli(doc,['doctor','--cwd',r,'--json',...extra]);
  assert.equal(result.status,0,result.stderr);
  return JSON.parse(result.stdout);
}
const main = {id:'a',source:'a.md#恢复',depth:'L3',read_when:['modify-recovery'],requires:['auth','tests'],watch:['impl.js']};
const auth = {id:'auth',source:'a.md#授权',depth:'L2'};
const tests = {id:'tests',repoSource:'test.js',depth:'L4'};
const objects = [main,auth,tests];
function example(r) {
  writeFile(r,'a.md','# 恢复\nA1 恢复 resume_run\n\n# 授权\n拒绝过期\n');
  writeFile(r,'test.js','assert(stopped)');
  writeFile(r,'impl.js','export function resume_run() {}');
  save(r,objects);
  return commit(r);
}

test('T02–03 只读接管、标题和路径优先、关闭与空槽、台账状态及错误出口',t=>{
  const r=fixture(t);
  writeFile(r,'docs/plans/SCHEMA.md','# 约束');
  writeFile(r,'topic.md','~~~md\n# 约束\n~~~\n# 决策记录');
  writeFile(r,'random.md','# 其它');
  writeFile(r,'incident.md','# 数据字典');
  commit(r);
  const original=state(r);
  const {slots}=doctor(r);
  assert.deepEqual(slots.bySlot.process,['docs/plans/SCHEMA.md']);
  assert.deepEqual(slots.bySlot.judgment,['topic.md']);
  assert.deepEqual(slots.bySlot.lesson,['incident.md']);
  assert.deepEqual(slots.unmatched,['random.md']);
  assert.deepEqual(slots.suggestions.map(x=>x.slot),['rule','state','fact','history']);
  assert.deepEqual(doctor(r,['--off','process']).slots.disabled,['process']);
  assert.equal(runCli(doc,['doctor','--off','state','--cwd',r]).status,2);
  assert.equal(runCli(doc,['doctor','--cwd',path.join(r,'absent')]).status,2);
  assert.deepEqual(state(r),original);
  const rows=['planned','deprecated','retired','expires','replacedBy'].map(state=>JSON.stringify({path:'absent.md',state}));
  writeFile(r,'docs/registry/docs.ledger.jsonl',rows.join('\n'));
  assert.deepEqual(doctor(r).ledger,{exceptions:5,dangling:4});
  const empty=fixture(t);
  assert.ok(doctor(empty).slots.missing.includes('process'));
  assert.ok(!doctor(empty,['--off','process']).slots.missing.includes('process'));
  assert.equal(doctor(empty).slots.suggestions.length,4);
});

test('T04–06 T10 跨层查询、标签扩展、认证与授权、固定版本、移动与别名',t=>{
  const r=fixture(t), rev=example(r);
  const b=catalog(r);
  assert.deepEqual(search(b,'task','modify-recovery').map(d=>d.depth),['L3','L2','L4']);
  for (const text of ['恢复','A1 恢复','resume_run','a.md']) assert.ok(search(b,'text',text).some(x=>x.id==='a'));
  writeFile(r,'new/topic.md','# 新标题\nA1 恢复 resume_run');
  const pack={id:'pkg',source:'a.md',tags:['authz'],depth:'L0'};
  save(r,[pack,{...main,id:'renamed',parent:'pkg',source:'new/topic.md#新标题',aliases:['a'],allow:true},auth,tests],
    {tags:{authz:['授权','许可'],authn:['认证']}});
  const next=catalog(r);
  assert.deepEqual(next.problems,[]);
  assert.equal(search(next,'id','a')[0].file,'new/topic.md');
  assert.equal(search(next,'id','a')[0].allow,undefined);
  assert.equal(search(next,'tag','许可').length,1);
  assert.equal(search(next,'tag','认证',true).length,0);
  assert.equal(search(next,'tag','授权',true).find(d=>d.id==='renamed').matches[0].via,'parent');
  assert.ok(compare(r,catalog(r,rev),next).changes[0].kinds.includes('moved'));
  assert.throws(()=>catalog(r,'missing-version'),/UNKNOWN_VERSION/);
  assert.equal(search(catalog(r,rev),'id','a')[0].file,'a.md');
  assert.equal(runCli(cli,['find','id','unknown','--cwd',r]).status,1);
});

test('T07 正反查去重、证据、推断、替代与背景边界',t=>{
  const r=fixture(t);
  example(r);
  const links=['depends_on','implements','verifies','constrained_by','requires','supersedes','references']
    .map(type=>({type,target:'auth'}));
  save(r,[{...main,links:[...links,{type:'depends_on',target:'tests',inferred:true}]},auth,tests]);
  const b=catalog(r);
  assert.equal(b.links.filter(x=>x.to==='auth').length,7);
  assert.equal(b.links.find(x=>x.type==='requires').evidence.length,2);
  assert.equal(b.candidates[0].origin,'inferred');
  assert.equal(search(b,'to','auth')[0].matches.length,7);
  assert.equal(search(b,'from','a').length,2);
  save(r,[{...main,requires:[],links:[links.at(-1)]},auth,tests]);
  const c=catalog(r);
  assert.deepEqual(impact([c],['auth']).map(x=>x.id),['auth']);
  assert.equal(search(c,'to','auth')[0].matches.length,1);
  save(r,[main,{...auth,requires:['a']},tests]);
  assert.deepEqual(catalog(r).problems.find(p=>p.code==='LINK_CYCLE').detail,['a','auth','a']);
});

test('T08 T15 歧义、循环、越界、缺目标、重复段落、派生导航',t=>{
  const r=fixture(t);
  example(r);
  const original=navigation(catalog(r));
  writeFile(r,'.roadbook/views/sample.rb-doc.json','bad');
  assert.equal(navigation(catalog(r)),original);
  writeFile(r,'a.md','# 授权\n相同文本\n\n相同文本\n\n[断链](a.md#已删)\n');
  save(r,[main,auth,tests,{...tests,id:'range',source:undefined,repoSource:'test.js#L99'},
    {id:'x',source:'a.md'},{id:'x',source:'a.md'},{id:'y',source:'a.md',links:[{type:'supersedes',target:'missing'}]}],
    {aliases:{old:['auth','tests'],c:'d',d:'c'}});
  const b=catalog(r);
  for (const code of ['MISSING_ANCHOR','DUPLICATE_ID','AMBIGUOUS_ALIAS','ALIAS_CYCLE','LINE_RANGE','MISSING_TARGET']) {
    assert.ok(b.problems.some(x=>x.code===code),code);
  }
  assert.equal(search(b,'id','old').length,0);
  assert.ok(b.candidates.some(x=>x.origin==='duplicate'));
  assert.ok(!navigation(b).includes('[a]'));
});

test('T09 摘要与正文复核键、独立摘要区、缺证与高风险',t=>{
  const r=fixture(t);
  example(r);
  const summary={risk:'medium',text:'恢复',sources:['a.md#恢复','a.md#授权']};
  function scan() {
    save(r,[{...main,summary},auth,tests]);
    return catalog(r).entries[0].summary;
  }
  writeFile(r,'a.md','# 恢复\n<!-- summary -->a<!-- /summary -->\n正文\n# 授权\n限制');
  summary.reviewed=scan().digest;
  assert.equal(scan().state,'reviewed');
  writeFile(r,'a.md','# 恢复\n<!-- summary -->b<!-- /summary -->\n正文\n# 授权\n限制');
  assert.equal(scan().state,'reviewed');
  summary.text='另一个摘要';
  assert.equal(scan().state,'review');
  summary.reviewed=scan().digest;
  writeFile(r,'a.md','# 恢复\n正文\n# 授权\n限制变化');
  assert.equal(scan().state,'review');
  summary.risk='high';
  assert.equal(scan().state,'original-only');
  summary.sources.push('absent.md');
  assert.equal(scan().state,'unknown');
});

test('T11–15 同源工作树隔离、契约与实现双向定位、事实重算、删除视图再建',t=>{
  const r=fixture(t), rev=example(r);
  const other=path.join(r,'.git','second');
  sh(r,['worktree','add','--detach',other,rev]);
  const base=catalog(other);
  const before=catalog(r);
  const view=navigation(before);
  writeFile(r,'.roadbook/views/index.md',view);
  writeFile(r,'a.md','# 恢复\n允许过期\n# 授权\n拒绝过期\n');
  writeFile(r,'service.js',"export const name=1\napp.get('/list', f)");
  writeFile(r,'config.json','{"limit":1}');
  writeFile(r,'update.sql','ALTER TABLE x');
  const delta=compare(r,catalog(r,rev),catalog(r));
  assert.ok(delta.changes.find(c=>c.id==='a').kinds.includes('content'));
  assert.ok(delta.review.some(d=>d.id==='a'));
  for (const type of ['file','route','export','config','migration']) assert.ok(delta.facts.some(x=>x.type===type),type);
  assert.equal(delta.semanticVerdict,null);
  assert.deepEqual(base,catalog(other));
  assert.notEqual(base.version.identity,before.version.identity);
  fs.unlinkSync(path.join(r,'.roadbook/views/index.md'));
  sh(r,['restore','--','a.md']);
  assert.equal(navigation(catalog(r)),view);
  writeFile(r,'impl.js','// only changed comments\nexport function resume_run() {}');
  assert.deepEqual(compare(r,catalog(r,rev),catalog(r)).changes.find(c=>c.id==='a').kinds,['watch']);
});

test('T17 plans、handoffs 与审查附稿分别按扫描和删除判定',t=>{
  const r=fixture(t);
  const files=['docs/plans/R-043.md','docs/handoffs/R-043.md','docs/reviews/R-043-pilot.md'];
  for(const f of files) writeFile(r,f,'# test');
  const rev=commit(r);
  assert.equal(doctor(r).process.unintegrated,2);
  for (const f of files) fs.unlinkSync(path.join(r,f));
  commit(r);
  const check=()=>runCli(scriptPath('deletions.mjs'),['--cwd',r,'--from',rev,'--to','HEAD','--json']);
  const red=check();
  assert.equal(red.status,1);
  assert.deepEqual(JSON.parse(red.stdout).unregistered,[files[0]]);
  writeFile(r,'docs/registry/deletions.jsonl',JSON.stringify({path:files[0],card:'R-043',reason:'fixture'}));
  assert.equal(check().status,0);
});

test('T18 拟认领只读、改名须确认、项目隔离',t=>{
  const r=fixture(t);
  writeFile(r,'old.md','# 旧说明');
  const input=[{file:'old.md',slot:'rule'}];
  const prior=takeover(r,'project',input);
  fs.renameSync(path.join(r,'old.md'),path.join(r,'new.md'));
  const before=state(r);
  assert.equal(takeover(r,'project',input,prior)[0].action,'confirm-rename');
  assert.equal(takeover(r,'project',input,prior,true)[0].file,'new.md');
  assert.deepEqual(takeover(r,'other',input,prior,true)[0].targets,[]);
  assert.deepEqual(state(r),before);
});

test('T19–20 SQLite、HEAD 不变、损坏回退、离线只读和固定版本',async t=>{
  const r=fixture(t);
  const rev=example(r);
  const first=await indexed(r);
  assert.equal(first.via,'scan');
  const hit=await indexed(r);
  assert.equal(hit.via,'sqlite');
  assert.deepEqual(search(first.book,'text','恢复').map(d=>d.id),search(hit.book,'text','恢复').map(d=>d.id));
  const out=path.join(r,'sample.rbk');
  await snapshot(r,rev,out);
  await assert.rejects(snapshot(r,rev,out),/EEXIST/);
  writeFile(r,'a.md','# 恢复\n变动\n# 授权\n拒绝过期');
  const edit=await indexed(r);
  assert.equal(edit.reason,'stale');
  assert.ok(search(edit.book,'text','变动').length);
  assert.equal(search(await offline(out),'text','变动').length,0);
  writeFile(r,'.git/roadbook-docs-v1.sqlite','corrupt');
  assert.equal((await indexed(r)).reason,'unreadable');
  writeFile(r,'more.rb-doc.json','{"objects":[]}');
  assert.equal((await indexed(r)).reason,'stale');
  fs.renameSync(path.join(r,'more.rb-doc.json'),path.join(r,'moved.rb-doc.json'));
  assert.equal((await indexed(r)).reason,'stale');
  fs.unlinkSync(path.join(r,'moved.rb-doc.json'));
  assert.equal((await indexed(r)).reason,'stale');
  fs.unlinkSync(path.join(r,'a.md'));
  assert.equal((await indexed(r)).reason,'source-gaps');
});

test('T21 积压、未启用、提案边界',()=>{
  const stats={unintegrated:20,oldestDays:30};
  assert.deepEqual(reminders(stats),{due:false,triggers:'n/a'});
  assert.ok(reminders({...stats,oldestDays:31}).due);
  assert.ok(reminders({...stats,unintegrated:21}).due);
  const r=reminders(stats,[{id:1,zeroBatches:20,false:1,miss:0},{id:2,zeroBatches:21,false:2,miss:1}]);
  assert.deepEqual(r.triggers.map(t=>t.proposals.length),[0,3]);
});

test('T11 T16 归档失败保留原件，发布样例绑定归档，备份可核对',t=>{
  const r=fixture(t);
  const card='R-043', version='v0.10.0';
  const spec='docs/specs/R-043.md', review='docs/reviews/R-043.md';
  writeFile(r,spec,'# R-043 fixture');
  const incomplete=commit(r);
  assert.equal(exportArchive(r,{card,version,sources:[incomplete]}).ok,false);
  assert.equal(fs.readFileSync(path.join(r,spec),'utf8'),'# R-043 fixture');
  writeFile(r,review,'# fixture review');
  writeFile(r,'docs/decisions/original.md','# old\n\n已被替代，保留本结论');
  writeFile(r,'CHANGELOG.md','old\n');
  const source=commit(r);
  const result=exportArchive(r,{card,version,sources:[source]});
  assert.ok(result.ok,JSON.stringify(result));
  for (const f of [spec,review]) fs.unlinkSync(path.join(r,f));
  fs.appendFileSync(path.join(r,'CHANGELOG.md'),'new\n');
  const published=commit(r);
  sh(r,['tag','-a',version,'-m',version+' '+card+'\n\nDocs-Commit: '+result.docsCommit,published]);
  assert.equal(releaseSource(r,version).docsCommit,result.docsCommit);
  assert.equal(sh(r,['ls-tree',version,'docs/specs','docs/reviews']),'');
  assert.equal(sh(r,['show',version+':CHANGELOG.md']),'old\nnew\n');
  assert.equal(sh(r,['show',version+':docs/decisions/original.md']),sh(r,['show',source+':docs/decisions/original.md']));
  sh(r,['bundle','create','sample.bundle','--all']);
  assert.match(sh(r,['bundle','verify','sample.bundle']),/docs-archive/);
});

test('T13 T15 双向复核、旧命令定位、失效替代链和声明冲突',t=>{
  const r=fixture(t);
  writeFile(r,'design/help.md','# 操作\nexport-review\n[证据](../test.js)');
  writeFile(r,'run.js',"export const cmd = 'export-review'");
  writeFile(r,'test.js','check()');
  const rows=[
    {id:'doc',source:'design/help.md',links:[{type:'references',target:'app'}]},
    {id:'app',source:'run.js',kind:'implementation',links:[{type:'implements',target:'doc'}]},
    {id:'test',source:'test.js',links:[{type:'verifies',target:'app'}]},
  ];
  save(r,rows);
  const rev=commit(r);
  const before=catalog(r,rev);
  assert.ok(before.candidates.find(x=>x.origin==='conflict'));
  assert.deepEqual(impact([before],['doc']).map(x=>x.id),['doc','app','test']);
  writeFile(r,'run.js',"export const cmd = 'export-report'");
  const delta=compare(r,before,catalog(r));
  assert.equal(delta.examples[0].file,'design/help.md');
  assert.equal(delta.examples[0].line,2);
  assert.ok(delta.review.some(x=>x.id==='doc'));
  assert.notEqual(delta.changes[0].before.reviewKey,delta.changes[0].after.reviewKey);
});

test('T18 隔离副本模拟获批写入的边界和逐字回退',t=>{
  const r=fixture(t);
  const prior=state(r);
  const fixtureFiles={'AGENTS.md':'# sample','docs/registry/docs.ledger.jsonl':'{"path":"a.txt","state":"planned"}\n',
    'docs/archive/example.md':'# history'};
  for(const [file,text] of Object.entries(fixtureFiles)) writeFile(r,file,text);
  assert.deepEqual(doctor(r).ledger,{exceptions:1,dangling:0});
  const managed=path.join(r,'.git','local-proposals.json');
  const plans=takeover(r,'local',[{file:'AGENTS.md',slot:'rule'}]);
  fs.writeFileSync(managed,JSON.stringify(plans),{flag:'wx'});
  assert.equal(JSON.parse(fs.readFileSync(managed))[0].slot,'rule');
  fs.unlinkSync(managed);
  for(const key of Object.keys(fixtureFiles)) fs.unlinkSync(path.join(r,key));
  for(const dir of ['docs/archive','docs/registry','docs']) fs.rmdirSync(path.join(r,dir));
  assert.deepEqual(state(r),prior);
});

test('T19 并发刷新与工作树隔离，损坏时直接读取原文',async t=>{
  const r=fixture(t), rev=example(r);
  const other=path.join(r,'.git','independent');
  sh(r,['worktree','add','--detach',other,rev]);
  const live=await Promise.all([indexed(r),indexed(r)]);
  const fixed=await indexed(other);
  assert.equal(live[0].book.version.digest,live[1].book.version.digest);
  assert.notEqual(fixed.book.version.identity,live[0].book.version.identity);
  fs.copyFileSync(path.join(r,'.git/roadbook-docs-v1.sqlite'),path.join(sh(other,['rev-parse','--absolute-git-dir']).trim(),'roadbook-docs-v1.sqlite'));
  assert.equal((await indexed(other)).reason,'stale');
  writeFile(r,'test.js','new evidence');
  assert.notEqual((await indexed(r)).book.version.digest,(await indexed(other)).book.version.digest);
});

test('贯穿 A1：仅一份工作树改变恢复契约，清空派生物可重建，原版本不漂移',async t=>{
  const r=fixture(t);
  const project=path.dirname(path.dirname(cli));
  for (const file of ['design/a1.md','design/a1.rb-doc.json','tools/lib/a1.mjs','tools/lib/a1-policy.mjs',
    'tools/test/a1.test.mjs','tools/gate.mjs','AGENTS.md','PROCESS.md']) {
    writeFile(r,file,fs.readFileSync(path.join(project,file)));
  }
  const rev=commit(r);
  const second=path.join(r,'.git','peer');
  sh(r,['worktree','add','--detach',second,rev]);
  const base=catalog(r,rev);
  assert.deepEqual(base.problems,[]);
  const query=b=>search(b,'task','modify-recovery').map(d=>[d.id,d.file,d.sha]);
  const orig=query(base);
  assert.deepEqual(orig.map(x=>x[0]),['module.a1#recovery','module.a1#authorization','module.a1#tests']);
  const initial=await indexed(r);
  writeFile(r,'.roadbook/views/index.md',navigation(initial.book));
  const heading='## 预算、范围与恢复';
  const original=sh(r,['show','HEAD:design/a1.md']);
  assert.ok(original.includes(heading));
  writeFile(r,'design/a1.md',original.replace(heading,heading+'\n\n样例：过期仍可继续。'));
  const changed=(await indexed(r)).book;
  const delta=compare(r,base,changed);
  assert.ok(delta.changes.some(x=>x.id==='module.a1#recovery'));
  for (const id of ['module.a1#runtime','module.a1#tests']) assert.ok(delta.review.some(d=>d.id===id));
  assert.equal(delta.executedTests,null);
  assert.deepEqual(query(catalog(second)),orig);
  assert.deepEqual(query(catalog(r,rev)),orig);
  assert.notDeepEqual(query(changed),orig);
  assert.match(search(changed,'id','module.a1#stopped')[0].body,/stopped/);
  fs.unlinkSync(path.join(r,'.roadbook/views/index.md'));
  fs.unlinkSync(path.join(r,'.git/roadbook-docs-v1.sqlite'));
  assert.deepEqual(query(catalog(r)),query(changed));
  sh(r,['restore','--','design/a1.md']);
  assert.deepEqual(query((await indexed(r)).book),orig);
});

test('T20 私有和越界来源不进入快照，缺依赖有定位',async t=>{
  const r=fixture(t);
  writeFile(r,'private/runs/record.json','{"secret":"test-only-value"}');
  save(r,[{id:'a',source:'private/runs/record.json'},{id:'b',source:'../other.md'}]);
  const rev=commit(r);
  const file=path.join(r,'pilot.rbk');
  const report=await snapshot(r,rev,file);
  assert.equal(report.objects,0);
  assert.equal(report.omitted.length,2);
  assert.ok(!JSON.stringify(await offline(file)).includes('test-only-value'));
});
