// tools/test/timing.test.mjs · R-011 分段计时账本：四类时间、并集/裁剪、未知、幂等、退出码与只追加
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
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

function runCliAsync(script, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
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

test('严格时间与账本格式：拒绝不存在日期，截断与坏编码定位到行', () => {
  const repo = makeRepo();
  const invalid = [
    ['start', '--at', '2026-02-30T01:00:00Z'],
    ['start', '--at', '2026-02-29T01:00:00Z'],
    ['start', '--at', '2026-04-31T01:00:00+08:00'],
    ['start', '--at', '2026-12-24T24:00:00Z'],
    ['start', '--at', '2026-12-24T01:00:00+24:00'],
    ['start', '--at', '9999-12-31T23:59:59-14:00'],
    ['start', '--at', '0000-01-01T00:00:00+14:00'],
    ['log', '--kind', 'human_wait', '--start', '2026-04-31T01:00:00Z', '--end', '2026-04-31T01:01:00Z'],
    ['log', '--kind', 'human_wait', '--start', '2026-12-24T01:00:00Z', '--end', '2026-12-24T25:00:00Z'],
  ];
  for (const args of invalid) {
    const r = timing(repo, [...args, '--card', 'R-011', '--phase', 'build', '--json']);
    assert.equal(r.status, 2, `${args.join(' ')} -> ${r.status} ${r.stderr}`);
    assert.equal(r.data.code, 'TIMESTAMP_INVALID', args.join(' '));
    assert.equal(fs.existsSync(ledgerPath(repo)), false, `失败后不应创建账本：${args.join(' ')}`);
  }
  const edgeStart = timing(repo, ['start', '--card', 'R-011', '--phase', 'edge', '--at', '9999-12-31T23:59:59+14:00', '--json']);
  assert.equal(edgeStart.status, 0, edgeStart.stderr);
  assert.equal(edgeStart.data.record.at, '9999-12-31T09:59:59.000Z');
  assert.equal(timing(repo, ['stop', '--card', 'R-011', '--phase', 'edge', '--at', '9999-12-31T10:00:00Z']).status, 0);
  const leap = timing(repo, ['start', '--card', 'R-011', '--phase', 'build', '--at', '2024-02-29T23:30:00-02:00', '--json']);
  assert.equal(leap.status, 0, leap.stderr);
  assert.equal(leap.data.record.at, '2024-03-01T01:30:00.000Z');
  assert.equal(timing(repo, ['stop', '--card', 'R-011', '--phase', 'build', '--at', '2024-03-01T01:40:00Z']).status, 0);
  assert.equal(report(repo).data.phases[0].wallMs, 600000);
  assert.equal(report(repo).data.phases[1].wallMs, 1000);

  const base = fs.readFileSync(ledgerPath(repo), 'utf8');
  assert.equal(base.split('\n').length, 5);
  const noLf = base.replace(/\n$/, '');
  fs.writeFileSync(ledgerPath(repo), noLf);
  const noLfReport = report(repo);
  assert.equal(noLfReport.status, 1);
  assert.equal(noLfReport.data.code, 'LEDGER_CORRUPT');
  assert.match(noLfReport.data.message, /第 4 行/);
  const noLfLog = timing(repo, ['log', '--card', 'R-011', '--phase', 'build', '--kind', 'tool_gate', '--start', '2024-03-01T01:31:00Z', '--end', '2024-03-01T01:32:00Z', '--json']);
  assert.equal(noLfLog.status, 1);
  assert.equal(noLfLog.data.code, 'LEDGER_CORRUPT');
  assert.equal(fs.readFileSync(ledgerPath(repo), 'utf8'), noLf);

  const partial = base.slice(0, -12);
  fs.writeFileSync(ledgerPath(repo), partial);
  const partialReport = report(repo);
  assert.equal(partialReport.status, 1);
  assert.equal(partialReport.data.code, 'LEDGER_CORRUPT');
  assert.match(partialReport.data.message, /第 4 行/);
  assert.equal(fs.readFileSync(ledgerPath(repo), 'utf8'), partial);

  const crlfRepo = makeRepo();
  closeBuild(crlfRepo);
  const crlf = fs.readFileSync(ledgerPath(crlfRepo), 'utf8').replace(/\n/g, '\r\n');
  fs.writeFileSync(ledgerPath(crlfRepo), crlf);
  const crlfReport = report(crlfRepo);
  assert.equal(crlfReport.status, 1);
  assert.equal(crlfReport.data.code, 'LEDGER_CORRUPT');
  assert.match(crlfReport.data.message, /第 1 行/);
  assert.equal(timing(crlfRepo, ['start', '--card', 'R-011', '--phase', 'review', '--at', '2026-12-24T02:00:00Z']).status, 1);
  assert.equal(fs.readFileSync(ledgerPath(crlfRepo), 'utf8'), crlf);

  const badUtf8Repo = makeRepo();
  closeBuild(badUtf8Repo);
  assert.equal(timing(badUtf8Repo, ['log', '--card', 'R-011', '--phase', 'build', '--kind', 'human_wait', '--start', '2026-12-24T01:01:00Z', '--end', '2026-12-24T01:02:00Z', '--label', 'ok']).status, 0);
  const bytes = fs.readFileSync(ledgerPath(badUtf8Repo));
  const at = bytes.indexOf('"label":"ok"');
  assert.ok(at > 0);
  bytes[at + 9] = 0xff;
  bytes[at + 10] = 0xfe;
  fs.writeFileSync(ledgerPath(badUtf8Repo), bytes);
  const badUtf8 = report(badUtf8Repo);
  assert.equal(badUtf8.status, 1);
  assert.equal(badUtf8.data.code, 'LEDGER_CORRUPT');
  assert.match(badUtf8.data.message, /第 3 行/);
  assert.deepEqual(fs.readFileSync(ledgerPath(badUtf8Repo)), bytes);
});

test('参数边界：合法双连字符值，缺值不吞 flag，JSON 模式解析错误统一信封', () => {
  const repo = makeRepo();
  const started = timing(repo, ['start', '--card', 'R-011', '--phase', 'build--qa', '--at', '2026-12-24T01:00:00Z', '--json']);
  assert.equal(started.status, 0, started.stderr);
  assert.equal(started.data.record.phase, 'build--qa');
  assert.equal(timing(repo, ['stop', '--card', 'R-011', '--phase', 'build--qa', '--at', '2026-12-24T01:10:00Z']).status, 0);
  const logged = timing(repo, ['log', '--card', 'R-011', '--phase', 'build--qa', '--kind', 'tool-gate', '--id', 'evt--1', '--start', '2026-12-24T01:01:00Z', '--end', '2026-12-24T01:02:00Z', '--label', 'gate--v2', '--json']);
  assert.equal(logged.status, 0, logged.stderr);
  assert.equal(logged.data.record.id, 'evt--1');
  assert.equal(logged.data.record.kind, 'tool_gate');
  assert.equal(logged.data.record.label, 'gate--v2');
  const before = fs.readFileSync(ledgerPath(repo), 'utf8');
  const missingLabel = timing(repo, ['log', '--card', 'R-011', '--phase', 'build--qa', '--kind', 'human_wait', '--start', '2026-12-24T01:03:00Z', '--end', '2026-12-24T01:04:00Z', '--label', '--json']);
  assert.equal(missingLabel.status, 2);
  assert.equal(missingLabel.data.code, 'USAGE_INVALID');
  assert.equal(fs.readFileSync(ledgerPath(repo), 'utf8'), before);
  for (const cwdArg of [['--cwd='], ['--cwd', '']]) {
    const r = spawnSync(process.execPath, [TIMING, 'start', '--card', 'R-011', '--phase', 'empty-cwd', '--at', '2026-12-24T04:00:00Z', '--json', ...cwdArg], { cwd: repo, encoding: 'utf8' });
    assert.equal(r.status, 2, `${cwdArg.join(' ')} -> ${r.status} ${r.stderr}`);
    const data = JSON.parse(r.stdout);
    assert.equal(data.ok, false);
    assert.equal(data.code, 'USAGE_INVALID');
    assert.equal(fs.readFileSync(ledgerPath(repo), 'utf8'), before);
  }
  const explicitLabel = timing(repo, ['log', '--card', 'R-011', '--phase', 'build--qa', '--kind', 'human_wait', '--id', 'evt-2', '--start', '2026-12-24T01:03:00Z', '--end', '2026-12-24T01:04:00Z', '--label=--json', '--json']);
  assert.equal(explicitLabel.status, 0, explicitLabel.stderr);
  assert.equal(explicitLabel.data.record.label, '--json');
  for (const args of [
    ['start', '--json', '--bogus'],
    ['wat', '--json'],
    ['--json'],
    ['start', '--json', '--card'],
  ]) {
    const r = timing(repo, args);
    assert.equal(r.status, 2, args.join(' '));
    assert.ok(r.data, `${args.join(' ')} 的 stdout 应为 JSON：${r.stdout}`);
    assert.equal(r.data.ok, false);
    assert.equal(r.data.code, 'USAGE_INVALID');
    assert.equal(typeof r.data.message, 'string');
  }
});

test('并发写互斥：存活持有者不被夺锁，崩溃锁可回收，并发保持幂等与单开', async () => {
  const repo = makeRepo();
  const { acquireLedgerLock } = await import('../lib/timing.mjs');
  const held = acquireLedgerLock(repo, { timeoutMs: 1000 });
  assert.equal(held.ok, true);
  try {
    const old = new Date(Date.now() - 120000);
    fs.utimesSync(held.lockRoot, old, old);
    const contended = acquireLedgerLock(repo, { timeoutMs: 80, pollMs: 5 });
    assert.equal(contended.ok, false);
    assert.equal(contended.code, 'LEDGER_LOCKED');
    const heldTicket = path.join(held.lockRoot, `ticket.${held.token}`);
    assert.equal(JSON.parse(fs.readFileSync(heldTicket, 'utf8')).token, held.token);
    assert.equal(fs.existsSync(path.join(held.lockRoot, `choosing.${held.token}`)), false);
    for (const name of fs.readdirSync(held.lockRoot)) {
      assert.ok(name === `ticket.${held.token}`, `超时竞争者只应清理自己的登记：${name}`);
    }
    let settled = 0;
    const args = ['log', '--card', 'R-011', '--phase', 'build', '--kind', 'human_wait', '--id', 'same-event', '--start', '2026-12-24T01:01:00Z', '--end', '2026-12-24T01:02:00Z', '--json', '--cwd', repo];
    const pending = Array.from({ length: 6 }, () => runCliAsync(TIMING, args).then((r) => { settled += 1; return r; }));
    await delay(250);
    assert.equal(settled, 0, '持有锁时其他写入进程应等待');
    assert.deepEqual(held.release(), { ok: true });
    const results = await Promise.all(pending);
    for (const r of results) {
      assert.equal(r.status, 0, r.stderr);
      assert.equal(JSON.parse(r.stdout).ok, true);
    }
    assert.equal(results.filter((r) => JSON.parse(r.stdout).code === 'OK').length, 1);
    assert.equal(results.filter((r) => JSON.parse(r.stdout).code === 'NOOP').length, 5);
    assert.equal(ledgerLines(repo).length, 1);
  } finally {
    held.release();
  }
  assert.equal(fs.existsSync(held.lockRoot), false);

  const heldStart = acquireLedgerLock(repo, { timeoutMs: 1000 });
  assert.equal(heldStart.ok, true);
  try {
    const startArgs = ['start', '--card', 'R-011', '--phase', 'build', '--at', '2026-12-24T02:00:00Z', '--json', '--cwd', repo];
    const pending = Array.from({ length: 6 }, () => runCliAsync(TIMING, startArgs));
    await delay(250);
    heldStart.release();
    const results = await Promise.all(pending);
    const parsed = results.map((r) => ({ status: r.status, data: JSON.parse(r.stdout) }));
    assert.equal(parsed.filter((r) => r.status === 0 && r.data.code === 'OK').length, 1);
    assert.equal(parsed.filter((r) => r.status === 1 && r.data.code === 'PHASE_ALREADY_OPEN').length, 5);
    const lines = ledgerLines(repo);
    assert.equal(lines.length, 2);
    assert.equal(lines.filter((r) => r.type === 'phase_start').length, 1);
    const rp = report(repo);
    assert.equal(rp.status, 0);
    assert.equal(rp.data.phases[0].open, true);
    const ids = lines.map((record) => record.id);
    assert.equal(new Set(ids).size, ids.length);
  } finally {
    heldStart.release();
  }
  assert.equal(fs.existsSync(heldStart.lockRoot), false);

  // 崩溃夹具：独立子进程取锁后不释放直接退出，随后多个普通 CLI 并发写入。
  const helper = [
    `import { acquireLedgerLock } from ${JSON.stringify(pathToFileURL(scriptPath('lib/timing.mjs')).href)};`,
    'const lock = acquireLedgerLock(process.argv[1], { timeoutMs: 2000 });',
    'if (!lock.ok) { process.stderr.write(lock.message); process.exit(9); }',
    'process.stdout.write(JSON.stringify({ lockRoot: lock.lockRoot, token: lock.token, pid: lock.pid }));',
  ].join(' ');
  const crashed = spawnSync(process.execPath, ['--input-type=module', '-e', helper, repo], { encoding: 'utf8' });
  assert.equal(crashed.status, 0, crashed.stderr);
  const deadOwner = JSON.parse(crashed.stdout);
  assert.equal(fs.existsSync(path.join(deadOwner.lockRoot, `ticket.${deadOwner.token}`)), true);
  assert.throws(() => process.kill(deadOwner.pid, 0), (err) => err.code === 'ESRCH');
  const crashArgs = ['log', '--card', 'R-011', '--phase', 'build', '--kind', 'tool_gate', '--id', 'after-crash', '--start', '2026-12-24T02:01:00Z', '--end', '2026-12-24T02:02:00Z', '--json', '--cwd', repo];
  const recovered = await Promise.all(Array.from({ length: 6 }, () => runCliAsync(TIMING, crashArgs)));
  for (const r of recovered) assert.equal(r.status, 0, r.stderr || r.stdout);
  const codes = recovered.map((r) => JSON.parse(r.stdout).code);
  assert.equal(codes.filter((code) => code === 'OK').length, 1);
  assert.equal(codes.filter((code) => code === 'NOOP').length, 5);
  const lines = ledgerLines(repo);
  assert.equal(lines.length, 3);
  assert.equal(lines.filter((record) => record.id === 'after-crash').length, 1);
  assert.equal(report(repo).status, 0);
  assert.equal(fs.existsSync(deadOwner.lockRoot), false, '死票据被忽略并清理，全部释放后临时队列目录不应残留');
  assert.equal(spawnSync(process.execPath, [TIMING, 'log', '--card', 'R-011', '--phase', 'build', '--kind', 'tool_gate', '--id', 'after-crash', '--start', '2026-12-24T02:01:00Z', '--end', '2026-12-24T02:02:00Z', '--json', '--cwd', repo], { encoding: 'utf8' }).status, 0);
});
