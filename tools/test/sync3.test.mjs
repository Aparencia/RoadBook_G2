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
