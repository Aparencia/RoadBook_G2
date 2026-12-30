import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { check, json, sha, utf8, uuid, validate } from './model.mjs';

const state = '.roadbook-sync';
const max = 8 * 1024 * 1024;
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
const inside = (root, file) => {
  const rel = path.relative(root,file);
  return rel && !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
};

// Check every component, including existing ancestors of a missing leaf.
export function safe(file) {
  let current = path.parse(file).root;
  check(current && file !== current && !current.startsWith('\\\\'), 'UNSAFE_PATH');
  for (const part of file.slice(current.length).split(path.sep)) {
    check(part && !/[:\\/\0]|[. ]$/.test(part) &&
      !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(part), 'UNSAFE_PATH');
    current = path.join(current,part);
    const s = stat(current);
    check(!s || (!s.isSymbolicLink() && (s.isDirectory() || (s.isFile() && s.nlink === 1))), 'UNSAFE_PATH');
  }
  return current;
}
export function profile(root) {
  check(stat(safe(root))?.isDirectory(), 'PROFILE_MISSING');
  return root;
}
export function read(file, limit = max) {
  const s = stat(safe(file));
  check(s?.isFile(), 'FILE_MISSING');
  check(s.size <= limit, 'LIMIT');
  const data = fs.readFileSync(file);
  check(data.length === s.size, 'CONFLICT');
  return data;
}

function matching(root, id, kind) {
  const found = [];
  let remaining = 20000;
  function walk(dir, depth) {
    check(depth <= 6, 'LIMIT');
    for (const name of fs.readdirSync(dir)) {
      check(--remaining >= 0, 'LIMIT');
      const file = safe(path.join(dir,name));
      if (stat(file).isDirectory()) walk(file,depth+1);
      else if (kind === 'dsh' ? name === 'session.v4.jsonl.zstd' && path.basename(dir) === id
        : name.endsWith('-' + id + '.jsonl')) found.push(file);
    }
  }
  const dir = safe(path.join(root,'sessions'));
  if (stat(dir)) walk(dir,0);
  return found;
}
export function locate(root, input, kind) {
  profile(root);
  if (uuid.test(input)) {
    const files = matching(root,input,kind);
    check(files.length === 1, files.length ? 'CONFLICT' : 'FILE_MISSING');
    return files[0];
  }
  const file = path.resolve(root,input);
  check(inside(root,file), 'UNSAFE_PATH');
  return safe(file);
}

export function targetId(direction, sourceId) {
  const s = sha(direction + ':' + sourceId);
  return [s.slice(0,8),s.slice(8,12),'4'+s.slice(13,16),'8'+s.slice(17,20),s.slice(20,32)].join('-');
}
function destination(root, direction, id, workspace, time) {
  if (direction === 'codex-to-dsh') {
    check(typeof workspace === 'string' && workspace && !/[\\/:]/.test(workspace), 'UNSAFE_PATH');
    return safe(path.join(root,'sessions',workspace,id,'session.v4.jsonl.zstd'));
  }
  check(direction === 'dsh-to-codex','USAGE');
  const date = time.slice(0,10).split('-');
  return safe(path.join(root,'sessions',...date,'rollout-'+time.slice(0,19).replaceAll(':','-')+'-'+id+'.jsonl'));
}
const backup = (root, run) => safe(path.join(root,state,run,'manifest.json'));
function load(root, run) {
  check(typeof run === 'string' && uuid.test(run), 'UNSAFE_PATH');
  const file = backup(root,run);
  try {
    const { checksum, ...m } = json(utf8(read(file,65536)));
    check(checksum === sha(JSON.stringify(m)) && m.runId === run && m.target === root &&
      m.original === null && uuid.test(m.sourceId) && m.targetId === targetId(m.direction,m.sourceId) &&
      [m.digest,m.sourceDigest].every(s => /^[a-f0-9]{64}$/.test(s)) &&
      m.tool === 'sync/1' && m.versions.node && m.versions.dsh && m.versions.codex &&
      typeof m.experimental === 'boolean' && new Date(m.time).toISOString() === m.time);
    check(m.file === destination(root,m.direction,m.targetId,m.workspace,m.time));
    return m;
  } catch (e) {
    if (e.code === 'UNSAFE_PATH') throw e;
    check(false,'BAD_BACKUP');
  }
}

export function plan({ source, direction, target, workspace, versions, experimental }) {
  profile(target);
  const { id: sourceId, cwd, messages } = validate(source);
  const sourceDigest = sha(JSON.stringify([cwd,messages]));
  const id = targetId(direction,sourceId);
  const dir = safe(path.join(target,state));
  const previous = [];
  if (stat(dir)) {
    for (const run of fs.readdirSync(dir)) {
      check(uuid.test(run),'BAD_BACKUP');
      const m = load(target,run);
      if (m.targetId === id) previous.push(m);
    }
  }
  const old = previous[0];
  const time = old?.time ?? new Date().toISOString();
  const file = destination(target,direction,id,workspace,time);
  const matches = matching(target,id,direction === 'codex-to-dsh' ? 'dsh' : 'codex');
  if (old) {
    check(previous.length === 1 && old.sourceDigest === sourceDigest && old.file === file &&
      matches.length === 1 && matches[0] === file && sha(read(file)) === old.digest,'CONFLICT');
  } else check(!matches.length && !stat(file),'CONFLICT');
  const runId = old?.runId ?? randomUUID();
  const manifest = backup(target,runId);
  return { status: old ? 'NOOP' : 'CREATE', direction, target, sourceId, sourceDigest, targetId: id,
    workspace, time, versions, experimental, runId, file, manifest, original: null, conflict: false,
    sourceCwd: cwd, targetCwd: cwd, count: messages.length, roles: messages.map(m => m[0]),
    checksums: messages.map(m => sha(m[1])), writes: old ? [] : [manifest,file] };
}

async function locked(root, fn) {
  const lock = safe(path.join(profile(root),state+'.lock'));
  try { fs.writeFileSync(lock,'',{ flag: 'wx', mode: 0o600 }); }
  catch (e) { if (e.code === 'EEXIST') check(false,'LOCKED'); throw e; }
  try { return await fn(); } finally { fs.unlinkSync(safe(lock)); }
}
function publish(file, bytes) {
  fs.mkdirSync(path.dirname(safe(file)),{ recursive: true, mode: 0o700 });
  const tmp = safe(file+'.'+randomUUID()+'.tmp');
  const fd = fs.openSync(tmp,'wx',0o600);
  try {
    try { fs.writeFileSync(fd,bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    check(!stat(safe(file)), 'CONFLICT');
    fs.renameSync(tmp,file);
  } finally { if (stat(safe(tmp))) fs.unlinkSync(tmp); }
}
function prune(dir, stop) {
  while (inside(stop,dir)) {
    try { fs.rmdirSync(safe(dir)); } catch { break; }
    dir = path.dirname(dir);
  }
}

export function apply(options, convert) {
  return locked(options.target, async () => {
    const p = plan(options);
    if (p.status === 'NOOP') return p;
    const bytes = await convert(p);
    check(Buffer.isBuffer(bytes) && bytes.length && bytes.length <= max,'LIMIT');
    check(plan(options).status === 'CREATE','CONFLICT');
    const { runId, direction, sourceId, sourceDigest, target, targetId, workspace, file,
      original, time, versions, experimental, manifest } = p;
    const m = { tool: 'sync/1', runId, direction, sourceId, sourceDigest, target, targetId,
      workspace, file, original, time, versions, experimental, digest: sha(bytes) };
    let saved = false;
    try {
      publish(manifest,JSON.stringify({ ...m, checksum: sha(JSON.stringify(m)) }));
      saved = true;
      load(target,runId);
      publish(file,bytes);
    } catch (e) {
      if (saved) fs.unlinkSync(safe(manifest));
      prune(path.dirname(manifest),target);

      throw e;
    }
    return { ...p, status: 'APPLIED' };
  });
}

export function rollback(target, runId) {
  return locked(target, () => {
    const m = load(target,runId);
    check(stat(m.file)?.isFile() && sha(read(m.file)) === m.digest, 'CONFLICT');
    const manifest = backup(target,runId);
    const bytes = read(manifest);
    fs.unlinkSync(manifest);
    try { fs.unlinkSync(safe(m.file)); }
    catch (e) { publish(manifest,bytes); throw e; }
    prune(path.dirname(manifest),target);
    return { status: 'ROLLED_BACK', runId, file: m.file };
  });
}
