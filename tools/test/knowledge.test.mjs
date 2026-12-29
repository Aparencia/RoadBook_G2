import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { makeRepo, scriptPath, sh, writeFile, runCli } from './helpers.mjs';
import { exportArchive } from '../lib/archive.mjs';

const file = 'docs/knowledge.json';
const ledger = 'docs/timing/ledger.jsonl';
const card = 'R-011';
const at = '2026-12-24T05:53:04.000Z';
const entries = [
  { type: 'phase_start', id: 's', card, phase: 'build', at },
  { type: 'interval', id: 'g', card, phase: 'build', kind: 'tool_gate', start: at, end: at, source: 'timing:exec', label: 'gate', exitCode: 0 },
  { type: 'phase_end', id: 'e', card, phase: 'build', at, closes: 's' },
];
const lines = rows => rows.map(row => JSON.stringify(row) + '\n').join('');
const save = (dir, data) => writeFile(dir, file, JSON.stringify(data));

function fixture(t) {
  const dir = makeRepo();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const n of [10, 11]) {
    const id = 'R-0' + n;
    writeFile(dir, 'docs/specs/' + id + '.md',
      '# ' + id + (n === 11 ? ' 分段计时' : ' 归档') + '\n\n## 现象\n\n无法追溯\n\n## 目标\n\n可复核\n\n## 验收\n\nnode -e "require(\'fs\').writeFileSync(\'unexpected\',\'x\')"\n');
    writeFile(dir, 'docs/reviews/' + id + '.md', 'fixture review for ' + id + '\n');
  }
  sh(dir, ['add', 'docs']);
  sh(dir, ['commit', '-qm', 'source']);
  const commits = {}, manifests = {};
  for (const n of [10, 11]) {
    const id = 'R-0' + n, version = 'v0.' + n + '.0';
    const result = exportArchive(dir, { card: id, version, sources: ['HEAD'] });
    assert.ok(result.ok, result.message);
    commits[id] = result.docsCommit;
    manifests[id] = result.manifest;
    sh(dir, ['tag', '-a', version, '-m', id + ' released\n\nDocs-Commit: ' + result.docsCommit]);
  }
  const hashes = Object.fromEntries(manifests[card].files.map(f => [f.path, f.sha256]));
  const data = { replacements: [], timingEvidence: { version: 'v0.11.0', hashes } };
  save(dir, data);
  writeFile(dir, ledger, lines(entries));
  writeFile(dir, '.git/roadbook-2g/requests/sentinel.json', '{}');
  return { dir, data, commits, manifests };
}

function run(dir, args, code = 0) {
  const result = runCli(scriptPath('knowledge.mjs'), [...args, '--cwd', dir]);
  assert.equal(result.status, code, result.stderr + result.stdout);
  return result.stdout;
}
function json(dir, args, code = 0) {
  return JSON.parse(run(dir, [...args, '--json'], code));
}
const show = ['show', '--card', card];
const recipe = ['recipe', '--card', card];

function snapshot(dir) {
  const files = {};
  for (const rel of fs.readdirSync(dir, { recursive: true })) {
    const abs = path.join(dir, rel);
    if (fs.statSync(abs).isFile()) files[rel] = fs.readFileSync(abs, 'hex');
  }
  return files;
}

test('knowledge: sorted titles, exact source links, zero versus unknown and read-only output', t => {
  const { dir, commits, manifests } = fixture(t);
  const before = snapshot(dir);
  assert.deepEqual(json(dir, ['list']).records.map(r => r.card), ['R-010', card]);
  assert.equal(json(dir, ['list', '--query', '计时']).records[0].title, '分段计时');
  assert.deepEqual(json(dir, ['list', '--query', 'nothing']).records, []);
  const page = json(dir, show);
  assert.equal(page.problem, '无法追溯');
  assert.equal(page.goal, '可复核');
  assert.equal(page.archive.docsCommit, commits[card]);
  assert.deepEqual(page.archive.files, manifests[card].files);
  assert.deepEqual(page.timing.recordIds, ['s', 'g', 'e']);
  const [phase] = page.timing.phases;
  assert.equal(phase.wallMs, 0);
  assert.equal(phase.toolGateMs, 0);
  assert.equal(phase.agentActiveMs, null);
  assert.equal(phase.humanWaitMs, null);
  assert.equal(page.status, '未评定');
  const md = run(dir, show);
  assert.equal(md, run(dir, show));
  for (const text of ['未知', '0 ms', commits[card], 'docs/specs/R-011.md', 'docs/timing/ledger.jsonl']) assert.ok(md.includes(text), text);
  assert.match(run(dir, ['show', '--card', 'R-010']), /无记录/);
  const older = json(dir, ['show', '--card', 'R-010']);
  assert.equal(older.archive.docsCommit, commits['R-010']);
  assert.notEqual(older.archive.docsCommit, older.archive.tip);
  assert.match(run(dir, ['recipe', '--card', 'R-010']), /无配方/);
  assert.deepEqual(snapshot(dir), before);
});

test('knowledge: only explicit, pinned, acyclic replacement links affect status', t => {
  const { dir, data, manifests } = fixture(t);
  const edge = (from, to) => ({
    from, to, source: { card: to, file: 'review.md', sha256: manifests[to]?.files[0].sha256, quote: 'fixture review for ' + to },
  });
  const link = edge(card, 'R-010');
  data.replacements = [link];
  save(dir, data);
  const page = json(dir, show);
  assert.equal(page.status, '已替代');
  assert.deepEqual(page.successor, link);
  assert.deepEqual(json(dir, ['show', '--card', 'R-010']).predecessors, [link]);
  const blocked = json(dir, recipe).recipe;
  assert.equal(blocked.verified, false);
  assert.deepEqual(blocked.steps, []);
  for (const edges of [[edge(card, card)], [edge(card, 'R-999')], [link, edge('R-010', card)],
    [{ ...link, source: { ...link.source, quote: 'absent' } }]]) {
    save(dir, { ...data, replacements: edges });
    assert.equal(json(dir, show, 1).code, 'INVALID_REPLACEMENT');
  }
});

test('knowledge: timing recipe requires matching source, tag and actual evidence', t => {
  const { dir, data } = fixture(t);
  const result = json(dir, recipe);
  assert.equal(result.recipe.verified, true);
  assert.equal(result.recipe.steps.length, 2);
  assert.ok(result.recipe.evidence.docsCommit);
  assert.equal(result.recipe.evidence.phase.toolGateMs, 0);
  const md = run(dir, recipe);
  for (const text of ['已验证', '适用前提', '预期', '失败', 'v0.11.0', 'timing.mjs report', 'archive.mjs verify']) assert.ok(md.includes(text), text);
  assert.equal(fs.existsSync(path.join(dir, 'unexpected')), false);
  save(dir, { replacements: [] });
  assert.equal(json(dir, recipe).recipe.verified, false);
  save(dir, { ...data, timingEvidence: { ...data.timingEvidence, hashes: { 'spec.md': '0'.repeat(64) } } });
  assert.equal(json(dir, recipe).recipe.verified, false);
  save(dir, data);
  writeFile(dir, ledger, lines(entries.slice(0, 2)));
  assert.equal(json(dir, recipe).recipe.verified, false);
  writeFile(dir, ledger, '');
  assert.equal(json(dir, recipe).recipe.verified, false);
  writeFile(dir, ledger, lines(entries));
  sh(dir, ['tag', '-d', 'v0.11.0']);
  assert.equal(json(dir, recipe).recipe.verified, false);
});

test('knowledge: damaged ledger, modified archive, unknown card and usage errors', t => {
  const { dir } = fixture(t);
  assert.equal(json(dir, ['show', '--card', 'R-999'], 1).code, 'CARD_NOT_FOUND');
  for (const args of [['show'], ['recipe', '--card'], ['list', '--card', card], ['list', '--query'], ['other']]) {
    assert.equal(json(dir, args, 2).code, 'USAGE_INVALID');
  }
  writeFile(dir, ledger, 'broken\n');
  assert.equal(json(dir, show, 1).code, 'LEDGER_CORRUPT');
  writeFile(dir, ledger, lines(entries));
  sh(dir, ['switch', '-q', 'docs-archive']);
  writeFile(dir, 'R-011/review.md', 'changed\n');
  sh(dir, ['commit', '-qam', 'tamper']);
  sh(dir, ['switch', '-q', '-']);
  const error = json(dir, show, 1);
  assert.equal(error.code, 'ARCHIVE_FILE_MISMATCH');
  assert.match(error.message, /R-011\/review.md/);
});
test('knowledge: list, show and recipe reject damage anywhere at the archive tip', t => {
  const { dir, commits, manifests } = fixture(t);
  const tip = commits[card];
  const other = manifests['R-010'];
  const altered = patch => JSON.stringify({
    ...other, files: other.files.map((f, i) => i === 0 ? { ...f, ...patch } : f),
  }, null, 2) + '\n';
  const review = 'R-010/review.md';
  const manifest = 'R-010/manifest.json';
  for (const [file, body, code, mode = '100644'] of [
    ['index.json', '{"format":1,"records":[]}\n', 'ARCHIVE_INDEX_MISMATCH'],
    ['index.json', undefined, 'ARCHIVE_ROOT_MISMATCH', '100755'],
    ['extra', 'x', 'ARCHIVE_UNEXPECTED_ROOT_ENTRY'],
    [review, 'fixture review for R-999\n', 'ARCHIVE_FILE_MISMATCH'],
    [review, undefined, 'ARCHIVE_MODE_INVALID', '100755'],
    [review, null, 'ARCHIVE_FILE_MISSING'],
    [manifest, '{', 'ARCHIVE_MANIFEST_INVALID'],
    [manifest, altered({}) + ' ', 'ARCHIVE_FILE_MISMATCH'],
    [manifest, altered({ bytes: 999 }), 'ARCHIVE_FILE_MISMATCH'],
    [manifest, altered({ sha256: '0'.repeat(64) }), 'ARCHIVE_FILE_MISMATCH'],
    ['R-010/unlisted', 'extra', 'ARCHIVE_UNEXPECTED_FILE'],
  ]) {
    // Construct each damaged tip independently, without changing the working files.
    sh(dir, ['read-tree', tip]);
    if (body === null) sh(dir, ['update-index', '--force-remove', file]);
    else {
      if (body !== undefined) writeFile(dir, '.git/damage', body);
      const blob = body === undefined ? sh(dir, ['rev-parse', tip + ':' + file]).trim()
        : sh(dir, ['hash-object', '-w', '.git/damage']).trim();
      sh(dir, ['update-index', '--add', '--cacheinfo', [mode, blob, file].join(',')]);
    }
    const tree = sh(dir, ['write-tree']).trim();
    const damaged = sh(dir, ['commit-tree', tree, '-p', tip, '-m', 'tamper']).trim();
    sh(dir, ['update-ref', 'refs/heads/docs-archive', damaged]);
    for (const args of [['list'], show, recipe]) {
      const result = json(dir, args, 1);
      assert.equal(result.ok, false);
      assert.equal(result.code, code, file + ' ' + args[0]);
    }
  }
  sh(dir, ['update-ref', 'refs/heads/docs-archive', tip]);
  assert.equal(json(dir, recipe).recipe.verified, true);
});

test('knowledge: empty subtrees cannot hide from recursive file listing', t => {
  const { dir, commits } = fixture(t);
  const tip = commits[card];
  const tree = input => execFileSync('git', ['mktree'], { cwd: dir, input, encoding: 'utf8' }).trim();
  const nested = tree(sh(dir, ['ls-tree', tip + ':R-010']) + '040000 tree ' + tree('') + '\tempty\n');
  const root = tree(sh(dir, ['ls-tree', tip]).replace(/[a-f0-9]{40}\tR-010/, nested + '\tR-010'));
  const damaged = sh(dir, ['commit-tree', root, '-p', tip, '-m', 'extra empty tree']).trim();
  sh(dir, ['update-ref', 'refs/heads/docs-archive', damaged]);
  assert.equal(json(dir, show, 1).code, 'ARCHIVE_UNEXPECTED_FILE');
});

for (const target of [card, 'R-010']) {
  test('R017 knowledge rejects re-added directory: ' + target, async t => {
    const { dir, commits } = fixture(t);
    const tip = commits[card];
    for (const args of [show, recipe]) {
      const page = json(dir, args);
      assert.equal(page.archive.docsCommit, tip);
      assert.equal(page.recipe.verified, true);
    }
    sh(dir, ['switch', '-q', 'docs-archive']);
    sh(dir, ['rm', '-qr', target]);
    sh(dir, ['commit', '-qm', 'drop']);
    sh(dir, ['restore', '--source=' + tip, '--staged', '--worktree', target]);
    fs.appendFileSync(path.join(dir, target, 'manifest.json'), '  \n');
    sh(dir, ['commit', '-qam', 're-add']);
    sh(dir, ['switch', '-q', '-']);
    for (const args of [['list'], show, recipe]) {
      await t.test(args[0], () => {
        const result = json(dir, args, 1);
        assert.equal(result.ok, false);
        assert.equal(result.code, 'ARCHIVE_FILE_MISMATCH');
      });
    }
  });
}

test('R017 knowledge rejects byte-identical re-addition', t => {
  const { dir, commits } = fixture(t);
  const tip = commits[card];
  const tree = rev => sh(dir, ['rev-parse', rev + '^{tree}']).trim();
  const dropped = sh(dir, ['commit-tree', tree(commits['R-010']), '-p', tip, '-m', 'drop']).trim();
  const restored = sh(dir, ['commit-tree', tree(tip), '-p', dropped, '-m', 'restore']).trim();
  sh(dir, ['update-ref', 'refs/heads/docs-archive', restored]);
  assert.equal(json(dir, show, 1).code, 'ARCHIVE_FILE_MISMATCH');
});

for (const target of [card, 'R-010']) {
  test('R017 second M6 merge restores ' + target, async t => {
    const { dir, commits } = fixture(t);
    const git = (...args) => sh(dir, args).trim();
    const tip = commits[card];
    assert.equal(json(dir, recipe).recipe.verified, true);
    assert.equal(json(dir, ['show', '--card', target]).archive.docsCommit, commits[target]);
    assert.equal(json(dir, ['list']).records.length, 2);
    git('switch', '-q', 'docs-archive');
    git('rm', '-qr', target);
    const dropped = git('write-tree');
    const parents = ['left', 'right'].map(side => git('commit-tree', dropped, '-p', tip, '-m', side));
    git('restore', '--source=' + tip, '--staged', '--worktree', target);
    fs.appendFileSync(path.join(dir, target, 'manifest.json'), ' \n');
    git('add', target);
    const modified = git('write-tree');
    git('restore', '--source=' + tip, '--staged', '--worktree', target);
    git('switch', '-q', '-');
    for (const tree of [git('rev-parse', tip + '^{tree}'), modified]) {
      const merge = git('commit-tree', tree, '-p', parents[0], '-p', parents[1], '-m', 'restore');
      const descendant = git('commit-tree', tree, '-p', merge, '-m', 'linear child');
      git('update-ref', 'refs/heads/docs-archive', tree === modified ? descendant : merge);
      for (const args of [['list'], show, recipe]) {
        await t.test(args[0] + (tree === modified ? ' modified descendant' : ' identical'), () => {
          const result = json(dir, args, 1);
          assert.equal(result.ok, false);
          assert.equal(result.code, 'ARCHIVE_HISTORY_INVALID');
        });
      }
    }
  });
}
