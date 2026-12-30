// Explicit handoff only. One immutable dispatch claim per head, with an atomic local journal.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const exec = promisify(execFile);
const requireThat = (value, code) => { if (!value) throw Error(code); };
const nonempty = x => typeof x === 'string' && x.trim().length > 0;
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const validPath = s => nonempty(s) && !/[\x00-\x1f\\:*?"<>|]/.test(s) &&
  !s.split('/').some(x => !x || x === '.' || x === '..' || x.toLowerCase() === '.git');
const protectedFile = /^(?:AGENTS\.md|PROCESS\.md|tools\/(?:gate\.mjs|batch\.mjs|lib\/(?:receipts|batch)\.mjs)|docs\/reviews\/|STATE\.md|plugin\/roadbook-2g(?:-review)?\/)/i;

export function nextPhase(round, previous, current) {
  if (current.length === 0 || round === 1) return 'waiting';
  if (round >= 3) return 'limit';
  return current.some(x => !previous.some(y => JSON.stringify(x) === JSON.stringify(y))) ? 'new-findings' : 'repeated';
}

function validReport(report, head) {
  requireThat(report?.head === head && nonempty(report.evidence) && Array.isArray(report.findings) &&
    report.findings.every(f => ['must-fix', 'should', 'nit'].includes(f?.severity) && validPath(f.file) &&
      Number.isSafeInteger(f.line) && f.line > 0 && nonempty(f.reproduce) && nonempty(f.expected)), 'INVALID_REPORT');
}

function summarize(state) {
  return { phase: state.phase, head: state.head, rounds: state.rounds.length, report: state.rounds.at(-1)?.report };
}

export async function handoff({ root, card, base, head, enabled, signal, review, decide, repair, gate }) {
  function live() {
    signal?.throwIfAborted();
    requireThat(enabled(), 'DISABLED');
  }
  live();
  requireThat(/^R-\d{3}$/.test(card) && [base, head].every(x => /^[0-9a-f]{40}$/.test(x)), 'INVALID_IDENTITIES');
  const command = async (cwd, bin, args, input) => {
    live();
    const { NODE_TEST_CONTEXT, ...env } = process.env;
    const p = exec(bin, args, { cwd, env, windowsHide: true, signal, maxBuffer: 16 * 1024 * 1024 });
    if (input !== undefined) p.child.stdin.end(input);
    return (await p).stdout;
  };
  const at = (dir, ...args) => command(dir, 'git', args);
  const git = (...args) => at(root, ...args);
  const rev = async name => (await git('rev-parse', '--verify', name)).trim();
  const node = (args, input) => command(root, process.execPath, args, input);
  const branch = (await git('symbolic-ref', 'HEAD')).trim();
  async function guard(expected, clean = true) {
    live();
    requireThat(await rev('HEAD') === expected && (await git('symbolic-ref', 'HEAD')).trim() === branch, 'HEAD_CHANGED');
    if (clean) requireThat(!(await git('status', '--porcelain', '--untracked-files=all')), 'DIRTY');
  }
  await guard(head);
  requireThat(base !== head && (await git('merge-base', base, head)).trim() === base, 'INVALID_BASE');
  const folder = path.join((await git('rev-parse', '--absolute-git-dir')).trim(), 'roadbook-review');
  fs.mkdirSync(folder, { recursive: true });
  const journal = sha => path.join(folder, sha + '.json');
  const initial = { card, base, branch, head, phase: 'checking', rounds: [] };
  let state = fs.existsSync(journal(head)) ? read(journal(head)) : initial;
  requireThat(state.card === card && state.base === base && state.branch === branch && state.head === head, 'IDENTITY_CHANGED');
  if (state !== initial && !['waiting', 'new-findings'].includes(state.phase)) return summarize(state);
  const lock = path.join(folder, 'active');
  try { fs.mkdirSync(lock); } catch { throw Error('ACTIVE_OR_INTERRUPTED'); }
  const save = phase => {
    state.phase = phase;
    const temp = journal(state.head) + '.' + randomUUID();
    fs.writeFileSync(temp, JSON.stringify(state), { flag: 'wx', mode: 0o600 });
    fs.renameSync(temp, journal(state.head));
  };
  async function full(sha, clean = true) {
    await guard(sha, clean);
    const output = await (gate ? gate() : node(['tools/gate.mjs']));
    const m = /^gate · .+ @ ([0-9a-f]{7,40})\r?\n\[绿\] tests (\d+\/\d+)\r?\n\[绿\] receipts (\d+\/\d+)\r?\n(?:\[绿\] cards (0|[1-9]\d*)\/\4\r?\n)?gate = 0(?:\r?\n)?$/.exec(output);
    requireThat(m && sha.startsWith(m[1]) && parseInt(m[2]) > 0 && parseInt(m[3]) > 0, 'GATE_FAILED');
    await guard(sha, clean);
    return { command: 'node tools/gate.mjs', output, exit: 0, time: new Date().toISOString(),
      receipt: 'gate=0;tests=' + m[2] + ';receipts=' + m[3] };
  }
  async function copy(action) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-review-'));
    try {
      await git('clone', '--quiet', '--no-hardlinks', '--no-checkout', '--', root, dir);
      await at(dir, 'remote', 'remove', 'origin');
      await at(dir, 'checkout', '--quiet', '--detach', state.head);
      await guard(state.head);
      const result = await action(dir);
      await guard(state.head);
      requireThat((await at(dir, 'rev-parse', 'HEAD')).trim() === state.head, 'CHILD_COMMITTED');
      return result;
    } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); }
  }
  async function submit(files, docs) {
    const before = state.head;
    await guard(before, false);
    const stage = await node(['tools/receipt.mjs', 'stage', '--manifest', '-'], files.join('\n') + '\n');
    const tree = (await git('write-tree')).trim();
    requireThat(stage.includes(tree), 'STAGE_CHANGED');
    const pre = await full(before, false);
    requireThat(!(await git('diff', '--name-only')) && !(await git('ls-files','--others','--exclude-standard')), 'DIRTY');
    const ids = (await git('log', '--format=%(trailers:key=Roadbook-Batch,valueonly)')).split(/\r?\n/)
      .filter(x => x.startsWith(card + '.')).map(x => Number(x.slice(card.length + 1))).filter(Number.isSafeInteger);
    const batch = card + '.' + (Math.max(0, ...ids) + 1);
    const commit = await node(['tools/receipt.mjs','commit','--expect-tree',tree,'--card',card,'--batch',batch,
      '--type',docs ? 'docs' : 'fix','--scope','review','--summary',docs ? '记录独立审查及人工裁决' : '修复裁决通过的审查项','--gate',pre.receipt]);
    const after = await rev('HEAD');
    requireThat(await rev('HEAD^') === before && await rev('HEAD^{tree}') === tree, 'HEAD_CHANGED');
    const post = await full(after);
    state.rounds.at(-1).submission = { stage, tree, pre, commit, after, post };
    return { after, post };
  }

  let claimed = false;
  try {
    // A concurrent caller may have completed while this caller was acquiring the lock.
    if (fs.existsSync(journal(head))) {
      state = read(journal(head));
      if (!['waiting', 'new-findings'].includes(state.phase)) return summarize(state);
      claimed = true;
      if (state.phase === 'new-findings') save('waiting');
    }
    let verified;
    for (;;) {
      await guard(state.head);
      const spec = await git('show', state.head + ':docs/specs/' + card + '.md');
      requireThat(/^状态[:：]\s*(?:approved|building|review)(?![a-z-])/mi.test(spec), 'NOT_APPROVED');
      if (state.phase !== 'waiting') {
        const proof = verified ?? await full(state.head);
        const diff = await git('diff', '--no-ext-diff', '--binary', base, state.head);
        requireThat(diff.trim() && proof.output, 'MISSING_EVIDENCE');
        await guard(state.head);
        requireThat(!fs.existsSync(journal(state.head)), 'DUPLICATE');
        save('reviewing');
        claimed = true;
        const report = await copy(async dir => {
          const result = await review(dir, { spec, diff, gate: proof });
          requireThat(!(await at(dir, 'status', '--porcelain', '--untracked-files=all')), 'REVIEWER_WROTE');
          return result;
        });
        validReport(report, state.head);
        const previous = state.rounds.at(-1)?.report.findings ?? [];
        state.rounds.push({ report, gate: proof });
        save(nextPhase(state.rounds.length, previous, report.findings));
        if (state.phase !== 'waiting') return summarize(state);
      }
      const current = state.rounds.at(-1);
      validReport(current.report, state.head);
      const answer = await decide(current.report);
      await guard(state.head);
      if (answer === '取消') { save('cancelled'); return summarize(state); }
      if (answer === '确认清零' && !current.report.findings.some(f => f.severity === 'must-fix')) {
        current.decision = answer;
        const rel = 'docs/reviews/' + card + '.md';
        const dest = path.join(root, rel);
        requireThat(!fs.existsSync(dest), 'EXISTING_REVIEW');
        for (const dir of ['docs', 'docs/reviews']) {
          const absolute = path.join(root, dir);
          if (!fs.existsSync(absolute)) fs.mkdirSync(absolute);
          requireThat(!fs.lstatSync(absolute).isSymbolicLink(), 'INVALID_REVIEW_PATH');
        }
        save('recording');
        fs.writeFileSync(dest, '# ' + card + ' 独立审查\n\n审查头 ' + state.head + '\n\n' +
          state.rounds.map((round, i) => '## 第 ' + (i+1) + ' 轮\n\n' +
            JSON.stringify({ ...round.report, gate: round.gate, decision: round.decision }, null, 2)
              .split('\n').map(line => '    ' + line).join('\n')).join('\n\n') +
          '\n\n人确认 must-fix 0。\n', { flag: 'wx' });
        await submit([rel], true);
        save('confirmed');
        return summarize(state);
      }
      if (!/^修复 [1-9]\d*(,[1-9]\d*)*$/.test(answer)) return summarize(state);
      const approved = [...new Set(answer.slice(3).split(','))].map(id => current.report.findings[Number(id)-1]);
      requireThat(approved.every(Boolean), 'INVALID_DECISION');
      requireThat(state.rounds.length < 3, 'LIMIT');
      current.decision = answer;
      save('repairing');
      const files = [...new Set(approved.map(f => f.file))];
      requireThat(files.every(f => !protectedFile.test(f) && !f.startsWith('-')), 'MANUAL_ONLY');
      const patch = await copy(async dir => {
        await repair(dir, approved);
        const entries = (await at(dir, 'diff', '--no-renames', '--name-only', '-z', 'HEAD')).split('\0').filter(Boolean);
        requireThat(entries.length && entries.every(f => files.includes(f)) &&
          !(await at(dir, 'ls-files', '--others', '--exclude-standard')), 'UNAPPROVED_FILE');
        requireThat(!(await at(dir, 'diff', '--summary', 'HEAD')), 'MANUAL_ONLY');
        return { files: entries, diff: await at(dir, 'diff', '--binary', '--no-ext-diff', 'HEAD') };
      });
      await guard(state.head);
      await command(root, 'git', ['apply', '--check', '-'], patch.diff);
      await guard(state.head);
      await command(root, 'git', ['apply', '-'], patch.diff);
      const result = await submit(patch.files, false);
      save('repaired');
      claimed = false;
      state = { ...state, head: result.after, phase: 'checking' };
      verified = result.post;
    }
  } catch (error) {
    if (claimed) save(signal?.aborted ? 'cancelled' : 'interrupted');
    throw error;
  } finally { fs.rmdirSync(lock); }
}
