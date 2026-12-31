# 本机 DSH 插件：roadbook-2g

> R-009 留存设计；R-014 收尾（第 9 节）扩展为统一包七行；R-019 之后新增默认关闭的第八行 Sync 页面（`roadbook-2g@0.4.0`，见包内 README 与 sync/README.md）。实现位于 [`plugin/roadbook-2g/`](../plugin/roadbook-2g/README.md)；本文记录真实宿主契约、生命周期、核心加载判定、扩展接入方式与真机证据。

## 1. 范围与不做什么

RoadBook 2G 通过一个**自用、私有、纯 Node ESM、零第三方运行时依赖**的 DSH bundle 装入本机 desktop profile。它为「用 RoadBook 开发本机其他项目」提供第一步：核心工作法作为 skill 持久可用，开发意图回合自动加载，不依赖当前仓库是 RoadBook 自身。

R-009 的核心与两个可选 skill 行**不**：做动作闸/工具拦截/deny、增加工具、写目标项目或会话日志自定义事件、建遥测/定时器/独立常驻服务、把 2G 的 `gate`/回执/卡库搬进任意项目、提供图侧栏/渲染/审查自动触发、对外发布或分发。R-014 收尾并入的 Tools、Preview、Review、圈迹四行边界见第 9 节。

## 2. 已实查宿主契约（R-009 实查 DSH 0.3.0-rc.4；R-012.3 复核 0.4.0-alpha.1，desktop profile）

- **bundle**：`package.json` 声明 `dsh.bundle.patch` 指向 `cordis.patch.yml`；`exports` 暴露 `.`、`./clarify`、`./diagram` 及各自 locale/icon；`engines.dsh` 在 R-009 时为 `^0.3.0-rc.4`，R-012.3 起为 `^0.4.0-alpha.1`。由 `plugin_manager install_bundle` 安装本地目录，profile 级生效，卸载不写仓库。
- **Host 行**：包根入口导出 `apply(ctx, config)`、`name`、`inject`。核心与可选入口均 `inject = ['skills']`；可选 `systemPrompt` 走 `ctx.inject(['systemPrompt'], scope => …)`，不写进硬 `inject`，服务缺失/抛错只降级常驻提示。
- **skill**：`ctx.skills.register({name, description, whenToUse, content, path, source:'bundled', invocation:{modelInvocable:true,userInvocable:true}})` 注册当前上下文的运行时 skill；返回 disposer 由 `ctx.effect` 保管。注册在全局层，同名先到先赢；撤回后目录刷新。
- **自动加载**：`agent/pre-step` 是 waterfall `(payload, next) => Promise<PreStepDecision>`。处理器先 `await next()`，只在返回 `{kind:'enter', messages}` 时追加一条消息；`next()` 抛错原样上抛，处理器自身异常回退到下游决策。
- **当前工作目录**：`ctx.workingDirectory.get(session)` 是权威投影；`header.cwd` 只标识原始项目。Host move / `enter_worktree` 会追加 `workspace-root/change`，服务投影从 header 初始化后逐条折叠，当前目录必须读投影而非 header。插件把 `workingDirectory` 当可选服务：拿不到或抛错时按已提交事件折叠最后一个 `workspace-root/change`，初始值才用 `header.cwd`；pre-step 与常驻提示共用同一解析器。
- **常驻提示**：`systemPrompt.section({name, order, interpolate:false, text:(assembleContext)=>string})`；核心用 `name:'roadbook-2g'`、`order:700`（位于策略段之后、工具段之前），空串即不贡献内容。读 `assembleContext.session`（并兼容 v1 的 `context.agent.session` 形状），再用上述当前目录解析。
- **可见面**：优先读 `session.surface.nodes` + `session.eventAt(seq)`；可见面任一事件数据的原始正文含固定标记 `<!-- roadbook-2g:core -->` 即视为已有指导（包括原生 `skill` 工具载入产生的 `tool/result`），也认 `type:'user/message'` 且 `source.kind==='skill-invocation' && source.name==='roadbook'`。读不到 surface 时退回 `session.snapshotEvents()`/`session.events` 是否曾注入（来源或正文标记，保守不重复）。不依赖日志里的历史存在来判断压缩后的可见性。

## 3. R-009 三行职责与生命周期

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

**后续扩展接入方式**：初版设想是每项扩展单独配 `cordis.patch.yml`；R-014 收尾改为同一 bundle 内新增独立行（新入口 + 新 id），客户端组件用带 `dsh.client` 的嵌套 `package.json`，仍不复用核心行开关、只通过公开的 `skills`/`events`/`systemPrompt`/`slots`/`documentPreviews`/`tools` 等契约接入；新行失效不得拖死核心；写文件/联网/新权限按红线另批。不要把新扩展直接塞进 `index.js` 的 `apply`。最终装配见第 9 节。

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

## 9. R-014 收尾：统一包七行（2026-12-27）

R-010 之后新增的 Tools（R-012）、Preview 与 Review（R-014）以及原独立视图插件「RoadBook 圈迹」并入同一本地 bundle。包根 `plugin/roadbook-2g/` 是唯一源码目录与安装入口，版本 `0.2.0`；原顶层 `plugin/roadbook-2g-tools/`、`plugin/roadbook-2g-preview/`、`plugin/roadbook-2g-review/` 合并后删除（git 历史保留）。不发布，不安装第三方依赖，不动 R-012/R-013 遗留裁决与 Sync 预研。

### 9.1 七行装配

| 行 id | patch 里的模块 | 默认 | 要点 |
| :-- | :-- | :--: | :-- |
| `roadbook-2g` | `roadbook-2g` | 启用 | 核心 skill、pre-step 注入、每轮微提示；能力与第 3 节一致 |
| `roadbook-2g-clarify` | `roadbook-2g/clarify` | 启用 | 仅澄清 skill |
| `roadbook-2g-diagram` | `roadbook-2g/diagram` | 启用 | 仅图导 skill |
| `roadbook-2g-tools` | `roadbook-2g/tools` | 启用，只读 | `allowWrites:false` 只注册 `roadbook_query`；`roadbookRoot` 缺省为 bundle 所在 checkout 根；本机执行才工作 |
| `roadbook-2g-preview` | `./preview/index.js` + 客户端 `preview/client.js` | 启用 | 右栏文档预览扩展；宿主解析为 `node_modules/roadbook-2g/preview/index.js` 文件 URL |
| `roadbook-2g-review` | `roadbook-2g/review` | 关闭 | 行 `disabled:true`、配置 `enabled:false`、`roadbookRoot:""`；显式启用并给绝对路径才注册工具 |
| `roadbook-2g-trace` | `./trace/index.js` + 客户端 `trace/client.js` | 启用 | 左栏「圈迹」入口、主区页与只读路由 `/roadbook-trace/trace` |

`preview` 与 `trace` 各保留一份嵌套 `package.json`，只声明 `name`、与根一致的 `version`、`engines` 和 `dsh.client`（`platform:web`、`./client` 导出）；两包都没有 `dsh.bundle.patch`，不是可单独安装的 bundle。`tools` 与 `review` 直接通过根包 `exports` 暴露，不再有自己的 `package.json`。七行由 DSH 原生 bundle 机制平铺显示在 Plugins 列表，不承诺树状嵌套。

**宿主元数据限制（DSH `0.4.0-rc.1` 实查）**：`readPluginMeta` 对以 `./` 或 `file:` 开头的行返回 `undefined`，而客户端模块定位要求 preview/trace 行保持路径式模块（子路径导出会让 `locatePkgJson` 找不到包根、无法加载各自客户端）。因此这两行在 Plugins 列表按模块名回退显示、没有本地化标题/描述/图标；嵌套 `locale/*.json` 与 `icon.svg` 只保留为包资源，不声称宿主已读取。核心、澄清、图导、Tools、Review 五行按包名或子路径导出可读本地化元数据。`plugin-unified.test.mjs` 只断言七行包内 locale/icon 资源齐全，不把资源存在说成宿主已显示。

> R-016 更新（2026-12-27）：上述限制是 v0.14.0（`0.2.0`）时的宿主行为；§10 已把 preview/trace 改为 bundle 子插件裸包名并修复本地化元数据显示。

### 9.2 真机宿主验证（2026-12-27，DSH `0.4.0-rc.1`，desktop profile）

以下均为对正在运行的宿主调用只读检查或经用户确认的行开关，不是模拟：

1. `plugin_manager list_bundles`：`roadbook-2g@0.2.0` 有且仅有上表七行；`preview` 与 `trace` 被宿主解析为 `file:///C:/Users/Administrator/.dsh/profiles/desktop/node_modules/roadbook-2g/<part>/index.js`；旧独立圈迹 `@dsh-local/view-fd73c2d8-e357-4ed5-a565-347c2cf085fd` 已不在列表（bundle 总数 51 → 50）。
2. `plugin_manager list_plugins`：`include:roadbook-2g`、`-clarify`、`-diagram`、`-tools`、`-preview`、`-trace` 六行 `enabled:true, fiberPhase:"active"`；`include:roadbook-2g-review` 为 `enabled:false, fiberPhase:null`。旧圈迹没有留下任何行。
3. `cordis_inspect(client, Slots.listSubTree)`：`sidebar.panellist` 与 `main` 各只有一条 `view-fd73c2d8-roadbook-trace` 且 `active:true`（由统一包 `roadbook-2g-trace` 客户端注册）；`sidebar.right.tab.document` 出现 `key:"roadbook-2g-preview", active:true`，原生 text/markdown/html/image/pdf/office/excel/code 预览仍在。只证明客户端模块已加载并完成槽位注册，不等于视觉验收。
4. `cordis_inspect(host, Tool.listTools)`：143 个工具中有 `roadbook_query`，没有 `roadbook_write` 与 `roadbook_review_handoff`；实际调用 `roadbook_query` 两次（`timing.report` card R-014 与 `docs.doctor`）都返回 `contractVersion:1, ok:true`。
5. 逐行开关与环境清理：
   - 关闭 `include:roadbook-2g-trace` → `sidebar.panellist` 的 `view-fd73c2d8-roadbook-trace` 消失；重新启用 → 恢复 `active:true`。
   - 关闭 `include:roadbook-2g-preview` → `sidebar.right.tab.document` 的 `roadbook-2g-preview` 消失，原生八项预览保留；重新启用 → 恢复 `active:true`。
   - 关闭 `include:roadbook-2g-tools` → `Tool.listTools` 从 143 变 142，`roadbook_query` 消失；重新启用 → 工具 schema 回到本会话，随后 `roadbook_query` 调用成功。
   - 每次 `set_plugin` 返回 `application:"applied", warnings:[]`。`roadbook-2g-review` 未启用，未注册复查工具；未触发自动审查。
6. 宿主元数据边界：`readPluginMeta('./preview/index.js', profile/package.json)` 与对 `file:///…/trace/index.js` 的同类调用返回 `undefined`；两项按模块名回退显示。功能、槽位与开关以上述宿主证据为准，不把嵌套 locale 资源当作已显示的标题/图标。

### 9.3 迁移、备份与回退

- 旧独立圈迹的备份在仓库 Git 私有目录 `.git/backups/roadbook-2g-trace-pre-unify-2026-12-27/`：`created-plugin/`（11 个原插件文件）、`profile/`（`package.json`、`cordis.patch.yml`、`cordis.yml`、`pnpm-lock.yaml`）与 `SHA256SUMS.txt`，共 15 条记录；复核 15/15 哈希一致，清单文件 SHA-256 为 `d3eef85e3a9865068742e36d6ee19e2eab22efc99e07036e807723a65d5e8d16`。原 `created-plugins/fd73c2d8-e357-4ed5-a565-347c2cf085fd` 源目录未删除。
- 备份验证后执行 `plugin_manager remove_bundle(target="@dsh-local/view-fd73c2d8-e357-4ed5-a565-347c2cf085fd")`，返回 `changed:true, application:"applied", warnings:[]`；桌面 profile `package.json` 不再含旧圈迹依赖，只剩 `roadbook-2g` link。
- 回退旧圈迹：用 `plugin_manager install_bundle` 指向原 `created-plugins/fd73c2d8-…` 目录（或备份里的 `created-plugin/`）重新安装；若需完全回到迁移前，再停用统一包 trace 行并恢复备份的 profile 配置。统一包内回退只需关闭对应行或 `git revert` R-014 收尾提交；插件没有自有持久状态，审查日志留在目标仓库实际 Git 目录，不受卸载影响。

### 9.4 真实数据与模拟调用（非用户界面观察）

- **真实数据经插件路由**：在 Node 中导入 `plugin/roadbook-2g/trace/index.js`，用假 `webServer` 接收 `apply` 注册的同一只读路由处理器，不传 `repoRoot`（走默认本仓库根）。`GET` 返回 200，耗时约 41.8 秒，`ok:true, available:true`；`round.id:"R-014"`，七段键顺序 `idea/requirement/build/review/release/version/next`，状态 `missing/artifact/artifact/missing/missing/missing/artifact`；`gate` 为 `exitCode:0, tests 222/222, receipts 130/130`，历史 13 条，`command:"node tools/trace.mjs --json"`，`exitCode:0`；调用清理后注册的路由变回 `null`。这证明插件用真实 `tools/trace.mjs` 数据能产出面板负载，但不是浏览器页面观察。
- **HTTP 边界**：直接用 `curl` 访问 `http://127.0.0.1:51951/roadbook-trace/trace` 返回 `401 unauthorized`（宿主对等端认证，未绕过）。经认证的浏览器页面调用未单独取证。
- **自动化契约**：`tools/test/plugin-unified.test.mjs` 检查唯一安装入口、七行顺序/默认值/包内 locale 与图标资源/单一源码目录；`tools/test/plugin-trace.test.mjs` 用临时假项目和假的 `trace.mjs` 覆盖正常七段/门禁/历史、HEAD 200、POST 405 带 `Allow`、缺失、工具失败、不可读、目录不符与卸载，并用假模块加载器验证客户端 factory 标识、主区/左栏槽位、语言字典与卸载清理；`tools/test/plugin-tool-layer.test.mjs` 增加缺省只读、默认 `roadbookRoot` 与非本机 `workingDirectory.host` 拒绝（不读 cwd、不启动 CLI）测试；`tools/test/dsh-compat.test.mjs` 与 `tools/test/review-loop.test.mjs` 覆盖 Review 入口只在 `enabled:true` 且给出绝对 `roadbookRoot` 时注册工具。完整门禁读数见审查单与 `STATE.md`。

### 9.5 未做的界面观察（留待用户验收）

Computer Use 对 DSH desktop 的访问申请超时未获授权，本轮没有截图或肉眼核对 Plugins 列表标题/图标、左栏「圈迹」入口外观、圈迹页面排版与右栏预览切换。上面的槽位/工具清点只证明运行期注册与清理，不替代界面观察；这些项明确留待用户验收。

## 10. R-016：Preview/Trace 行本地化显示修复（2026-12-27）

v0.14.0（`roadbook-2g@0.2.0`）在 DSH `0.4.0-rc.1` Plugins 页的预览/圈迹两行显示 `file:///…/preview/index.js` 与 `…/trace/index.js`，没有本地化标题、描述与图标。根因是宿主 `readPluginMeta(specifier, parentURL)` 只接受裸包名/子路径；旧行名为加载各自客户端必须是 `./…/index.js`，被直接返回 `undefined`。R-016 不改 DSH，改用 DSH 原生 **bundle 子插件**机制修复；仍是 `plugin/roadbook-2g` 一个安装入口、七个组件行、原行 ID 与独立开关，bundle 版本 `0.3.0`（根与 preview/trace 三份规范清单一致升级）。

### 10.1 装配变化

- `cordis.patch.yml` 行 ID 不变；`roadbook-2g-preview` 行 `name: roadbook-2g-preview`，`roadbook-2g-trace` 行 `name: roadbook-2g-trace`（其余五行不变，Review 仍默认 `disabled: true`、`enabled: false`、`roadbookRoot: ""`）。
- 根 `plugin/roadbook-2g/package.json` 新增 `dependencies`：`roadbook-2g-preview: "file:./preview"`、`roadbook-2g-trace: "file:./trace"`；无 `devDependencies`、无安装脚本、无第三方依赖。`files` 不列 `node_modules`（R-016.3 更正：`npm pack` 默认排除依赖目录，原增列并不能让 tarball 带上转发子包）；本包仅支持从工作树以本地目录/link 安装，DSH 直接读取该目录，两个转发子包留在 `plugin/roadbook-2g/node_modules/`；不支持 tarball 安装，也不要在包目录执行 `pnpm install`。
- 新增随仓库提交的第一方转发子包（`.gitignore` 显式例外，只有这两项与它们的文件不再被 `node_modules/` 忽略）：
  - `plugin/roadbook-2g/node_modules/roadbook-2g-preview/`：`type: commonjs`，`index.js` 为 `module.exports = require('../../preview/index.js')`；`package.json` 的 `dsh.client` 与规范目录一致，`exports` 导出 `./locale/*.json`、`./icon`（本地副本）与 `./client` = `../../preview/client.js`；`locale/{zh,en}.json`、`icon.svg` 与 `plugin/roadbook-2g/preview/` 逐字节一致；`description` 中文回退 `RoadBook · 图文预览`。
  - `plugin/roadbook-2g/node_modules/roadbook-2g-trace/`：`type: module`，`index.js` 为 `export * from '../../trace/index.js'`；`dsh.client` 与规范目录一致（`platform: web`、`immediately: true`、locale/slots inject），`./client` = `../../trace/client.js`，其余同上；`locale/{zh,en}.json`、`icon.svg` 逐字节一致。
- 规范目录 `preview/`、`trace/` 保留原始嵌套清单、Host/客户端源码与资源；只把版本同步为 `0.3.0`。两个转发子包都不是 bundle（无 `dsh.bundle`），不能单独安装。

### 10.2 DSH 机制依据（0.4.0-rc.1）

- `plugin-manager` 的 bundle 行快照：`meta := metaOf(row.name, active.baseUrl ?? bundle package.json URL)`；GUI 用该快照渲染 `row.meta?.title ?? row.moduleName`。`plugin_manager` 工具在 `list_bundles` / `list_plugins` 输出前显式剥掉行 `meta`（`{ meta: _rowMeta, ...declared }`），所以不能用工具输出断言 meta 缺失或存在。
- `app-boot` 的 `readPluginMeta(specifier, parentURL)`：对 `./`、`file:`、绝对路径返回 `undefined`；对裸包名解析 `${specifier}/locale/en.json`、`${specifier}/icon`，并在 `packageName === specifier` 时读 `package.json` 与字典；中英 `locale` 提供 `title`/`description`，`icon` 提供 SVG。
- `app-boot` 的 `mergeBundlePlugins` / `routeBundlePlugin`：bundle patch 行若为裸包名且根 manifest 的 `dependencies`/`optionalDependencies` 声明该名字，则从 profile 的解析基准把该名字路由到该 bundle 目录，再从 bundle 的 `package.json` 按 Node 规则解析——因此 `roadbook-2g-preview` 落到 `plugin/roadbook-2g/node_modules/roadbook-2g-preview`。没有根 `dependencies` 声明就不会绑定（这是必须保留 `file:` 依赖的原因；`pnpm add link:<bundle>` 不安装被链接包自身依赖，所以子包源码随仓库提交）。
- `client-modules` 的 `locatePkgJson`：裸包名根经 `resolveSync` 找到最近的同名 `package.json`（转发子包），`clientExportOf` 仅读取 `exports["./client"]` 字符串并与包目录 `join`，得到规范目录的 `preview/client.js` / `trace/client.js` 作为客户端 bundle（与 R-014 相对路径行最终加载的文件、packageName 都相同）。Node 本身不能直接 `require.resolve('roadbook-2g-preview/client')`：对 `exports` 目标要求 `./` 开头，会报 `ERR_INVALID_PACKAGE_TARGET`；这条只有 DSH 客户端加载器使用，契约测试直接校验解析后的绝对路径与规范文件一致。

### 10.3 契约与真机验证（2026-12-27）

- 离线契约：`tools/test/plugin-unified.test.mjs` 新增/更新检查：七行模块名无相对路径/file URL；根 `dependencies` 只含两个第一方子包；`node_modules` 仅两个转发子包；转发包版本/清单/客户端路径/资源与规范目录一致；以 bundle `package.json` 为基准按行模块名解析七行的 locale 与 icon（复刻 `readPluginMeta` 定位），`zh`/`en` 标题各七条互异且描述/图标合规，Preview/Trace 子包解析到转发包。`plugin-package.test.mjs`、`dsh-compat.test.mjs` 同步子包约束。目标测试 25/25 通过；全量门禁与提交读数见审查单与 `STATE.md`。
- 真机（DSH `0.4.0-rc.1` desktop，desktop profile）：
  - HMR 重载根行后 `plugin_manager list_bundles`：`roadbook-2g@0.3.0`，七行，行 ID 与默认值不变；preview/trace 行 `moduleName` 为 `roadbook-2g-preview` / `roadbook-2g-trace`。`list_plugins`：两行 `enabled: true, fiberPhase: "active"`，其余行不受影响。
  - `cordis_inspect` 客户端槽位：`sidebar.right.tab.document` 含 `roadbook-2g-preview, active: true`；`sidebar.panellist` 与 `main` 各含 `view-fd73c2d8-roadbook-trace, active: true`；原生预览槽位仍在。
  - `cordis_inspect(host, Tool.listTools)`（R-016.2 重载后）：143 个工具，含 `roadbook_query`，无 `roadbook_write`、无 `roadbook_review_handoff`；工具行默认只读、Review 仓库默认关闭未被本次改动，当前 desktop 的 Review active 来自用户 profile 覆盖且 `config.enabled:false`/`roadbookRoot:""` 仍不注册工具。
  - 逐行开关（宿主侧）：关闭 `include:roadbook-2g-preview` → 该行 `enabled: false, fiberPhase: null`；重新启用 → `active`。关闭 `include:roadbook-2g-trace` → 同样 `enabled: false, fiberPhase: null`；重新启用 → `active`。两行停用期间 `list_plugins` 中其余 RoadBook 行仍 active。
  - 刷新复测（用户 2026-12-27 手动刷新并确认；CUA 应用授权超时未用）：刷新后 Plugins 页 Preview/Trace 两行显示正常（本地化标题、描述、图标），`cordis_inspect` 见两行槽位 active。随后停用 Preview/Trace 两行（宿主 `enabled:false, fiberPhase:null`），用户刷新后 `cordis_inspect` 仍读到 `sidebar.right.tab.document` 的 `roadbook-2g-preview` 与 `sidebar.panellist` 的 `view-fd73c2d8-roadbook-trace` active，用户也确认界面仍能看到「圈迹」入口与「RoadBook · 图文」预览；重新启用两行（宿主 active）并刷新后，用户确认两行与圈迹入口恢复且显示正常。结论：行开关在宿主侧独立生效；当前 desktop 页面关闭行后已注册客户端槽位未随刷新移除（R-014 §9.2 第 5 条的即时清理本轮未能复现，trace 客户端代码未改），按用户 2026-12-27 批准记为 DSH 客户端边界，留待后续或用户验收，不冒称清理已验。
  - 本地 profile `~/.dsh/profiles/desktop/cordis.patch.yml` 末尾有用户覆盖 `- id: roadbook-2g-review` / `disabled: false`，因此当前 desktop 的 Review 行 enabled true active；仓库默认（`disabled: true` + `enabled: false`）未变，未触碰该用户覆盖。
  - 元数据：`plugin_manager` 工具输出剥掉 `meta`，无法用工具读回实时 `row.meta`。以 DSH 同款解析（bundle package.json 基准 + 子包 exports）实测：Preview 解析到 `RoadBook · 图文预览` / `RoadBook · Preview`，Trace 解析到 `RoadBook 圈迹` / `RoadBook trace`，两者 icon 为各自 SVG；其余五行解析到各自 locale/icon。2026-12-27 用户刷新后确认 Plugins 页两行中文标题、描述与图标显示正常（未附截图；按验收分层记录为界面确认）。
  - 打包/安装边界（R-016.3）：`npm pack --dry-run --json --ignore-scripts`（仓库外临时副本）产物 48 个文件，其中 `node_modules/*` 0 个；根 `files` 不列 `node_modules`，两个转发子包随工作树存在但不进入 npm tarball。本包仅支持从工作树以本地目录/link 安装，不支持 tarball 安装，不在包目录执行 `pnpm install`。
- 回退：`git revert` 本需求建设提交（恢复 `./preview/index.js` / `./trace/index.js` 行名、移除两个转发子包与根 `dependencies`），或关闭对应行；无持久状态迁移。
