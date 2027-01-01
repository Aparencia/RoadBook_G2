#!/usr/bin/env node
// Explicit R-043 trial only. No SQLite index is built during normal queries.
import { performance } from 'node:perf_hooks';
import { catalog, search } from './lib/doc-catalog.mjs';
import { indexed } from './lib/doc-storage.mjs';
import { repoRoot } from './lib/git.mjs';

const root=repoRoot(process.cwd());
const queries=[
  ['id','runner.a1'], ['tag','授权'], ['task','modify-recovery'],
  ['from','module.a1#recovery'], ['to','module.gate'], ['text','中断'],
  ['text','A1 运行器'], ['text','export-review'], ['text','tools/test/a1.test.mjs'],
];
const expected=[
  ['module.a1'], ['module.a1#authorization'],
  ['module.a1#recovery','module.a1#authorization','module.a1#tests'],
  ['module.a1#authorization','module.a1#tests'], ['module.a1','module.a1#runtime'],
  ['module.a1#tests'],['module.a1','module.a1/design'],
  ['module.a1','module.a1#handoff','module.a1#stopped','module.a1#runtime','module.a1#tests'],
  ['module.a1','module.a1#handoff','module.a1#stopped','module.a1#tests'],
];
const ms = start=>Math.round((performance.now()-start)*100)/100;
function results(book,query) {
  if (book.problems.length) throw new Error(JSON.stringify(book.problems));
  const hits=search(book,...query);
  if (!hits.length) throw new Error('未命中 '+query.join(' '));
  return hits.map(d=>[d.id,d.file,d.start,d.end,d.sha,d.version]);
}
const start=performance.now();
const direct=queries.map(q=>results(catalog(root),q));
const discrepancies=direct.map((items,i)=>{
  const found=items.map(row=>row[0]);
  return {query:queries[i],missing:expected[i].filter(id=>!found.includes(id)),extra:found.filter(id=>!expected[i].includes(id))};
}).filter(item=>item.missing.length || item.extra.length);
if (discrepancies.length) process.exitCode=1;
const scanMs=ms(start);
const trials=[];
for (const [i,query] of queries.entries()) {
  const now=performance.now();
  const {book,via,reason,bytes}=await indexed(root);
  const actual=results(book,query);
  if (JSON.stringify(actual)!==JSON.stringify(direct[i])) throw new Error('结果不同 '+query.join(' '));
  trials.push({query,via,reason,bytes,ms:ms(now),hits:actual.map(r=>r[0])});
}
const book=catalog(root);
const inputs=['module.a1/design','module.a1#handoff','module.a1#stopped'];
const reading=inputs.map(id=>{
  const d=search(book,'id',id)[0];
  return {id,file:d.file,start:d.start,end:d.end,chars:[...d.body].length};
});
console.log(JSON.stringify({version:book.version,discrepancies,scanMs,indexedMs:trials.reduce((n,t)=>n+t.ms,0),trials,reading,
  humanTiming:null,tokenCount:null,semanticApproval:null},null,2));
