#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { git, gitZ, repoRoot, resolveCommit } from './lib/git.mjs';

const usage = 'node tools/deletions.mjs [check] [--from <rev>] [--to <rev>] [--cwd <dir>] [--json]';
const allowedPath = /^docs\/(?:(?:specs|handoffs)\/R-\d{3}|reviews\/R-\d{3}(?:-[A-Za-z0-9._-]+)?)\.md$/;
const ledger = 'docs/registry/deletions.jsonl';

function fail(code, message, exit = 2) {
  throw Object.assign(new Error(message), { code, exit });
}

export function parseLedger(text) {
  const paths = new Set();
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const where = ledger + ':' + (i + 1);
    let row;
    try { row = JSON.parse(line); } catch { fail('BAD_JSON', where, 1); }
    if (typeof row?.reason !== 'string' || !row.reason.trim() || typeof row.card !== 'string' ||
        !/^R-\d{3}$/.test(row.card) || typeof row.path !== 'string') fail('BAD_FIELDS', where, 1);
    const p = row.path;
    if (!p.trim() || /^[A-Za-z]:|[\\\0]/.test(p) ||
        p.split('/').some(part => !part || part === '.' || part === '..')) fail('BAD_PATH', where, 1);
    if (paths.has(p)) fail('DUPLICATE_PATH', where, 1);
    paths.add(p);
  }
  return paths;
}

function latest(root, target) {
  const tags = git(['tag', '--merged', target, '--sort=-version:refname'], { cwd: root });
  if (tags.code) fail('TAG_ERROR', tags.err);
  const tag = tags.out.split(/\r?\n/).find(name => /^v\d+\.\d+\.\d+$/.test(name));
  if (!tag) fail('NO_VERSION_TAG', '目标没有可达的 vX.Y.Z 标签，请指定 --from');
  return tag;
}

function check({ cwd = process.cwd(), from, to = 'HEAD' }) {
  const root = repoRoot(cwd);
  if (!root) fail('NOT_A_REPO', cwd);
  const resolve = rev => {
    const sha = rev && !rev.startsWith('-') && resolveCommit(root, rev);
    if (!sha) fail('REV_MISSING', rev);
    return sha;
  };
  const target = resolve(to);
  const base = from === undefined ? latest(root, target) : from;
  const source = resolve(from === undefined ? 'refs/tags/' + base : base);
  const diff = gitZ(['diff', '--name-status', '-z', '--no-renames', '--ignore-submodules=none', source + '..' + target, '--'], { cwd: root });
  if (diff.code) fail('DIFF_ERROR', diff.err);
  let text = '';
  try { text = fs.readFileSync(path.join(root, ledger), 'utf8'); }
  catch (err) { if (err.code !== 'ENOENT') throw err; }
  const paths = parseLedger(text);
  const all = [];
  for (let i = 0; i < diff.parts.length; i += 2) {
    if (diff.parts[i] === 'D') all.push(diff.parts[i + 1]);
  }
  const allowed = all.filter(p => allowedPath.test(p));
  const registered = all.filter(p => paths.has(p));
  const unregistered = all.filter(p => !allowedPath.test(p) && !paths.has(p));
  return { ok: !unregistered.length, from: base, to, all, allowed, registered, unregistered };
}

if (import.meta.main) {
  try {
    const string = { type: 'string' };
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
      from: string, to: string, cwd: string, json: { type: 'boolean' }, help: { type: 'boolean' },
    } });
    if (positionals.length > 1 || (positionals.length && positionals[0] !== 'check')) fail('USAGE', usage);
    if (values.help) console.log(usage);
    else {
      const report = check(values);
      if (values.json) console.log(JSON.stringify(report));
      else {
        console.log(report.from + '..' + report.to);
        for (const key of ['all', 'allowed', 'registered', 'unregistered']) {
          console.log(key + ': ' + JSON.stringify(report[key]));
        }
      }
      process.exitCode = report.ok ? 0 : 1;
    }
  } catch (error) {
    const code = error.code ?? 'ERROR';
    if (process.argv.includes('--json')) console.log(JSON.stringify({ ok: false, code, message: error.message }));
    else console.error(code + ': ' + error.message);
    process.exitCode = error.exit ?? 2;
  }
}
