#!/usr/bin/env node
// tools/roadbook.mjs · R-012 稳定可复用工具层 v1 程序入口：describe / call
import fs from 'node:fs';
import path from 'node:path';
import { describeToolLayer, invokeRoadbook } from './lib/tool-layer.mjs';

const USAGE = `用法：
  node tools/roadbook.mjs describe
  node tools/roadbook.mjs call --input <request.json|-> [--cwd <dir>] [--enable-writes]

describe 输出 v1 机器契约；call 从文件或 stdin 读一个 JSON 请求并在 stdout 输出一行 JSON 信封。
默认只读；写动作必须同时给 --enable-writes 与请求内 requestId。`;

function emit(result) {
  process.stdout.write(`${JSON.stringify(result.envelope)}\n`);
  process.exitCode = result.exitCode;
}

function usageError(message) {
  return {
    envelope: { contractVersion: 1, ok: false, error: { code: 'INVALID_REQUEST', message } },
    exitCode: 2,
  };
}

function main(argv) {
  const [command, ...rest] = argv;
  if (command === '--help' || command === '-h') {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  if (command === 'describe') {
    if (rest.length > 0) {
      emit(usageError(`describe 不接受参数：${rest.join(' ')}`));
      return;
    }
    process.stdout.write(`${JSON.stringify(describeToolLayer())}\n`);
    return;
  }
  if (command !== 'call') {
    emit(usageError(command ? `未知命令：${command}` : '缺子命令；可用 describe 或 call'));
    return;
  }
  let input = null;
  let cwdFlag = null;
  let allowWrites = false;
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--enable-writes') allowWrites = true;
    else if (arg === '--input' || arg === '--cwd') {
      const value = rest[++i];
      if (value === undefined || value === '' || value.startsWith('--')) {
        emit(usageError(`${arg} 缺值`));
        return;
      }
      if (arg === '--input') input = value;
      else cwdFlag = value;
    } else {
      emit(usageError(`未知参数：${arg}`));
      return;
    }
  }
  if (input === null) {
    emit(usageError('call 缺 --input <request.json|->'));
    return;
  }
  let text;
  try {
    text = input === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(path.resolve(input), 'utf8');
  } catch (err) {
    emit(usageError(`读不到请求输入 ${input}：${err.message}`));
    return;
  }
  let request;
  try {
    request = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (err) {
    emit(usageError(`请求不是合法 JSON：${err.message}`));
    return;
  }
  const cwd = cwdFlag ? path.resolve(cwdFlag) : process.cwd();
  emit(invokeRoadbook(request, { cwd, allowWrites, callerCwd: process.cwd() }));
}

main(process.argv.slice(2));
