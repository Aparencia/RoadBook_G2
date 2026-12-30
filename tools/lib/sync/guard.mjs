import { spawn } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { check } from './model.mjs';

// Windows checks share modes against existing handles AND every subsequent open.
// Keep the read handle alive through the synchronous verify/unlink section.
const program = String.raw`$ErrorActionPreference='Stop'
while ($null -ne ($line=[Console]::ReadLine())) {
  $name=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line))
  try { $f=[IO.File]::Open($name,'Open','Read',([IO.FileShare]::Read -bor [IO.FileShare]::Delete)) }
  catch { [Console]::WriteLine('busy'); continue }
  try { [Console]::WriteLine('ready'); [void][Console]::ReadLine() }
  finally { $f.Dispose() }
  [Console]::WriteLine('closed')
}`;
let idle;
function powershell() {
  const root = process.env.SystemRoot;
  check(typeof root === 'string' && root.length > 0 && path.isAbsolute(root) &&
    !root.includes('\0'),'PROTECTION_UNAVAILABLE');
  return path.join(root,'System32/WindowsPowerShell/v1.0/powershell.exe');
}
function start(exe) {
  const child = spawn(exe,['-NoProfile','-NonInteractive','-Command',program],
    {windowsHide:true,stdio:['pipe','pipe','ignore']});
  child.on('error',()=>{});
  child.stdin.on('error',()=>child.kill());
  return {child,lines:createInterface({input:child.stdout})[Symbol.asyncIterator]()};
}
export async function protectedDelete(file, remove) {
  check(process.platform === 'win32','PROTECTION_UNAVAILABLE');
  const exe = powershell();
  const worker = idle ?? start(exe);
  idle = undefined;
  clearTimeout(worker.timer);
  const {child,lines} = worker;
  const timer = setTimeout(()=>child.kill(),10000);
  let reusable = false;
  try {
    child.stdin.write(Buffer.from(file).toString('base64')+'\n');
    const answer = (await lines.next()).value;
    check(answer === 'ready',answer === 'busy' ? 'CONFLICT' : 'PROTECTION_UNAVAILABLE');
    try { remove(); }
    finally {
      child.stdin.write('\n');
      reusable = (await lines.next().catch(()=>({}))).value === 'closed';
    }
  } finally {
    clearTimeout(timer);
    if (reusable && !idle) {
      idle = worker;
      worker.timer = setTimeout(()=>{ idle = undefined; child.stdin.end(); },150);
    } else child.kill();
  }
}
