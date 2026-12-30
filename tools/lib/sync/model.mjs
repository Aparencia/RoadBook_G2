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
const strings = new Set(('id clientId clientTurnId rootTurnId role kind model provider title text source ' +
  'type message turn_id thread_id session_id timestamp originator cli_version model_provider history_mode ' +
  'multi_agent_version cwd window_id commit_hash branch repository_url collaboration_mode_kind last_agent_message ' +
  'model_provider_id approval_policy approvals_reviewer requested_approvals_reviewer').split(' '));
const integers = new Set(('time seq createdAt delegationDepth turn step startedAtMs completedAtMs startedAt ' +
  'completedAt durationMs started_at completed_at model_context_window').split(' '));
function keys(obj, names) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).every(k => names.split(' ').includes(k)));
  for (const [k,value] of Object.entries(obj)) {
    if (value == null) continue;
    if (k === 'phase') check(['commentary','final_answer'].includes(value));
    if (integers.has(k)) check(Number.isSafeInteger(value));
    if (strings.has(k) && !['source','message'].includes(k)) check(typeof value === 'string');
    if (['isSeeded','account_scoped'].includes(k)) check(typeof value === 'boolean');
  }
}
function fields(obj, names) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).every(k => names.split(' ').includes(k)));
  return obj;
}
const nonEmptyString = value => typeof value === 'string' && value.length > 0 &&
  value.isWellFormed() && !value.includes('\0');
function permissionPath(value) {
  fields(value, 'type path glob_pattern pattern special value');
  if (value.type === 'special') {
    fields(value, 'type value');
    check('value' in value);
    fields(value.value, 'kind');
    check(['root','minimal','tmpdir','slash_tmp'].includes(value.value.kind));
  } else if (value.type === 'path') {
    fields(value, 'type path');
    check(nonEmptyString(value.path));
  } else if (value.type === 'glob_pattern') {
    fields(value, 'type pattern');
    check(nonEmptyString(value.pattern));
  } else check(false);
}
function fileSystemSandboxEntry(entry) {
  fields(entry, 'path access missing_path_behavior');
  check('path' in entry && 'access' in entry);
  permissionPath(entry.path);
  check(['read','write','deny'].includes(entry.access));
  // The installed protocol serializes this optional enum, but its values are not
  // confirmed by local samples. Refuse it instead of silently dropping it.
  check(!('missing_path_behavior' in entry));
}
function managedFileSystem(value) {
  fields(value, 'type entries glob_scan_max_depth');
  if (value.type === 'unrestricted') {
    fields(value, 'type');
    return;
  }
  check(value.type === 'restricted' && Array.isArray(value.entries));
  for (const entry of value.entries) fileSystemSandboxEntry(entry);
  if ('glob_scan_max_depth' in value)
    check(Number.isSafeInteger(value.glob_scan_max_depth) && value.glob_scan_max_depth >= 1);
}
function permissionProfile(value) {
  fields(value, 'type file_system network');
  if (value.type === 'disabled') {
    fields(value, 'type');
    return;
  }
  check(value.type === 'managed' && 'file_system' in value && 'network' in value);
  managedFileSystem(value.file_system);
  check(['restricted','enabled'].includes(value.network));
}
function activePermissionProfile(value) {
  fields(value, 'id extends');
  check('id' in value && nonEmptyString(value.id));
  if ('extends' in value) check(value.extends === null || nonEmptyString(value.extends));
}
function collaborationMode(value) {
  fields(value, 'mode settings');
  check(['default','plan'].includes(value.mode) && 'settings' in value);
  fields(value.settings, 'model reasoning_effort developer_instructions');
  check('model' in value.settings && nonEmptyString(value.settings.model));
  if ('reasoning_effort' in value.settings)
    check(value.settings.reasoning_effort === null || nonEmptyString(value.settings.reasoning_effort));
  if ('developer_instructions' in value.settings)
    check(value.settings.developer_instructions === null ||
      (typeof value.settings.developer_instructions === 'string' &&
       value.settings.developer_instructions.isWellFormed()));
}
function guardianRetention(value) {
  fields(value, 'assistant_record_bytes user_record_bytes');
  check('assistant_record_bytes' in value && 'user_record_bytes' in value);
  check([value.assistant_record_bytes,value.user_record_bytes]
    .every(v => Number.isSafeInteger(v) && v >= 0));
}
function threadSettings(value) {
  if ('permission_profile' in value) permissionProfile(value.permission_profile);
  if ('active_permission_profile' in value && value.active_permission_profile !== null)
    activePermissionProfile(value.active_permission_profile);
  if ('runtime_workspace_roots' in value)
    check(Array.isArray(value.runtime_workspace_roots) &&
      value.runtime_workspace_roots.every(root => nonEmptyString(root) && path.isAbsolute(root)));
  if ('collaboration_mode' in value) collaborationMode(value.collaboration_mode);
  if ('disabled_plugin_ids' in value)
    check(Array.isArray(value.disabled_plugin_ids) &&
      value.disabled_plugin_ids.every(nonEmptyString));
  if ('guardian_retention' in value) guardianRetention(value.guardian_retention);
}
function text(blocks, kind) {
  check(Array.isArray(blocks) && blocks.length);
  return blocks.map(b => {
    keys(b, 'type text text_elements textElements');
    check(b.type === kind && typeof b.text === 'string');
    for (const k of ['text_elements','textElements'])
      check(!(k in b) || (Array.isArray(b[k]) && !b[k].length));
    return b.text;
  }).join('');
}

export function dshLog(log) {
  const { meta, inheritedEventCount, events } = log;
  keys(meta, 'id cwd version createdAt isSeeded delegationDepth');
  check(meta.version === 4 && Array.isArray(events), 'FORMAT_CHANGED');
  check(!meta.isSeeded && !meta.delegationDepth && inheritedEventCount === 0);
  const messages = [];
  const lifecycle = events.some(e=>/^(turn|step)\//.test(e.type));
  let turn = 0, step = 0, lastTurn = 0, lastStep = 0;
  for (const [i,e] of events.entries()) {
    keys(e, 'type data seq time surfaceOp');
    check(e.seq === i && (!('surfaceOp' in e) || e.surfaceOp === 'append'));
    const d = e.data;
    switch (e.type) {
      case 'turn/start':
        keys(d,'turn'); check(!turn && d.turn === ++lastTurn);
        turn = d.turn; lastStep = 0; break;
      case 'step/start':
        keys(d,'turn step'); check(turn && !step && d.turn === turn && d.step === ++lastStep);
        step = d.step; break;
      case 'step/end':
        keys(d,'turn step'); check(step && d.turn === turn && d.step === step); step = 0; break;
      case 'turn/end':
        keys(d,'turn reason'); keys(d.reason,'kind');
        check(turn && lastStep && !step && d.turn === turn && d.reason.kind === 'completed');
        turn = 0; break;
      case 'session/title':
        keys(d,'title messageSeqs source'); keys(d.source,'kind');
        check(typeof d.title === 'string' && Array.isArray(d.messageSeqs) && d.messageSeqs.every(Number.isInteger)); break;
      case 'system/message':
        keys(d,'turn step message'); keys(d.message,'id role content source'); keys(d.message.source,'kind');
        check(step && d.turn === turn && d.step === step && d.message.source.kind === 'system-prompt');
        check(d.message?.role === 'system' && Array.isArray(d.message.content) && !d.message.content.length);
        break;
      case 'assistant/message': case 'user/message': {
        check(!lifecycle || (step && (!d.message || (d.turn === turn && d.step === step))));
        if (d.message) keys(d, 'turn step message stream');
        check(!('stream' in d) || (Array.isArray(d.stream) && !d.stream.length));
        const msg = d.message ?? d;
        keys(msg, 'role content id source');
        check(e.type === msg.role + '/message');
        if ('source' in msg) keys(msg.source, 'kind model provider');
        messages.push([msg.role, text(msg.content, 'text')]);
        break;
      }
      default: check(false);
    }
  }
  check(!turn && !step);
  return validate({ id: meta.id, cwd: meta.cwd, messages });
}

// A rollout can contain a parallel event stream. It must agree exactly with response items.
export function codexLog(raw) {
  const [head,...rows] = raw.replace(/\r?\n$/, '').split(/\r?\n/).map(json);
  keys(head, 'timestamp type payload');
  check(head.type === 'session_meta', 'FORMAT_CHANGED');
  const meta = head.payload;
  keys(meta, 'id session_id timestamp cwd account_scoped originator cli_version source model_provider base_instructions history_mode multi_agent_version context_window git');
  check(!meta.session_id || meta.session_id === meta.id);
  // SessionSource strings supported by the installed Codex 0.180 protocol.
  if ('source' in meta) check(typeof meta.source === 'string' &&
    ['cli','vscode','exec','appServer','app_server','unknown','memory_consolidation']
      .includes(meta.source));
  if (meta.base_instructions != null) {
    keys(meta.base_instructions,'text provenance');
    check(typeof meta.base_instructions.text === 'string');
    if (meta.base_instructions.provenance != null) keys(meta.base_instructions.provenance,'type model');
  }
  if (meta.context_window != null) keys(meta.context_window,'window_id');
  if (meta.git != null) keys(meta.git,'commit_hash branch repository_url');
  const messages = [], echoes = [];
  const lifecycle = rows.some(r=>['task_started','task_complete'].includes(r.payload?.type));
  const seen = new Set();
  let imported = false, active, first;
  for (const row of rows) {
    keys(row, 'timestamp type payload');
    const p = row.payload;
    if (lifecycle && (row.type === 'response_item' || ['user_message','agent_message'].includes(p?.type))) check(active);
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
          check(!(k in p) || (Array.isArray(p[k]) && !p[k].length));
        check(p.memory_citation == null && typeof p.message === 'string');
        echoes.push([p.type === 'user_message' ? 'user' : 'assistant', p.message]);
        break;
      case 'task_started':
        keys(p, 'type turn_id started_at model_context_window collaboration_mode_kind');
        check(!active && typeof p.turn_id === 'string' && p.turn_id && !seen.has(p.turn_id));
        seen.add(active = p.turn_id);
        first = messages.length;
        imported ||= /^external-import-turn-\d+$/.test(p.turn_id);
        break;
      case 'task_complete':
        keys(p, 'type turn_id started_at completed_at last_agent_message');
        check(active && active === p.turn_id && messages.length > first);
        active = undefined;
        check(p.last_agent_message == null || p.last_agent_message === messages.at(-1)?.[1]);
        break;
      case 'token_count':
        keys(p, 'type info rate_limits');
        if (p.info != null) {
          keys(p.info,'total_token_usage last_token_usage model_context_window');
          for (const usage of [p.info.total_token_usage,p.info.last_token_usage]) {
            keys(usage,'input_tokens cached_input_tokens cache_write_input_tokens output_tokens reasoning_output_tokens total_tokens');
            check(Object.values(usage).every(Number.isSafeInteger));
          }
        }
        check(p.rate_limits == null); break;
      case 'thread_settings_applied':
        keys(p, 'type thread_id thread_settings');
        keys(p.thread_settings,'model model_provider_id approval_policy approvals_reviewer requested_approvals_reviewer permission_profile active_permission_profile cwd runtime_workspace_roots collaboration_mode disabled_plugin_ids guardian_retention');
        threadSettings(p.thread_settings);
        check(p.thread_id === meta.id && p.thread_settings?.cwd === meta.cwd, 'CWD_MISMATCH');
        break;
      default: check(false);
    }
  }
  check(!active);
  if (imported && echoes.length === messages.length + 1 &&
      isDeepStrictEqual(echoes.at(-1), ['assistant',marker])) echoes.pop();
  check(!echoes.length || isDeepStrictEqual(echoes, messages), 'VERIFY_FAILED');
  return validate({ id: meta.id, cwd: meta.cwd, messages });
}

export function resumed(thread, expected) {
  check(Array.isArray(thread.turns), 'FORMAT_CHANGED');
  const messages = [];
  for (const turn of thread.turns) {
    keys(turn,'id clientTurnId rootTurnId items itemsView status error startedAt completedAt durationMs');
    check(Array.isArray(turn.items) && (!('status' in turn) || turn.status === 'completed') &&
      turn.error == null && turn.rootTurnId == null && (turn.itemsView == null || turn.itemsView === 'full'));
    for (const item of turn.items) {
      const common = 'type id startedAtMs completedAtMs ';
      keys(item,common + (item.type === 'userMessage' ? 'clientId content' :
        'text moderation phase memoryCitation delivery questions fileEnvironment'));
      for (const k of ['moderation','memoryCitation','delivery','questions','fileEnvironment']) check(item[k] == null);
      if (item.type === 'userMessage') messages.push(['user', text(item.content, 'text')]);
      else if (item.type === 'agentMessage') messages.push(['assistant',item.text]);
      else check(false);
    }
  }
  if (messages.length === expected.messages.length + 1 &&
      isDeepStrictEqual(messages.at(-1), ['assistant',marker])) messages.pop();
  return validate({ id: thread.id, cwd: thread.cwd, messages });
}
