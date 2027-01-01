import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gitZ, gitBuffer, resolveCommit } from './git.mjs';

export const hash = value => createHash('sha256').update(value).digest('hex');
export const words = value => Array.isArray(value) && value.every(x => typeof x === 'string') ? value : [];

function listed(root, args) {
  const r = gitZ(args, { cwd: root });
  if (r.code) throw new Error(r.err);
  return r.parts;
}

export function validPath(p) {
  return typeof p === 'string' && !/[\\:\x00-\x1f]/.test(p) &&
    p.split('/').every(s => s && !/^(?:\.{1,2}|\.git|\.roadbook|\.codex|\.worktrees|node_modules)$/i.test(s));
}

// Only explicitly referenced public project material is eligible for export.
function allowed(p) {
  return validPath(p) && /\.(?:md|mdx|json|[cm]?[jt]sx?|sql|ya?ml|py|go|rs|txt|toml|java|css|html)$/i.test(p)
    && !/(?:^|\/)(?:private|runs|secrets|credentials)(?:\/|\.|$)/i.test(p);
}

export function sources(root, ref = 'WORKTREE') {
  const live = ref === 'WORKTREE';
  if (!/^[\w][\w./~^-]*$/.test(ref)) throw new Error('INVALID_REF');
  const commit = resolveCommit(root, live ? 'HEAD' : ref);
  if (!commit) throw new Error('UNKNOWN_VERSION: ' + ref);
  const tree = new Map();
  for (const row of listed(root, ['ls-tree','-rz',commit])) {
    const [meta, ...rest] = row.split('\t');
    const [mode,,oid] = meta.split(' ');
    if (/^100/.test(mode)) tree.set(rest.join('\t'),oid);
  }
  const files = live ? listed(root, ['ls-files','-z','--cached','--others','--exclude-standard']) : [...tree.keys()];
  const names = new Set(files.filter(allowed));
  const cache = new Map();
  function get(file) {
    if (!names.has(file)) return null;
    if (cache.has(file)) return cache.get(file);
    let bytes;
    if (live) {
      const abs = path.join(root,file);
      const stat = fs.lstatSync(abs,{throwIfNoEntry:false});
      if (!stat?.isFile() || path.relative(fs.realpathSync(root),fs.realpathSync(abs)) !== path.normalize(file)) return null;
      bytes = fs.readFileSync(abs);
    } else {
      const r = gitBuffer(['cat-file','blob',tree.get(file)], {cwd:root});
      if (r.code) throw new Error('SOURCE_UNAVAILABLE: '+file);
      bytes = r.out;
    }
    const oid = tree.get(file);
    const local = live && (!oid || createHash(oid.length===64?'sha256':'sha1')
      .update('blob '+bytes.length+'\0').update(bytes).digest('hex') !== oid);
    const entry = {file, local, sha:hash(bytes), text:new TextDecoder('utf-8',{fatal:true}).decode(bytes)};
    cache.set(file,entry);
    return entry;
  }
  return {commit,ref,get,names,cache,identity:hash(fs.realpathSync(root))};
}

export function headings(text) {
  const out = [];
  let fence, comment = false;
  const lines = text.split(/\r?\n/);
  for (const [index,value] of lines.entries()) {
    if (fence) {
      if (fence.test(value)) fence = null;
      continue;
    }
    if (comment) {
      if (value.includes('-->')) comment = false;
      continue;
    }
    if (/^ {0,3}<!--/.test(value) && !value.includes('-->')) { comment = true; continue; }
    const block = /^ {0,3}(\x60{3,}|~{3,})/.exec(value);
    if (block) {
      fence = new RegExp('^ {0,3}'+block[1][0]+'{'+block[1].length+',}\\s*$');
      continue;
    }
    const h = /^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/.exec(value);
    if (h) out.push({title:h[2].replace(/\s+#+$/,''),level:h[1].length,start:index+1});
  }
  return out;
}

export const slug = title => title.toLowerCase().replace(/[^\p{L}\p{N}_\s-]/gu,'').replace(/\s/g,'-');

export function excerpt(src, locator) {
  const [file,anchor,...extra] = locator.split('#');
  if (extra.length || anchor === '') throw new Error('BAD_ANCHOR');
  const data = src.get(file);
  if (!data) throw new Error('MISSING_SOURCE');
  const lines = data.text.split(/\r?\n/);
  let start = 1, end = lines.length, title = file;
  if (lines.at(-1) === '' && end > 1) end--;
  const span = /^L(\d+)(?:-L?(\d+))?$/.exec(anchor);
  if (span) {
    start = Number(span[1]);
    end = Number(span[2] ?? span[1]);
    if (!start || end < start || end > lines.length - Number(lines.at(-1)==='')) throw new Error('LINE_RANGE');
  } else if (anchor) {
    const all = headings(data.text);
    const matches = all.filter(h => h.title === anchor || slug(h.title) === anchor);
    if (matches.length !== 1) throw new Error(matches.length ? 'AMBIGUOUS_ANCHOR' : 'MISSING_ANCHOR');
    const h = matches[0];
    start = h.start;
    title = h.title;
    const next = all.find(x => x.start > start && x.level <= h.level);
    if (next) end = next.start-1;
  }
  const body = lines.slice(start-1,end).join('\n');
  return {file, start, end, title, body, local:data.local, sha:hash(body)};
}
