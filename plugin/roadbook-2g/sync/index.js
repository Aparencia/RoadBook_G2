/**
 * RoadBook 2G 同步 — Host 半。
 *
 * 面板只通过受信 RoadBook 工作树里的 `node tools/sync.mjs` 工作：
 * doctor / plan 只读；apply / rollback 必须由请求显式携带 confirm: true。
 * 路由不接受任意工具路径，也不直接读写 profile；所有事务、锁、备份、
 * 路径隔离与回滚都留在 Sync CLI 内完成。
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

export const name = 'roadbook-2g-sync'
export const SYNC_ROUTES = Object.freeze({
  doctor: '/roadbook-sync/doctor',
  plan: '/roadbook-sync/plan',
  apply: '/roadbook-sync/apply',
  rollback: '/roadbook-sync/rollback',
})

const TOOL_REL = 'tools/sync.mjs'
const RUN_TIMEOUT_MS = 180_000
const MAX_STDOUT_BYTES = 2 * 1024 * 1024
const MAX_STDERR_BYTES = 64 * 1024
const MAX_BODY_BYTES = 64 * 1024
const DIRECTIONS = new Set(['dsh-to-codex', 'codex-to-dsh'])
const UUID_RE = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/

const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value) =>
  typeof value === 'string' && value.trim() !== '' && value.length <= 4096 && !value.includes('\0')
const isAbsolutePath = (value) => isText(value) && path.isAbsolute(value)
const isOptionalAbsolutePath = (value) => value === undefined || value === null || value === '' || isAbsolutePath(value)
const isOptionalText = (value) => value === undefined || value === null || value === '' || (isText(value) && !value.trimStart().startsWith('-'))

function isRepoDir(dir) {
  try {
    if (!fs.statSync(path.join(dir, 'AGENTS.md')).isFile()) return false
    if (!fs.statSync(path.join(dir, 'STATE.md')).isFile()) return false
    return fs.statSync(path.join(dir, 'tools')).isDirectory()
  } catch {
    return false
  }
}

/** 只接受配置里的可信 RoadBook 绝对路径或本 bundle 所在 checkout。 */
export function locateRepo(config) {
  const root = config?.repoRoot ?? fileURLToPath(new URL('../../../', import.meta.url))
  return typeof root === 'string' && path.isAbsolute(root) && isRepoDir(root) ? root : null
}

function bad(code, message) {
  return { ok: false, code, message }
}

/**
 * 把页面输入转成受控的 Sync CLI 参数。失败返回 { ok:false, code, message }。
 * 不接受任意额外字段进入命令行；所有路径必须是绝对路径。
 */
export function buildArgs(action, input) {
  if (!['doctor', 'plan', 'apply', 'rollback'].includes(action)) return bad('BAD_ACTION', 'Unknown sync action.')
  if (action === 'doctor') return { ok: true, args: ['doctor', '--json'] }
  if (!isPlainObject(input)) return bad('BAD_REQUEST', 'The request body must be a JSON object.')

  if (action === 'rollback') {
    if (!isAbsolutePath(input.targetProfile)) return bad('BAD_REQUEST', 'targetProfile must be an absolute directory path.')
    if (typeof input.runId !== 'string' || !UUID_RE.test(input.runId)) {
      return bad('BAD_REQUEST', 'runId must be a lowercase UUID from an apply result.')
    }
    return {
      ok: true,
      args: ['rollback', '--run', input.runId, '--target-profile', input.targetProfile, '--json'],
    }
  }

  const { direction, sourceProfile, targetProfile, session, cwd, dsh, codex } = input
  if (!DIRECTIONS.has(direction)) return bad('BAD_REQUEST', 'direction must be dsh-to-codex or codex-to-dsh.')
  if (!isAbsolutePath(sourceProfile)) return bad('BAD_REQUEST', 'sourceProfile must be an absolute directory path.')
  if (!isAbsolutePath(targetProfile)) return bad('BAD_REQUEST', 'targetProfile must be an absolute directory path.')
  if (!isText(session) || session.trimStart().startsWith('-')) {
    return bad('BAD_REQUEST', 'session must be a non-empty session ID or path.')
  }
  if (!isOptionalAbsolutePath(cwd)) return bad('BAD_REQUEST', 'cwd must be an absolute directory path when given.')
  if (!isOptionalAbsolutePath(dsh)) return bad('BAD_REQUEST', 'dsh must be an absolute executable path when given.')
  if (!isOptionalAbsolutePath(codex)) return bad('BAD_REQUEST', 'codex must be an absolute executable path when given.')
  if (input.allowVersion !== undefined && typeof input.allowVersion !== 'boolean') {
    return bad('BAD_REQUEST', 'allowVersion must be a boolean when given.')
  }
  if (input.confirm !== undefined && typeof input.confirm !== 'boolean') {
    return bad('BAD_REQUEST', 'confirm must be a boolean when given.')
  }

  const args = [
    action,
    '--direction',
    direction,
    '--session',
    session,
    '--source-profile',
    sourceProfile,
    '--target-profile',
    targetProfile,
  ]
  if (isText(cwd)) args.push('--cwd', cwd)
  if (isText(dsh)) args.push('--dsh', dsh)
  if (isText(codex)) args.push('--codex', codex)
  if (input.allowVersion === true) args.push('--allow-version')
  args.push('--json')
  return { ok: true, args }
}

function runSync(root, args, timeoutMs, signal) {
  return new Promise((resolve) => {
    const startedAt = Date.now()
    let stdout = ''
    let stderr = ''
    let settled = false
    let child = null
    let timer = null

    const finish = (result) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve({ ...result, durationMs: Date.now() - startedAt })
    }

    timer = setTimeout(() => {
      try {
        child?.kill('SIGKILL')
      } catch {
        // Process may already be gone; the timeout result stands either way.
      }
      finish({ timedOut: true, exitCode: null, stdout, stderr })
    }, timeoutMs)

    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
    delete env.NODE_TEST_CONTEXT

    try {
      child = spawn(process.execPath, [TOOL_REL, ...args], {
        cwd: root,
        signal,
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      finish({ spawnError: String(error?.message ?? error), exitCode: null, stdout, stderr })
      return
    }

    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk) => {
      if (stdout.length + chunk.length > MAX_STDOUT_BYTES) {
        stdout += chunk.slice(0, Math.max(0, MAX_STDOUT_BYTES - stdout.length))
        try {
          child.kill('SIGKILL')
        } catch {
          // Limit reached; truncation is reported through the output shape.
        }
      } else {
        stdout += chunk
      }
    })
    child.stderr?.on('data', (chunk) => {
      if (stderr.length + chunk.length > MAX_STDERR_BYTES) {
        stderr += chunk.slice(0, Math.max(0, MAX_STDERR_BYTES - stderr.length))
      } else {
        stderr += chunk
      }
    })
    child.on('error', (error) => {
      finish({ spawnError: String(error?.message ?? error), exitCode: null, stdout, stderr })
    })
    child.on('close', (exitCode) => {
      finish({ exitCode, timedOut: false, stdout, stderr })
    })
  })
}

function parseJsonOutput(stdout) {
  const text = String(stdout ?? '').trim()
  if (!text) return { error: 'The sync command printed nothing.' }
  try {
    return { value: JSON.parse(text) }
  } catch {
    // Fall through to the last JSON line: a tool may log before its JSON line.
  }
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '')
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      return { value: JSON.parse(lines[index]) }
    } catch {
      // Keep walking backwards.
    }
  }
  return { error: 'The sync command printed no JSON object.' }
}

function stderrTail(stderr, lines = 6) {
  const text = String(stderr ?? '').trim()
  if (!text) return null
  return text.split(/\r?\n/).slice(-lines).join('\n')
}

function unavailable(action, code, message, extra = {}) {
  return {
    ok: false,
    available: false,
    action,
    code,
    message,
    command: null,
    repoRoot: null,
    exitCode: null,
    durationMs: null,
    timedOut: false,
    stderr: null,
    result: null,
    ...extra,
  }
}

async function execute(action, config, runArgs, timeoutMs, signal) {
  const root = locateRepo(config)
  if (!root) {
    return unavailable(
      action,
      'REPO_NOT_FOUND',
      'No RoadBook 2G checkout (AGENTS.md + STATE.md + tools/) was found for this workspace.',
    )
  }
  if (!fs.existsSync(path.join(root, TOOL_REL))) {
    return unavailable(action, 'TOOL_MISSING', `${TOOL_REL} is not in ${path.basename(root)} yet.`, { repoRoot: root })
  }

  const run = await runSync(root, runArgs, timeoutMs, signal)
  const command = `node ${TOOL_REL} ${runArgs.join(' ')}`
  const meta = {
    repoRoot: root,
    command,
    exitCode: run.exitCode,
    durationMs: run.durationMs,
    stderr: stderrTail(run.stderr),
  }
  if (run.spawnError) return unavailable(action, 'TOOL_FAILED', run.spawnError, meta)
  if (run.timedOut) {
    return unavailable(action, 'TOOL_TIMEOUT', `The sync command did not finish within ${timeoutMs} ms.`, meta)
  }
  const parsed = parseJsonOutput(run.stdout)
  if (parsed.error) return unavailable(action, 'TOOL_UNREADABLE', parsed.error, meta)
  const value = parsed.value
  const object = isPlainObject(value) ? value : {}
  const cliOk = run.exitCode === 0 && object.ok === true
  return {
    ok: cliOk,
    available: true,
    action,
    code: cliOk ? null : typeof object.code === 'string' ? object.code : 'TOOL_REPORTED_FAILURE',
    message:
      cliOk
        ? null
        : typeof object.message === 'string'
          ? object.message
          : run.exitCode === 0
            ? null
            : `sync exited ${run.exitCode}`,
    ...meta,
    timedOut: false,
    result: value,
  }
}

async function readBody(request) {
  let text = ''
  try {
    if (typeof request?.text === 'function') {
      const length = Number(request?.headers?.get?.('content-length'))
      if (Number.isFinite(length) && length > MAX_BODY_BYTES) return bad('BAD_REQUEST', 'The request body is too large.')
      text = await request.text()
    } else {
      return bad('BAD_REQUEST', 'The request body is not readable.')
    }
  } catch {
    return bad('BAD_REQUEST', 'The request body could not be read.')
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) return bad('BAD_REQUEST', 'The request body is too large.')
  if (!text.trim()) return bad('BAD_REQUEST', 'The request body must be a JSON object.')
  try {
    const value = JSON.parse(text)
    return isPlainObject(value) ? { ok: true, value } : bad('BAD_REQUEST', 'The request body must be a JSON object.')
  } catch {
    return bad('BAD_REQUEST', 'The request body must be valid JSON.')
  }
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

export function apply(ctx, config) {
  ctx.inject(['webServer'], (scoped) => {
    scoped.effect(() => {
      const controller = new AbortController()
      const unregisters = []

      const makeHandler = (action) => async (request) => {
        if (action === 'doctor') {
          if (request?.method && request.method !== 'GET' && request.method !== 'HEAD') {
            return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } })
          }
          if (controller.signal.aborted) return new Response(null, { status: 503 })
          try {
            return jsonResponse(await execute(action, config, ['doctor', '--json'], RUN_TIMEOUT_MS, controller.signal))
          } catch (error) {
            return jsonResponse(unavailable(action, 'INTERNAL', String(error?.message ?? error)))
          }
        }

        if (request?.method !== 'POST') {
          return new Response(null, { status: 405, headers: { allow: 'POST' } })
        }
        if (controller.signal.aborted) return new Response(null, { status: 503 })

        const parsed = await readBody(request)
        if (!parsed.ok) return jsonResponse({ ...parsed, available: false, action }, 400)
        const input = parsed.value

        if ((action === 'apply' || action === 'rollback') && input.confirm !== true) {
          return jsonResponse(
            {
              ...unavailable(action, 'CONFIRM_REQUIRED', 'Explicit confirm: true is required for this action.'),
              available: false,
            },
            400,
          )
        }
        const checked = buildArgs(action, input)
        if (!checked.ok) return jsonResponse({ ...checked, available: false, action }, 400)

        try {
          return jsonResponse(await execute(action, config, checked.args, RUN_TIMEOUT_MS, controller.signal))
        } catch (error) {
          return jsonResponse(unavailable(action, 'INTERNAL', String(error?.message ?? error)))
        }
      }

      for (const [action, routePath] of Object.entries(SYNC_ROUTES)) {
        unregisters.push(
          scoped.webServer.register({
            kind: 'exact',
            path: routePath,
            resource: makeHandler(action),
          }),
        )
      }

      return () => {
        controller.abort()
        for (const unregister of unregisters.splice(0).reverse()) {
          try {
            unregister()
          } catch {
            // The route may already be gone during teardown.
          }
        }
      }
    }, 'roadbook sync: CLI bridge routes')
  })
}

export const SYNC_COMMAND = `node ${TOOL_REL}`
