// tools/test/timing.test.mjs · R-011 分段计时账本：四类时间、并集/裁剪、未知、幂等、退出码与只追加
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { headSha, makeRepo, runCli, scriptPath, sh, writeFile } from './helpers.mjs';

const TIMING = scriptPath('timing.mjs');
const LEDGER = 'docs/timing/ledger.jsonl';

function timing(repo, args) {
  const full = [...args];
  const sep = full.indexOf('--');
  if (sep >= 0) full.splice(sep, 0, '--cwd', repo);
  else full.push('--cwd', repo);
  const result = runCli(TIMING, full);
  let data = null;
  if (args.includes('--json') && result.stdout.trim()) data = JSON.parse(result.stdout.trim());
  return { ...result, data };
}

function ledgerPath(repo) {
  return path.join(repo, ...LEDGER.split('/'));
}

function ledgerLines(repo) {
  const file = ledgerPath(repo);
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8');
  return text.trim() === '' ? [] : text.trimEnd().split(/\r?\n/).map((line) => JSON.parse(line));
}

function report(repo, card = 'R-011') {
  return timing(repo, ['report', '--card', card, '--json']);
}

function closeBuild(repo, phase = 'build', start = '2026-12-24T01:00:00Z', end = '2026-12-24T01:10:00Z') {
  assert.equal(timing(repo, ['start', '--card', 'R-011', '--phase', phase, '--at', start]).status, 0);
  assert.equal(timing(repo, ['stop', '--card', 'R-011', '--phase', phase, '--at', end]).status, 0);
}

test('阶段开关：UTC 规范化、闭合墙钟、未闭合 open 与缺来源未知', () => {
  const repo = makeRepo();
  assert.equal(report(repo).status, 0);
  assert.deepEqual(report(repo).data.phases, []);

  const started = timing(repo, ['start', '--card', 'R-011', '--phase', 'build', '--at', '2026-12-24T09:00:00+08:00', '--json']);
  assert.equal(started.status, 0, started.stderr);
  assert.equal(started.data.record.type, 'phase_start');
  assert.equal(started.data.record.at, '2026-12-24T01:00:00.000Z');
  assert.equal(ledgerLines(repo).length, 1);

  const open = report(repo);
  assert.equal(open.status, 0);
  assert.deepEqual(open.data.phases, [{
    phase: 'build',
    wallMs: null,
    agentActiveMs: null,
    humanWaitMs: null,
    toolGateMs: null,
    unknown: ['wallMs', 'agentActiveMs', 'humanWaitMs', 'toolGateMs'],
    open: true,
    openSince: '2026-12-24T01:00:00.000Z',
  }]);

  const stopped = timing(repo, ['stop', '--card', 'R-011', '--phase', 'build', '--at', '2026-12-24T09:10:00+08:00', '--json']);
  assert.equal(stopped.status, 0, stopped.stderr);
  assert.equal(stopped.data.record.type, 'phase_end');
  assert.equal(stopped.data.record.closes, started.data.record.id);
  assert.equal(stopped.data.record.at, '2026-12-24T01:10:00.000Z');
  assert.equal(ledgerLines(repo).length, 2);

  const closed = report(repo);
  assert.equal(closed.status, 0);
  assert.deepEqual(closed.data.phases, [{
    phase: 'build',
    wallMs: 600000,
    agentActiveMs: null,
    humanWaitMs: null,
    toolGateMs: null,
    unknown: ['agentActiveMs', 'humanWaitMs', 'toolGateMs'],
    open: false,
    openSince: null,
  }]);
  const text = timing(repo, ['report', '--card', 'R-011']);
  assert.equal(text.status, 0);
  assert.match(text.stdout, /wallMs=600000/);
  assert.match(text.stdout, /agentActiveMs=未知/);
  assert.match(text.stdout, /humanWaitMs=未知/);
  assert.match(text.stdout, /toolGateMs=未知/);
  assert.match(text.stdout, /open=false/);
});

test('区间并集与窗口裁剪，多阶段隔离且排序稳定', () => {
  const repo = makeRepo();
  closeBuild(repo);
  assert.equal(timing(repo, ['log', '--card', 'R-011', '--phase', 'build', '--kind', 'agent_active', '--start', '2026-12-24T01:01:00Z', '--end', '2026-12-24T01:04:00Z']).status, 0);
  assert.equal(timing(repo, ['log', '--card', 'R-011', '--phase', 'build', '--kind', 'agent_active', '--start', '2026-12-24T01:03:00Z', '--end', '2026-12-24T01:05:00Z']).status, 0);
  assert.equal(timing(repo, ['log', '--card', 'R-011', '--phase', 'build', '--kind', 'human_wait', '--start', '2026-12-24T01:05:00Z', '--end', '2026-12-24T01:06:00Z']).status, 0);
  assert.equal(timing(repo, ['log', '--card', 'R-011', '--phase', 'build', '--kind', 'tool_gate', '--start', '2026-12-24T01:06:00Z', '--end', '2026-12-24T01:07:00Z', '--label', 'gate']).status, 0);
  assert.equal(timing(repo, ['log', '--card', 'R-011', '--phase', 'build', '--kind', 'tool_gate', '--start', '2026-12-24T01:20:00Z', '--end', '2026-12-24T01:21:00Z']).status, 0);

  const build = report(repo).data.phases.find((phase) => phase.phase === 'build');
  assert.deepEqual(build, {
    phase: 'build',
    wallMs: 600000,
    agentActiveMs: 240000,
    humanWaitMs: 60000,
    toolGateMs: 60000,
    unknown: [],
    open: false,
    openSince: null,
  });

  closeBuild(repo, 'build', '2026-12-24T01:30:00Z', '2026-12-24T01:32:00Z');
  closeBuild(repo, 'review', '2026-12-24T02:00:00Z', '2026-12-24T02:01:00Z');
  const phases = report(repo).data.phases;
  assert.deepEqual(phases.map((phase) => phase.phase), ['build', 'review']);
  assert.equal(phases[0].wallMs, 720000);
  assert.equal(phases[0].humanWaitMs, 60000);
  assert.deepEqual(phases[1], {
    phase: 'review',
    wallMs: 60000,
    agentActiveMs: null,
    humanWaitMs: null,
    toolGateMs: null,
    unknown: ['agentActiveMs', 'humanWaitMs', 'toolGateMs'],
    open: false,
    openSince: null,
  });
});

test('log --id 幂等与冲突：相同记录 NOOP，不重复追加；同 id 异内容拒绝', () => {
  const repo = makeRepo();
  const base = ['log', '--card', 'R-011', '--phase', 'build', '--kind', 'agent_active', '--id', 'evt-1', '--start', '2026-12-24T02:00:00Z', '--end', '2026-12-24T02:05:00Z'];
  const first = timing(repo, [...base, '--json']);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.data.code, 'OK');
  assert.equal(first.data.record.id, 'evt-1');
  assert.equal(ledgerLines(repo).length, 1);

  const again = timing(repo, [...base, '--json']);
  assert.equal(again.status, 0, again.stderr);
  assert.equal(again.data.code, 'NOOP');
  assert.equal(ledgerLines(repo).length, 1);

  const conflict = timing(repo, [...base.slice(0, -1), '2026-12-24T02:06:00Z', '--json']);
  assert.equal(conflict.status, 1);
  assert.equal(conflict.data.code, 'ID_CONFLICT');
  assert.equal(ledgerLines(repo).length, 1);
});

test('exec：保留子进程退出码并记录真实 tool_gate 区间', () => {
  const repo = makeRepo();
  const card = ['--card', 'R-011', '--phase', 'build'];
  const start = timing(repo, ['start', ...card, '--json']);
  assert.equal(start.status, 0, start.stderr);
  const child = `setTimeout(() => process.exit(7), 40)`;
  const ran = timing(repo, ['exec', ...card, '--label', 'gate', '--', process.execPath, '-e', child]);
  assert.equal(ran.status, 7, ran.stderr || ran.stdout);
  const stopped = timing(repo, ['stop', ...card, '--json']);
  assert.equal(stopped.status, 0, stopped.stderr);
  const records = ledgerLines(repo);
  assert.equal(records.length, 3);
  const interval = records.find((record) => record.type === 'interval');
  assert.ok(interval);
  assert.equal(interval.kind, 'tool_gate');
  assert.equal(interval.label, 'gate');
  assert.equal(interval.exitCode, 7);
  assert.equal(interval.source, 'timing:exec');
  assert.ok(Date.parse(interval.end) >= Date.parse(interval.start));
  const reportData = report(repo);
  assert.equal(reportData.status, 0);
  const build = reportData.data.phases.find((phase) => phase.phase === 'build');
  assert.ok(build.wallMs > 0);
  assert.ok(build.toolGateMs > 0);
  assert.equal(build.agentActiveMs, null);
  assert.equal(build.humanWaitMs, null);
  assert.deepEqual(build.unknown, ['agentActiveMs', 'humanWaitMs']);
});

test('非法输入与时间顺序：失败不追加账本', () => {
  const repo = makeRepo();
  assert.equal(timing(repo, ['start', '--card', 'R-011', '--phase', 'build', '--at', '2026-12-24T03:00:00Z']).status, 0);
  assert.equal(ledgerLines(repo).length, 1);
  const doubleStart = timing(repo, ['start', '--card', 'R-011', '--phase', 'review', '--at', '2026-12-24T03:01:00Z', '--json']);
  assert.equal(doubleStart.status, 1);
  assert.equal(doubleStart.data.code, 'PHASE_ALREADY_OPEN');
  const wrongPhase = timing(repo, ['stop', '--card', 'R-011', '--phase', 'review', '--at', '2026-12-24T03:02:00Z', '--json']);
  assert.equal(wrongPhase.status, 1);
  assert.equal(wrongPhase.data.code, 'PHASE_NOT_OPEN');
  const backwards = timing(repo, ['stop', '--card', 'R-011', '--phase', 'build', '--at', '2026-12-24T02:59:00Z', '--json']);
  assert.equal(backwards.status, 1);
  assert.equal(backwards.data.code, 'TIME_ORDER_INVALID');
  assert.equal(ledgerLines(repo).length, 1);

  assert.equal(timing(repo, ['stop', '--card', 'R-011', '--phase', 'build', '--at', '2026-12-24T03:05:00Z']).status, 0);
  assert.equal(ledgerLines(repo).length, 2);
  const noOpen = timing(repo, ['stop', '--card', 'R-011', '--phase', 'build', '--at', '2026-12-24T03:06:00Z', '--json']);
  assert.equal(noOpen.status, 1);
  assert.equal(noOpen.data.code, 'NO_OPEN_PHASE');

  const badIntervals = [
    ['log', '--card', 'R-011', '--phase', 'build', '--kind', 'agent_active', '--start', '2026-12-24T03:02:00Z', '--end', '2026-12-24T03:01:00Z', '--json'],
  ];
  for (const args of badIntervals) {
    const r = timing(repo, args);
    assert.equal(r.status, 1);
    assert.equal(r.data.code, 'TIME_ORDER_INVALID');
  }
  for (const args of [
    ['start', '--card', 'R-011', '--phase', 'Build', '--at', '2026-12-24T03:00:00Z'],
    ['start', '--card', 'R-11', '--phase', 'build', '--at', '2026-12-24T03:00:00Z'],
    ['start', '--card', 'R-011', '--phase', 'build', '--at', '2026-12-24T03:00:00'],
    ['start', '--card', 'R-011', '--phase', 'build', '--at', 'not-a-time'],
    ['log', '--card', 'R-011', '--phase', 'build', '--kind', 'mystery', '--start', '2026-12-24T03:00:00Z', '--end', '2026-12-24T03:01:00Z'],
    ['log', '--card', 'R-011', '--phase', 'build', '--kind', 'agent_active', '--start', '2026-12-24T03:00:00Z', '--end', '2026-12-24T03:01:00Z', '--id', 'bad/id'],
    ['exec', '--card', 'R-011', '--phase', 'build'],
    ['report', '--card', 'R-011', '--extra'],
  ]) {
    const r = timing(repo, args);
    assert.equal(r.status, 2, `${args.join(' ')} -> ${r.status} ${r.stderr}`);
  }
  assert.equal(ledgerLines(repo).length, 2);
});

test('账本损坏：report 与写命令退出 1、带行号、不静默跳过或追加', () => {
  const repo = makeRepo();
  closeBuild(repo);
  const file = ledgerPath(repo);
  fs.appendFileSync(file, '{"type":"broken"\n');
  const before = fs.readFileSync(file, 'utf8');
  const badReport = report(repo);
  assert.equal(badReport.status, 1);
  assert.equal(badReport.data.code, 'LEDGER_CORRUPT');
  assert.match(badReport.data.message, /第 3 行/);
  const badStart = timing(repo, ['start', '--card', 'R-011', '--phase', 'review', '--at', '2026-12-24T04:00:00Z', '--json']);
  assert.equal(badStart.status, 1);
  assert.equal(badStart.data.code, 'LEDGER_CORRUPT');
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

test('只追加账本：报告只读；写命令不改 HEAD/索引/其他文件，旧前缀保留', () => {
  const repo = makeRepo();
  writeFile(repo, 'README.md', '# fixture\n');
  sh(repo, ['add', '--', 'README.md']);
  const msg = path.join(repo, '.git', 'msg.txt');
  fs.writeFileSync(msg, 'fixture\n');
  sh(repo, ['-c', 'commit.gpgsign=false', 'commit', '-q', '-F', msg]);
  const actualHead = headSha(repo);
  assert.match(actualHead, /^[0-9a-f]{40}$/);
  const initialStatus = sh(repo, ['status', '--porcelain', '--untracked-files=all']);
  assert.equal(initialStatus, '');
  assert.equal(timing(repo, ['report', '--card', 'R-011', '--json']).status, 0);
  assert.equal(sh(repo, ['status', '--porcelain', '--untracked-files=all']), '');

  assert.equal(timing(repo, ['start', '--card', 'R-011', '--phase', 'build', '--at', '2026-12-24T05:00:00Z']).status, 0);
  assert.equal(sh(repo, ['status', '--porcelain', '--untracked-files=all']), '?? docs/timing/ledger.jsonl\n');
  assert.equal(headSha(repo), actualHead);
  assert.equal(sh(repo, ['diff', '--cached', '--name-only']), '');
  const first = fs.readFileSync(ledgerPath(repo), 'utf8');
  assert.equal(timing(repo, ['stop', '--card', 'R-011', '--phase', 'build', '--at', '2026-12-24T05:01:00Z']).status, 0);
  const second = fs.readFileSync(ledgerPath(repo), 'utf8');
  assert.ok(second.startsWith(first));
  const afterReport = report(repo);
  assert.equal(afterReport.status, 0);
  assert.equal(fs.readFileSync(ledgerPath(repo), 'utf8'), second);
  assert.equal(headSha(repo), actualHead);
  assert.equal(sh(repo, ['diff', '--cached', '--name-only']), '');
});

test('用法：缺参数/未知子命令退出 2，--help 退出 0', () => {
  const repo = makeRepo();
  assert.equal(timing(repo, ['start', '--card', 'R-011']).status, 2);
  assert.equal(timing(repo, ['wat']).status, 2);
  const help = timing(repo, ['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /timing\.mjs/);
  const unknown = timing(repo, ['report']);
  assert.equal(unknown.status, 2);
});
