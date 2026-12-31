// 单任务 A1。只有宿主能提供实现回调；CLI 不能指定命令或加载任意模块。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { absoluteGitDir, repoRoot } from './git.mjs';
import { acquireLedgerLock } from './timing.mjs';
import { digest, seal } from './batch.mjs';
import { writeJsonAtomic } from './atomic-json.mjs';
import { actor, authorize, authorizeBase, inspectRange, requireA1, snapshot, text } from './a1-policy.mjs';

function load(file, id) {
  if (!fs.existsSync(file)) return null;
  try {
    const { checksum, ...data } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (checksum === digest(data) && data.mandate.id === id && data.events.at(-1).phase === data.phase) return data;
  } catch { /* 不从损坏的状态重新开始 */ }
  requireA1(false, 'CORRUPT_RECORD');
}

function verify(root, expires, head) {
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  const timeout = Math.min(expires - Date.now(), 750000);
  requireA1(timeout > 0, 'EXPIRED');
  const r = spawnSync(process.execPath, ['tools/gate.mjs'], {
    cwd: root, env, timeout, encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024,
  });
  const output = r.stdout ?? '';
  const m = /^gate · .+ @ ([a-f0-9]{7,40})\n\[绿\] tests (\d+)\/(\d+)\n\[绿\] receipts (\d+)\/\4\n\[绿\] cards (\d+)\/\5\ngate = 0\n?$/
    .exec(output.replaceAll('\r\n', '\n'));
  const ok = r.status === 0 && m && head.startsWith(m[1]) && +m[2] > 0 && +m[2] <= +m[3] && +m[4] > 0;
  return { command: 'node tools/gate.mjs', head, time: new Date().toISOString(), exit: r.status,
    output, stderr: r.stderr ?? '', error: r.error?.code ?? null, ok: Boolean(ok) };
}

function progress(run) {
  const { observedHead, used, lowerBound, violation } = run.observation ?? {};
  return { observedHead: observedHead ?? null, verifiedHead: run.verifiedHead ?? null,
    maxCommits: run.mandate.maxCommits, used: used ?? (observedHead === run.head ? run.commits?.length : null) ?? null,
    lowerBound: lowerBound ?? false, violation: violation ?? null };
}

function report(run, record) {
  const { phase, head, code, reviewId, gate, mandate } = run;
  return { ok: phase !== 'stopped', phase, code, head, reviewId, gate, record, id: mandate.id,
    base: mandate.base, card: mandate.card, expires: mandate.expires, ...progress(run) };
}

function validReview(r, m) {
  return text(r.markdown) && text(r.reviewer) && ![actor(m.author), actor(m.human)].includes(actor(r.reviewer)) && text(r.evidence)
    && Array.isArray(r.findings) && r.findings.every(f => ['must-fix', 'should', 'nit'].includes(f?.severity)
      && text(f.file) && Number.isSafeInteger(f.line) && f.line > 0 && text(f.reproduce) && text(f.expected));
}

function validDecision(data, run) {
  return data?.head === run.head && data.human === run.mandate.human && data.reviewId === run.reviewId
    && ['accept', 'reject'].includes(data.choice) && text(data.evidence);
}

async function advance(root, file, request, implement) {
  const { action, id, data } = request;
  let run = load(file, id);
  const restoring = Boolean(run);
  const save = (phase, fields = {}) => {
    if (phase !== 'stopped' && Date.now() >= run.mandate.expires) return stop('EXPIRED');
    Object.assign(run, fields, { phase });
    run.events.push({ phase, time: new Date().toISOString(), head: run.head, code: run.code, ...progress(run) });
    writeJsonAtomic(file, seal(run));
    return report(run, file);
  };
  const stop = code => save('stopped', { code });
  if (action === 'start') {
    if (run) requireA1(isDeepStrictEqual(run.mandate, data), 'ID_CONFLICT');
    else {
      const { branch, spec } = authorize(root, id, data);
      run = { mandate: structuredClone(data), branch, spec, events: [], head: data.base };
      const planned = save('planned');
      if (!planned.ok) return planned;
    }
  }
  requireA1(run, 'RUN_NOT_FOUND');
  const m = run.mandate;
  if (action === 'export-review') {
    // 导出的是历史裁决。后来的停止不改变原件，也不恢复候选资格。
    requireA1(run.decision, 'DECISION_REQUIRED');
    requireA1(validDecision(run.decision, run), 'INVALID_DECISION');
    requireA1(run.verifiedHead === run.head && run.review?.head === run.head
      && validReview(run.review, m) && digest(run.review) === run.reviewId, 'INVALID_REVIEW');
    return { ok: true, head: run.head, reviewId: run.reviewId, choice: run.decision.choice,
      path: 'docs/reviews/' + m.card + '.md', markdown: run.review.markdown };
  }
  if (action === 'status' || run.phase === 'stopped') return report(run, file);
  if (['planned', 'building'].includes(run.phase)) {
    requireA1(['start', 'resume', 'cancel'].includes(action), 'BUILD_REQUIRED');
  }
  if (action === 'cancel') return stop('CANCELLED');
  function guard() {
    requireA1(Date.now() < m.expires, 'EXPIRED');
    const { branch, head } = snapshot(root);
    if (run.observation?.observedHead !== head) run.observation = { observedHead: head };
    requireA1(Date.now() < m.expires, 'EXPIRED');
    requireA1(branch === run.branch, 'BRANCH_CHANGED');
    if (!['planned', 'building'].includes(run.phase)) requireA1(head === run.head, 'HEAD_CHANGED');
    return head;
  }
  try {
    let head = guard();
    if (run.phase === 'verifying') return stop('GATE_INTERRUPTED');
    if (['awaiting-review', 'awaiting-decision', 'candidate'].includes(run.phase)
        && run.verifiedHead !== run.head) return stop('REVERIFY_REQUIRED');
    if (restoring) {
      requireA1(authorizeBase(root, id, m) === run.spec, 'NOT_APPROVED');
    }
    if (run.phase === 'planned' && implement && head === m.base) {
      const building = save('building');
      if (!building.ok) return building;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), Math.min(2147483647, Math.max(1, m.expires - Date.now())));
        try {
          const expired = new Promise((_, reject) => controller.signal.addEventListener('abort',
            () => reject(new Error('EXPIRED')), { once: true }));
          const input = { root, mandate: structuredClone(m), spec: run.spec, signal: controller.signal };
          if (Date.now() >= m.expires) return stop('EXPIRED');
          await Promise.race([expired, implement(input)]);
        } finally {
          clearTimeout(timer);
        }
      } catch { return stop(Date.now() >= m.expires ? 'EXPIRED' : 'BUILD_FAILED'); }
      head = guard();
    }
    if (['planned', 'building'].includes(run.phase)) {
      if (head === m.base) return run.phase === 'building' ? stop('NO_PROGRESS') : report(run, file);
      const range = inspectRange(root, m, head, run.observation);
      const verifying = save('verifying', { head, ...range });
      if (!verifying.ok) return verifying;
      guard();
      const gate = verify(root, m.expires, head);
      run.gate = gate;
      if (gate.error === 'ETIMEDOUT') return stop('BUDGET_EXHAUSTED');
      if (!gate.ok) return stop('GATE_FAILED');
      guard();
      return save('awaiting-review', { verifiedHead: head });
    }
  } catch (error) {
    return stop(error.code ?? 'RUN_FAILED');
  }

  if (action === 'packet' || action === 'review') {
    const material = { spec: run.spec, diff: run.diff, gate: run.gate };
    const packetId = digest({ id, base: m.base, material });
    if (action === 'packet') return { ok: true, head: run.head, packetId, material };
    requireA1(run.phase === 'awaiting-review', 'REVIEW_ALREADY_RECORDED');
    requireA1(data?.head === run.head, 'HEAD_MISMATCH');
    requireA1(data.packetId === packetId && validReview(data, m), 'INVALID_REVIEW');
    return save('awaiting-decision', { review: data, reviewId: digest(data) });
  }
  if (action === 'decide') {
    requireA1(run.phase === 'awaiting-decision', 'REVIEW_REQUIRED');
    requireA1(validDecision(data, run), 'INVALID_DECISION');
    requireA1(text(run.review?.markdown) && digest(run.review) === run.reviewId, 'INVALID_REVIEW');
    if (data.choice === 'reject') return save('stopped', { decision: data, code: 'REJECTED' });
    requireA1(!run.review.findings.some(f => f.severity === 'must-fix'), 'MUST_FIX_OPEN');
    return save('candidate', { decision: data });
  }
  return report(run, file);
}

export async function runA1(cwd, request, { implement } = {}) {
  const { action, id } = request;
  requireA1(['start', 'resume', 'packet', 'review', 'decide', 'status', 'cancel', 'export-review'].includes(action), 'INVALID_ACTION');
  requireA1(typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(id), 'INVALID_ID');
  const root = repoRoot(cwd);
  requireA1(root, 'NOT_A_REPO');
  const gitDir = absoluteGitDir(root);
  requireA1(gitDir, 'GIT_ERROR');
  const parent = path.join(gitDir, 'roadbook-2g');
  const dir = path.join(parent, 'a1');
  const file = path.join(dir, 'run-' + id + '.json');
  for (const folder of [parent, dir]) {
    if (action === 'start') fs.mkdirSync(folder, { recursive: true });
    requireA1(fs.existsSync(folder), 'RUN_NOT_FOUND');
    requireA1(fs.lstatSync(folder).isDirectory(), 'UNSAFE_RECORD_PATH');
  }
  if (fs.existsSync(file)) requireA1(fs.lstatSync(file).isFile(), 'UNSAFE_RECORD_PATH');
  const lock = acquireLedgerLock(dir, { timeoutMs: 500 });
  requireA1(lock.ok, 'BUSY');
  try {
    return await advance(root, file, request, implement);
  } finally {
    lock.release();
  }
}
