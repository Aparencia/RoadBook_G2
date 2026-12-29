import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { sh, writeFile } from './helpers.mjs';
import {
  card, phase, at, log, req, start, stage, exportReq,
  fixture, archiveFixture, invoke, requestFile, sealed,
  commitRequest, editIntent, specsFirst,
} from './tool-writes-helpers.mjs';

for (const mode of ['expired', 'missing', 'legacy', 'direct', 'own', 'array', 'malformed']) {
  test('R017 archive ownership: ' + mode, async t => {
    const cwd = archiveFixture(t);
    const input = exportReq(card, 'v0.12.0', 'original');
    const peer = mode === 'legacy' || mode === 'direct';
    invoke(cwd, input, peer ? 'after-prepare' : 'after-effect');
    if (peer) {
      if (mode === 'legacy') editIntent(cwd, input, i => delete i.owner);
      const { exportArchive } = await import('../lib/archive.mjs');
      assert.equal(exportArchive(cwd, input.params).code, 'CREATED');
    } else if (mode === 'expired' || mode === 'missing') {
      assert.match(sh(cwd, ['reflog', 'show', 'docs-archive']), /roadbook-export /);
      if (mode === 'expired') sh(cwd, ['reflog', 'expire', '--expire=now', 'refs/heads/docs-archive']);
      else sh(cwd, ['reflog', 'delete', 'docs-archive@{0}']);
      assert.equal(sh(cwd, ['reflog', 'show', 'docs-archive']), '');
    } else if (mode === 'array' || mode === 'malformed') {
      editIntent(cwd, input, i => { i.owner = mode === 'array' ? [i.owner] : '-'.repeat(36); });
    }
    const tip = sh(cwd, ['rev-parse', 'docs-archive']).trim();
    if (mode === 'own' || mode === 'direct') {
      const recovered = invoke(cwd, input);
      assert.equal(recovered.data.code, peer ? 'NOOP' : 'CREATED');
      assert.equal(recovered.data.docsCommit, tip);
      assert.deepEqual(invoke(cwd, input), recovered);
    } else {
      const error = ['array', 'malformed'].includes(mode) ? 'STATE_CORRUPT' : 'RECOVERY_CONFLICT';
      for (let n = 0; n < 2; n++) {
        invoke(cwd, input, '', error);
        assert.equal(JSON.parse(fs.readFileSync(requestFile(cwd, input))).state, 'prepared');
      }
    }
    assert.equal(sh(cwd, ['rev-list', 'docs-archive']).trim(), tip);
  });
}

for (const partial of [false, true]) {
  test('R017 unchanged manifest, partial=' + partial, t => {
    const cwd = fixture(t);
    sh(cwd, ['add', 'unrelated.txt']);
    sh(cwd, ['commit', '-qm', 'baseline']);
    const input = req('receipt.stage', { manifest: 'unrelated.txt' + (partial ? '\n' + stage.params.manifest : '') });
    const normal = invoke(cwd, input, '', 'STAGE_MISMATCH');
    invoke(cwd, input, 'after-prepare');
    assert.deepEqual(invoke(cwd, input, '', 'STAGE_MISMATCH').error, normal.error);
    assert.equal(sh(cwd, ['diff', '--cached', '--name-only']), '');
    assert.equal(fs.existsSync(requestFile(cwd, input)), false);
  });
}

for (const [name, edit] of Object.entries({
  empty: i => { i.previewChanges = []; },
  missing: i => i.previewChanges.pop(),
  duplicate: i => i.previewChanges.push(i.previewChanges[0]),
  status: i => { i.previewChanges[0].status = 'M'; },
  invalid: i => { i.previewChanges[0].status = '?'; },
  oid: i => { i.expectTree = 'g'.repeat(40); },
})) {
  test('R017 resealed stage: ' + name, t => {
    const cwd = fixture(t);
    invoke(cwd, stage, 'after-effect');
    const tree = sh(cwd, ['write-tree']);
    editIntent(cwd, stage, edit);
    invoke(cwd, stage, '', 'STATE_CORRUPT');
    assert.equal(sh(cwd, ['write-tree']), tree);
  });
}

test('R017 stage validates preview before retry and done replay', t => {
  for (const point of ['after-prepare', 'after-done']) {
    const cwd = fixture(t);
    invoke(cwd, stage, point);
    const tree = sh(cwd, ['write-tree']);
    editIntent(cwd, stage, i => { i.previewChanges[0].status = 'M'; });
    invoke(cwd, stage, '', 'STATE_CORRUPT');
    assert.equal(sh(cwd, ['write-tree']), tree);
  }
});

test('R017 SHA-256 stage replays both unborn and committed baselines', t => {
  const cwd = fs.mkdtempSync(path.join(tmpdir(), 'rb-sha256-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  sh(cwd, ['init', '--object-format=sha256', '-q']);
  for (const status of ['A', 'M']) {
    writeFile(cwd, 'a.txt', status);
    const input = req('receipt.stage', { manifest: 'a.txt' }, status);
    const first = invoke(cwd, input);
    assert.equal(first.replayed, false);
    assert.match(first.data.tree, /^[a-f0-9]{64}$/);
    assert.deepEqual(first.data.changes, [{ status, path: 'a.txt' }]);
    assert.deepEqual(invoke(cwd, input), { ...first, replayed: true });
    if (status === 'A') sh(cwd, ['-c', 'user.name=test', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'base']);
  }
});

for (const sample of ['Unicode', 'diff.orderFile']) {
  test('R017 M7 commit data and replay match normal execution with ' + sample, t => {
    const files = sample === 'Unicode' ? ['\uE000.txt', '\u{1F600}.txt'] : stage.params.manifest.split('\n');
    const env = { GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at };
    function run(point) {
      const cwd = fixture(t);
      if (sample === 'Unicode') {
        for (const file of files) writeFile(cwd, file);
      } else {
        specsFirst(cwd);
      }
      const staged = invoke(cwd, req('receipt.stage', { manifest: files.join('\n') })).data;
      if (sample === 'diff.orderFile') {
        assert.deepEqual(sh(cwd, ['diff', '--cached', '--name-only']).trim().split('\n'), files);
      }
      const input = commitRequest(staged.tree);
      if (point) invoke(cwd, input, point, undefined, env);
      const result = invoke(cwd, input, '', undefined, env);
      const replay = invoke(cwd, input);
      assert.equal(replay.replayed, true);
      assert.deepEqual(replay.data, result.data);
      return result.data;
    }
    const normal = run('');
    assert.deepEqual(normal.changes, [...files].sort().map(path => ({ status: 'A', path })));
    for (const point of ['after-effect']) {
      assert.deepEqual(run(point), normal);
    }
  });
}

test('R017 M7 commit replay orders legacy done changes', t => {
  const cwd = fixture(t);
  const input = commitRequest(invoke(cwd, stage).data.tree);
  const expected = invoke(cwd, input).data;
  const file = requestFile(cwd, input);
  const { checksum, ...record } = JSON.parse(fs.readFileSync(file));
  record.response.changes.reverse();
  fs.writeFileSync(file, sealed(record));
  assert.deepEqual(invoke(cwd, input).data, expected);
});

for (const point of ['after-effect', 'after-prepare']) {
  test('R017 second M5 diff.orderFile ' + point, t => {
    const expected = invoke(fixture(t), stage).data;
    const cwd = fixture(t);
    invoke(cwd, stage, point);
    specsFirst(cwd);
    const recovered = invoke(cwd, stage);
    assert.deepEqual(recovered.data, expected);
    assert.deepEqual(sh(cwd, ['diff', '--cached', '--name-only']).trim().split('\n'), stage.params.manifest.split('\n'));
    sh(cwd, ['config', '--unset', 'diff.orderFile']);
    assert.deepEqual(invoke(cwd, stage), recovered);
  });
}

test('R017 second M5 normal stage and legacy done use stable path order', t => {
  const expected = invoke(fixture(t), stage).data;
  const cwd = fixture(t);
  specsFirst(cwd);
  assert.deepEqual(invoke(cwd, stage).data, expected);
  const file = requestFile(cwd, stage);
  const { checksum, ...record } = JSON.parse(fs.readFileSync(file));
  record.response.changes.reverse();
  fs.writeFileSync(file, sealed(record));
  assert.deepEqual(invoke(cwd, stage).data, expected);
  editIntent(cwd, stage, i => i.previewChanges.reverse());
  assert.deepEqual(invoke(cwd, stage).data, expected);
});

for (const [name, edit] of Object.entries({
  missing: i => i.previewChanges.pop(),
  duplicate: i => i.previewChanges.push(i.previewChanges[0]),
  extra: i => i.previewChanges.push({ path: 'unrelated.txt', status: 'A' }),
  status: i => { i.previewChanges[0].status = 'M'; },
  tree: i => { i.expectTree = '0'.repeat(i.expectTree.length); },
})) {
  test('R017 second M5 order change with corrupt ' + name, t => {
    const cwd = fixture(t);
    invoke(cwd, stage, 'after-effect');
    specsFirst(cwd);
    const tree = sh(cwd, ['write-tree']);
    editIntent(cwd, stage, edit);
    invoke(cwd, stage, '', name === 'tree' ? 'RECOVERY_CONFLICT' : 'STATE_CORRUPT');
    assert.equal(sh(cwd, ['write-tree']), tree);
  });
}

for (const mode of ['crash', 'rebase', 'retry', 'peer']) {
  test('R017 second S2 legacy archive ' + mode, t => {
    const cwd = archiveFixture(t);
    const input = exportReq(card, 'v0.12.0', 'legacy');
    const read = () => JSON.parse(fs.readFileSync(requestFile(cwd, input)));
    invoke(cwd, input, 'after-prepare');
    editIntent(cwd, input, i => delete i.owner);
    if (mode === 'peer') {
      invoke(cwd, { ...input, requestId: 'peer' });
      for (let n = 0; n < 2; n++) {
        invoke(cwd, input, '', 'RECOVERY_CONFLICT');
        assert.equal(read().state, 'prepared');
        assert.equal(read().intent.owner, undefined);
      }
    } else {
      if (mode === 'rebase') invoke(cwd, exportReq('R-013', 'v0.13.0', 'peer'));
      if (mode !== 'retry') invoke(cwd, input, 'after-effect');
      const prepared = read();
      assert.equal(prepared.state, 'prepared');
      const result = invoke(cwd, input);
      assert.equal(result.data.code, 'CREATED');
      assert.equal(result.data.docsCommit, sh(cwd, ['rev-parse', 'docs-archive']).trim());
      assert.deepEqual(invoke(cwd, input), result);
      const { state, intent } = read();
      assert.equal(state, 'done');
      if (mode === 'retry') {
        editIntent(cwd, input, i => delete i.owner);
        assert.deepEqual(invoke(cwd, input), result);
      } else {
        assert.equal(typeof intent.owner, 'string');
        assert.equal(intent.owner, prepared.intent.owner);
        assert.equal(sh(cwd, ['reflog', 'show', '-1', '--format=%gs', 'docs-archive']).trim(), 'roadbook-export ' + intent.owner);
      }
    }
    assert.equal(sh(cwd, ['rev-list', '--count', 'docs-archive']).trim(), mode === 'rebase' ? '2' : '1');
  });
}
