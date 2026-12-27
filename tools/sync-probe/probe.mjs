import {registerHooks} from 'node:module'
import {open,writeFile,mkdir,readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {zstdDecompressSync} from 'node:zlib'
import path from 'node:path'
const base=path.join(path.dirname(process.execPath),'resources/app.asar/dsh/node_modules/@deepseek-ai')
const entry=name=>pathToFileURL(path.join(base,'dsh-'+name,'lib/index.js')).href
const importer=entry('deepseek-chat-import'), storage=entry('session-persistence-jsonl')
// Test-only named exports in this disposable process. No files in the installation are changed.
const exportsFor=new Map([[importer,'importDeepseekChatExport'],[storage,'sessionDir,toHeaderLine,eventLine,compressZstdFrame,SessionLogScanner']])
const hook=registerHooks({load(url,ctx,next){
 const r=next(url,ctx)
 if(exportsFor.has(url)) return {...r,source:r.source.toString()+'\nexport {'+exportsFor.get(url)+'}'}
 return r
}})
const codec=await import(storage)
const {importDeepseekChatExport}=await import(importer)
hook.deregister()
const [mode,prefix]=process.argv.slice(2)
if(!['before','after'].includes(prefix) || !['write','read'].includes(mode)
   || !path.basename(process.cwd()).startsWith('rb015-')) throw Error('run via probe.py')
if(mode==='write'){
 const fd=await open(prefix+'.zip')
 let log
 const result=await importDeepseekChatExport({
  createId:randomUUID,warn:console.error,workspaceRegistered:()=>true,
  sessionData:{async create(header,{seed}){log={header,seed};return log}},
  agents:{async createFromData(){return {dispose(){}}}}
 },{limits:{maxEntryBytes:1000000,maxTitleBytes:512,maxSessions:1},workspace:{id:'rb',path:process.cwd(),async attachSession(){}},archiveFd:fd.fd,onProgress(){}},new AbortController().signal)
 if(!log||result.sessionIds.length!==1) throw Error(JSON.stringify(result))
 const dir=codec.sessionDir(path.resolve(prefix,'sessions'),process.cwd(),log.header.id)
 await mkdir(dir,{recursive:true})
 const file=path.join(dir,'session.v4.jsonl.zstd')
 const header=JSON.stringify(codec.toHeaderLine(log.header))+'\n'
 const events=log.seed.map(codec.eventLine).join('\n')+'\n'
 const frames=await Promise.all([header,events].map(x=>codec.compressZstdFrame(Buffer.from(x))))
 await writeFile(file,Buffer.concat(frames),{flag:'wx'})
 await writeFile(prefix+'.path',file,{flag:'wx'})
}else{
 const file=await readFile(prefix+'.path','utf8')
 const data=zstdDecompressSync(await readFile(file))
 const cut=data.indexOf(10)+1
 const scanner=new codec.SessionLogScanner(data.subarray(0,cut),'strict')
 scanner.write(data.subarray(cut))
 const restored=scanner.finish()

 await writeFile(prefix+'.json',JSON.stringify(restored),{flag:'wx'})
}
