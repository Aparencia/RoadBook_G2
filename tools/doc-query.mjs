#!/usr/bin/env node
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { repoRoot, git } from './lib/git.mjs';
import { catalog, navigation, search } from './lib/doc-catalog.mjs';
import { compare, impact, releaseSource, reminders, takeover } from './lib/doc-changes.mjs';
import { indexed, snapshot, offline } from './lib/doc-storage.mjs';

const help = [
  'node tools/doc-query.mjs <命令> [--cwd 目录] [--ref 提交] [--sqlite]',
  '  scan | view | impact ID | diff 起点 [终点] | release vX.Y.Z',
  '  find id|tag|text|depth|task|from|to 查询词 [--expand] [--offline 快照]',
  '  snapshot 文件 --ref 提交 | plan | reminders',
  '默认直接扫描 *.rb-doc.json。view 向标准输出生成 Markdown，plan 和 reminders 从标准输入读 JSON。',
  '快照文件须不存在。--sqlite 使用本工作树的可丢弃索引。定位用例不表示已执行。',
  '退出码 0 返回结果，1 缺口或无命中，2 用法、环境或版本错误。',
].join('\n');

const input = () => JSON.parse(fs.readFileSync(0,'utf8'));
async function run() {
  const {values:o,positionals:[command,...args]} = parseArgs({allowPositionals:true,options:{
    help:{type:'boolean'}, cwd:{type:'string'}, ref:{type:'string'}, sqlite:{type:'boolean'},
    expand:{type:'boolean'},offline:{type:'string'},
  }});
  if (o.help) return help;
  const counts = {scan:[0],view:[0],impact:[1],diff:[1,2],release:[1],find:[2],snapshot:[1],plan:[0],reminders:[0]};
  if (!Object.hasOwn(counts,command) || !counts[command].includes(args.length) || args.some(x=>!x)) throw new Error(help);
  if (o.offline && (command!=='find' || o.ref || o.sqlite || o.cwd)) throw new Error('OFFLINE_ONLY');
  if (o.sqlite && !['scan','find','impact','view'].includes(command)) throw new Error('BAD_CACHE_OPTION');
  if (o.ref && !['scan','find','impact','view','snapshot'].includes(command)) throw new Error('BAD_REF_OPTION');
  if (command==='reminders') {
    const {process:stats,counts} = input();
    return reminders(stats,counts);
  }
  const root = o.offline ? null : repoRoot(o.cwd ?? process.cwd());
  if (!root && !o.offline) throw new Error('NOT_A_REPO');
  if (command==='snapshot') {
    const report=await snapshot(root,o.ref,args[0]);
    if (report.omitted.length) process.exitCode=1;
    return report;
  }
  if (command==='release') return releaseSource(root,args[0]);
  if (command==='diff') {
    if (args[0]==='WORKTREE') throw new Error('PIN_BASE');
    const delta = compare(root,catalog(root,args[0]),catalog(root,args[1]));
    if (delta.issues.length) process.exitCode=1;
    return delta;
  }
  if (command==='plan') {
    const remote = git(['remote','get-url','origin'],{cwd:root});
    const base = git(['rev-list','--max-parents=0','HEAD'],{cwd:root});
    const identity = remote.code===0 ? remote.out.trim() : base.out.trim().split(/\r?\n/).sort().join(',');
    const {annotations,previous,confirmed} = input();
    return takeover(root,identity,annotations,previous,confirmed===true);
  }
  const {book,...storage} = o.offline ? {book:await offline(o.offline),via:'offline'} :
    o.sqlite ? await indexed(root,o.ref) : {book:catalog(root,o.ref),via:'scan'};
  const {version,problems,candidates} = book;
  if (problems.length) process.exitCode=1;
  if (command==='view') {
    if (problems.length) process.stderr.write(JSON.stringify(problems)+'\n');
    return navigation(book);
  }
  if (command==='scan') return {...book,storage,entries:book.entries.map(({body,...rest})=>rest)};
  let hits;
  if (command==='impact') {
    const ids=search(book,'id',args[0]).map(d=>d.id);
    hits=impact([book],ids);
  } else {
    if (!['id','tag','text','depth','task','from','to'].includes(args[0])) throw new Error('BAD_QUERY');
    hits=search(book,args[0],args[1],o.expand);
  }
  if (!hits.length) process.exitCode=1;
  return {version,storage,hits,problems,candidates,executedTests:null};
}

try {
  const result = await run();
  process.stdout.write(typeof result==='string'?result.trimEnd()+'\n':JSON.stringify(result)+'\n');
} catch (e) {
  process.stderr.write(JSON.stringify({error:e.message})+'\n');
  process.exitCode=2;
}
