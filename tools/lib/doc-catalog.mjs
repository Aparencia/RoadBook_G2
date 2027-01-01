import path from 'node:path';
import { excerpt, hash, sources, words, validPath } from './doc-source.mjs';

const types = new Set(['requires','depends_on','implements','verifies','constrained_by','supersedes','references']);
const list = a => Array.isArray(a) ? a : [];
const canonical = id => typeof id === 'string' && /^[\w.-]+(?:[\/#][\w.-]+)*$/.test(id);
const uniq = a => [...new Set(a)];

function cycles(edges, report) {
  const seen = new Set(), stack = [];
  function visit(id) {
    if (stack.includes(id)) return report(stack.slice(stack.indexOf(id)).concat(id));
    if (seen.has(id)) return;
    seen.add(id);
    stack.push(id);
    for (const to of edges.get(id) ?? []) visit(to);
    stack.pop();
  }
  for (const id of edges.keys()) visit(id);
}

export function catalog(root, ref) {
  const src = sources(root,ref);
  const definitions = new Map(), aliases = new Map(), tags = new Map(), parents = new Map();
  const docs = new Map(), problems = [], candidates = [], relations = new Map();
  const problem = (code,source,detail) => problems.push({code,source,detail});
  const add = (map,key,value) => map.set(key,[...(map.get(key) ?? []),value]);
  for (const file of [...src.names].sort()) {
    if (!file.endsWith('.rb-doc.json')) continue;
    try {
      const data = src.get(file);
      if (!data) continue;
      const meta = JSON.parse(data.text);
      if (!Array.isArray(meta.objects)) throw new Error('objects must be an array');
      for (const [id,names] of Object.entries(meta.tags ?? {})) {
        for (const name of [id,...words(names)]) add(tags,name,id);
      }
      for (const [name,targets] of Object.entries(meta.aliases ?? {})) {
        for (const t of typeof targets === 'string' ? [targets] : words(targets)) add(aliases,name,t);
      }
      for (const item of meta.objects) {
        if (!canonical(item?.id)) { problem('INVALID_ID',file,item?.id); continue; }
        add(definitions,item.id,{...item,meta:file});
        for (const alias of words(item.aliases)) add(aliases,alias,item.id);
      }
    } catch (e) { problem('INVALID_METADATA',file,e.message); }
  }
  for (const [key,ids] of tags) {
    const values = uniq(ids);
    if (values.length !== 1) problem('TAG_CONFLICT',key,values);
    tags.set(key,values);
  }
  const resolved = new Map();
  for (const alias of aliases.keys()) {
    let id = alias;
    const chain = [];
    while (aliases.has(id)) {
      if (chain.includes(id)) { problem('ALIAS_CYCLE',alias,[...chain,id]); id = null; break; }
      chain.push(id);
      const next = uniq(aliases.get(id));
      if (next.length !== 1 || definitions.has(id)) {
        problem('AMBIGUOUS_ALIAS',alias,[...next,...(definitions.has(id)?[id]:[])]);
        id = null;
        break;
      }
      id = next[0];
    }
    if (id && definitions.get(id)?.length === 1) resolved.set(alias,id);
    else if (id) problem('MISSING_ALIAS_TARGET',alias,id);
  }
  const resolve = id => aliases.has(id) ? resolved.get(id) : id;
  for (const [id,rows] of definitions) {
    if (rows.length !== 1) { problem('DUPLICATE_ID',id,rows.map(d=>d.meta)); continue; }
    if (aliases.has(id)) continue;
    const row = rows[0];
    try {
      if (typeof row.source==='string' && (!validPath(row.source.split('#')[0]) || row.repoSource!==undefined)) throw new Error('INVALID_LOCATOR');
      const locator = row.repoSource ?? path.posix.join(path.posix.dirname(row.meta),row.source);
      const part = excerpt(src,locator);
      const parent = resolve(row.parent);
      if (row.parent) parents.set(id,[parent]);
      const direct = words(row.tags).map(t=>tags.get(t)?.length===1 ? tags.get(t)[0] : t);
      if (row.depth && !/^L[0-4]$/.test(row.depth)) problem('INVALID_DEPTH',id,row.depth);
      const watch = words(row.watch);
      const watched = watch.map(p => {
        const source = src.get(p);
        if (!source) problem('MISSING_WATCH',id,p);
        return [p,source?.sha];
      });
      const record = {id,meta:row.meta,kind:row.kind,depth:row.depth,parent,importance:row.importance,
        ...part,metaLocal:src.get(row.meta).local,tags:direct,tasks:words(row.read_when),watch,watched,canonic:row.canonic};
      if (row.summary) {
        const {text, risk, sources:inputs, reviewed} = row.summary;
        const origins = words(inputs).map(source => {
          try {
            const body = excerpt(src,source).body.replace(/<!-- summary -->[\s\S]*?<!-- \/summary -->/g,'');
            return [source,hash(body)];
          } catch { problem('MISSING_SUMMARY_SOURCE',id,source); return [source,null]; }
        });
        const digest = hash(JSON.stringify([text,risk,origins]));
        const state = !origins.length || origins.some(([,s])=>!s) ? 'unknown' :
          risk === 'high' ? 'original-only' : reviewed === digest ? 'reviewed' : 'review';
        record.summary = {state,digest,risk,origins,...(state==='reviewed'?{text}:{})};
      }
      record.fingerprint = hash(JSON.stringify([row,part.sha,watched,record.summary]));
      docs.set(id,record);
    } catch (e) { problem(e.message,id,{file:row.meta,target:row.source ?? row.repoSource}); }
  }
  cycles(parents,chain=>problem('PARENT_CYCLE',chain[0],chain));
  const byPath = new Map();
  for (const doc of docs.values()) add(byPath,doc.file,doc);
  const dependencies = new Map();
  function link(from,type,raw,origin,proof) {
    const to = resolve(raw);
    if (!types.has(type) || !docs.has(to)) {
      problem(!types.has(type)?'UNKNOWN_LINK':'MISSING_TARGET',from,{type,target:raw,proof});
      return;
    }
    const key = JSON.stringify([from,type,to]);
    if (!relations.has(key)) {
      relations.set(key,{from,type,to,evidence:[]});
      if (type !== 'references') add(dependencies,from,to);
    }
    relations.get(key).evidence.push({origin,proof});
  }
  const paragraphs = new Map();
  for (const doc of docs.values()) {
    const {id,meta,file,body,start} = doc;
    const row = definitions.get(id)[0];
    if (row.parent && !docs.has(doc.parent)) problem('MISSING_PARENT',id,row.parent);
    for (const target of words(row.requires)) link(id,'requires',target,'declared',meta);
    for (const l of list(row.links)) {
      if (l?.inferred) candidates.push({from:id,target:l.target,type:l.type,origin:'inferred',proof:meta});
      else link(id,l?.type,l?.target,'declared',meta);
    }
    if (!file.endsWith('.md')) continue;
    let fence;
    for (const [i,line] of body.split('\n').entries()) {
      if (fence) {
        if (fence.test(line)) fence=null;
        continue;
      }
      const marker=/^ {0,3}(\x60{3,}|~{3,})/.exec(line)?.[1];
      if (marker) {
        fence=new RegExp('^ {0,3}'+marker[0]+'{'+marker.length+',}\\s*$');
        continue;
      }
      for (const match of line.matchAll(/\[[^\]]*\]\(([^()\s]+)\)/g)) {
        const target = match[1].replace(/^<(.+)>$/,'$1');
        if (/^[a-z]+:/i.test(target)) continue;
        const proof = file + ':' + (start+i);
        try {
          const source = target.startsWith('#') ? file+target : path.posix.join(path.posix.dirname(file),decodeURIComponent(target));
          const part = excerpt(src,source);
          const hits = (byPath.get(part.file)??[]).filter(d=>d.start===part.start && d.end===part.end);
          if (hits.length===1) {
            link(id,'references',hits[0].id,'derived',proof);
            const refs = list(row.links).filter(x=>x?.type==='references' && !x.inferred);
            if (refs.length && !refs.some(x=>resolve(x.target)===hits[0].id)) {
              candidates.push({from:id,proof,origin:'conflict',declared:refs.map(x=>x.target),derived:hits[0].id,meta});
            }
          }
        } catch (e) { problem(e.message,proof,target); }
      }
    }
    const prose = body.replace(/^ {0,3}#{1,6}[ \t][^\n]*$/gm,heading=>' '.repeat(heading.length));
    for (const m of prose.matchAll(/(?:^|\n\n)([^\n][\s\S]*?)(?=\n\n|$)/g)) {
      const value = m[1].trim();
      if (!value || /^#/.test(value)) continue;
      const line = start + body.slice(0,m.index+m[0].indexOf(value)).split('\n').length - 1;
      const key = hash(value);
      if (!paragraphs.has(key)) paragraphs.set(key,new Map());
      paragraphs.get(key).set(file+':'+line,{id,file,line,canonic:doc.canonic});
    }
  }
  for (const group of paragraphs.values()) if (group.size>1) candidates.push({origin:'duplicate',positions:[...group.values()]});
  cycles(dependencies,chain=>{
    const kinds = chain.slice(1).map((to,i)=>[...relations.values()].find(e=>e.from===chain[i] && e.to===to && e.type!=='references').type);
    if (new Set(kinds).size === 1) problem('LINK_CYCLE',chain[0],chain);
    else candidates.push({origin:'mixed-cycle',chain,kinds});
  });
  const entries = [...docs.values()];
  const links = [...relations.values()];
  const manifest = [...src.cache.values()].map(d=>[d.file,d.sha]).sort();
  const version = {commit:src.commit,ref:src.ref,identity:src.identity,digest:hash(JSON.stringify(manifest))};
  return {version,manifest,entries,links,aliases:Object.fromEntries(resolved),tags:Object.fromEntries(tags),problems,candidates};
}

export function search(book, mode, value, expand=false) {
  const docs = new Map(book.entries.map(d=>[d.id,d]));
  const id = Object.hasOwn(book.aliases,value) ? book.aliases[value] : value;
  const tag = Object.hasOwn(book.tags,value) ? book.tags[value] : [value];
  const hits = new Map();
  function hit(doc,via,source) {
    if (!doc) return;
    if (!hits.has(doc.id)) hits.set(doc.id,{...doc,version:book.version,matches:[]});
    hits.get(doc.id).matches.push({via,source});
  }
  for (const d of docs.values()) {
    if (mode==='id' && d.id===id) hit(d,id===value?'id':'alias',value);
    if (mode==='task' && d.tasks.includes(value)) hit(d,'task',value);
    if (mode==='depth' && d.depth===value) hit(d,'depth',value);
    if (mode==='text' && (d.file.includes(value) || d.body.includes(value))) hit(d,'text',value);
    if (mode==='tag' && tag.length===1) {
      const seen = new Set();
      for (let at=d; at && !seen.has(at.id); at=docs.get(at.parent)) {
        seen.add(at.id);
        if (at.tags.includes(tag[0])) hit(d,at===d?'direct':'parent',at.id);
        if (!expand) break;
      }
    }
  }
  for (const edge of book.links) {
    if (mode==='from' && edge.from===id) hit(docs.get(edge.to),mode,edge);
    if (mode==='to' && edge.to===id) hit(docs.get(edge.from),mode,edge);
  }
  if (mode==='task' || expand) {
    for (const key of hits.keys()) {
      for (const edge of book.links) if (edge.from===key && edge.type==='requires') hit(docs.get(edge.to),'requires',edge);
    }
  }
  return [...hits.values()];
}

export function navigation(book) {
  const rows = ['# 文档导航', '', book.version.commit + ' / ' + book.version.digest, ''];
  for (const d of book.entries) {
    if (!validPath(d.file)) throw new Error('BAD_PATH');
    rows.push('- ['+d.id+'](./'+d.file.split('/').map(encodeURIComponent).join('/')+'#L'+d.start+') '+(d.depth??''));
  }
  return rows.join('\n')+'\n';
}
