import path from 'node:path';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const marker = '<EXTERNAL SESSION IMPORTED>';
export const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export function check(ok, code = 'UNSUPPORTED_CONTENT') {
  if (!ok) throw Object.assign(new Error(code), { code });
}
export function utf8(bytes) {
  try { return new TextDecoder('utf8', { fatal: true }).decode(bytes); }
  catch { check(false, 'INVALID_UTF8'); }
}
export function json(text) {
  try { return JSON.parse(text); } catch { check(false, 'FORMAT_CHANGED'); }
}
export function validate({ id, cwd, messages }) {
  check(typeof id === 'string' && uuid.test(id), 'FORMAT_CHANGED');
  check(typeof cwd === 'string' && path.isAbsolute(cwd) && !cwd.includes('\0'), 'CWD_MISMATCH');
  check(Array.isArray(messages) && messages.length > 0);
  check(messages.length <= 1000 && Buffer.byteLength(JSON.stringify(messages)) <= 512 * 1024, 'LIMIT');
  for (const row of messages) {
    check(Array.isArray(row) && row.length === 2 && ['user','assistant'].includes(row[0]));
    check(typeof row[1] === 'string' && row[1].isWellFormed() && row[1].length > 0);
  }
  return { id, cwd, messages };
}
export function verify(expected, actual) {
  validate(actual);
  check(expected.cwd === actual.cwd, 'CWD_MISMATCH');
  check(isDeepStrictEqual(expected.messages, actual.messages), 'VERIFY_FAILED');
}
function keys(obj, names) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).every(k => names.split(' ').includes(k)));
}
function text(blocks, kind) {
  check(Array.isArray(blocks) && blocks.length);
  return blocks.map(b => {
    keys(b, 'type text text_elements textElements');
    check(b.type === kind && typeof b.text === 'string' && !b.text_elements?.length && !b.textElements?.length);
    return b.text;
  }).join('');
}

export function dshLog(log) {
  const { meta, inheritedEventCount, events } = log;
  keys(meta, 'id cwd version createdAt isSeeded delegationDepth');
  check(meta.version === 4 && Array.isArray(events), 'FORMAT_CHANGED');
  check(!meta.isSeeded && !meta.delegationDepth && inheritedEventCount === 0);
  const messages = [];
  for (const [i,e] of events.entries()) {
    keys(e, 'type data seq time surfaceOp');
    check(e.seq === i && (!('surfaceOp' in e) || e.surfaceOp === 'append'));
    const d = e.data;
    switch (e.type) {
      case 'turn/start': case 'step/start': case 'step/end':
        keys(d, 'turn step'); break;
      case 'turn/end':
        keys(d, 'turn reason'); check(d.reason?.kind === 'completed'); break;
      case 'session/title':
        keys(d, 'title messageSeqs source'); break;
      case 'system/message':
        check(d.message?.role === 'system' && Array.isArray(d.message.content) && !d.message.content.length);
        break;
      case 'assistant/message': case 'user/message': {
        if (d.message) keys(d, 'turn step message stream');
        check(!d.stream || (Array.isArray(d.stream) && !d.stream.length));
        const msg = d.message ?? d;
        keys(msg, 'role content id source');
        check(e.type === msg.role + '/message');
        if (msg.source) keys(msg.source, 'kind model provider');
        messages.push([msg.role, text(msg.content, 'text')]);
        break;
      }
      default: check(false);
    }
  }
  return validate({ id: meta.id, cwd: meta.cwd, messages });
}

// A rollout can contain a parallel event stream. It must agree exactly with response items.
export function codexLog(raw) {
  const [head,...rows] = raw.replace(/\r?\n$/, '').split(/\r?\n/).map(json);
  keys(head, 'timestamp type payload');
  check(head.type === 'session_meta', 'FORMAT_CHANGED');
  const meta = head.payload;
  keys(meta, 'id session_id timestamp cwd account_scoped originator cli_version source model_provider base_instructions history_mode multi_agent_version context_window git');
  check((!meta.session_id || meta.session_id === meta.id) && (!meta.source || typeof meta.source === 'string'));
  const messages = [], echoes = [];
  let imported = false;
  for (const row of rows) {
    keys(row, 'timestamp type payload');
    const p = row.payload;
    if (row.type === 'response_item') {
      keys(p, 'type role content phase id');
      check(p.type === 'message');
      messages.push([p.role, text(p.content, p.role === 'user' ? 'input_text' : 'output_text')]);
      continue;
    }
    check(row.type === 'event_msg' && p);
    switch (p.type) {
      case 'user_message': case 'agent_message':
        keys(p, 'type message phase memory_citation local_images images local_audio text_elements');
        for (const k of ['images','local_images','local_audio','text_elements'])
          check(p[k] == null || (Array.isArray(p[k]) && !p[k].length));
        check(!p.memory_citation);
        echoes.push([p.type === 'user_message' ? 'user' : 'assistant', p.message]);
        break;
      case 'task_started':
        keys(p, 'type turn_id started_at model_context_window collaboration_mode_kind');
        imported ||= /^external-import-turn-\d+$/.test(p.turn_id);
        break;
      case 'task_complete':
        keys(p, 'type turn_id started_at completed_at last_agent_message');
        check(p.last_agent_message == null || p.last_agent_message === messages.at(-1)?.[1]);
        break;
      case 'token_count': keys(p, 'type info rate_limits'); break;
      case 'thread_settings_applied':
        keys(p, 'type thread_id thread_settings');
        check(p.thread_id === meta.id && p.thread_settings?.cwd === meta.cwd, 'CWD_MISMATCH');
        break;
      default: check(false);
    }
  }
  if (imported && echoes.length === messages.length + 1 &&
      isDeepStrictEqual(echoes.at(-1), ['assistant',marker])) echoes.pop();
  check(!echoes.length || isDeepStrictEqual(echoes, messages), 'VERIFY_FAILED');
  return validate({ id: meta.id, cwd: meta.cwd, messages });
}

export function resumed(thread, expected) {
  check(Array.isArray(thread.turns), 'FORMAT_CHANGED');
  const messages = [];
  for (const turn of thread.turns) {
    check(Array.isArray(turn.items));
    for (const item of turn.items) {
      if (item.type === 'userMessage') messages.push(['user', text(item.content, 'text')]);
      else if (item.type === 'agentMessage') messages.push(['assistant',item.text]);
      else check(false);
    }
  }
  if (messages.length === expected.messages.length + 1 &&
      isDeepStrictEqual(messages.at(-1), ['assistant',marker])) messages.pop();
  return validate({ id: thread.id, cwd: thread.cwd, messages });
}
