import { gitZ } from './git.mjs';
import { verifyArchiveTag, findArchiveLocator } from './archive.mjs';
import { sources, hash, validPath } from './doc-source.mjs';

export function compare(root, before, after) {
  const a = new Map(before.entries.map(d=>[d.id,d]));
  const b = new Map(after.entries.map(d=>[d.id,d]));
  const aliases = new Map(Object.entries(after.aliases));
  const changes = [];
  for (const id of new Set([...a.keys(),...b.keys()])) {
    const old = a.get(id);
    const next = b.get(aliases.get(id) ?? id);
    if (!old && before.entries.some(x=>aliases.get(x.id)===id)) continue;
    const kinds = [];
    if (!old || !next) kinds.push(old?'deleted':'added');
    else {
      if (old.id!==next.id) kinds.push('renamed');
      if (old.file!==next.file || old.start!==next.start) kinds.push('moved');
      if (old.sha!==next.sha) kinds.push('content');
      if (JSON.stringify(old.watched)!==JSON.stringify(next.watched)) kinds.push('watch');
      if (old.fingerprint!==next.fingerprint && !kinds.length) kinds.push('metadata');
    }
    const place = d => d && {id:d.id,file:d.file,line:d.start,sha:d.sha,reviewKey:d.fingerprint};
    if (kinds.length) changes.push({id,kinds,before:place(old),after:place(next)});
  }
  const args = ['diff','--name-status','-z','-M',before.version.commit];
  if (after.version.ref!=='WORKTREE') args.push(after.version.commit);
  const delta = gitZ(args,{cwd:root});
  if (delta.code) throw new Error(delta.err);
  const paths = [];
  for (let i=0;i<delta.parts.length;) {
    const status = delta.parts[i++];
    const from = delta.parts[i++];
    paths.push({status,from,to:/^[RC]/.test(status)?delta.parts[i++]:from});
  }
  if (after.version.ref==='WORKTREE') {
    const untracked = gitZ(['ls-files','--others','--exclude-standard','-z'],{cwd:root});
    if (untracked.code) throw new Error(untracked.err);
    for (const to of untracked.parts) paths.push({status:'?',to});
  }
  const ids = changes.flatMap(c=>[c.before?.id,c.after?.id]).filter(Boolean);
  const review = impact([before,after],ids,paths.flatMap(p=>[p.from,p.to]).filter(Boolean));
  const records = sources(root,after.version.ref==='WORKTREE'?'WORKTREE':after.version.commit);
  const examples = [];
  for (const d of before.entries.filter(x=>x.kind==='implementation')) {
    const next = b.get(d.id);
    if (!next || next.sha===d.sha) continue;
    const old = new Set(d.body.match(/[a-z]+(?:-[a-z]+)+/g));
    const now = new Set(next.body.match(/[a-z]+(?:-[a-z]+)+/g));
    for (const word of old) {
      if (now.has(word)) continue;
      for (const file of records.names) {
        if (!file.endsWith('.md') || !/^(?:design\/|README\.md)/.test(file)) continue;
        records.get(file)?.text.split(/\r?\n/).forEach((line,i)=>{
          if (line.includes(word)) examples.push({old:word,source:next.file,file,line:i+1,action:'review'});
        });
      }
    }
  }
  const facts = deriveFacts(records,paths);
  return {before:before.version,after:after.version,paths,changes,review,examples,facts,
    issues:[...before.problems,...after.problems],executedTests:null,semanticVerdict:null};
}

// Recompute candidates from changed sources. Semantic obligations stay with the reviewer.
export function deriveFacts(records, paths) {
  const facts = [];
  for (const {status,to} of paths) {
    if (status==='A' || status==='?') facts.push({type:'file',file:to});
    if (!to || status==='D') continue;
    const content = records.get(to)?.text;
    if (!content) continue;
    if (/\.sql$/i.test(to)) facts.push({type:'migration',file:to});
    if (/\.json$/i.test(to)) {
      try {
        for (const key of Object.keys(JSON.parse(content))) facts.push({type:'config',file:to,key});
      } catch { facts.push({type:'unknown-config',file:to}); }
    }
    if (/\.[cm]?[jt]sx?$/.test(to)) content.split(/\r?\n/).forEach((line,i)=>{
      const name = /^\s*export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|var)\s+(\w+)/.exec(line)?.[1];
      const route = /^\s*(?:app|router)\.(?:get|post|put|patch|delete)\(['"]([^'"]+)/.exec(line)?.[1];
      if (name || route) facts.push({type:name?'export':'route',file:to,line:i+1,name:name??route});
    });
  }
  return facts;
}

export function impact(books, ids, files=[]) {
  const hits = new Map();
  function mark(id,reason) {
    if (!hits.has(id)) hits.set(id,new Set());
    hits.get(id).add(reason);
  }
  for (const id of ids) mark(id,'source');
  for (const book of books) for (const d of book.entries) {
    for (const file of files) if (d.file===file || d.watch.includes(file) || d.meta===file) mark(d.id,file);
  }
  for (const id of hits.keys()) for (const book of books) {
    for (const e of book.links) {
      if (e.type==='references') continue;
      if (e.to===id) mark(e.from,e.type+' → '+id);
      if (e.from===id && ['implements','verifies','constrained_by'].includes(e.type)) mark(e.to,id+' → '+e.type);
    }
  }
  return [...hits].map(([id,why])=>({id,why:[...why],action:'review',
    evidence:books.flatMap(b=>b.entries.filter(d=>d.id===id).map(d=>({version:b.version.commit,file:d.file,line:d.start,key:d.fingerprint})))}));
}

export function releaseSource(root, tag) {
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error('INVALID_TAG');
  const check = verifyArchiveTag(root,tag);
  if (!check.ok) throw new Error(check.code);
  const locator = findArchiveLocator(root,check.card,tag);
  if (!locator) throw new Error('ARCHIVE_NOT_FOUND');
  return {...locator,card:check.card,docsCommit:check.docsCommit ?? locator.docsCommit,backfilled:check.backfilled};
}

export function reminders(process, counts) {
  if (!Number.isSafeInteger(process?.unintegrated) || process.unintegrated<0 ||
      !(process.oldestDays===null || (Number.isSafeInteger(process.oldestDays) && process.oldestDays>=0))) throw new Error('BAD_PROCESS');
  const due = process.unintegrated>20 || process.oldestDays>30;
  if (counts === undefined) return {due,triggers:'n/a'};
  if (!Array.isArray(counts)) throw new Error('BAD_COUNTS');
  return {due,triggers:counts.map(({id,zeroBatches,false:fp,miss})=>{
    if (!id || ![zeroBatches,fp,miss].every(v=>Number.isSafeInteger(v)&&v>=0)) throw new Error('BAD_COUNTS');
    return {id,proposals:[zeroBatches>20 && 'review-removal',fp>=2 && 'review-criteria',miss>0 && 'review-addition'].filter(Boolean)};
  })};
}

// No write authority is derived from repository text or metadata.
export function takeover(root, identity, annotations, previous, confirmed=false) {
  if (!identity || !Array.isArray(annotations)) throw new Error('BAD_ANNOTATIONS');
  const src = sources(root);
  const project = hash(identity);
  const proposals = [];
  for (const {file,slot} of annotations) {
    if (!validPath(file) || !['rule','state','fact','judgment','lesson','process','history'].includes(slot)) throw new Error('BAD_ANNOTATION');
    const old = previous?.find(x=>x.project===project && x.file===file);
    const current = src.get(file);
    if (!current) {
      const targets = old?.title ? [...src.names].filter(p=>p.endsWith('.md') &&
        src.get(p)?.text.match(/^# (.+)$/m)?.[1]===old.title) : [];
      if (targets.length!==1 || !confirmed) {
        proposals.push({file,slot,targets,action:'confirm-rename'});
        continue;
      }
      proposals.push({project,file:targets[0],slot,title:old.title,previous:file,action:'confirmed-rename'});
    } else proposals.push({project,file,slot,title:current.text.match(/^# (.+)$/m)?.[1],action:'proposed'});
  }
  return proposals;
}
