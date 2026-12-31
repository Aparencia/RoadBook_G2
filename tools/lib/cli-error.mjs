// 仅供使用 { ok: false, code, message } 的 CLI 入口。退出码由调用方决定。
export function fail(code, message, exit, json) {
  if (json) process.stdout.write(JSON.stringify({ ok: false, code, message }) + '\n');
  else process.stderr.write(`[红] ${code}：${message}\n`);
  process.exitCode = exit;
}
