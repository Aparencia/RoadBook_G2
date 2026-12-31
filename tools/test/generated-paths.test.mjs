import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalPaths } from '../lib/receipts.mjs';

// 预期按 UTF-8 字节序手工列出，不从待测函数计算。最后两项能区分 UTF-16 默认排序。
const expected = ['a.txt', 'dir/b.txt', '文档/空 格', '\uE000', '😀'];

function combinations() {
  let cases = [{}];
  for (const key of ['reverse', 'prefix', 'windows', 'duplicate']) {
    cases = cases.flatMap(row => [false, true].map(flag => ({ ...row, [key]: flag })));
  }
  return cases;
}

test('生成路径组合：顺序、前缀、分隔符、重复项', () => {
  let count = 0;
  for (const { reverse, prefix, windows, duplicate } of combinations()) {
    const input = expected.map(file => {
      const name = (prefix ? './' : '') + file;
      return windows ? name.replaceAll('/', '\\') : name;
    });
    if (reverse) input.reverse();
    if (duplicate) input.push('dir/b.txt');
    const id = `reverse=${reverse} prefix=${prefix} windows=${windows} duplicate=${duplicate}`;
    assert.deepEqual(canonicalPaths(input), expected, id);
    count++;
  }
  assert.equal(count, 16);
});
