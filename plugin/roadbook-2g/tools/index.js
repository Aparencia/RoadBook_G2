// Local desktop bundle. Only the configured installation supplies executable code.
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify, isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';

export const name = 'roadbook-2g-tools';
export const inject = ['tools', 'workingDirectory'];
const exec = promisify(execFile);
const contractPath = 'tools/contracts/roadbook.v1.json';
const readContract = dir => JSON.parse(fs.readFileSync(path.join(dir, contractPath), 'utf8'));

function failure(code, message) {
  return Object.assign(new Error(code + ': ' + message), { code });
}

async function project(ctx, execution, contract) {
  if (execution?.host) throw failure('NOT_ROADBOOK_REPO', 'Local desktop sessions only');
  const session = execution?.agent?.session;
  let root;
  try {
    if (!session || ctx.workingDirectory.host?.(session)) throw Error();
    const cwd = await ctx.workingDirectory.get(session);
    if (!cwd || !path.isAbsolute(cwd)) throw Error();
    const r = await exec('git', ['rev-parse', '--show-toplevel'], { cwd, windowsHide: true, signal: execution.signal });
    root = r.stdout.trim();
    for (const file of ['AGENTS.md', 'STATE.md', 'tools/roadbook.mjs', contractPath]) {
      if (!fs.statSync(path.join(root, file)).isFile()) throw Error();
    }
  } catch {
    execution?.signal?.throwIfAborted();
    throw failure('NOT_ROADBOOK_REPO', 'Current session needs a RoadBook worktree');
  }
  let actual;
  try { actual = readContract(root); } catch { /* fail closed */ }
  if (!isDeepStrictEqual(actual, contract)) throw failure('UNSUPPORTED_CONTRACT_VERSION', 'Project contract differs from the installed v1 contract');
  return root;
}

// Keep synchronous Git work and crash recovery outside the desktop process.
function invoke(home, cwd, request, write, signal) {
  return new Promise((resolve, reject) => {
    const args = [path.join(home, 'tools/roadbook.mjs'), 'call', '--input', '-'];
    if (write) args.push('--enable-writes');
    const child = spawn(process.execPath, args, {
      cwd, windowsHide: true, signal,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    });
    let out = '', diagnostic = '', cause;
    child.on('error', err => { cause = err; });
    child.stdin.on('error', err => { cause = err; });
    child.stdout.setEncoding('utf8').on('data', part => { out += part; });
    child.stderr.setEncoding('utf8').on('data', part => { diagnostic = (diagnostic + part).slice(-500); });
    child.on('close', code => {
      if (cause) return reject(cause);
      let value;
      try { value = JSON.parse(out); } catch { return reject(failure('TOOL_FAILED', diagnostic || 'No JSON from RoadBook')); }
      if (value?.ok !== true || code !== 0) return reject(failure(value?.error?.code ?? 'TOOL_FAILED', value?.error?.message ?? 'CLI failed'));
      if (value.contractVersion !== 1 || value.action !== request.action) return reject(failure('RESULT_INVALID', 'Unexpected CLI envelope'));
      resolve(value);
    });
    child.stdin.end(JSON.stringify(request));
  });
}

function definition(ctx, home, contract, kind) {
  const write = kind === 'write';
  const actions = contract.actions.filter(action => action.kind === kind);
  const names = actions.map(a => a.name);
  // DSH supports a strict JSON Schema subset. CLI enforces action-specific
  // constraints such as patterns and lengths, including nested fields.
  const properties = {};
  for (const a of actions) {
    for (const [key, value] of Object.entries(a.paramsSchema.properties)) {
      properties[key] = { type: value.type };
      if (value.items) properties[key].items = { type: value.items.type };
    }
  }
  const fields = {};
  for (const { resultSchema } of actions) {
    for (const [key, field] of Object.entries(resultSchema.properties)) {
      const types = fields[key] ??= new Set();
      for (const type of [field.type].flat()) types.add(type);
    }
  }
  const outputFields = Object.fromEntries(Object.entries(fields).map(([key, types]) => {
    const variants = Array.from(types, type => ({ type }));
    return [key, variants.length === 1 ? variants[0] : { oneOf: variants }];
  }));
  const action = { type: 'string', enum: names };
  return {
    name: write ? 'roadbook_write' : 'roadbook_query',
    host: 'bound',
    description: actions.map(a => a.name + '(' + Object.keys(a.paramsSchema.properties)
      .map(key => key + (a.paramsSchema.required?.includes(key) ? '' : '?')).join(', ') + ') ' + a.description).join('\n'),
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        contractVersion: { type: 'integer', const: contract.contractVersion },
        action, params: { type: 'object', additionalProperties: false, properties },
        requestId: { type: 'string', description: contract.requestIdPattern },
      },
      required: write ? ['contractVersion', 'action', 'params', 'requestId'] : ['contractVersion', 'action', 'params'],
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        required: ['contractVersion', 'ok', 'action', 'requestId', 'replayed', 'data'],
        properties: {
          contractVersion: { type: 'integer', const: contract.contractVersion }, ok: { type: 'boolean', const: true },
          action, requestId: { oneOf: [{ type: 'string' }, { type: 'null' }] },
          replayed: { type: 'boolean' }, data: { type: 'object', properties: outputFields },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(request, execution) {
      if (!names.includes(request?.action)) throw failure('UNKNOWN_ACTION', 'Action not exposed on this tool');
      const cwd = await project(ctx, execution, contract);
      if (!isDeepStrictEqual(readContract(home), contract)) throw failure('UNSUPPORTED_CONTRACT_VERSION', 'Reload RoadBook tools');
      if (request.action === 'gate.check' && request.params?.testDir !== undefined) {
        const testDir = request.params.testDir;
        if (typeof testDir !== 'string' || path.resolve(cwd, testDir) !== path.resolve(home, 'tools/test')) {
          throw failure('INVALID_REQUEST', 'PTC gate tests must use the configured RoadBook test suite');
        }
      }
      return invoke(home, cwd, request, write, execution.signal);
    },
  };
}

export function apply(ctx, config = {}) {
  const home = config.roadbookRoot ?? fileURLToPath(new URL('../../../', import.meta.url));
  if (!path.isAbsolute(home)) throw failure('NOT_ROADBOOK_REPO', 'Set an absolute roadbookRoot');
  const contract = readContract(home);
  if (contract.contractVersion !== 1) throw failure('UNSUPPORTED_CONTRACT_VERSION', 'RoadBook v1 required');
  for (const kind of config.allowWrites === true ? ['read', 'write'] : ['read']) {
    ctx.effect(() => ctx.tools.register(definition(ctx, home, contract, kind)));
  }
}
