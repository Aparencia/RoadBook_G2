import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { codexLog, dshLog, verify, utf8, validate, resumed } from '../lib/sync/model.mjs';

const id = randomUUID(), cwd = process.cwd();
const messages = [['user', '中文 ' + randomUUID()], ['assistant', '```js\n42\n```']];
const source = { id, cwd, messages };
const events = messages.map(([role,text], seq) => ({
  seq, type: role + '/message', surfaceOp: 'append',
  data: { role, content: [{ type: 'text', text }] },
}));
const dsh = { meta: { id, version: 4, cwd }, events, inheritedEventCount: 0 };
const records = [{ type: 'session_meta', payload: { id, cwd } },
  ...messages.map(([role,text], i) => ({ type: 'response_item',
    payload: { type: 'message', role, content: [{ type: i ? 'output_text' : 'input_text', text }] } }))];
const parse = rows => codexLog(rows.map(x => JSON.stringify(x)).join('\n'));

test('Sync · v4 / rollout / resume preserve text, only remove extra import marker', () => {
  verify(source, dshLog(dsh));
  verify(source, parse(records));
  const items = [{ type: 'userMessage', content: events[0].data.content },
    { type: 'agentMessage', text: messages[1][1] },
    { type: 'agentMessage', text: '<EXTERNAL SESSION IMPORTED>' }];
  verify(source, resumed({ id, cwd, turns: [{ items }] }, source));
  assert.throws(() => resumed({ id, cwd, turns: [{ items: [...items, { type: 'reasoning' }] }] }, source));
  for (const bad of [messages.slice(0,1), messages.toReversed(), [['assistant','x'],messages[1]],
    [messages[0],['assistant',messages[1][1]+'!']]]) {
    assert.throws(() => verify(source, { ...source, messages: bad }));
  }
  assert.throws(() => verify(source, { ...source, cwd: cwd + 'x' }));
});

test('Sync · unsupported content, ancestry, bad bytes, cwd and bounds fail closed', () => {
  for (const type of ['tool','reasoning','image','edit','branch','merge','unknown']) {
    assert.throws(() => dshLog({ ...dsh, events: [...events,{ type, seq: 2 }] }));
    assert.throws(() => parse([...records,{ type: 'response_item', payload: { type } }]));
    const copy = structuredClone(dsh);
    copy.events[0].data.content.push({ type });
    assert.throws(() => dshLog(copy));
  }
  assert.throws(() => dshLog({ ...dsh, inheritedEventCount: 1 }));
  assert.throws(() => parse([{ type: 'session_meta', payload: { id,cwd,parents: [id,id] } }, ...records.slice(1)]));
  assert.throws(() => utf8(Buffer.of(255)), { code: 'INVALID_UTF8' });
  assert.throws(() => validate({ ...source, cwd: '' }), { code: 'CWD_MISMATCH' });
  assert.throws(() => validate({ ...source, messages: Array(1001).fill(messages[0]) }), { code: 'LIMIT' });
});


test('M6 malformed text elements',()=>{
  for (const field of ['textElements','text_elements']) for (const v of [{attachment:'x'},null,1,['x']]) {
    const copy = structuredClone(records);
    copy[1].payload.content[0][field]=v;
    assert.throws(()=>parse(copy),{code:'UNSUPPORTED_CONTENT'});
  }
});
test('S3 task lifecycle and nested resume',()=>{
  const task = type=>({type:'event_msg',payload:{type,turn_id:'one'}});
  const start = task('task_started'), end = task('task_complete');
  const rows = [records[0],start,...records.slice(1)];
  verify(source,parse([...rows,end]));
  for(const bad of [rows,[...rows,end,end],[...rows,start,end]])
    assert.throws(()=>parse(bad),{code:'UNSUPPORTED_CONTENT'});
  const item = {type:'agentMessage',text:'<EXTERNAL SESSION IMPORTED>'};
  const expected = {...source,messages:[['assistant',item.text]]};
  verify(expected,resumed({id,cwd,turns:[{items:[item]}]},expected));
  for(const extra of [{parents:[1,2]},{attachment:{}},{memoryCitation:{}}])
    assert.throws(()=>resumed({id,cwd,turns:[{items:[{...item,...extra}]}]},expected),{code:'UNSUPPORTED_CONTENT'});
});
test('S3 DSH lifecycle and nested reason',()=>{
  const log = reason=>({...dsh,events:[{type:'turn/start',data:{turn:1}}, {type:'step/start',data:{turn:1,step:1}},
    ...events,{type:'step/end',data:{turn:1,step:1}},{type:'turn/end',data:{turn:1,reason}}].map((e,seq)=>({...e,seq}))});
  const good = log({kind:'completed'});
  verify(source,dshLog(good));
  for(const bad of [log({kind:'completed',parents:[1,2]}),{...good,events:good.events.slice(0,-1)}])
    assert.throws(()=>dshLog(bad),{code:'UNSUPPORTED_CONTENT'});
});


test('R2-M4 reject nested scalars across responses, events and resumed items',()=>{
  for(const phase of [{attachment:'x'},[],42,'unknown']) {
    const bad=structuredClone(records);
    bad[2].payload.phase=phase;
    assert.throws(()=>parse(bad),{code:'UNSUPPORTED_CONTENT'});
    const echo={type:'event_msg',payload:{type:'agent_message',message:messages[1][1],phase}};
    assert.throws(()=>parse([records[0],records[2],echo]),{code:'UNSUPPORTED_CONTENT'});
    const item={type:'agentMessage',text:'x',phase};
    assert.throws(()=>resumed({id,cwd,turns:[{items:[item]}]},source),{code:'UNSUPPORTED_CONTENT'});
  }
  for(const key of ['id','startedAtMs','completedAtMs']) {
    const item={type:'agentMessage',text:'x',[key]:{tool:'x'}};
    assert.throws(()=>resumed({id,cwd,turns:[{items:[item]}]},source),{code:'UNSUPPORTED_CONTENT'});
  }
});

test('R3-M1 thread_settings and meta.source shapes fail closed',()=>{
  const tsBase={
    model:'gpt-test',model_provider_id:'openai',approval_policy:'on-request',
    approvals_reviewer:'user',requested_approvals_reviewer:'user',
    permission_profile:{type:'managed',file_system:{type:'restricted',entries:[
      {path:{type:'special',value:{kind:'root'}},access:'read'}]},network:'restricted'},
    active_permission_profile:{id:':read-only'},
    cwd,
    runtime_workspace_roots:[cwd],
    collaboration_mode:{mode:'default',settings:{model:'gpt-test',reasoning_effort:null,developer_instructions:null}},
    disabled_plugin_ids:[],
    guardian_retention:{assistant_record_bytes:3600,user_record_bytes:3600},
  };
  const withTs=(ts=tsBase,metaExtra={})=>[
    {type:'session_meta',payload:{id,cwd,source:'vscode',...metaExtra}},
    {type:'event_msg',payload:{type:'thread_settings_applied',thread_id:id,thread_settings:ts}},
    ...records.slice(1),
  ];
  verify(source,parse(withTs()));
  for(const key of ['permission_profile','active_permission_profile','runtime_workspace_roots',
    'collaboration_mode','disabled_plugin_ids','guardian_retention']){
    const bad=[{attachment:'x'},'x',42,true];
    if(key==='runtime_workspace_roots') bad.push(['x'],[{}]);
    else if(key==='disabled_plugin_ids') bad.push(['x',1],[''],[{}]);
    else bad.push(['x'],{});
    for(const value of bad){
      assert.throws(()=>parse(withTs({...tsBase,[key]:value})),{code:'UNSUPPORTED_CONTENT'},
        key+' '+JSON.stringify(value));
    }
  }
  for(const patch of [
    {permission_profile:{...tsBase.permission_profile,network:'open'}},
    {permission_profile:{...tsBase.permission_profile,extra:1}},
    {permission_profile:{...tsBase.permission_profile,file_system:{type:'restricted',entries:[
      {path:{type:'special',value:{kind:'root'}},access:'admin'}]}}},
    {permission_profile:{...tsBase.permission_profile,file_system:{type:'restricted',entries:{}}}},
    {active_permission_profile:{id:42}},
    {active_permission_profile:{id:':read-only',extra:1}},
    {runtime_workspace_roots:[cwd,{}]},
    {runtime_workspace_roots:cwd},
    {collaboration_mode:{mode:'other',settings:tsBase.collaboration_mode.settings}},
    {collaboration_mode:{...tsBase.collaboration_mode,settings:{...tsBase.collaboration_mode.settings,model:42}}},
    {collaboration_mode:{...tsBase.collaboration_mode,settings:{...tsBase.collaboration_mode.settings,
      reasoning_effort:{x:1}}}},
    {collaboration_mode:{...tsBase.collaboration_mode,settings:{...tsBase.collaboration_mode.settings,
      developer_instructions:{x:1}}}},
    {disabled_plugin_ids:['a',1]},
    {guardian_retention:{assistant_record_bytes:3600}},
    {guardian_retention:{assistant_record_bytes:'3600',user_record_bytes:3600}},
    {guardian_retention:{assistant_record_bytes:-1,user_record_bytes:0}},
  ]) assert.throws(()=>parse(withTs({...tsBase,...patch})),{code:'UNSUPPORTED_CONTENT'},JSON.stringify(patch));
  for(const bad of [false,0,'',null,{},[],'bogus'])
    assert.throws(()=>parse(withTs(tsBase,{source:bad})),{code:'UNSUPPORTED_CONTENT'},'source '+JSON.stringify(bad));
  for(const good of ['cli','vscode','exec','appServer','app_server','unknown'])
    verify(source,parse(withTs(tsBase,{source:good})));
  for(const phase of ['commentary','final_answer',null]){
    const rows=structuredClone(records); rows[2].payload.phase=phase;
    verify(source,parse(rows));
    const item={type:'agentMessage',text:messages[1][1],phase};
    verify(source,resumed({id,cwd,turns:[{items:[
      {type:'userMessage',content:events[0].data.content},item]}]},source));
  }
  for(const key of ['thread_settings','permission_profile']){
    const item={type:'agentMessage',text:'x',[key]:{attachment:'x'}};
    assert.throws(()=>resumed({id,cwd,turns:[{items:[item]}]},source),{code:'UNSUPPORTED_CONTENT'});
    const echo={type:'event_msg',payload:{type:'agent_message',message:messages[1][1],[key]:{attachment:'x'}}};
    assert.throws(()=>parse([records[0],records[2],echo]),{code:'UNSUPPORTED_CONTENT'});
    const response=structuredClone(records); response[2].payload[key]={attachment:'x'};
    assert.throws(()=>parse(response),{code:'UNSUPPORTED_CONTENT'});
  }
});
