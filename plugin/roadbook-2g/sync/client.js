window.__ModuleLoader__.load({
  id: 'roadbook-2g-sync',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'roadbook-sync'
    const PANEL_ID = 'view-fd73c2d8-roadbook-sync'
    const ENDPOINTS = {
      doctor: '/roadbook-sync/doctor',
      plan: '/roadbook-sync/plan',
      apply: '/roadbook-sync/apply',
      rollback: '/roadbook-sync/rollback',
    }

    const en = {
      sidebarLabel: 'Sync',
      appTitle: 'RoadBook Sync',
      appSubtitle:
        'Experimental local session migration between DSH v4 and Codex rollouts. Diagnose first, preview with plan, then explicitly confirm apply or rollback. All writes stay inside tools/sync.mjs.',
      refresh: 'Run doctor again',
      refreshing: 'Running…',
      back: 'Back to conversation',
      loading: 'Running…',
      doctorTitle: 'Doctor',
      doctorHint:
        'Read-only: runs node tools/sync.mjs doctor --json in the trusted RoadBook checkout and shows its JSON result.',
      runDoctor: 'Run doctor',
      notRun: 'Not run yet.',
      formTitle: 'Migrate a plain-text session',
      formHint:
        'Every path is explicit. The source and target profiles must be existing, separate directories. preview (plan) never writes; apply requires the confirmation below.',
      direction: 'Direction',
      dirDshToCodex: 'DSH → Codex',
      dirCodexToDsh: 'Codex → DSH',
      sourceProfile: 'Source profile',
      targetProfile: 'Target profile',
      session: 'Session ID or path',
      cwd: 'Working directory (optional)',
      dshExe: 'DSH executable (optional)',
      codexExe: 'Codex executable (optional)',
      advanced: 'Executable overrides',
      allowVersion: 'Allow experimental versions (--allow-version)',
      allowVersionHint: 'Only the Sync CLI isolation check may permit this; keep it to disposable temp profiles.',
      planBtn: 'Preview plan',
      planning: 'Planning…',
      applyBtn: 'Apply migration',
      applying: 'Applying…',
      chooseFile: 'Choose…',
      applyConfirm: 'I checked the plan result and the target profile, and confirm writing the target session.',
      planTitle: 'Plan result',
      applyTitle: 'Apply result',
      rollbackTitle: 'Rollback a run',
      rollbackHint:
        'Rollback only removes a session created by this tool. It refuses if the target changed after apply. The same explicit confirmation rule applies.',
      runId: 'Run ID',
      rollbackBtn: 'Rollback run',
      rollingBack: 'Rolling back…',
      rollbackConfirm: 'I confirm rolling back this run in the target profile.',
      resultOk: 'ok',
      resultFailed: 'failed',
      resultCode: 'Code',
      resultExit: 'Exit',
      resultDuration: 'Took',
      resultAction: 'Action',
      resultCommand: 'Command',
      resultOutput: 'Raw JSON result',
      resultStderr: 'stderr',
      resultMessage: 'Message',
      noResult: 'No result yet.',
      errorTitle: 'Request failed',
      emptyValue: '—',
      repoMissing: 'No RoadBook 2G checkout was found for this plugin.',
      wait: 'Please wait…',
    }

    const zh = {
      sidebarLabel: '同步',
      appTitle: 'RoadBook Sync',
      appSubtitle:
        '本机实验性会话迁移：在 DSH v4 与 Codex rollout 之间显式迁移纯文本会话。先诊断，再预演 plan，最后显式确认 apply 或 rollback。所有写入都留给 tools/sync.mjs。',
      refresh: '重新诊断',
      refreshing: '运行中…',
      back: '返回对话',
      loading: '运行中…',
      doctorTitle: 'Doctor 诊断',
      doctorHint: '只读：在受信 RoadBook 工作树执行 node tools/sync.mjs doctor --json，并展示它的 JSON 结果。',
      runDoctor: '运行诊断',
      notRun: '尚未运行。',
      formTitle: '迁移纯文本会话',
      formHint:
        '所有路径都要显式填写，源与目标 profile 必须是已存在且互不嵌套的目录。预演 plan 不写盘；apply 必须勾选下方确认。',
      direction: '方向',
      dirDshToCodex: 'DSH → Codex',
      dirCodexToDsh: 'Codex → DSH',
      sourceProfile: '源 profile',
      targetProfile: '目标 profile',
      session: '会话 ID 或路径',
      cwd: '工作目录（可选）',
      dshExe: 'DSH 可执行文件（可选）',
      codexExe: 'Codex 可执行文件（可选）',
      advanced: '可执行文件覆盖',
      allowVersion: '允许实验性版本（--allow-version）',
      allowVersionHint: '只应由 Sync CLI 的隔离校验放行，并仅用于一次性临时 profile。',
      planBtn: '预演 plan',
      planning: '预演中…',
      applyBtn: '执行迁移 apply',
      applying: '执行中…',
      chooseFile: '选择…',
      applyConfirm: '我已核对预演结果与目标 profile，确认写入目标会话。',
      planTitle: 'Plan 结果',
      applyTitle: 'Apply 结果',
      rollbackTitle: '回滚一次运行',
      rollbackHint: 'rollback 只清理本工具创建且应用后未被改动的会话；目标变化会拒绝。同样需要显式确认。',
      runId: '运行号（runId）',
      rollbackBtn: '执行回滚 rollback',
      rollingBack: '回滚中…',
      rollbackConfirm: '我确认在目标 profile 中回滚这次运行。',
      resultOk: '成功',
      resultFailed: '失败',
      resultCode: '错误码',
      resultExit: '退出码',
      resultDuration: '耗时',
      resultAction: '动作',
      resultCommand: '命令',
      resultOutput: '原始 JSON 结果',
      resultStderr: 'stderr',
      resultMessage: '消息',
      noResult: '尚无结果。',
      errorTitle: '请求失败',
      emptyValue: '—',
      repoMissing: '没有找到 RoadBook 2G 工作树。',
      wait: '请稍候…',
    }

    const CSS = `
.rbs-host { height: 100%; overflow: auto; }
.rbs-page { box-sizing: border-box; max-width: 980px; margin: 0 auto; padding: 28px 28px 56px; color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 1.5; }
.rbs-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.rbs-head-text { min-width: 0; }
.rbs-title { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: 0; }
.rbs-sub { margin: 6px 0 0; max-width: 70ch; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.rbs-actions { display: flex; align-items: center; gap: 8px; }
.rbs-btn { box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; cursor: pointer; }
.rbs-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l2); }
.rbs-btn:disabled { opacity: .55; cursor: default; }
.rbs-btn:focus-visible, .rbs-input:focus-visible, .rbs-select:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.rbs-card { margin-top: 20px; padding: 16px 18px 18px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.rbs-card-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.rbs-h2 { margin: 0; font-size: 14px; font-weight: 600; }
.rbs-hint { margin: 8px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.rbs-muted { margin: 12px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.rbs-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; margin-top: 14px; }
.rbs-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.rbs-field-wide { grid-column: 1 / -1; }
.rbs-label { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.rbs-input, .rbs-select { box-sizing: border-box; width: 100%; height: 32px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; }
.rbs-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
.rbs-check { display: flex; align-items: flex-start; gap: 8px; margin-top: 12px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.rbs-check input { margin-top: 2px; }
.rbs-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.rbs-chip { display: inline-flex; align-items: center; gap: 5px; padding: 1px 8px; border: 1px solid currentColor; border-radius: 999px; font-size: 11px; font-weight: 500; white-space: nowrap; }
.rbs-chip-ok { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent); }
.rbs-chip-fail { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); }
.rbs-chip-idle { color: var(--dsw-alias-state-idle-primary); }
.rbs-code { margin: 12px 0 0; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
.rbs-error { margin: 10px 0 0; font-size: 12px; color: var(--dsw-alias-state-error-primary); overflow-wrap: anywhere; }
.rbs-meta { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 10px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.rbs-meta code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.rbs-result { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1); }
.rbs-result-title { margin: 0; font-size: 13px; font-weight: 600; }
.rbs-advanced { margin-top: 12px; }
.rbs-advanced summary { cursor: pointer; font-size: 12px; color: var(--dsw-alias-label-secondary); }
@media (max-width: 720px) {
  .rbs-page { padding: 20px 16px 48px; }
  .rbs-grid { grid-template-columns: 1fr; }
}
`

    function failure(code, detail) {
      const error = new Error(detail || code)
      error.code = code
      return error
    }

    async function requestJson(action, payload) {
      const endpoint = ENDPOINTS[action]
      if (!endpoint) throw failure('UNEXPECTED', 'Unknown sync action.')
      let response
      try {
        if (payload === undefined) {
          response = await fetch(endpoint + '?ts=' + Date.now().toString(36), {
            headers: { accept: 'application/json' },
            cache: 'no-store',
            credentials: 'same-origin',
          })
        } else {
          response = await fetch(endpoint, {
            method: 'POST',
            headers: { accept: 'application/json', 'content-type': 'application/json' },
            cache: 'no-store',
            credentials: 'same-origin',
            body: JSON.stringify(payload),
          })
        }
      } catch (error) {
        throw failure('NETWORK', String((error && error.message) || error))
      }
      if (!response.ok) {
        const text = await response.text().catch(() => '')
        let code = 'HTTP'
        let detail = 'HTTP ' + response.status + (text ? ': ' + text.slice(0, 300) : '')
        try {
          const parsed = JSON.parse(text)
          if (parsed && typeof parsed.code === 'string') code = parsed.code
          if (parsed && typeof parsed.message === 'string') detail = parsed.message
        } catch {
          // Keep the raw HTTP detail.
        }
        throw failure(code, detail)
      }
      let data
      try {
        data = await response.json()
      } catch {
        throw failure('UNEXPECTED', 'The response was not JSON.')
      }
      if (!data || typeof data !== 'object' || typeof data.available !== 'boolean' || typeof data.ok !== 'boolean') {
        throw failure('UNEXPECTED', 'The response did not carry a sync payload.')
      }
      return data
    }

    function pretty(value) {
      let text
      try {
        text = JSON.stringify(value, null, 2)
      } catch {
        text = String(value)
      }
      if (typeof text !== 'string') text = String(text)
      return text.length > 60000 ? text.slice(0, 60000) + '\n…' : text
    }

    function formatTime(value, localeId) {
      if (!value) return ''
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return ''
      try {
        return date.toLocaleString(localeId || undefined)
      } catch {
        return date.toLocaleString()
      }
    }

    function tile(t, label, value, tone) {
      const text = value === null || value === undefined || value === '' ? t('emptyValue') : String(value)
      return h('span', { className: 'rbs-chip ' + (tone || 'rbs-chip-idle'), key: label }, label + ' ' + text)
    }

    function statusChip(text, tone) {
      return h('span', { className: 'rbs-chip ' + tone }, text)
    }

    function renderResult(t, title, state) {
      if (!state) return null
      if (state.busy) return h('section', { className: 'rbs-result' }, [
        h('h3', { className: 'rbs-result-title', key: 'title' }, title),
        h('p', { className: 'rbs-muted', key: 'msg' }, t('loading')),
      ])
      if (state.error) {
        return h('section', { className: 'rbs-result' }, [
          h('h3', { className: 'rbs-result-title', key: 'title' }, title),
          h('p', { className: 'rbs-error', key: 'code' }, (state.error.code || 'ERROR') + ': ' + (state.error.detail || '')),
        ])
      }
      if (!state.data) {
        return h('section', { className: 'rbs-result' }, [
          h('h3', { className: 'rbs-result-title', key: 'title' }, title),
          h('p', { className: 'rbs-muted', key: 'msg' }, t('noResult')),
        ])
      }
      const data = state.data
      const chips = [
        statusChip(data.ok ? t('resultOk') : t('resultFailed'), data.ok ? 'rbs-chip-ok' : 'rbs-chip-fail'),
      ]
      if (data.action) chips.push(tile(t, t('resultAction'), data.action, 'rbs-chip-idle'))
      if (typeof data.exitCode === 'number') {
        chips.push(tile(t, t('resultExit'), data.exitCode, data.exitCode === 0 ? 'rbs-chip-ok' : 'rbs-chip-fail'))
      }
      if (typeof data.durationMs === 'number') chips.push(tile(t, t('resultDuration'), data.durationMs + ' ms', 'rbs-chip-idle'))
      if (data.code) chips.push(tile(t, t('resultCode'), data.code, 'rbs-chip-fail'))
      const meta = []
      if (data.message) meta.push(h('p', { className: 'rbs-error', key: 'message' }, t('resultMessage') + ': ' + data.message))
      if (data.command) meta.push(h('div', { className: 'rbs-meta', key: 'command' }, [
        h('span', { key: 'label' }, t('resultCommand')),
        h('code', { key: 'value' }, data.command),
      ]))
      if (data.stderr) meta.push(h('pre', { className: 'rbs-code', key: 'stderr' }, t('resultStderr') + '\n' + data.stderr))
      const output = pretty(data.result !== null && data.result !== undefined ? data.result : data)
      return h('section', { className: 'rbs-result' }, [
        h('h3', { className: 'rbs-result-title', key: 'title' }, title),
        h('div', { className: 'rbs-chips', key: 'chips' }, chips),
        ...meta,
        h('details', { className: 'rbs-result', key: 'details', open: true }, [
          h('summary', { className: 'rbs-label', key: 'summary' }, t('resultOutput')),
          h('pre', { className: 'rbs-code', key: 'json' }, output),
        ]),
      ])
    }

    function field(t, key, label, value, onChange, placeholder, wide) {
      return h('label', { className: 'rbs-field' + (wide ? ' rbs-field-wide' : ''), key }, [
        h('span', { className: 'rbs-label', key: 'label' }, label),
        h('input', {
          key: 'input',
          className: 'rbs-input',
          type: 'text',
          value: value || '',
          placeholder: placeholder || '',
          spellCheck: false,
          autoComplete: 'off',
          onChange: (event) => onChange(event && event.target ? event.target.value : ''),
        }),
      ])
    }

    function checkRow(t, key, label, checked, onChange) {
      return h('label', { className: 'rbs-check', key }, [
        h('input', {
          key: 'input',
          type: 'checkbox',
          checked: checked === true,
          onChange: (event) => onChange(Boolean(event && event.target && event.target.checked)),
        }),
        h('span', { key: 'text' }, label),
      ])
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const locale = ctx.locale
        const t = locale.bind(NS)
        let lastDoctor = null

        ctx.effect(() => {
          const disposers = [
            locale.register(NS, 'en', en),
            locale.register(NS, 'zh', zh),
            locale.register(NS, 'zh-CN', zh),
          ]
          return () => {
            for (const dispose of disposers.reverse()) {
              try {
                dispose()
              } catch {
                // Already gone during teardown.
              }
            }
          }
        }, 'roadbook sync: dictionaries')

        const activeLocale = () => {
          try {
            return locale.getSnapshot().active
          } catch {
            return null
          }
        }

        const leavePanel = (onlyIfMine) => {
          let layout = null
          try {
            layout = ctx.get('layout')
          } catch {
            return
          }
          if (!layout) return
          try {
            if (onlyIfMine) {
              const snapshot =
                layout.panelInfo && layout.panelInfo.getSnapshot
                  ? layout.panelInfo.getSnapshot()
                  : null
              if (!snapshot || snapshot.activePanelId !== PANEL_ID) return
            }
            layout.selectPanel(null)
          } catch {
            // Navigation is best effort during teardown.
          }
        }

        function useLocaleRevision() {
          const [, bump] = React.useState(0)
          React.useEffect(() => {
            if (typeof locale.subscribe !== 'function') return undefined
            return locale.subscribe(() => bump((count) => count + 1))
          }, [])
        }

        function Page() {
          useLocaleRevision()
          const mounted = React.useRef(true)
          const [doctor, setDoctor] = React.useState(() =>
            lastDoctor
              ? { busy: true, data: lastDoctor, error: null }
              : { busy: true, data: null, error: null },
          )
          const [form, setForm] = React.useState({
            direction: 'dsh-to-codex',
            sourceProfile: '',
            targetProfile: '',
            session: '',
            cwd: '',
            dsh: '',
            codex: '',
            allowVersion: false,
          })
          const [planState, setPlanState] = React.useState({ busy: false, data: null, error: null })
          const [applyState, setApplyState] = React.useState({ busy: false, data: null, error: null })
          const [confirmApply, setConfirmApply] = React.useState(false)
          const [rollbackForm, setRollbackForm] = React.useState({ targetProfile: '', runId: '' })
          const [rollbackState, setRollbackState] = React.useState({ busy: false, data: null, error: null })
          const [confirmRollback, setConfirmRollback] = React.useState(false)

          const loadDoctor = () => {
            setDoctor((previous) => ({ ...previous, busy: true, error: null }))
            requestJson('doctor')
              .then((data) => {
                if (!mounted.current) return
                if (data.available === true) lastDoctor = data
                setDoctor({ busy: false, data, error: null })
              })
              .catch((error) => {
                if (!mounted.current) return
                setDoctor((previous) => ({
                  busy: false,
                  data: previous.data,
                  error: {
                    code: (error && error.code) || 'UNEXPECTED',
                    detail: String((error && error.message) || error),
                  },
                }))
              })
          }

          const runAction = (action, payload, setter) => {
            setter({ busy: true, data: null, error: null })
            requestJson(action, payload)
              .then((data) => {
                if (!mounted.current) return
                setter({ busy: false, data, error: null })
              })
              .catch((error) => {
                if (!mounted.current) return
                setter({
                  busy: false,
                  data: null,
                  error: {
                    code: (error && error.code) || 'UNEXPECTED',
                    detail: String((error && error.message) || error),
                  },
                })
              })
          }

          React.useEffect(() => {
            mounted.current = true
            loadDoctor()
            return () => {
              mounted.current = false
            }
          }, [])

          const setField = (key, value) => setForm((previous) => ({ ...previous, [key]: value }))
          const localeId = activeLocale()

          const doctorBody =
            doctor.busy && !doctor.data
              ? h('p', { className: 'rbs-muted' }, t('loading'))
              : doctor.error
                ? h('p', { className: 'rbs-error' }, (doctor.error.code || 'ERROR') + ': ' + (doctor.error.detail || ''))
                : doctor.data
                  ? renderResult(t, t('doctorTitle'), { busy: false, data: doctor.data, error: null })
                  : h('p', { className: 'rbs-muted' }, t('notRun'))

          const formCard = h('section', { className: 'rbs-card', key: 'form' }, [
            h('div', { className: 'rbs-card-head', key: 'head' }, [
              h('h2', { className: 'rbs-h2', key: 'title' }, t('formTitle')),
            ]),
            h('p', { className: 'rbs-hint', key: 'hint' }, t('formHint')),
            h('div', { className: 'rbs-grid', key: 'grid' }, [
              h('label', { className: 'rbs-field', key: 'direction' }, [
                h('span', { className: 'rbs-label', key: 'label' }, t('direction')),
                h(
                  'select',
                  {
                    key: 'select',
                    className: 'rbs-select',
                    value: form.direction,
                    onChange: (event) => setField('direction', event && event.target ? event.target.value : 'dsh-to-codex'),
                  },
                  [
                    h('option', { key: 'dsh-to-codex', value: 'dsh-to-codex' }, t('dirDshToCodex')),
                    h('option', { key: 'codex-to-dsh', value: 'codex-to-dsh' }, t('dirCodexToDsh')),
                  ],
                ),
              ]),
              field(t, 'session', t('session'), form.session, (value) => setField('session', value), 'sessions/… or UUID'),
              field(t, 'sourceProfile', t('sourceProfile'), form.sourceProfile, (value) => setField('sourceProfile', value), 'D:\\profiles\\source', true),
              field(t, 'targetProfile', t('targetProfile'), form.targetProfile, (value) => setField('targetProfile', value), 'D:\\profiles\\target', true),
              field(t, 'cwd', t('cwd'), form.cwd, (value) => setField('cwd', value), 'D:\\work', true),
            ]),
            h('details', { className: 'rbs-advanced', key: 'advanced' }, [
              h('summary', { key: 'summary' }, t('advanced')),
              h('div', { className: 'rbs-grid', key: 'grid' }, [
                field(t, 'dsh', t('dshExe'), form.dsh, (value) => setField('dsh', value), 'C:\\…\\DeepSeek Harness.exe', true),
                field(t, 'codex', t('codexExe'), form.codex, (value) => setField('codex', value), 'C:\\…\\codex.exe', true),
              ]),
            ]),
            checkRow(t, 'allow-version', t('allowVersion') + ' — ' + t('allowVersionHint'), form.allowVersion, (value) => setField('allowVersion', value)),
            h('div', { className: 'rbs-row', key: 'plan-row' }, [
              h(
                'button',
                {
                  key: 'plan',
                  type: 'button',
                  className: 'rbs-btn',
                  disabled: planState.busy || applyState.busy,
                  onClick: () => runAction('plan', form, setPlanState),
                },
                planState.busy ? t('planning') : t('planBtn'),
              ),
            ]),
            renderResult(t, t('planTitle'), planState),
            checkRow(t, 'confirm-apply', t('applyConfirm'), confirmApply, (value) => setConfirmApply(value)),
            h('div', { className: 'rbs-row', key: 'apply-row' }, [
              h(
                'button',
                {
                  key: 'apply',
                  type: 'button',
                  className: 'rbs-btn',
                  disabled: !confirmApply || applyState.busy || planState.busy,
                  onClick: () => runAction('apply', { ...form, confirm: true }, setApplyState),
                },
                applyState.busy ? t('applying') : t('applyBtn'),
              ),
            ]),
            renderResult(t, t('applyTitle'), applyState),
          ])

          const rollbackCard = h('section', { className: 'rbs-card', key: 'rollback' }, [
            h('div', { className: 'rbs-card-head', key: 'head' }, [
              h('h2', { className: 'rbs-h2', key: 'title' }, t('rollbackTitle')),
            ]),
            h('p', { className: 'rbs-hint', key: 'hint' }, t('rollbackHint')),
            h('div', { className: 'rbs-grid', key: 'grid' }, [
              field(t, 'rollback-target', t('targetProfile'), rollbackForm.targetProfile, (value) => setRollbackForm((previous) => ({ ...previous, targetProfile: value })), 'D:\\profiles\\target', true),
              field(t, 'rollback-run', t('runId'), rollbackForm.runId, (value) => setRollbackForm((previous) => ({ ...previous, runId: value })), '00000000-0000-0000-0000-000000000000', true),
            ]),
            checkRow(t, 'confirm-rollback', t('rollbackConfirm'), confirmRollback, (value) => setConfirmRollback(value)),
            h('div', { className: 'rbs-row', key: 'rollback-row' }, [
              h(
                'button',
                {
                  key: 'rollback-btn',
                  type: 'button',
                  className: 'rbs-btn',
                  disabled: !confirmRollback || rollbackState.busy || !rollbackForm.targetProfile || !rollbackForm.runId,
                  onClick: () => runAction('rollback', { ...rollbackForm, confirm: true }, setRollbackState),
                },
                rollbackState.busy ? t('rollingBack') : t('rollbackBtn'),
              ),
            ]),
            renderResult(t, t('rollbackTitle'), rollbackState),
          ])

          return h('div', { className: 'rbs-host' }, [
            h('style', { key: 'style' }, CSS),
            h('div', { className: 'rbs-page', key: 'page' }, [
              h('header', { className: 'rbs-head', key: 'head' }, [
                h('div', { className: 'rbs-head-text', key: 'text' }, [
                  h('h1', { className: 'rbs-title', key: 'title' }, t('appTitle')),
                  h('p', { className: 'rbs-sub', key: 'sub' }, t('appSubtitle')),
                ]),
                h('div', { className: 'rbs-actions', key: 'actions' }, [
                  h(
                    'button',
                    {
                      key: 'doctor',
                      type: 'button',
                      className: 'rbs-btn',
                      onClick: loadDoctor,
                      disabled: doctor.busy,
                    },
                    doctor.busy ? t('refreshing') : t('refresh'),
                  ),
                  h(
                    'button',
                    {
                      key: 'back',
                      type: 'button',
                      className: 'rbs-btn',
                      onClick: () => leavePanel(false),
                    },
                    t('back'),
                  ),
                ]),
              ]),
              h('section', { className: 'rbs-card', key: 'doctor' }, [
                h('div', { className: 'rbs-card-head', key: 'head' }, [
                  h('h2', { className: 'rbs-h2', key: 'title' }, t('doctorTitle')),
                ]),
                h('p', { className: 'rbs-hint', key: 'hint' }, t('doctorHint')),
                doctorBody,
              ]),
              formCard,
              rollbackCard,
            ]),
          ])
        }

        function SidebarIcon(owner) {
          const size = (owner && owner.size) || 16
          return h(
            'svg',
            {
              width: size,
              height: size,
              viewBox: '0 0 24 24',
              fill: 'none',
              'aria-hidden': true,
              focusable: false,
              style: { display: 'block' },
            },
            [
              h('path', {
                key: 'left',
                d: 'M4 9h12l-3-3M4 9l3 3',
                stroke: 'currentColor',
                strokeWidth: 1.6,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
              }),
              h('path', {
                key: 'right',
                d: 'M20 15H8l3 3M20 15l-3-3',
                stroke: 'currentColor',
                strokeWidth: 1.6,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
              }),
            ],
          )
        }

        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: PANEL_ID }, Page),
        )

        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 31,
              label: () => t('sidebarLabel'),
            },
            SidebarIcon,
          ),
        )

        ctx.effect(() => () => leavePanel(true), 'roadbook sync: leave the panel on unload')
      },
    }
  },
})
