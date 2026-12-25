# roadbook-2g · RoadBook 2G 本机 DSH 插件

本目录是一个**自用、私有、纯 Node ESM、零第三方运行时依赖**的 DSH bundle，按 RoadBook R-009 建设。它把 RoadBook 2G 的核心工作法（以及两个可独立开关的 skill 扩展）装入本机 DSH profile。当前版本 `0.1.1` 面向 Windows + DSH `0.4.0-alpha.1`（`engines.dsh: ^0.4.0-alpha.1`）；`0.3.x` 对应旧版 `0.1.0`。

> 边界：本插件只注入指导，不拦截或改写工具调用，不新增工具，不自动写目标项目，不建缓存/遥测/定时器/独立常驻服务。它不把 RoadBook 仓库的 `gate`/回执脚本复制到其他项目。

## 三行分别做什么

| 插件行 id | 包入口 | 默认 | 作用 |
| :-- | :-- | :--: | :-- |
| `roadbook-2g` | `roadbook-2g` | 启用 | 核心行：注册运行时 skill `roadbook`，在 git 项目的开发意图回合自动注入完整核心指导，并贡献每轮 ≤300 字符的 `[roadbook-2g]` 常驻微提示 |
| `roadbook-2g-clarify` | `roadbook-2g/clarify` | 启用，可独立关闭 | 可选扩展：只注册 skill `roadbook-clarify`（需求澄清） |
| `roadbook-2g-diagram` | `roadbook-2g/diagram` | 启用，可独立关闭 | 可选扩展：只注册 skill `roadbook-diagram`（图导） |

可选扩展只进入 DSH 技能目录，按需由模型从目录选择或用户显式调用；它们不自动注入、不修改核心 skill、不挂 `agent/pre-step`。关闭可选行只撤销自己的 skill，核心行继续工作；关闭核心行则其 skill、自动注入与常驻提示一起消失。

## 安装（本地目录，用户授权后）

在 DSH 里用 `plugin_manager` 的 `install_bundle` 指向本目录绝对路径，或在 **Plugins** 界面选择添加本地插件目录。不要手写 profile 的 `package.json`/`cordis.patch.yml`，也不要把它发布到 npm 或插件市场。

安装后确认 Plugins 面板出现三行并各自带有本地化标题/描述/图标：核心行 `roadbook-2g`、可选行 `roadbook-2g-clarify`、`roadbook-2g-diagram`。本包没有安装脚本、没有 `dependencies`/`devDependencies`，不执行第三方代码。

## 核心配置

配置位于核心行 `roadbook-2g` 的 `config`；缺省或非法值回退到下表默认（不会把非法 `mode` 静默变成 `off`）：

| 键 | 默认 | 含义 |
| :-- | :-- | :-- |
| `mode` | `keyword` | `keyword`：仅命中开发意图词注入；`always`：git 项目内任意用户消息都注入（仍让路手打 `/roadbook` 与已有可见注入）；`off`：不注入且常驻微提示为空 |
| `keywords` | 内置词表 | 可选；非空字符串数组覆盖开发意图词。内置包含修复、实现、审查、插件、接口、测试、需求、重构、发布、fix、implement、refactor 等 |
| `suppressKeywords` | 内置词表 | 可选；非空字符串数组覆盖抑制词（不改代码、不用流程、只讨论、翻译/translate、天气/weather、解释/explain 等）。整个字段严格校验：空/含空串/含非字符串/非数组都回退内置表。`mode: always` 不做关键词/抑制词匹配 |
| `includeSubagents` | `false` | 子代理默认不自动注入、不显示微提示；设 `true` 才纳入。只认显式 `origin`/`kind === "subagent"` 或 `delegationDepth > 0`；`parentSession` 不是子代理标记（历史 fork、rewind、side 用户会话照常注入） |
| `banner` | `true` | 是否在 git 项目每轮贡献极短 `[roadbook-2g]` 常驻提醒；`false` 只关闭提醒，不关闭 skill 与自动注入 |

### 自动加载口径

- **哪里生效**：会话**当前有效工作目录**位于 git 项目内（向上找最近含 `.git` 的目录；`.git` 文件也算）。当前目录优先读宿主 `workingDirectory.get(session)`（Host move / `enter_worktree` 后的 `workspace-root/change` 投影），服务缺失/抛错才按已提交事件折叠最后一个 `workspace-root/change`；原始 `header.cwd` 只作无投影时的初始值、不当当前目录。家目录自身 dotfiles 不当项目根；非 git 会话不注入也不显示微提示。
- **什么时候注入**：默认 `keyword` 下当前用户消息命中开发意图词且未命中抑制词。注入一条额外 `skill-invocation` 消息，内容是 `skills/roadbook/SKILL.md` 全文；用户原消息保留。`always` 在 git 项目内不限关键词（`/roadbook` 仍让路）。
- **去重与抗压缩**：按模型可见面 `session.surface` 判重，不按“历史上注过没有”。可见面已有 `roadbook` 注入元数据，或任何可见事件正文含固定标记 `<!-- roadbook-2g:core -->`（含原生 `skill` 工具载入在 `tool/result` 里的核心正文）就不重复；压缩把旧注入 shadow 出可见面后，下一个满足条件的 `agent/pre-step` 重新注入。surface 读不到时退回会话日志中是否曾注入（来源或正文标记，保守不重复）。用户按宿主同一边界手打 `/roadbook`（行首/空白后，后随空白或行尾）或本轮已带同名 skill 标记时不自动重复。
- **注入正文**：与宿主 `renderSkillContent` 同形，受信 skill 正文原样嵌入；固定标记和特殊字符不被 HTML 转义，只有 `name` 属性与资源提示按宿主规则转义。关键字里的 ASCII 开发词按完整 token 边界匹配（`api` 不命中 `capital`，`test` 不命中 `latest`），单 token 另认常见屈折形（`tests`/`testing`/`refactoring`/`plugins`，以及抑制词 `translating`/`explaining` 等），中文按包含匹配。
- **只读**：不写会话事件、不写目标项目、不建观测 JSONL，不在调用面记录用户正文；只读当前工作目录投影、会话可见面/头、当前用户消息和随包技能正文。
- **可选服务降级**：`systemPrompt` 服务缺失或 section 抛错时只丢常驻微提示，skill 注册与 pre-step 注入照常。

## 启用、停用、卸载与回退

- **停用**：在 DSH Plugins 里关闭对应行，或让 `plugin_manager set_plugin` 切到 `enabled:false`。关闭 `roadbook-2g-clarify`/`roadbook-2g-diagram` 只移除各自 skill；关闭核心行移除 `roadbook`、自动注入与常驻提示。恢复时重新启用该行；HMR/重新启用会触发 profile recomposition。
- **卸载**：用 Plugins 界面或 `plugin_manager remove_bundle` 移除本 bundle。插件无自有持久状态、无缓存/定时器/外部文件，卸载只删除 profile 里的插件登记/链接，不改 RoadBook 仓库或目标项目。
- **回退/恢复**：重新指向本目录安装即可；没有数据库迁移或外部状态需要清理。变更核心行配置后按宿主行为重新启用行/重载使其生效。

## 技能正文

- 核心：`skills/roadbook/SKILL.md`（固定标记 `<!-- roadbook-2g:core -->`）；自包含地在任意 git 项目里给出目标→验收→非目标、小步实施、负控测试、独立审查、真实证据、人做最终裁决的工作法。仓库有 `AGENTS.md`/`STATE.md`/`tools/flow.mjs` 时按事实源与命令走；没有时手工留证据，不调用不存在的命令。
- 澄清：`skills/roadbook-clarify/SKILL.md`；三档（直通/标准/探索）、每轮默认 ≤3 个决策问题、规则问卷兜底 + 当前 agent 追问 + 人裁决、四包候选清单、按需合法借鉴/可视化确认/头脑风暴/原型、`## 澄清` 记录与四条硬条件。
- 图导：`skills/roadbook-diagram/SKILL.md`；先选图再动手、六类阶段、写 `## 图示` 或「不画：理由」、图与实现一致。

三份正文是 R-007/R-008 协议的精简自包含版本；完整卡片与问卷包仍以 RoadBook 仓库当前事实源为准，不在本包复制 2G 的全部流程卡/工具。

## 本地验证与已知限制

- 离线契约测试在仓库 `tools/test/plugin-*.test.mjs`；`node tools/gate.mjs` 是仓库完成口径。离线测试不替代真实宿主安装；真机安装/启停证据记在 RoadBook 的 R-009 审查与 STATE。2026-12-25 在运行 DSH `0.4.0-alpha.1` 上复核 `0.1.1`：`set_bundle` 重组合返回 `applied`/`warnings:[]`，三行 active，三份 skill 与 `[roadbook-2g]` 微提示在会话中出现（`agent/pre-step` 自动注入仍为离线契约覆盖）。
- 本版仅 Host 插件：没有侧栏、图册、自定义页面或管理 UI；不含自动审查/自动修复、动作闸/工具拦截、图渲染或对外分发。
- 若真实新会话的模型上下文无法由当前自动化工具读取，验收会明确标为“由人新会话确认/未机验”，不以离线测试冒充实机。
