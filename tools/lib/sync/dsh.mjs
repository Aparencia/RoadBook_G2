// Run only in the disposable Electron-as-Node child. No installation writes.
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { zstdDecompressSync } from 'node:zlib';
import { check, utf8, dshLog } from './model.mjs';

const base = path.join(path.dirname(process.execPath),'resources/app.asar');
const entry = name => pathToFileURL(path.join(base,'dsh/node_modules/@deepseek-ai/dsh-'+name,'lib/index.js')).href;
const storage = entry('session-persistence-jsonl'), importer = entry('deepseek-chat-import');
const symbols = new Map([[storage,'sessionDir,toHeaderLine,eventLine,compressZstdFrame,SessionLogScanner,scanZstdFrames,assertIndependentHeaderFrame'],
  [importer,'importDeepseekChatExport']]);
const hook = registerHooks({load(url,ctx,next) {
  const r = next(url,ctx);
  return symbols.has(url) ? {...r,source:r.source.toString()+'\nexport {'+symbols.get(url)+'}'} : r;
}});
const codec = await import(storage);
const { importDeepseekChatExport } = await import(importer);
hook.deregister();
for (const name of symbols.get(storage).split(',')) check(typeof codec[name] === 'function','FORMAT_CHANGED');
check(typeof importDeepseekChatExport === 'function','FORMAT_CHANGED');

async function run({mode,cwd,id,data}) {
  if (mode === 'inspect') return JSON.parse(fs.readFileSync(path.join(base,'package.json'))).version;
  if (mode === 'workspace') return path.basename(path.dirname(codec.sessionDir(process.cwd(),cwd,id)));
  if (mode === 'read') {
    const compressed = Buffer.from(data,'base64');
    const {frames,tornStart} = codec.scanZstdFrames(compressed,3);
    check(tornStart == null && frames.length === 2 && frames[1].end === compressed.length,'FORMAT_CHANGED');
    const max = 8*1024*1024;
    const header = zstdDecompressSync(compressed.subarray(0,frames[0].end),{maxOutputLength:max});
    codec.assertIndependentHeaderFrame(header);
    const line = JSON.parse(utf8(header));
    check(line.type === 'session' && line.version === 4 && header.length < max,'FORMAT_CHANGED');
    const events = zstdDecompressSync(compressed.subarray(frames[1].start),{maxOutputLength:max-header.length});
    utf8(events);
    check(events.at(-1) === 10,'FORMAT_CHANGED');
    const scanner = new codec.SessionLogScanner(header,'strict');
    scanner.write(events);
    const log = scanner.finish();
    check(log.committedBytes === header.length + events.length,'FORMAT_CHANGED');
    return dshLog(log);
  }
  check(mode === 'encode');
  const fd = fs.openSync('input.zip','r');
  let log;
  try {
    const result = await importDeepseekChatExport({
      createId:randomUUID, warn:()=>check(false,'FORMAT_CHANGED'), workspaceRegistered:()=>true,
      sessionData:{async create(header,{seed}) { log={header,seed}; return log; }},
      agents:{async createFromData(){ return {dispose(){}}; }}
    },{ limits:{maxEntryBytes:2000000,maxTitleBytes:512,maxSessions:1},
      workspace:{id:'rb',path:cwd,async attachSession(){}},archiveFd:fd,onProgress(){} },
    new AbortController().signal);
    check(log && result.sessionIds.length === 1,'FORMAT_CHANGED');
  } finally { fs.closeSync(fd); }
  log.header.id = id;
  const frames = [JSON.stringify(codec.toHeaderLine(log.header)),log.seed.map(codec.eventLine).join('\n')];
  return Buffer.concat(await Promise.all(frames.map(s => codec.compressZstdFrame(Buffer.from(s+'\n'))))).toString('base64');
}
try { console.log(JSON.stringify({result:await run(JSON.parse(fs.readFileSync(0,'utf8')))})); }
catch (e) { console.log(JSON.stringify({error:e.code ?? 'FORMAT_CHANGED'})); }
