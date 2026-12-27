window.__ModuleLoader__.load({
  id: 'roadbook-2g-trace',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'roadbook-trace'
    const PANEL_ID = 'view-fd73c2d8-roadbook-trace'
    const ENDPOINT = '/roadbook-trace/trace'
    const SEGMENTS = ['idea', 'requirement', 'build', 'review', 'release', 'version', 'next']

    const cap = (value) => value.charAt(0).toUpperCase() + value.slice(1)

    const en = {
      sidebarLabel: 'RoadBook trace',
      appTitle: 'RoadBook trace',
      appSubtitle:
        'Read-only: the seven stages of the current round, the gate readings it carries, and the rounds before it.',
      refresh: 'Refresh',
      refreshing: 'Reading…',
      back: 'Back to conversation',
      loading: 'Reading the trace…',
      updatedLabel: 'Updated',
      tookLabel: 'Took',
      repoLabel: 'Repository',
      commandLabel: 'Command',
      currentRound: 'Current round',
      noRound: 'No current round was reported.',
      segmentRoute: 'Seven-stage route',
      segmentHint:
        'Artifact: the stage produced its artifact. Declared only: the stage is claimed without its artifact. Missing: nothing was produced.',
      stateArtifact: 'Artifact',
      stateDeclared: 'Declared only',
      stateMissing: 'Missing',
      stateUnknown: 'Not reported',
      gate: 'Gate',
      gateExit: 'Exit',
      gateTests: 'Tests',
      gateReceipts: 'Receipts',
      gateFailed: 'Failed',
      gateWarn: 'Warnings',
      gateRed: 'Red',
      notReported: 'Not reported',
      history: 'Earlier rounds',
      noHistory: 'No earlier round was reported.',
      emptyTitle: 'No trace data yet',
      emptyHint:
        'This panel shows only what `node tools/trace.mjs --json` reports. It does not read git itself, so nothing is filled in while that command cannot answer.',
      retry: 'Try again',
      errorTitle: 'The trace request failed',
      errorNetwork: 'The panel could not reach the Host.',
      errorHttp: 'The Host answered with an error.',
      errorUnexpected: 'The Host returned an unexpected response.',
      codeRepoNotFound: 'No RoadBook 2G checkout was found for this workspace.',
      codeToolMissing: '`tools/trace.mjs` is not in this checkout yet, so there is no trace to show.',
      codeToolFailed: '`tools/trace.mjs` failed to run.',
      codeToolTimeout: '`tools/trace.mjs` did not finish in time.',
      codeToolUnreadable: '`tools/trace.mjs` printed no JSON object.',
      codeToolUnsupported: 'The trace output has no round, stage state or history this panel can show.',
      codeToolReportedFailure: '`tools/trace.mjs` reported a failure.',
      codeInternal: 'The Host failed while reading the trace.',
      segIdeaLabel: 'Idea',
      segIdeaArtifact: 'IDEAS.md',
      segRequirementLabel: 'Requirement',
      segRequirementArtifact: 'docs/specs/R-xxx.md',
      segBuildLabel: 'Build',
      segBuildArtifact: 'code + tests + receipt',
      segReviewLabel: 'Review',
      segReviewArtifact: 'docs/reviews/R-xxx.md',
      segReleaseLabel: 'Release',
      segReleaseArtifact: 'worktree output',
      segVersionLabel: 'Version',
      segVersionArtifact: 'CHANGELOG.md + tag',
      segNextLabel: 'Next round',
      segNextArtifact: 'STATE.md',
    }

    const zh = {
      sidebarLabel: '圈迹',
      appTitle: '圈迹',
      appSubtitle: '只读：当前圈七段路线、随圈上报的门禁读数，以及历史圈列表。',
      refresh: '刷新',
      refreshing: '读取中…',
      back: '返回对话',
      loading: '正在读取圈迹…',
      updatedLabel: '读取于',
      tookLabel: '耗时',
      repoLabel: '仓库',
      commandLabel: '命令',
      currentRound: '当前圈',
      noRound: '未报告当前圈。',
      segmentRoute: '七段路线',
      segmentHint: '产物：该段已在盘上产出。仅声明：只有声明、没有产物。缺失：未产出。',
      stateArtifact: '产物',
      stateDeclared: '仅声明',
      stateMissing: '缺失',
      stateUnknown: '未报告',
      gate: '门禁',
      gateExit: '退出码',
      gateTests: '测试',
      gateReceipts: '回执',
      gateFailed: '失败',
      gateWarn: '黄',
      gateRed: '红',
      notReported: '未报告',
      history: '历史圈',
      noHistory: '未报告历史圈。',
      emptyTitle: '暂无圈迹数据',
      emptyHint:
        '这个面板只展示 `node tools/trace.mjs --json` 报出的内容，不在前端重写 git 解析；工具答不上来时就保持空状态。',
      retry: '重试',
      errorTitle: '圈迹请求失败',
      errorNetwork: '面板没能连上 Host。',
      errorHttp: 'Host 返回了错误。',
      errorUnexpected: 'Host 返回了预期之外的响应。',
      codeRepoNotFound: '没有在这个工作区找到 RoadBook 2G 仓库。',
      codeToolMissing: '`tools/trace.mjs` 尚未落地，所以还没有圈迹可读。',
      codeToolFailed: '`tools/trace.mjs` 运行失败。',
      codeToolTimeout: '`tools/trace.mjs` 超时未返回。',
      codeToolUnreadable: '`tools/trace.mjs` 没有打印 JSON。',
      codeToolUnsupported: '圈迹输出里没有本面板能展示的圈号、七段状态或历史圈。',
      codeToolReportedFailure: '`tools/trace.mjs` 报告了失败。',
      codeInternal: 'Host 读取圈迹时出错。',
      segIdeaLabel: '想法',
      segIdeaArtifact: 'IDEAS.md',
      segRequirementLabel: '需求',
      segRequirementArtifact: 'docs/specs/R-xxx.md',
      segBuildLabel: '建设',
      segBuildArtifact: '代码 + 测试 + 回执',
      segReviewLabel: '审查',
      segReviewArtifact: 'docs/reviews/R-xxx.md',
      segReleaseLabel: '上线',
      segReleaseArtifact: 'worktree 输出',
      segVersionLabel: '版本',
      segVersionArtifact: 'CHANGELOG.md + tag',
      segNextLabel: '下一圈',
      segNextArtifact: 'STATE.md',
    }

    const CSS = `
.rbt-host { height: 100%; overflow: auto; }
.rbt-page { box-sizing: border-box; max-width: 960px; margin: 0 auto; padding: 28px 28px 56px; color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 1.5; }
.rbt-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.rbt-head-text { min-width: 0; }
.rbt-title { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: 0; }
.rbt-sub { margin: 6px 0 0; max-width: 62ch; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.rbt-actions { display: flex; align-items: center; gap: 8px; }
.rbt-btn { box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; cursor: pointer; }
.rbt-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l2); }
.rbt-btn:disabled { opacity: .55; cursor: default; }
.rbt-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.rbt-meta { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 16px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.rbt-meta-item { display: inline-flex; align-items: baseline; gap: 6px; min-width: 0; }
.rbt-meta-item > span { white-space: nowrap; }
.rbt-meta code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.rbt-card { margin-top: 20px; padding: 16px 18px 18px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.rbt-card-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.rbt-h2 { margin: 0; font-size: 14px; font-weight: 600; }
.rbt-round { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.rbt-round-title { margin: 8px 0 0; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.rbt-list { list-style: none; margin: 14px 0 0; padding: 0; }
.rbt-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 9px 2px; }
.rbt-row + .rbt-row { border-top: 1px solid var(--dsw-alias-border-l1); }
.rbt-index { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 20px; height: 20px; border-radius: 50%; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 600; }
.rbt-label { flex: 0 0 auto; min-width: 4.5em; font-size: 13px; font-weight: 500; }
.rbt-artifact { flex: 1 1 160px; min-width: 0; font-size: 12px; color: var(--dsw-alias-label-secondary); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rbt-chip { display: inline-flex; align-items: center; gap: 5px; flex: 0 0 auto; padding: 1px 8px; border: 1px solid currentColor; border-radius: 999px; font-size: 11px; font-weight: 500; white-space: nowrap; }
.rbt-chip::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.rbt-chip-artifact { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent); }
.rbt-chip-declared { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent); }
.rbt-chip-missing { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); }
.rbt-chip-unknown { color: var(--dsw-alias-state-idle-primary); }
.rbt-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.rbt-muted { margin: 12px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.rbt-hint { margin: 12px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.rbt-empty { margin-top: 20px; padding: 22px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.rbt-empty-title { margin: 0; font-size: 15px; font-weight: 600; }
.rbt-empty-text { margin: 8px 0 0; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.rbt-code { margin: 12px 0 0; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
.rbt-error { margin: 10px 0 0; font-size: 12px; color: var(--dsw-alias-state-error-primary); overflow-wrap: anywhere; }
.rbt-history { list-style: none; margin: 14px 0 0; padding: 0; }
.rbt-history-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 8px 2px; }
.rbt-history-row + .rbt-history-row { border-top: 1px solid var(--dsw-alias-border-l1); }
.rbt-history-id { flex: 0 0 auto; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.rbt-history-title { flex: 1 1 160px; min-width: 0; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rbt-history-note { flex: 0 0 auto; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.rbt-retry { margin-top: 14px; }
@media (max-width: 720px) {
  .rbt-page { padding: 20px 16px 48px; }
  .rbt-artifact, .rbt-history-title { flex-basis: 100%; white-space: normal; }
}
`

    const CODE_MESSAGE = {
      REPO_NOT_FOUND: 'codeRepoNotFound',
      TOOL_MISSING: 'codeToolMissing',
      TOOL_FAILED: 'codeToolFailed',
      TOOL_TIMEOUT: 'codeToolTimeout',
      TOOL_UNREADABLE: 'codeToolUnreadable',
      TOOL_UNSUPPORTED: 'codeToolUnsupported',
      TOOL_REPORTED_FAILURE: 'codeToolReportedFailure',
      INTERNAL: 'codeInternal',
      NETWORK: 'errorNetwork',
    }

    const ERROR_MESSAGE = {
      NETWORK: 'errorNetwork',
      HTTP: 'errorHttp',
      UNEXPECTED: 'errorUnexpected',
      INTERNAL: 'errorHttp',
    }

    function chip(text, tone) {
      return h('span', { className: 'rbt-chip rbt-chip-' + tone }, text)
    }

    function segmentLabel(t, key) {
      return t('seg' + cap(key) + 'Label')
    }

    function segmentArtifact(t, key) {
      return t('seg' + cap(key) + 'Artifact')
    }

    function stateLabel(t, state) {
      return t('state' + cap(state))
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

    function metaRow(entries) {
      const items = entries
        .filter((entry) => entry && entry.value !== null && entry.value !== undefined && entry.value !== '')
        .map((entry) =>
          h('span', { className: 'rbt-meta-item', key: entry.key }, [
            h('span', { key: 'label' }, entry.label),
            entry.code
              ? h('code', { key: 'value' }, entry.value)
              : h('span', { key: 'value' }, entry.value),
          ]),
        )
      if (items.length === 0) return null
      return h('div', { className: 'rbt-meta' }, items)
    }

    function segmentRow(t, segment, index) {
      const artifact = segment.artifact || segmentArtifact(t, segment.key)
      return h('li', { className: 'rbt-row', key: segment.key }, [
        h('span', { className: 'rbt-index', key: 'index' }, String(index + 1)),
        h('span', { className: 'rbt-label', key: 'label' }, segmentLabel(t, segment.key)),
        h('span', { className: 'rbt-artifact', key: 'artifact', title: artifact }, artifact),
        h('span', { key: 'state' }, chip(stateLabel(t, segment.state), segment.state)),
      ])
    }

    function gateContent(t, gate) {
      if (!gate) return h('p', { className: 'rbt-muted' }, t('notReported'))
      const chips = []
      if (typeof gate.exitCode === 'number') {
        chips.push(
          chip(t('gateExit') + ' ' + gate.exitCode, gate.exitCode === 0 ? 'artifact' : 'missing'),
        )
      }
      if (gate.tests) {
        const counts = (gate.tests.passed ?? '?') + '/' + (gate.tests.total ?? '?')
        const failed = gate.tests.failed
        chips.push(chip(t('gateTests') + ' ' + counts, failed && failed > 0 ? 'missing' : 'artifact'))
        if (typeof failed === 'number' && failed > 0) {
          chips.push(chip(t('gateFailed') + ' ' + failed, 'missing'))
        }
      }
      if (gate.receipts) {
        const warn = gate.receipts.warn
        const red = gate.receipts.red
        const tone = red && red > 0 ? 'missing' : warn && warn > 0 ? 'declared' : 'artifact'
        chips.push(
          chip(t('gateReceipts') + ' ' + (gate.receipts.ok ?? '?') + '/' + (gate.receipts.total ?? '?'), tone),
        )
        if (typeof warn === 'number' && warn > 0) chips.push(chip(t('gateWarn') + ' ' + warn, 'declared'))
        if (typeof red === 'number' && red > 0) chips.push(chip(t('gateRed') + ' ' + red, 'missing'))
      }
      if (chips.length === 0) return h('p', { className: 'rbt-muted' }, t('notReported'))
      return h('div', { className: 'rbt-chips' }, chips)
    }

    function renderReady(t, localeId, data) {
      const round = data.round || null
      const segments = Array.isArray(data.segments) ? data.segments : []
      const history = Array.isArray(data.history) ? data.history : []

      const meta = metaRow([
        { key: 'repo', label: t('repoLabel'), value: data.repoRoot, code: true },
        { key: 'command', label: t('commandLabel'), value: data.command, code: true },
        { key: 'updated', label: t('updatedLabel'), value: formatTime(data.capturedAt, localeId) },
        {
          key: 'took',
          label: t('tookLabel'),
          value: typeof data.durationMs === 'number' ? data.durationMs + ' ms' : '',
        },
      ])

      const roundCard = h('section', { className: 'rbt-card', key: 'round' }, [
        h('div', { className: 'rbt-card-head', key: 'head' }, [
          h('h2', { className: 'rbt-h2', key: 'title' }, t('currentRound')),
          round && round.id ? h('span', { className: 'rbt-round', key: 'id' }, round.id) : null,
          round && round.status ? chip(round.status, 'unknown') : null,
        ]),
        round && round.title ? h('p', { className: 'rbt-round-title', key: 'roundTitle' }, round.title) : null,
        !round ? h('p', { className: 'rbt-muted', key: 'noRound' }, t('noRound')) : null,
        h(
          'ol',
          { className: 'rbt-list', key: 'segments', 'aria-label': t('segmentRoute') },
          segments.map((segment, index) => segmentRow(t, segment, index)),
        ),
        h('p', { className: 'rbt-hint', key: 'hint' }, t('segmentHint')),
      ])

      const gateCard = h('section', { className: 'rbt-card', key: 'gate' }, [
        h('div', { className: 'rbt-card-head', key: 'head' }, [
          h('h2', { className: 'rbt-h2', key: 'title' }, t('gate')),
        ]),
        gateContent(t, data.gate),
      ])

      const historyCard = h('section', { className: 'rbt-card', key: 'history' }, [
        h('div', { className: 'rbt-card-head', key: 'head' }, [
          h('h2', { className: 'rbt-h2', key: 'title' }, t('history')),
        ]),
        history.length === 0
          ? h('p', { className: 'rbt-muted', key: 'none' }, t('noHistory'))
          : h(
              'ul',
              { className: 'rbt-history', key: 'rows' },
              history.map((row, index) =>
                h('li', { className: 'rbt-history-row', key: (row.id || row.title || 'row') + '-' + index }, [
                  row.id ? h('span', { className: 'rbt-history-id', key: 'id' }, row.id) : null,
                  row.title
                    ? h('span', { className: 'rbt-history-title', key: 'title', title: row.title }, row.title)
                    : null,
                  row.status ? chip(row.status, 'unknown') : null,
                  row.version || row.date
                    ? h(
                        'span',
                        { className: 'rbt-history-note', key: 'note' },
                        [row.version, row.date].filter(Boolean).join(' · '),
                      )
                    : null,
                ]),
              ),
            ),
      ])

      return [meta, roundCard, gateCard, historyCard]
    }

    function renderEmpty(t, data, onRetry) {
      const code = data && typeof data.code === 'string' ? data.code : 'TOOL_UNREADABLE'
      const messageKey = CODE_MESSAGE[code]
      const detail = data && typeof data.message === 'string' ? data.message : ''
      return h('section', { className: 'rbt-empty' }, [
        h('h2', { className: 'rbt-empty-title', key: 'title' }, t('emptyTitle')),
        messageKey ? h('p', { className: 'rbt-empty-text', key: 'message' }, t(messageKey)) : null,
        detail ? h('p', { className: 'rbt-error', key: 'detail' }, detail) : null,
        data && data.command ? h('pre', { className: 'rbt-code', key: 'command' }, data.command) : null,
        data && data.stderr ? h('pre', { className: 'rbt-code', key: 'stderr' }, data.stderr) : null,
        h('p', { className: 'rbt-hint', key: 'hint' }, t('emptyHint')),
        h(
          'div',
          { className: 'rbt-retry', key: 'retry' },
          h('button', { type: 'button', className: 'rbt-btn', onClick: onRetry }, t('retry')),
        ),
      ])
    }

    function renderError(t, error, onRetry) {
      const key = ERROR_MESSAGE[error && error.code] || 'errorUnexpected'
      return h('section', { className: 'rbt-empty' }, [
        h('h2', { className: 'rbt-empty-title', key: 'title' }, t('errorTitle')),
        h('p', { className: 'rbt-empty-text', key: 'message' }, t(key)),
        error && error.detail ? h('pre', { className: 'rbt-code', key: 'detail' }, error.detail) : null,
        h(
          'div',
          { className: 'rbt-retry', key: 'retry' },
          h('button', { type: 'button', className: 'rbt-btn', onClick: onRetry }, t('retry')),
        ),
      ])
    }

    function failure(code, detail) {
      const error = new Error(detail || code)
      error.code = code
      return error
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const locale = ctx.locale
        const t = locale.bind(NS)
        let lastReading = null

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
                // A registration already removed during teardown is gone.
              }
            }
          }
        }, 'roadbook trace: dictionaries')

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

        const readTrace = async () => {
          let response
          try {
            response = await fetch(ENDPOINT + '?ts=' + Date.now().toString(36), {
              headers: { accept: 'application/json' },
              cache: 'no-store',
              credentials: 'same-origin',
            })
          } catch (error) {
            throw failure('NETWORK', String((error && error.message) || error))
          }
          if (!response.ok) {
            const body = await response.text().catch(() => '')
            throw failure('HTTP', 'HTTP ' + response.status + (body ? ': ' + body.slice(0, 200) : ''))
          }
          let data
          try {
            data = await response.json()
          } catch {
            throw failure('UNEXPECTED', 'The response was not JSON.')
          }
          if (!data || typeof data !== 'object' || typeof data.available !== 'boolean') {
            throw failure('UNEXPECTED', 'The response did not carry a trace payload.')
          }
          return data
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
          const [snapshot, setSnapshot] = React.useState(() =>
            lastReading
              ? { phase: 'ready', data: lastReading, busy: true, error: null }
              : { phase: 'loading', data: null, busy: true, error: null },
          )
          const mounted = React.useRef(true)

          const load = () => {
            setSnapshot((previous) => ({ ...previous, busy: true, error: null }))
            readTrace()
              .then((data) => {
                if (!mounted.current) return
                const available = data.available === true
                if (available) lastReading = data
                setSnapshot({
                  phase: available ? 'ready' : 'empty',
                  data,
                  busy: false,
                  error: null,
                })
              })
              .catch((error) => {
                if (!mounted.current) return
                setSnapshot((previous) => ({
                  phase: 'error',
                  data: previous.data,
                  busy: false,
                  error: {
                    code: (error && error.code) || 'UNEXPECTED',
                    detail: String((error && error.message) || error),
                  },
                }))
              })
          }

          React.useEffect(() => {
            mounted.current = true
            load()
            return () => {
              mounted.current = false
            }
          }, [])

          const localeId = activeLocale()

          let body
          if (snapshot.phase === 'ready') body = renderReady(t, localeId, snapshot.data)
          else if (snapshot.phase === 'empty') body = renderEmpty(t, snapshot.data, load)
          else if (snapshot.phase === 'error') body = renderError(t, snapshot.error, load)
          else body = h('p', { className: 'rbt-muted' }, t('loading'))

          return h('div', { className: 'rbt-host' }, [
            h('style', { key: 'style' }, CSS),
            h('div', { className: 'rbt-page', key: 'page' }, [
              h('header', { className: 'rbt-head', key: 'head' }, [
                h('div', { className: 'rbt-head-text', key: 'text' }, [
                  h('h1', { className: 'rbt-title', key: 'title' }, t('appTitle')),
                  h('p', { className: 'rbt-sub', key: 'sub' }, t('appSubtitle')),
                ]),
                h('div', { className: 'rbt-actions', key: 'actions' }, [
                  h(
                    'button',
                    {
                      key: 'refresh',
                      type: 'button',
                      className: 'rbt-btn',
                      onClick: load,
                      disabled: snapshot.busy,
                    },
                    snapshot.busy ? t('refreshing') : t('refresh'),
                  ),
                  h(
                    'button',
                    {
                      key: 'back',
                      type: 'button',
                      className: 'rbt-btn',
                      onClick: () => leavePanel(false),
                    },
                    t('back'),
                  ),
                ]),
              ]),
              ...(Array.isArray(body) ? body : [body]),
            ]),
          ])
        }

        function SidebarIcon(owner) {
          const size = (owner && owner.size) || 16
          const dots = SEGMENTS.map((key, index) => {
            const angle = -Math.PI / 2 + (index * 2 * Math.PI) / 7
            return h('circle', {
              key,
              cx: 12 + Math.cos(angle) * 8.2,
              cy: 12 + Math.sin(angle) * 8.2,
              r: index === 0 ? 2.2 : 1.45,
              fill: 'currentColor',
              opacity: index === 0 ? 1 : 0.72,
            })
          })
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
              h('circle', {
                key: 'ring',
                cx: 12,
                cy: 12,
                r: 8.2,
                stroke: 'currentColor',
                strokeWidth: 1.5,
                opacity: 0.45,
              }),
              ...dots,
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
              order: 30,
              label: () => t('sidebarLabel'),
            },
            SidebarIcon,
          ),
        )

        ctx.effect(() => () => leavePanel(true), 'roadbook trace: leave the panel on unload')
      },
    }
  },
})
