# 本机 DSH 插件：roadbook-2g

> R-009 留存设计。实现位于 [`plugin/roadbook-2g/`](../plugin/roadbook-2g/README.md)；本文记录真实宿主契约、三行生命周期、核心加载判定、可选扩展接入方式与真机证据。

## 1. 范围与不做什么

RoadBook 2G 通过一个**自用、私有、纯 Node ESM、零第三方运行时依赖**的 DSH bundle 装入本机 desktop profile。它为「用 RoadBook 开发本机其他项目」提供第一步：核心工作法作为 skill 持久可用，开发意图回合自动加载，不依赖当前仓库是 RoadBook 自身。

它**不**：做动作闸/工具拦截/deny、增加工具、写目标项目或会话日志自定义事件、建遥测/定时器/独立常驻服务、把 2G 的 `gate`/回执/卡库搬进任意项目、提供图侧栏/渲染/审查自动触发、对外发布或分发。

## 2. 已实查宿主契约（R-009 实查 DSH 0.3.0-rc.4；R-012.3 复核 0.4.0-alpha.1，desktop profile）

- **bundle**：`package.json` 声明 `dsh.bundle.patch` 指向 `cordis.patch.yml`；`exports` 暴露 `.`、`./clarify`、`./diagram` 及各自 locale/icon；`engines.dsh` 在 R-009 时为 `^0.3.0-rc.4`，R-012.3 起为 `^0.4.0-alpha.1`。由 `plugin_manager install_bundle` 安装本地目录，profile 级生效，卸载不写仓库。
- **Host 行**：包根入口导出 `apply(ctx, config)`、`name`、`inject`。核心与可选入口均 `inject = ['skills']`；可选 `systemPrompt` 走 `ctx.inject(['systemPrompt'], scope => …)`，不写进硬 `inject`，服务缺失/抛错只降级常驻提示。
- **skill**：`ctx.skills.register({name, description, whenToUse, content, path, source:'bundled', invocation:{modelInvocable:true,userInvocable:true}})` 注册当前上下文的运行时 skill；返回 disposer 由 `ctx.effect` 保管。注册在全局层，同名先到先赢；撤回后目录刷新。
- **自动加载**：`agent/pre-step` 是 waterfall `(payload, next) => Promise<PreStepDecision>`。处理器先 `await next()`，只在返回 `{kind:'enter', messages}` 时追加一条消息；`next()` 抛错原样上抛，处理器自身异常回退到下游决策。
- **当前工作目录**：`ctx.workingDirectory.get(session)` 是权威投影；`header.cwd` 只标识原始项目。Host move / `enter_worktree` 会追加 `workspace-root/change`，服务投影从 header 初始化后逐条折叠，当前目录必须读投影而非 header。插件把 `workingDirectory` 当可选服务：拿不到或抛错时按已提交事件折叠最后一个 `workspace-root/change`，初始值才用 `header.cwd`；pre-step 与常驻提示共用同一解析器。
- **常驻提示**：`systemPrompt.section({name, order, interpolate:false, text:(assembleContext)=>string})`；核心用 `name:'roadbook-2g'`、`order:700`（位于策略段之后、工具段之前），空串即不贡献内容。读 `assembleContext.session`（并兼容 v1 的 `context.agent.session` 形状），再用上述当前目录解析。
- **可见面**：优先读 `session.surface.nodes` + `session.eventAt(seq)`；可见面任一事件数据的原始正文含固定标记 `<!-- roadbook-2g:core -->` 即视为已有指导（包括原生 `skill` 工具载入产生的 `tool/result`），也认 `type:'user/message'` 且 `source.kind==='skill-invocation' && source.name==='roadbook'`。读不到 surface 时退回 `session.snapshotEvents()`/`session.events` 是否曾注入（来源或正文标记，保守不重复）。不依赖日志里的历史存在来判断压缩后的可见性。

## 3. 三行职责与生命周期

```mermaid
flowchart LR
  PM["Plugin Manager / Loader"] -->|install_bundle / 行开关| CORE["roadbook-2g（核心行）"]
  PM -->|独立行| CL["roadbook-2g-clarify"]
  PM -->|独立行| DG["roadbook-2g-diagram"]
  CORE --> CS["ctx.skills.register('roadbook')"]
  CORE --> H["ctx.on('agent/pre-step')"]
  CORE --> B["可选 systemPrompt.section('roadbook-2g')"]
  CL --> CLS["ctx.skills.register('roadbook-clarify')"]
  DG --> DGS["ctx.skills.register('roadbook-diagram')"]
  B -.->|"仅 git 项目且 mode != off"| P["每轮 ≤300 字符 [roadbook-2g]"]
  H -.->|"需要时"| M["追加一条 skill-invocation 消息"]
```

| 行 id / patch id | 入口 | 默认 | 归一化后注册的东西 | 关闭效果 |
| :-- | :-- | :--: | :-- | :-- |
| `roadbook-2g` | `roadbook-2g` → `index.js` | 启用 | 一个 `roadbook` skill、一个 `agent/pre-step` handler、一个 `systemPrompt` section（若服务可用） | 三项随 context 清理；两个可选 skill 即使开着也失去核心带动，但各自注册独立撤销 |
| `roadbook-2g-clarify` | `roadbook-2g/clarify` → `clarify.js` | 启用 | 仅 `roadbook-clarify` skill | 该 skill 从目录消失，不触碰核心 handler/section/skill |
| `roadbook-2g-diagram` | `roadbook-2g/diagram` → `diagram.js` | 启用 | 仅 `roadbook-diagram` skill | 该 skill 消失，不触碰其他行 |

**生命周期**：Loader 激活行 → 调用 `apply`；注册的 skill disposer 挂在 `ctx.effect` 上，section 的 disposer 挂在可选服务 scope 的 `effect` 上，`ctx.on` 监听器随插件上下文撤销。停用行/重载/卸载触发清理；没有自有持久状态、缓存文件、定时器或数据库。HMR 或重新启用触发 profile recomposition。

**配置归一化**（入口自行处理，不 import DSH schema 私有包；非法值回退文档化默认，非法 `mode` 不会变成 `off`）：

- `mode`: `keyword`（默认）| `always` | `off`；非字符串/未知值 → `keyword`。
- `includeSubagents`: 布尔，默认 `false`；非布尔回退。
- `banner`: 布尔，默认 `true`；非布尔回退。
- `keywords` / `suppressKeywords`: 非空字符串数组；空/含非字符串/非数组回退内置表。`always` 不做关键词/抑制词匹配。

## 4. 核心加载判定（执行顺序）

1. `next()` 得到决策；非 `enter`/无 `messages` 返回原决策。
2. `config.mode === 'off'` 直接跳过（skill 仍在目录，可手打 `/roadbook`；常驻提示返回空串）。
3. `resolveSessionCwd(session, ctx)` 取当前有效目录：优先 `ctx.workingDirectory.get(session)`；服务缺失/抛错时按已提交事件折叠最后一个 `workspace-root/change`，初始值才用 `header.cwd`（原始项目不是当前目录）。该目录必须是存在目录且 `findGitRoot(cwd)` 找到最近 `.git`（目录或 worktree 文件）；**家目录自身不算项目根**，到 home 即返回 null，不越界向上；不存在/读不到返回 null。`workspace-root/change` 双向（git↔非 git）与 worktree 都有回归用例。
4. 子代理默认跳过：只认显式 `origin`/`kind === 'subagent'` 或 `delegationDepth > 0`；**不以 `parentSession` 是否存在推断子代理**（历史普通 fork、rewind、side 会话可能带 parentSession 而不是子代理）。`delegationDepth:0` 的 fork/续接用户会话不算子代理。常驻提示同样跳过子代理，除非 `includeSubagents:true`。
5. 取本轮最后一条 `source.kind === 'user'` 的文本；只有 skill 消息/空文本则跳过（不把注入正文当用户原话）。
6. 用户手打 `/roadbook`（行首/空白后，后随行尾或空白；`/roadbook，…`、`/roadbook-clarify` 与 URL 不算）→ 让路；本轮 `decision.messages` 已含 `source.name==='roadbook'` 的 skill-invocation 或正文固定标记 → 让路。
7. 可见面状态：`present`（来源元数据命中，或可见事件正文含固定标记，包括原生 `skill` 工具的 `tool/result`）→ 不重复；`unavailable` 且历史日志已有来源或正文标记 → 保守不重复；`absent`（日志里可能还在、但可见面已被压缩 shadow 掉）→ 允许重注。本轮 `decision.messages` 同样按来源或正文标记去重。手动 `/roadbook` 只按宿主 `SKILL_GESTURE` 的边界（行首/空白后，后随空白/行尾）让路，中文标点紧邻不算手势。
8. `matchIntent`：`keyword` 先看抑制词再看关键词（取最早命中，同位置取更长）；**ASCII 词/短语按完整 token 边界匹配**（`api` 不命中 `capital`，`test` 不命中 `latest`），单 token 另展开常见屈折形（tests/testing/tested、refactoring、plugins、translating、explaining 等；短闭音节双写如 debugging），中文短语用包含匹配；默认抑制词含中英文（翻译/天气/闲聊/解释/明确不用流程等）。`always` 直接返回 `'always'`（仍受第 3–7 步约束）。
9. `ctx.skills.get('roadbook', {cwd, signal, scope:agent})` 取正文；必须含固定标记 `<!-- roadbook-2g:core -->` 才注入，避免同名项目 skill 覆盖时误注入别的内容。`get` 失败/内容无效 → 不注入，不抛错。
10. 追加新消息 `{id:UUID, role:'user', source:{kind:'skill-invocation', name:'roadbook', form:'instructions'}, content:[{type:'text', text:<skill_content …>}]}`（与 DSH/v1 实查的显式 skill 正文注入形状对齐）；保留原用户消息与 `decision` 其余字段。按安装版 `renderSkillContent` 同形渲染：`name` 属性转义，资源提示/其 provider 文本转义，**受信 skill 正文原样嵌入**（固定标记在模型可见文本中保持字面，完整正文不被 HTML 转义改写）。无任何写盘、工具或日志写入。

**常驻提示**：`[roadbook-2g]` 文本固定 ≤300 字符，只给坐标与硬约束，不含整卡/skill 正文；非 git、`off`、`banner:false`、子代理默认、cwd 读不到均返回空串。不依赖正文注入是否命中。

## 5. 三份 skill 与可选扩展

- `skills/roadbook/SKILL.md`：核心工作法自包含精简版，固定标记在首行；在任意 git 项目可用；有 `AGENTS.md`/`STATE.md`/`tools/flow.mjs` 时按仓库事实源走，没有时明确手工、不调用不存在命令。
- `skills/roadbook-clarify/SKILL.md`：R-008 需求澄清协议（三档、提问预算 ≤3、规则包/当前 agent/人裁决、四包、按需四种探索手段、`## 澄清` 记录、四条硬条件）。
- `skills/roadbook-diagram/SKILL.md`：R-007 图导协议（先选图、六类阶段、写 `## 图示` 或「不画：理由」、图与实现一致）。

三份正文由 `lib/skills.mjs` 的元数据与 `loadSkillDefinition` 读取；各入口只注册自己的 skill。可选扩展**不自动注入、不复制核心正文、不挂监听器**；关闭即撤销注册，启用恢复。

**后续扩展接入方式**（图侧栏 R-010、审查自动触发等）：优先新增独立 Host 行（新入口 + 新 id + 独立 `cordis.patch.yml` 行），必要时使用官方 UI slot/React 组件，不复用核心行开关；只通过公开的 `skills`/`events`/`systemPrompt`/`slots` 等契约接入；新行失效不得拖死核心；若要写文件/联网/新权限，按红线另批。不要把新扩展直接塞进 `index.js` 的 `apply`。

## 6. 真机验证记录（2026-12-21，desktop profile）

环境：运行 DSH `0.3.0-rc.4`，profile `desktop`；用户批准 R-009 后执行；安装目标为仓库本地 `plugin/roadbook-2g`。

1. **安装** `plugin_manager install_bundle(target=…\plugin\roadbook-2g)` → 返回 `stage:"enable", target:"roadbook-2g", enabled:true, changed:true, application:"applied", bundle:"roadbook-2g", version:"0.1.0", warnings:[]`。pnpm 日志显示 `+ roadbook-2g 0.1.0 <- D:\Code\RoadBook_2G\plugin\roadbook-2g`，无安装脚本、无新增下载。安装后宿主技能目录实际出现 `roadbook`、`roadbook-clarify`、`roadbook-diagram`；系统上下文实际出现 `[roadbook-2g] 开发任务先按 RoadBook 核心流程…` 常驻微提示。
2. **读回三行** `plugin_manager list_plugins`：`include:roadbook-2g`（module `roadbook-2g`）、`include:roadbook-2g-clarify`（module `roadbook-2g/clarify`）、`include:roadbook-2g-diagram`（module `roadbook-2g/diagram`）均 `enabled:true, fiberPhase:"active"`；`cordis_inspect Config.listConfigs` 可按包名读到三条条目（纯 JS 行无 Config schema，status `absent`；配置由入口归一化）。
3. **只关 clarify** `set_plugin(target="include:roadbook-2g-clarify", enabled:false)` → `application:"applied"`；list_plugins 读回核心 `enabled:true,active`、clarify `enabled:false,fiberPhase:null`、diagram `enabled:true,active`；宿主技能目录只剩 `roadbook` 与 `roadbook-diagram`（`roadbook-clarify` 消失），`[roadbook-2g]` 微提示仍在。
4. **再关 diagram** `set_plugin(target="include:roadbook-2g-diagram", enabled:false)` → `applied`；读回核心 `enabled:true,active`，clarify/diagram 均 `enabled:false,phase:null`；技能目录只剩 `roadbook`，微提示仍在。证明核心不依赖两个可选行。
5. **逐个重开**：先 `clarify enabled:true` → `applied`，目录恢复 `roadbook` + `roadbook-clarify`（diagram 仍不出现）；再 `diagram enabled:true` → `applied`，目录恢复三 skill。最终 list_plugins 读回三行均 `enabled:true, fiberPhase:"active"`。

**真机证据边界**：实际观察到的是宿主返回的装载/开关状态、宿主注入的技能目录变化、以及系统上下文里的 `[roadbook-2g]` 微提示（真机 `systemPrompt.section`）。`agent/pre-step` 的自动消息注入由离线契约（假 ctx/session 可见面、shadow 重注、让路、只读）验证；本轮没有在真实宿主里发一条新的开发用户消息并读取模型收到的消息，因此不把它声称为「真机 pre-step 注入已实测」。Plugin Manager 面板的图标/本地化标题视觉渲染未截图验证；locale/icon 资源结构与导出映射由离线包测试验证。首轮独立审查（头 `9c55586`）指出 5 个真实宿主契约偏差 + 2 个 should 后，R-009.8 按安装版 `dsh-working-directory`/`dsh-skill`/`dsh-tool-skill` 源码修正当前目录投影、子代理标记、正文原样渲染、原生 tool/result 标记去重、英文词边界与英文抑制、严格配置回退、宿主同界手势；修后用 `plugin_manager set_plugin(include:roadbook-2g, enabled:true)` 重新组合返回 `application:"applied"`、`warnings:[]`（linked 包重读新代码）。二轮复检结论以更新后的审查单为准。

## 7. 验证与回退

- 离线：`node --test tools/test/plugin-*.test.mjs`；仓库门禁 `node tools/gate.mjs`（原有 111 条保持不变，新增插件契约 21 条）。
- 安装/卸载走 `plugin_manager`（或 Plugins 界面），不要手写 profile 包清单/补丁。卸载只移除 profile 中的登记/链接；插件无自有持久状态。恢复默认即可重新启用三行。
- 代码回退：从 `v0.8.0` 到本版发布提交的 `git revert --no-commit v0.8.0..v0.9.0`（提交前核对）；插件 profile 安装回退在 Plugins 里移除 `roadbook-2g` bundle。

## 8. DSH 0.4.0-alpha.1 适配记录（R-012.3，2026-12-25）

- **升级前**：运行 DSH `0.4.0-alpha.1`（`Runtime.getVersion`），desktop profile 的 `plugin_manager list_bundles` 对 `roadbook-2g@0.1.0` 报 `incompatible-version`（`engines.dsh: "^0.3.0-rc.4"`），`rows: []`，三行未装载。
- **分类与指南**：按 `dsh-upgrade-plugin` 从插件上次实证的 `v0.3.0-rc.4` 逐个相邻版本读到 `0.4.0-alpha.1`，只适用 `docs/upgrade-guide/v0.3.0-rc.4/`。该节 13 项（agent 工厂启动、`agent/request-finish`、compaction 两处、credentials 必需、CUA 两处、forge/worktree 拆分、会话目录读取、持久化删除成员、SSH 超时、subagent 最终输出、工具注册表选择）均不触及本插件使用的 Host 行、`skills`、`agent/pre-step`、`systemPrompt.section`、`workingDirectory` 投影与会话可见面。另对照 `v0.4.0-alpha.1` 目录中与 `ctx.on`（监听器选项）和 workspace 存储域有关的指南及安装版源码：插件 `ctx.on('agent/pre-step', handler)` 只用两个参数，不读取 Workspace 存储域，不受影响。判定为**过期声明**，不改插件运行代码。
- **源码复核（安装版 0.4.0-alpha.1）**：`SkillRegistration` 仍接收 `name/description/whenToUse/content/path/source/invocation`；`SkillViewOptions` 仍带 `cwd/signal/scope`；`agent/pre-step` 决策仍为 `{kind:'enter', messages}`；`PromptSection.text(context: AssembleContext)` 仍可读 `context.session`；`WorkingDirectoryService.get(session)` 与 `workspace-root/change.cwd` 仍在；`session.surface.nodes`/`eventAt`/`snapshotEvents` 保留（`eventAt`/`snapshotEvents` 标注 deprecated 但可调用）。
- **改动**：`plugin/roadbook-2g/package.json` 版本 `0.1.0 → 0.1.1`、`engines.dsh` `^0.3.0-rc.4 → ^0.4.0-alpha.1`；`tools/test/plugin-package.test.mjs` 的版本要求断言同步。未改 `index.js`/`lib/*`/三份 skill/`cordis.patch.yml`。
- **真机复核**：`plugin_manager list_bundles` 中 `roadbook-2g@0.1.1` 无 `error`、三行恢复；`plugin_manager set_bundle(target:"roadbook-2g", enabled:true)` → `application:"applied", warnings:[]`。`list_plugins` 读回 `include:roadbook-2g`（`roadbook-2g`）、`include:roadbook-2g-clarify`（`roadbook-2g/clarify`）、`include:roadbook-2g-diagram`（`roadbook-2g/diagram`）三行 `enabled:true, fiberPhase:"active"`；`cordis_inspect Config.listConfigs(name:"roadbook-2g")` 见 `include:roadbook-2g`；随后本会话技能目录实际出现 `roadbook`、`roadbook-clarify`、`roadbook-diagram`，并出现 `[roadbook-2g]` 常驻微提示。`agent/pre-step` 的模型消息自动注入仍只由离线契约覆盖，本轮未发真实新开发消息核验模型收到的消息，不写为真机 pre-step 实测。
- **回退**：`0.4.0-alpha.1` 下退回旧版 `0.1.0` 清单会再次被 `incompatible-version` 拒绝；要回退到 `0.3.x` 需同时回退插件版本与宿主版本。适配本身未动持久状态，卸载/重新启用走 `plugin_manager` 正常入口。
