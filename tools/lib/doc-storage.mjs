import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { sources, hash } from './doc-source.mjs';
import { catalog } from './doc-catalog.mjs';
import { absoluteGitDir } from './git.mjs';

async function sqlite(file, readOnly) {
  const { DatabaseSync } = await import('node:sqlite');
  return new DatabaseSync(file, {readOnly});
}

async function save(file, book, mode, names) {
  const db = await sqlite(file,false);
  try {
    db.exec('BEGIN; CREATE TABLE document_set (format TEXT, names TEXT, payload TEXT, checksum TEXT)');
    const payload = JSON.stringify(book);
    db.prepare('INSERT INTO document_set VALUES (?,?,?,?)').run(mode,names,payload,hash(payload));
    db.exec('CREATE TABLE objects (id TEXT PRIMARY KEY, file TEXT, body TEXT)');
    const insert = db.prepare('INSERT INTO objects VALUES (?,?,?)');
    for (const d of book.entries) insert.run(d.id,d.file,d.body);
    db.exec('COMMIT');
  } finally { db.close(); }
}

async function load(file, mode) {
  const db = await sqlite(file,true);
  try {
    const row = db.prepare('SELECT * FROM document_set').get();
    if (row?.format!==mode || hash(row.payload)!==row.checksum) throw new Error('BAD_SNAPSHOT');
    return {book:JSON.parse(row.payload),names:row.names};
  } finally { db.close(); }
}

export async function snapshot(root,ref,file) {
  if (!ref || ref==='WORKTREE') throw new Error('PIN_VERSION');
  const book = catalog(root,ref);
  book.omitted = book.problems.filter(p=>p.code.includes('MISSING') || p.code==='INVALID_LOCATOR');
  const fd = fs.openSync(file,'wx',0o600);
  fs.closeSync(fd);
  try { await save(file,book,'snapshot/1',''); }
  catch (error) { fs.unlinkSync(file); throw error; }
  return {file,version:book.version,objects:book.entries.length,omitted:book.omitted};
}

export async function offline(file) {
  return (await load(file,'snapshot/1')).book;
}

function signature(src) {
  return hash(JSON.stringify([src.identity,src.commit,src.ref,[...src.names].sort()]));
}
function matches(src,book,names) {
  return signature(src)===names && book.manifest.every(([file,sha])=>src.get(file)?.sha===sha);
}

export async function indexed(root,ref) {
  const dir = absoluteGitDir(root);
  if (!dir) throw new Error('NO_GIT_DIR');
  const file = path.join(dir,'roadbook-docs-v1.sqlite');
  const src = sources(root,ref);
  const names = signature(src);
  let reason = 'cold';
  if (fs.existsSync(file)) {
    try {
      const stored = await load(file,'cache/1');
      if (matches(src,stored.book,stored.names)) return {book:stored.book,via:'sqlite',bytes:fs.statSync(file).size};
      reason='stale';
    } catch { reason='unreadable'; }
  }
  const book = catalog(root,ref);
  if (book.problems.length) return {book,via:'scan',reason:'source-gaps'};
  const tmp = file+'.'+randomUUID();
  try {
    await save(tmp,book,'cache/1',names);
    if (!matches(sources(root,ref),book,names)) return {book:catalog(root,ref),via:'scan',reason:'changed'};
    fs.renameSync(tmp,file);
    return {book,via:'scan',reason,bytes:fs.statSync(file).size};
  } catch { return {book,via:'scan',reason:'refresh-failed'}; }
  finally { fs.rmSync(tmp,{force:true}); }
}
