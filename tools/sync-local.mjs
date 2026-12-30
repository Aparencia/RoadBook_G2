// Explicit synthetic integration only. Keep disposable profiles for human inspection.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { execute } from './sync.mjs';
import { check } from './lib/sync/model.mjs';

export async function rehearse(args,run = execute,emit = row=>console.log(JSON.stringify(row))) {
  if (import.meta.main) check(args.length === 1 && ['--local','--allow-version'].includes(args[0]),'USAGE');
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'rb019-'));
  const [seed,dsh,cx,cwd] = ['seed','dsh','cx','work'].map(s=>path.join(root,s));
  for (const dir of [seed,dsh,cx,cwd]) fs.mkdirSync(dir);
  const token = randomUUID();
  if (import.meta.main) emit({root,token});
  const messages = [['user','记住 '+token],['assistant','收到 '+token],['user','代码'],['assistant','```js\n42\n```']];
  const file = path.join(seed,'seed.jsonl');
  const rows = [{type:'session_meta',payload:{cwd,id:randomUUID()}},...messages.map(([role,text])=>({
    type:'response_item',payload:{type:'message',role,content:[{type:role === 'user'?'input_text':'output_text',text}]}
  }))];
  fs.writeFileSync(file,rows.map(x=>JSON.stringify(x)).join('\n')+'\n');
  async function migrate(direction,src,target,session) {
    const flags = ['--direction',direction,'--session',session,'--source-profile',src,'--target-profile',target,'--cwd',cwd];
    if (args[0] === '--allow-version') flags.push(args[0]);
    const plan = await step('plan',flags);
    const result = await step('apply',flags);
    check(plan.sourceDigest === result.sourceDigest && result.status === 'APPLIED','VERIFY_FAILED');
    check((await step('apply',flags)).status === 'NOOP','VERIFY_FAILED');
    return result;
  }
  let versions;
  async function step(command,flags) {
    try {
      const result = await run([command,...flags]);
      versions = result.versions ?? versions;
      emit({...result,command,versions,exit:0});
      return result;
    } catch(e) {
      emit({command,versions:e.info?.versions ?? versions,exit:1,code:e.code ?? 'FORMAT_CHANGED'});
      throw e;
    }
  }
  try {
    const v4 = await migrate('codex-to-dsh',seed,dsh,file);
    const rollout = await migrate('dsh-to-codex',dsh,cx,v4.file);
    const back = path.join(root,'back');
    fs.mkdirSync(back);
    const copy = await migrate('codex-to-dsh',cx,back,rollout.file);
    const result = await step('rollback',['--target-profile',back,'--run',copy.runId]);
    check(result.status === 'ROLLED_BACK' && !fs.existsSync(copy.file) &&
      (!copy.manifest || !fs.existsSync(copy.manifest)),'VERIFY_FAILED');
  } finally {
    if (!import.meta.main) fs.rmSync(root,{recursive:true,force:true});
  }
}
if (import.meta.main) await rehearse(process.argv.slice(2));
