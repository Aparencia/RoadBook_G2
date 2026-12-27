#!/usr/bin/env node
// 核对给定原文与回执是否一致，不追认原文来源，不以今天的读数代替旧数据。
import fs from 'node:fs';
import { git, messageOf, parentsOf, parseTrailers, repoRoot, resolveCommit } from './lib/git.mjs';

function check(root, rev, evidence) {
  const head = resolveCommit(root, rev);
  if (!head) throw Error('无此提交');
  const parents = parentsOf(root, head);
  const tree = git(['rev-parse', head + '^{tree}'], { cwd: root });
  const gates = parseTrailers(root, messageOf(root, head)).filter(t => t.key === 'Roadbook-Gate');
  const unknown = { state: 'unknown', head };
  if (parents?.length !== 1 || tree.code || gates.length !== 1 || !evidence?.parent ||
      !evidence.tree || typeof evidence.output !== 'string' || !Number.isInteger(evidence.exit)) return unknown;
  const output = /^gate · .+ @ ([a-f0-9]{7,40})\r?\n\[绿\] tests (\d+\/\d+)\r?\n\[绿\] receipts (\d+\/\d+)\r?\ngate = 0\r?\n?$/.exec(evidence.output);
  if (!output || !/^gate=0;tests=\d+\/\d+;receipts=\d+\/\d+$/.test(gates[0].value)) return unknown;
  const expected = 'gate=0;tests=' + output[2] + ';receipts=' + output[3];
  const differences = [];
  if (evidence.parent !== parents[0] || !parents[0].startsWith(output[1])) differences.push('parent');
  if (evidence.tree !== tree.out.trim()) differences.push('tree');
  if (evidence.exit !== 0 || expected !== gates[0].value) differences.push('gate');
  return { state: differences.length ? 'mismatch' : 'match', head, differences };
}

try {
  if (process.argv.length !== 4 || process.argv[2] !== 'check' || process.argv[3].startsWith('-')) {
    throw Error('用法：node tools/audit.mjs check <rev>，标准输入是一份提交前 JSON 记录');
  }
  const input = fs.readFileSync(0, 'utf8').trim();
  const result = check(repoRoot(process.cwd()), process.argv[3], input ? JSON.parse(input) : null);
  console.log(JSON.stringify(result));
  process.exitCode = result.state === 'match' ? 0 : result.state === 'mismatch' ? 1 : 2;
} catch (err) {
  console.log(JSON.stringify({ state: 'unknown', error: err.message }));
  process.exitCode = 2;
}
