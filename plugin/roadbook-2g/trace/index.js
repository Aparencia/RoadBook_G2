/**
 * RoadBook 2G 圈迹 — Host half.
 *
 * The panel is read-only: this half runs `node tools/trace.mjs --json` inside the
 * RoadBook 2G checkout and serves whatever that command prints as JSON on
 * `GET /roadbook-trace/trace`. It never writes to the repository, and it never
 * re-derives git state itself: when the command cannot answer, the payload says
 * so and the panel shows its empty state.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

export const name = 'roadbook-2g-trace'
const ROUTE_PATH = '/roadbook-trace/trace'
const TOOL_REL = 'tools/trace.mjs'
const COMMAND = `node ${TOOL_REL} --json`
const RUN_TIMEOUT_MS = 180_000
const MAX_STDOUT_BYTES = 2 * 1024 * 1024
const MAX_STDERR_BYTES = 64 * 1024
const MAX_HISTORY = 50


/** The seven stages of one round, in PROCESS.md order. */
export const SEGMENT_KEYS = Object.freeze([
  'idea',
  'requirement',
  'build',
  'review',
  'release',
  'version',
  'next',
])

const SEGMENT_ALIASES = {
  idea: ['idea', 'ideas', 'thought', '想法', '1'],
  requirement: ['requirement', 'requirements', 'spec', 'specs', '需求', '2'],
  build: ['build', 'building', 'construction', '建设', '3'],
  review: ['review', 'reviews', '审查', '4'],
  release: ['release', 'deploy', 'deployment', 'go-live', '上线', '5'],
  version: ['version', 'tag', '版本', '6'],
  next: ['next', 'next-round', 'nextround', '下一圈', '7'],
}

const STATE_ALIASES = new Map([
  ['artifact', 'artifact'],
  ['artefact', 'artifact'],
  ['product', 'artifact'],
  ['produced', 'artifact'],
  ['present', 'artifact'],
  ['done', 'artifact'],
  ['complete', 'artifact'],
  ['has-artifact', 'artifact'],
  ['ok', 'artifact'],
  ['产物', 'artifact'],
  ['有产物', 'artifact'],
  ['declared', 'declared'],
  ['declared-only', 'declared'],
  ['only-declared', 'declared'],
  ['declaration', 'declared'],
  ['claimed', 'declared'],
  ['planned', 'declared'],
  ['仅声明', 'declared'],
  ['missing', 'missing'],
  ['absent', 'missing'],
  ['none', 'missing'],
  ['empty', 'missing'],
  ['todo', 'missing'],
  ['not-started', 'missing'],
  ['缺失', 'missing'],
])

const SEGMENT_STATE_FIELDS = ['state', 'status', 'presence', 'artifactState', 'route']
const SEGMENT_ARTIFACT_FIELDS = ['artifact', 'artefact', 'path', 'product', 'produce', '产物']
const SEGMENT_KEY_FIELDS = ['key', 'id', 'segment', 'slot', 'stage', 'name', 'step']
const ROUND_ID_FIELDS = ['id', 'round', 'card', 'circle', 'name', '编号']
const ROUND_TITLE_FIELDS = ['title', 'summary', 'label', 'name', 'theme', '需求']
const ROUND_STATUS_FIELDS = ['status', 'state', 'stage', '阶段']
const ROUND_VERSION_FIELDS = ['version', 'tag', 'release']
const HISTORY_DATE_FIELDS = ['date', 'releasedAt', 'released', 'at', 'closedAt', 'time']

const HEX = '0123456789abcdef'

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== ''

function pick(source, fields) {
  if (!isObject(source)) return undefined
  for (const field of fields) {
    const value = source[field]
    if (value !== undefined && value !== null && value !== '') return value
  }
  return undefined
}

function asNumber(value) {
  if (isNumber(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value)
  return null
}

function asText(value) {
  if (typeof value === 'string') return value.trim() === '' ? null : value.trim()
  if (isNumber(value)) return String(value)
  return null
}

/** Normalize one reported stage state onto `artifact` | `declared` | `missing`. */
export function normalizeState(value) {
  if (typeof value === 'boolean') return value ? 'artifact' : 'missing'
  if (!isNonEmptyString(value)) return 'unknown'
  const key = value.trim().toLowerCase()
  return STATE_ALIASES.get(key) ?? 'unknown'
}

/** Map a reported stage name onto one of the seven PROCESS.md keys. */
export function normalizeSegmentKey(value, index) {
  if (isNumber(value)) return SEGMENT_KEYS[value - 1] ?? null
  if (isNonEmptyString(value)) {
    const key = value.trim().toLowerCase()
    for (const [segment, aliases] of Object.entries(SEGMENT_ALIASES)) {
      if (aliases.includes(key)) return segment
    }
    return null
  }
  return SEGMENT_KEYS[index] ?? null
}

function readSegmentItem(item, index) {
  if (typeof item === 'string') {
    // A bare string is either a state ("missing") or a stage name ("idea").
    const state = normalizeState(item)
    if (state !== 'unknown') return { key: SEGMENT_KEYS[index] ?? null, state, artifact: null }
    return { key: normalizeSegmentKey(item, index), state: 'unknown', artifact: null }
  }
  if (!isObject(item)) return null
  const key = normalizeSegmentKey(pick(item, SEGMENT_KEY_FIELDS), index)
  const reported = pick(item, SEGMENT_STATE_FIELDS)
  const artifact = asText(pick(item, SEGMENT_ARTIFACT_FIELDS))
  let state = normalizeState(reported)
  if (state === 'unknown' && artifact !== null) state = 'artifact'
  return { key, state, artifact }
}

/** Build the fixed seven-stage route, filling unreported stages with `unknown`. */
export function normalizeSegments(reported) {
  const byKey = new Map()
  if (Array.isArray(reported)) {
    reported.forEach((item, index) => {
      const normalized = readSegmentItem(item, index)
      if (!normalized || !normalized.key || byKey.has(normalized.key)) return
      byKey.set(normalized.key, normalized)
    })
  }
  return SEGMENT_KEYS.map((key) => {
    const item = byKey.get(key)
    return { key, state: item?.state ?? 'unknown', artifact: item?.artifact ?? null }
  })
}

function readTests(raw) {
  const source = pick(raw, ['tests', 'test', 'testRun'])
  if (!isObject(source)) return null
  const passed = asNumber(pick(source, ['passed', 'pass', 'ok']))
  const failed = asNumber(pick(source, ['failed', 'fail']))
  const total = asNumber(pick(source, ['total', 'tests', 'count']))
  if (passed === null && failed === null && total === null) return null
  return { passed, failed, total }
}

function readReceipts(raw) {
  const source = pick(raw, ['receipts', 'receipt', 'receiptRun', 'history'])
  if (!isObject(source)) return null
  const ok = asNumber(pick(source, ['ok', 'okCount', 'clean']))
  const warn = asNumber(pick(source, ['warn', 'warnings', 'yellow']))
  const red = asNumber(pick(source, ['red', 'errors', 'failing']))
  const total = asNumber(pick(source, ['total', 'count']))
  if (ok === null && warn === null && red === null && total === null) return null
  return { ok, warn, red, total }
}

/** Read the gate readings the trace reported; `null` when it reported none. */
export function normalizeGate(source) {
  if (!isObject(source)) return null
  const raw = pick(source, ['gate', 'gateway', 'gateReading'])
  if (isNumber(raw)) return { exitCode: raw, ok: raw === 0, tests: null, receipts: null }
  const base = isObject(raw) ? raw : isObject(source.tests) || isObject(source.receipts) ? source : null
  if (!base) return null
  const exitCode = asNumber(pick(base, ['exitCode', 'exit', 'code']))
  const reportedOk = pick(base, ['ok', 'green', 'passed'])
  const ok =
    typeof reportedOk === 'boolean'
      ? reportedOk
      : exitCode === null
        ? null
        : exitCode === 0
  return { exitCode, ok, tests: readTests(base), receipts: readReceipts(base) }
}

function readRound(source) {
  const raw = pick(source, ['round', 'currentRound', 'circle', 'current'])
  if (isNonEmptyString(raw)) return { id: raw.trim(), title: null, status: null, version: null }
  if (!isObject(raw)) {
    const fallbackId = asText(pick(source, ['roundId', 'currentRoundId', 'card']))
    return fallbackId ? { id: fallbackId, title: null, status: null, version: null } : null
  }
  const id = asText(pick(raw, ROUND_ID_FIELDS))
  const title = asText(pick(raw, ROUND_TITLE_FIELDS))
  const status = asText(pick(raw, ROUND_STATUS_FIELDS))
  const version = asText(pick(raw, ROUND_VERSION_FIELDS))
  if (!id && !title) return null
  return { id, title, status, version }
}

function readHistory(source) {
  const raw = pick(source, ['history', 'rounds', 'circles', 'previousRounds', 'previous'])
  if (!Array.isArray(raw)) return []
  const rows = []
  for (const item of raw) {
    if (rows.length >= MAX_HISTORY) break
    if (isNonEmptyString(item)) {
      rows.push({ id: item.trim(), title: null, status: null, version: null, date: null })
      continue
    }
    if (!isObject(item)) continue
    const id = asText(pick(item, ROUND_ID_FIELDS))
    const title = asText(pick(item, ROUND_TITLE_FIELDS))
    if (!id && !title) continue
    rows.push({
      id,
      title,
      status: asText(pick(item, ROUND_STATUS_FIELDS)),
      version: asText(pick(item, ROUND_VERSION_FIELDS)),
      date: asText(pick(item, HISTORY_DATE_FIELDS)),
    })
  }
  return rows
}

function unavailable(code, message, extra = {}) {
  return {
    ok: false,
    available: false,
    code,
    message,
    capturedAt: new Date().toISOString(),
    command: COMMAND,
    repoRoot: null,
    exitCode: null,
    durationMs: null,
    stderr: null,
    round: null,
    segments: [],
    gate: null,
    history: [],
    ...extra,
  }
}

/**
 * Turn the trace command's JSON into the panel's payload.
 * A payload without a round, stages or history is reported as unsupported
 * instead of being guessed at.
 */
export function normalizeTracePayload(raw, meta = {}) {
  if (!isObject(raw)) {
    return unavailable('TOOL_UNSUPPORTED', 'The trace output was not a JSON object.', meta)
  }
  if (raw.ok === false) {
    return unavailable(
      asText(pick(raw, ['code'])) ?? 'TOOL_REPORTED_FAILURE',
      asText(pick(raw, ['message'])) ?? 'The trace command reported a failure.',
      meta,
    )
  }

  const round = readRound(raw)
  const segments = normalizeSegments(pick(raw, ['segments', 'stages', 'route', 'seven', 'phases']))
  const gate = normalizeGate(raw)
  const history = readHistory(raw)
  const reportedSegments = segments.some((segment) => segment.state !== 'unknown')

  if (!round && !reportedSegments && history.length === 0) {
    return unavailable(
      'TOOL_UNSUPPORTED',
      'The trace output has no round, stage state or history this panel can show.',
      meta,
    )
  }

  return {
    ok: true,
    available: true,
    code: null,
    message: null,
    capturedAt: new Date().toISOString(),
    command: COMMAND,
    repoRoot: null,
    exitCode: null,
    durationMs: null,
    stderr: null,
    round,
    segments,
    gate,
    history,
    ...meta,
  }
}

function isRepoDir(dir) {
  try {
    if (!fs.statSync(dir).isDirectory()) return false
  } catch {
    return false
  }
  if (!fs.existsSync(path.join(dir, 'AGENTS.md')) || !fs.existsSync(path.join(dir, 'STATE.md'))) {
    return false
  }
  try {
    return fs.statSync(path.join(dir, 'tools')).isDirectory()
  } catch {
    return false
  }
}

// Never execute a tool selected by an arbitrary workspace or the browser.
export function locateRepo(config) {
  const root = config?.repoRoot ?? fileURLToPath(new URL('../../../', import.meta.url))
  return typeof root === 'string' && path.isAbsolute(root) && isRepoDir(root) ? root : null
}

function runTool(root, timeoutMs, signal) {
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
        // The process may already be gone; the timeout result stands either way.
      }
      finish({ timedOut: true, exitCode: null, stdout, stderr })
    }, timeoutMs)

    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
    delete env.NODE_TEST_CONTEXT

    try {
      child = spawn(process.execPath, [TOOL_REL, '--json'], {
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
      if (stdout.length < MAX_STDOUT_BYTES) stdout += chunk
    })
    child.stderr?.on('data', (chunk) => {
      if (stderr.length < MAX_STDERR_BYTES) stderr += chunk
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
  if (!text) return { error: 'The trace command printed nothing.' }
  try {
    return { value: JSON.parse(text) }
  } catch {
    // Fall through to a last-line read: a tool may log before its JSON line.
  }
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '')
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      return { value: JSON.parse(lines[index]) }
    } catch {
      // Keep walking backwards.
    }
  }
  return { error: 'The trace command printed no JSON object.' }
}

function stderrTail(stderr, lines = 6) {
  const text = String(stderr ?? '').trim()
  if (!text) return null
  return text.split(/\r?\n/).slice(-lines).join('\n')
}

function shortPath(root) {
  return path.basename(root) || root
}

async function readReading(config, signal) {
  const root = locateRepo(config)
  if (!root) {
    return unavailable(
      'REPO_NOT_FOUND',
      'No RoadBook 2G checkout (AGENTS.md + STATE.md + tools/) was found for this workspace.',
    )
  }

  const toolPath = path.join(root, TOOL_REL)
  if (!fs.existsSync(toolPath)) {
    return unavailable(
      'TOOL_MISSING',
      `${TOOL_REL} is not in ${shortPath(root)} yet, so there is no trace to read.`,
      { repoRoot: root },
    )
  }

  const run = await runTool(root, RUN_TIMEOUT_MS, signal)
  const meta = {
    repoRoot: root,
    exitCode: run.exitCode,
    durationMs: run.durationMs,
    stderr: stderrTail(run.stderr),
  }

  if (run.spawnError) {
    return unavailable('TOOL_FAILED', run.spawnError, meta)
  }
  if (run.timedOut) {
    return unavailable('TOOL_TIMEOUT', `The trace command did not finish within ${RUN_TIMEOUT_MS} ms.`, meta)
  }

  const parsed = parseJsonOutput(run.stdout)
  if (parsed.error) {
    return unavailable('TOOL_UNREADABLE', parsed.error, meta)
  }
  return normalizeTracePayload(parsed.value, meta)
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
      // A reload must not reuse a previous scope's process or request.
      const controller = new AbortController()
      let inflight
      const unregister = scoped.webServer.register({
        kind: 'exact',
        path: ROUTE_PATH,
        resource: async (request) => {
          if (request?.method && request.method !== 'GET' && request.method !== 'HEAD') {
            return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } })
          }
          if (controller.signal.aborted) return new Response(null, { status: 503 })
          try {
            inflight ??= readReading(config, controller.signal).finally(() => { inflight = null })
            return jsonResponse(await inflight)
          } catch (error) {
            return jsonResponse(unavailable('INTERNAL', String(error?.message ?? error)))
          }
        },
      })
      return () => {
        controller.abort()
        unregister()
      }
    }, 'roadbook trace: read-only route')
  })
}

export const TRACE_COMMAND = COMMAND
export const TRACE_ROUTE = ROUTE_PATH
