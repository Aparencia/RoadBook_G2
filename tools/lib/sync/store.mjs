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

function matching(root, id, kind, target = false) {
  const found = [];
  let remaining = 20000;
  function walk(dir, depth) {
    check(depth <= 6, 'LIMIT');
    for (const name of fs.readdirSync(dir)) {
      check(--remaining >= 0, 'LIMIT');
      const file = safe(path.join(dir,name));
      if (target && kind === 'dsh' && path.basename(dir).toLowerCase() === id) found.push(file);
      else if (stat(file).isDirectory()) walk(file,depth+1);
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
    check(typeof workspace === 'string' && workspace && !/[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(workspace) &&
      !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(workspace),'UNSAFE_PATH');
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
  const matches = matching(target,id,direction === 'codex-to-dsh' ? 'dsh' : 'codex',true);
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
  const owner = randomUUID();
  try { fs.writeFileSync(lock,owner,{ flag: 'wx', mode: 0o600 }); }
  catch (e) { if (e.code === 'EEXIST') check(false,'LOCKED'); throw e; }
  let result;
  try { result = await fn(); return result; }
  finally {
    try {
      check(read(lock,128).toString() === owner,'LOCKED');
      fs.unlinkSync(lock);
    } catch (e) {
      if (!result) throw e;
      Object.assign(result,{ warning:'LOCK_RETAINED', lock, hint:'停止后续操作，人工核查锁归属及残留文件' });
    }
  }
}
function publish(file, bytes) {
  let ancestor = path.dirname(safe(file));
  while (!stat(ancestor)) ancestor = path.dirname(ancestor);
  fs.mkdirSync(path.dirname(file),{ recursive: true, mode: 0o700 });
  const tmp = safe(file+'.'+randomUUID()+'.tmp');
  let fd;
  try {
    fd = fs.openSync(tmp,'wx',0o600);
    try { fs.writeFileSync(fd,bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    check(!stat(safe(file)), 'CONFLICT');
    try { fs.linkSync(tmp,file); }
    catch (e) {
      if (['EEXIST','EPERM'].includes(e.code)) check(false,'CONFLICT');
      throw e;
    }
  } catch (e) {
    if (fd !== undefined) fs.unlinkSync(tmp);
    prune(path.dirname(file),ancestor);
    throw e;
  }
  // The link is the commit point. Cleanup cannot invalidate a published target.
  try { fs.unlinkSync(tmp); } catch { return tmp; }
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
      const leftover = publish(manifest,JSON.stringify({ ...m, checksum: sha(JSON.stringify(m)) }));
      saved = true;
      check(!leftover,'TEMP_RETAINED');
      load(target,runId);
      const temp = publish(file,bytes);
      if (temp) Object.assign(p,{warning:'TEMP_RETAINED',temp});
    } catch (e) {
      if (saved) fs.unlinkSync(manifest);
      prune(path.dirname(manifest),target);

      throw e;
    }
    return { ...p, status: 'APPLIED' };
  });
}

export function rollback(target, runId) {
  return locked(target, () => {
    const m = load(target,runId);
    const identity = fs.lstatSync(m.file,{bigint:true,throwIfNoEntry:false});
    check(identity?.isFile() && sha(read(m.file)) === m.digest, 'CONFLICT');
    const manifest = backup(target,runId);
    const bytes = read(manifest);
    const held = safe(m.file+'.'+randomUUID()+'.held');
    const unchanged = () => {
      const current = fs.lstatSync(safe(held),{bigint:true});
      check(!stat(m.file) && current.ino === identity.ino && current.dev === identity.dev &&
        sha(read(held)) === m.digest,'CONFLICT');
    };
    fs.renameSync(safe(m.file),held);
    try {
      unchanged();
      check(bytes.equals(read(manifest)),'BAD_BACKUP');
      fs.unlinkSync(manifest);
      unchanged();
      fs.unlinkSync(held);
    } catch (error) {
      // Never replace a recreated path. Keep the isolated copy as recovery evidence.
      try {
        if (!stat(manifest)) publish(manifest,bytes);
      } finally {
        try {
          if (!stat(m.file)) {
            fs.linkSync(safe(held),safe(m.file));
            fs.unlinkSync(held);
          }
        } catch { check(false,'RECOVERY_REQUIRED'); }
      }
      throw error;
    }
    prune(path.dirname(manifest),target);
    return { status: 'ROLLED_BACK', runId, file: m.file };
  });
}
