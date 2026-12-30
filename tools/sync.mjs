import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { check, validate, verify } from './lib/sync/model.mjs';
import { apply, locate, plan, profile, read, rollback, safe, targetId } from './lib/sync/store.mjs';
import * as native from './lib/sync/native.mjs';

export const known = { node: '26', dsh: '0.4.0-rc.1', codex: '0.180.0-alpha.5.1' };
const directions = ['dsh-to-codex','codex-to-dsh'];
const env = process.env;
const options = Object.fromEntries(['direction','session','source-profile','target-profile','cwd',
  'run','codex','dsh','codex-profile','dsh-profile'].map(k => [k,{type:'string'}]));
for (const k of ['json','allow-version']) options[k] = {type:'boolean'};

function findCodex() {
  const paths = (env.PATH ?? '').split(path.delimiter).filter(path.isAbsolute);
  const apps = path.join(env.ProgramFiles ?? 'C:\\Program Files','WindowsApps');
  try {
    for (const d of fs.readdirSync(apps).sort().reverse())
      if (/^OpenAI\.Codex_[\d.]+_x64__2p2nqsd0c76g0$/.test(d)) paths.push(path.join(apps,d,'app/resources'));
  } catch { /* explicit --codex remains available */ }
  return paths.map(d => path.join(d,'codex.exe')).find(f => fs.existsSync(f)) ?? 'codex.exe';
}
function isolated(dir) {
  const rel = path.relative(os.tmpdir(),dir);
  return !path.isAbsolute(rel) && /^rb019-[\w-]+[\\/].+/.test(rel);
}
export async function execute(argv, host = native) {
  const info = { known, directions, experimental:false, node: process.version };
  try {
    const { values:v, positionals:[cmd,run,...rest] } = parseArgs({ args:argv, options, allowPositionals:true });
    check(!rest.length && ['doctor','plan','apply','rollback'].includes(cmd) &&
      (!run || (cmd === 'rollback' && !v.run)) && Object.values(v).every(x => x !== ''),'USAGE');
    const direction = v.direction ?? directions[0];
    check(directions.includes(direction),'USAGE');
    const forward = direction === directions[0];
    const dshHome = path.resolve(v['dsh-profile'] ?? env.DSH_HOME ?? path.join(os.homedir(),'.dsh'));
    const codexHome = path.resolve(v['codex-profile'] ?? env.CODEX_HOME ?? path.join(os.homedir(),'.codex'));
    const src = path.resolve(v['source-profile'] ?? (forward ? dshHome : codexHome));
    const target = path.resolve(v['target-profile'] ?? (forward ? codexHome : dshHome));
    Object.assign(info,{ direction, src, target, session:v.session,
      dsh:path.resolve(v.dsh ?? env.ROADBOOK_DSH ?? 'D:\\Program Files\\AICode\\DSH\\DeepSeek Harness.exe'),
      codex:path.resolve(v.codex ?? env.ROADBOOK_CODEX ?? findCodex()),
      dshRoot:path.join(forward ? src : target,'sessions'), codexRoot:path.join(forward ? target : src,'sessions') });
    if (cmd === 'rollback') {
      check(v['target-profile'] && (run || v.run),'USAGE');
      return await rollback(target,run ?? v.run);
    }
    if (v['allow-version']) {
      check(v['source-profile'] && v['target-profile'] && isolated(src) && isolated(target),'ISOLATION_REQUIRED');
      profile(src); profile(target);
      info.experimental = true;
    }
    info.versions = host.inspect(info);
    check(Object.keys(known).every(k => typeof info.versions?.[k] === 'string' &&
      info.versions[k].trim()),'FORMAT_CHANGED');
    info.formats = ['DSH v4 strict','Codex rollout','externalAgentConfig/detect+import','thread/list+resume'];
    check(info.experimental || Object.keys(known).every(k => known[k] === info.versions[k]),'UNSUPPORTED_VERSION');
    if (cmd === 'doctor') return info;
    check(v.direction && v.session && v['source-profile'] && v['target-profile'],'USAGE');
    for (const [a,b] of [[src,target],[target,src]]) {
      const rel = path.relative(a,b);
      check(path.isAbsolute(rel) || rel.startsWith('..'+path.sep),'UNSAFE_PATH');
    }
    profile(target);
    info.sourceFile = locate(src,v.session,forward ? 'dsh' : 'codex');
    const original = read(info.sourceFile);
    const source = validate(host.decode(info,original));
    check(!v.cwd || path.resolve(v.cwd) === source.cwd,'CWD_MISMATCH');
    safe(source.cwd);
    check(fs.statSync(source.cwd,{throwIfNoEntry:false})?.isDirectory(),'CWD_MISMATCH');
    if (v.session === path.basename(v.session) && /^[a-f0-9-]{36}$/.test(v.session))
      check(source.id === v.session,'VERIFY_FAILED');
    const workspace = forward ? undefined : host.workspace(info,source.cwd,targetId(direction,source.id));
    const request = { ...info,source,workspace };
    if (cmd === 'plan') return { ...info,...plan(request) };
    return { ...info,...await apply(request,async p => {
      const { bytes,restored } = await host.convert(info,source,p);
      verify(source,restored);
      check(restored.id === p.targetId,'VERIFY_FAILED');
      check(original.equals(read(info.sourceFile)),'SOURCE_CHANGED');
      return bytes;
    }) };
  } catch (e) {
    e.info = info;
    throw e;
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const print = obj => console.log(JSON.stringify(obj,null,args.includes('--json') ? 0 : 2));
  try { print({ok:true,...await execute(args)}); }
  catch (e) {
    const code = e.code?.startsWith('ERR_PARSE_ARGS') ? 'USAGE' : e.code ?? 'FORMAT_CHANGED';
    print({ok:false,...e.info,code,conflict:code === 'CONFLICT',
      hint:'检查 --dsh / --codex、版本、隔离 profile、会话类型和 cwd，见 design/sync.md'});
    process.exitCode = 1;
  }
}
