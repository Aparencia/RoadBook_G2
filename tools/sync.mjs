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
// Resolve even an absent default via its deepest existing parent. A dangling
// junction or an inaccessible component must never be treated as absent.
function physical(dir) {
  let parent = path.resolve(dir);
  const suffix = [];
  while (!fs.lstatSync(parent,{throwIfNoEntry:false})) {
    check(path.dirname(parent) !== parent,'ISOLATION_REQUIRED');
    suffix.unshift(path.basename(parent));
    parent = path.dirname(parent);
  }
  const resolved = fs.realpathSync.native(parent);
  check(fs.statSync(resolved).isDirectory(),'ISOLATION_REQUIRED');
  return path.join(resolved,...suffix);
}
function isolated(dir) {
  const rel = path.relative(os.tmpdir(),dir);
  const active = [env.DSH_HOME,env.CODEX_HOME,...[os.homedir(),env.HOME,env.USERPROFILE]
    .filter(Boolean).flatMap(home=>['.dsh','.codex'].map(n=>path.join(home,n)))].filter(Boolean);
  const outside = (a,b) => path.isAbsolute(path.relative(a,b)) || path.relative(a,b).startsWith('..'+path.sep);
  if (path.isAbsolute(rel) || !/^rb019-[\w-]+[\\/].+/.test(rel)) return false;
  try {
    const candidate = physical(dir);
    return active.every(home=>{
      const real = physical(home);
      return outside(home,dir) && outside(dir,home) && outside(real,candidate) && outside(candidate,real);
    });
  } catch { return false; }
}
export async function execute(argv, host = native) {
  const info = { known, directions, experimental:false, node: process.version };
  try {
    const { values:v, positionals:[cmd,run,...rest] } = parseArgs({ args:argv, options, allowPositionals:true });
    check(!rest.length && ['doctor','plan','apply','rollback'].includes(cmd) &&
      (!run || (cmd === 'rollback' && !v.run)) && Object.values(v).every(x => x !== ''),'USAGE');
    const allowed = cmd === 'rollback' ? ['json','run','target-profile'] :
      ['json','dsh','codex','allow-version','direction','source-profile','target-profile',
        ...(cmd === 'doctor' ? ['dsh-profile','codex-profile'] : ['session','cwd'])];
    check(Object.keys(v).every(k=>allowed.includes(k)),'USAGE');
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
    Object.assign(info,{rootsConfirmed:false,rootsSource:'profile + sessions (inferred)',
      codexRpc:'static-only',dshBackend:'unconfirmed',probe:'node tools/sync-local.mjs --local'});
    info.versions = host.inspect(info);
    check(Object.keys(known).every(k => typeof info.versions?.[k] === 'string' &&
      info.versions[k].trim()),'FORMAT_CHANGED');
    info.dshSymbols = 'loaded';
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

export async function cli(args,host=native,output=console.log) {
  const print = obj => output(JSON.stringify(obj,null,args.includes('--json') ? 0 : 2));
  try { print({ok:true,...await execute(args,host)}); return 0; }
  catch (e) {
    const code = e.code?.startsWith('ERR_PARSE_ARGS') ? 'USAGE' : e.code ?? 'FORMAT_CHANGED';
    const hints = {
      USAGE:'检查子命令参数，迁移须指定 --direction --session --source-profile --target-profile，回滚只接收运行号、目标和 --json',
      DEPENDENCY_MISSING:'用 --dsh 和 --codex 指定可信程序绝对路径',
      UNSUPPORTED_VERSION:'核对 known 版本，仅在一次性测试目录尝试 --allow-version',
      ISOLATION_REQUIRED:'使用独立于当前配置的临时 rb019-*/src 与 dst',
      CONFLICT:'保留目标、清单及 .held，核查并发变动，不覆盖',
      RECOVERY_REQUIRED:'保全 .held 和清单，检查原路径及权限后人工恢复',
      BAD_BACKUP:'停止回滚并核对原始清单',
      LOCKED:'核查持锁进程，禁止抢锁',
      UNSAFE_PATH:'使用无链接的本机独立目录和源内文件',
      FORMAT_CHANGED:'检查宿主内部符号、原生格式与独立头帧',
      UNSUPPORTED_CONTENT:'只选择完整且无工具或附件的纯文本会话',
      CWD_MISMATCH:'核对会话记录与本机工作目录',
      LIMIT:'选择较短的会话，不截断',
      VERIFY_FAILED:'保留源文件，核对冷读角色、正文与目标 ID',
      SOURCE_CHANGED:'关闭源宿主后重新预演'
    };
    const {primary,cleanup,warnings,warning,lock,temp,recovery,held,manifest,file,runId,hint} = e;
    print({ok:false,...e.info,code,primary,cleanup,warnings,warning,lock,temp,recovery,held,manifest,file,runId,
      committed:false,conflict:code === 'CONFLICT',
      hint:hint ?? hints[code] ?? '核对宿主退出状态、文件权限与路径，见 design/sync.md'});
    return 1;
  }
}


if (import.meta.main) process.exitCode = await cli(process.argv.slice(2));
