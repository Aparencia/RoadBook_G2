# roadbook-2g · RoadBook 2G 本机 DSH 插件

本目录是**自用、私有、零第三方运行时依赖**的 DSH 本地 bundle（`roadbook-2g`，版本 `0.4.0`）。R-009 建立了核心行；R-014 收尾把 R-010 之后新增的 Tools（R-012）、Preview 与 Review（R-014）以及原独立的「RoadBook 圈迹」收进同一包；R-019 之后新增第八行 Sync（默认关闭），仍是**一个安装入口、统一版本、八行独立开关**。R-016 把 Preview 与圈迹改为 DSH bundle 子插件行（裸包名 `roadbook-2g-preview`、`roadbook-2g-trace`），同步行同样以裸包名 `roadbook-2g-sync` 挂载，让插件页读取三行的中英本地化标题、描述与图标；原七行 ID 与独立开关不变。面向 Windows + DSH `0.4.0-rc.1`（`engines.dsh: ^0.4.0-alpha.1`，Node `>=22.0.0`）。本机实查与真机证据边界见 `design/plugin.md` 第 9、10 节与 `STATE.md`。

> 边界：核心、澄清、图导只注入指导，不拦截或改写工具、不写目标项目、不建缓存/遥测/定时器/独立常驻服务。Tools 默认只读；Review 默认关闭；Preview 与圈迹只读，不上传、不加载远程资源。整套插件不对外发布或分发，不安装第三方依赖。

## 八行分别做什么

八行由 DSH 原生 bundle 机制平铺显示在 Plugins 列表（不承诺管理器显示树状层级），每行可以单独启用或关闭。

Preview、Trace 与 Sync 三行以裸包子包名挂载（`roadbook-2g-preview`、`roadbook-2g-trace`、`roadbook-2g-sync`）。根包 `dependencies` 以 `file:./preview` / `file:./trace` / `file:./sync` 声明三个第一方内部子包，DSH `0.4.0-rc.1` 的 bundle 子插件机制把这三个行名绑定到 bundle 内的 `node_modules/roadbook-2g-preview`、`node_modules/roadbook-2g-trace`、`node_modules/roadbook-2g-sync` 转发包。转发包只含清单、中英 `locale`、`icon.svg` 与入口转发（Host 入口转到 `../../preview/index.js` / `../../trace/index.js`，`./client` 指向规范目录的 `client.js`），不复制运行代码；因此宿主 `readPluginMeta` 可按包名读取这三行的本地化标题、描述与图标，客户端仍加载同一份 `preview/client.js` / `trace/client.js` / `sync/client.js`。这三个 `node_modules` 子目录是随仓库提交的第一方源码（`.gitignore` 例外），不是 pnpm 安装产物；不要在 bundle 目录执行包管理器安装。证据边界见 `design/plugin.md` 第 10 节。

| 插件行 id | patch 里的模块 | 默认 | 作用与关闭效果 |
| :-- | :-- | :--: | :-- |
| `roadbook-2g` | `roadbook-2g` | 启用 | 核心行：注册 `roadbook` 运行时 skill；在 git 项目命中开发意图时自动注入完整核心指导，并贡献每轮 ≤300 字符的 `[roadbook-2g]` 常驻微提示。关闭后其 skill、注入与提醒一起消失。 |
| `roadbook-2g-clarify` | `roadbook-2g/clarify` | 启用，可独立关闭 | 只注册 `roadbook-clarify` 需求澄清 skill。关闭只撤销该 skill。 |
| `roadbook-2g-diagram` | `roadbook-2g/diagram` | 启用，可独立关闭 | 只注册 `roadbook-diagram` 图导 skill。关闭只撤销该 skill。 |
| `roadbook-2g-tools` | `roadbook-2g/tools` | 启用，默认只读 | 注册 `roadbook_query`；只有配置 `allowWrites: true` 才另注册 `roadbook_write`。用会话当前 RoadBook 工作树与安装端一致的 v1 契约调用本机受信 `tools/roadbook.mjs`，不接受模型提供的 cwd。关闭只撤销本行工具。 |
| `roadbook-2g-preview` | `roadbook-2g-preview`（内部子包；Host 规范入口 `preview/index.js`、客户端 `preview/client.js`） | 启用，可独立关闭 | 向右栏文档查看器注册只读的「RoadBook · 图文」Markdown 预览扩展；只接收宿主交付的当前项目文档，不扫描磁盘、不加载远程资源。关闭行会在宿主侧停用本扩展；当前 desktop 页面已注册的客户端槽位未随刷新移除（见 `design/plugin.md` §10.3），原生文档查看器不受影响。 |
| `roadbook-2g-review` | `roadbook-2g/review` | **默认关闭** | 仅当行启用、`config.enabled: true` 且给出绝对 `config.roadbookRoot` 时注册 `roadbook_review_handoff`。普通 Git 项目返回 `NO_ADAPTER`；关闭后不注册任何工具。 |
| `roadbook-2g-trace` | `roadbook-2g-trace`（内部子包；Host 规范入口 `trace/index.js`、客户端 `trace/client.js`） | 启用，可独立关闭 | 左栏「RoadBook 圈迹」入口与只读页：Host 在可信 RoadBook 工作树执行 `node tools/trace.mjs --json`，展示当前圈七段、门禁读数与历史圈；页面不解析 git、不写仓库。关闭行会在宿主侧停用入口、页面与只读路由；当前 desktop 页面已注册的客户端槽位未随刷新移除（见 `design/plugin.md` §10.3）。 |
| `roadbook-2g-sync` | `roadbook-2g-sync`（内部子包；Host 规范入口 `sync/index.js`、客户端 `sync/client.js`） | **默认关闭** | 左栏「同步」入口与页面：Host 在可信 RoadBook 工作树执行 `node tools/sync.mjs --json`，展示 doctor/plan，并在显式确认后执行 apply 或 rollback；页面不直接读写 profile。关闭行会在宿主侧停用入口、页面与四条路由；当前 desktop 页面已注册的客户端槽位未随刷新移除（见 `design/plugin.md` §10.3）。 |

`preview` 与 `trace` 的规范目录仍各有一份嵌套 `package.json`（客户端清单与原始资源），另有上文的 bundle 内转发子包负责裸包名解析与元数据读取；这几份清单都不是可单独安装的 bundle。`tools` 与 `review` 直接使用根包的 `exports`。

## 核心行配置与自动加载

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

## 其余行配置

- **`roadbook-2g-tools`**：`allowWrites` 缺省 `false`（只读）；只有布尔 `true` 才注册 `roadbook_write`，对整个 profile 的可见会话生效，写测试只在隔离副本使用，验后立即恢复 `false`。`roadbookRoot` 可省；省略时取本 bundle 所在 checkout 根（当前布局下即 `plugin/roadbook-2g/../../..`），移动或复制安装后需要显式给绝对路径。项目必须有 `AGENTS.md`、`STATE.md`、`tools/roadbook.mjs` 与一致的 `tools/contracts/roadbook.v1.json`；`gate.check` 的自定义测试目录只能是安装端 `tools/test`。Git hook 与测试会执行本机代码，只对可信工作树使用。详见 [tools/README.md](tools/README.md) 与 [tools/ACCEPTANCE.md](tools/ACCEPTANCE.md)。
- **`roadbook-2g-review`**：行默认 `disabled: true`，配置 `enabled: false`、`roadbookRoot: ""`；两项都满足才注册工具。只支持本机含 RoadBook 工具与需求单的工作树根目录，普通 Git 项目返回 `NO_ADAPTER`；不自动触发，只在显式交接时按卡 4-2 派发全新上下文审查，人裁决修复与复审，禁止自动合并/发布/打标签。详见 [review/README.md](review/README.md)。
- **`roadbook-2g-preview` / `roadbook-2g-trace`**：无配置；预览器与圈迹页面只走宿主公开接口。详见 [preview/README.md](preview/README.md)、[trace/README.md](trace/README.md)。
- **`roadbook-2g-sync`**：默认关闭，无额外配置项；启用行才注册左栏入口、页面与四条路由。页面只把绝对路径与显式确认字段交给受信工作树的 `tools/sync.mjs`；`apply` / `rollback` 缺 `confirm: true` 会被 Host 以 400 `CONFIRM_REQUIRED` 拒绝，且不会执行 CLI。详见 [sync/README.md](sync/README.md)。

## 安装、停用、卸载与回退

- **安装**：在 DSH 里用 `plugin_manager` 的 `install_bundle` 指向本目录绝对路径，或在 **Plugins** 界面添加这个本地插件目录。**不要再单独安装** `plugin/roadbook-2g-tools`、`plugin/roadbook-2g-preview`、`plugin/roadbook-2g-review` 或旧圈迹视图插件；这些独立包已并入本 bundle。安装后 `list_plugins` 应出现 `include:roadbook-2g`、`-clarify`、`-diagram`、`-tools`、`-preview`、`-review`、`-trace`、`-sync` 八行，只有 `-review` 与 `-sync` 默认关闭；`-preview`、`-trace` 与 `-sync` 的 `moduleName` 分别为 `roadbook-2g-preview`、`roadbook-2g-trace`、`roadbook-2g-sync`。以后升级只需对根包目录重载或重新启用根行。**本包仅支持从本工作树以本地目录/link 安装**：DSH 直接读取该目录，三个第一方转发子包必须留在 `plugin/roadbook-2g/node_modules/`；本包不是 npm 发布物，`npm pack` 不会包含 `node_modules` 下的转发子包，故不支持从 tarball 安装，也不要在包目录执行 `pnpm install`。
- **停用**：在 DSH Plugins 里关闭对应行，或让 `plugin_manager set_plugin` 切到 `enabled: false`。关闭 `roadbook-2g-clarify`/`-diagram` 只移除各自 skill；关闭核心行移除 `roadbook`、自动注入与常驻提示；关闭 `-tools` 移除查询工具（若 `allowWrites:true` 同时移除写工具）；关闭 `-review` 移除交接工具；关闭 `-preview`/`-trace`/`-sync` 在宿主侧停用对应行，但当前 desktop 页面已注册的客户端槽位未随刷新移除（见 `design/plugin.md` §10.3）。恢复时重新启用该行；HMR/重新启用会触发 profile recomposition。
- **卸载**：用 Plugins 界面或 `plugin_manager remove_bundle` 移除本 bundle。插件无自有持久状态、无缓存/定时器/外部文件；审查日志位于目标仓库实际 Git 目录 `roadbook-review/`，卸载不删除它们。卸载只删除 profile 里的插件登记/链接，不改 RoadBook 仓库或目标项目。
- **回退**：重新指向本目录安装即可；没有数据库迁移或外部状态需要清理。变更配置后按宿主行为重新启用行/重载使其生效。R-014 收尾前的旧圈迹插件备份、移除登记与恢复步骤见 `design/plugin.md` 第 9 节；R-016 子插件改动的回退见第 10 节。

## 技能正文

- 核心：`skills/roadbook/SKILL.md`（固定标记 `<!-- roadbook-2g:core -->`）；自包含地在任意 git 项目里给出目标→验收→非目标、小步实施、负控测试、独立审查、真实证据、人做最终裁决的工作法。仓库有 `AGENTS.md`/`STATE.md`/`tools/flow.mjs` 时按事实源与命令走，没有时手工留证据，不调用不存在的命令。
- 澄清：`skills/roadbook-clarify/SKILL.md`；三档（直通/标准/探索）、每轮默认 ≤3 个决策问题、规则问卷兜底 + 当前 agent 追问 + 人裁决、四包候选清单、按需合法借鉴/可视化确认/头脑风暴/原型、`## 澄清` 记录与四条硬条件。
- 图导：`skills/roadbook-diagram/SKILL.md`；先选图再动手、六类阶段、写 `## 图示` 或「不画：理由」、图与实现一致。

三份正文是 R-007/R-008 协议的精简自包含版本；完整卡片与问卷包仍以 RoadBook 仓库当前事实源为准，不在本包复制 2G 的全部流程卡/工具。

## 本地验证与已知限制

- 离线契约测试在仓库 `tools/test/plugin-*.test.mjs`、`preview.test.mjs`、`review-loop.test.mjs`、`dsh-compat.test.mjs`；`node tools/gate.mjs` 是仓库完成口径。R-016/R-019 的契约测试按 DSH `readPluginMeta` 的解析方式检查八行模块名可解析出 locale 与图标、三个转发子包与规范目录同源。离线测试不替代真实宿主安装；真机装载、七行开关、槽位与工具可见性证据记在 RoadBook 的审查单与 `STATE.md`；用户 2026-12-27 已确认刷新后插件页两行本地化标题/描述/图标显示正常（未附截图）；关闭行后客户端槽位未随刷新移除已记为 DSH 客户端边界，留待后续/用户验收。
- 本包八个组件都只是本机自用：核心/澄清/图导只注入指导；工具只服务本机 RoadBook 工作树；预览器只覆盖常见 Mermaid 子集；审查需显式启用且不自动启动；圈迹只读派生；同步页面默认关闭，只桥接受信工作树的 `tools/sync.mjs`，不直接读写 profile。没有对外分发、遥测、自动发布或独立常驻服务；R-019 验收 5 真实宿主续聊仍待人验。
- 若真实新会话的模型上下文无法由当前自动化工具读取，验收会明确标为“由人新会话确认/未机验”，不以离线测试冒充实机。
