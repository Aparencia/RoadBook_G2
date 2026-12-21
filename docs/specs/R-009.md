# R-009 插件化：RoadBook 2G 作为 DSH 核心插件 + 两个可选 skill 扩展

状态：approved（2026-12-21；用户选择「批准 R-009，按单建设」）
来源：`IDEAS.md` 第 23 条
档位：L

## 一句话

把 RoadBook 2G 从「仓库里的 CLI 与磁盘流程」变成当前 DSH desktop profile 里可真实安装的本机插件：**一个核心行默认启用并持久加载，两个可选 skill 扩展（需求澄清、图导）可各自独立开关，关掉扩展不影响核心**。核心只注入指导，不拦截工具、不写目标项目、不建独立常驻服务。

## 现象

1. 截至 `v0.8.0`，2G 没有 `package.json`、插件入口或 DSH bundle：仓库里只有 `tools/` CLI、`cards/` 与 `design/`；当前 desktop profile 的 bundle 列表里没有 RoadBook 插件。离开 RoadBook 仓库，DSH 会话不会自动知道 RoadBook 流程，只能靠用户每次提醒或手打 skill。
2. R-008 用户明确指出：以前「只服务自己」是因为只开发 RoadBook 本身；之后必然要用 RoadBook 开发其他项目，宪法可以修改。当前 `AGENTS.md §6` 仍禁止「接其他项目、打包分发」，与本地插件化目标冲突，须单独一笔改边界。
3. R-007 图导、R-008 需求澄清已经是磁盘上的真实能力，但都不是可独立启停的 DSH skill；没有机制证明「核心持久生效、扩展关掉不连累核心、打开才多出能力」。
4. 用户要的方向是 v1 已验证过的形态——核心持续加载、扩展可选、plugin 驱动 skill；但 2G 不继承 v1 代码、49 卡或规则。v1 只能作行为对照：v1 有主行 + 可独立开关的子行（自动加载、技能分发、图册、Team、自进化）；本轮**只做核心持久加载 + 两个可选 skill**，不把图册/侧栏/审查自动闭环混入。

## 已知事实（2026-12-21 读运行环境与 DSH 安装版文档/接口）

- 当前运行 `DSH_PROFILE=desktop`，`DSH_PROFILE_DIR=C:\Users\Administrator\.dsh\profiles\desktop`；`cordis_inspect Runtime.getVersion` 返回 **`0.3.0-rc.4`**；desktop profile 已装 `dsh-better-sidebar@0.35.1`（后续图侧栏可用，但不在本单）。
- DSH bundle 的当前契约：包 `package.json` 声明 `dsh.bundle.patch`（`cordis.patch.yml`）并用 `exports` 暴露入口；`plugin_manager install_bundle` 安装本地包目录，profile 级生效、跨重启保留；Host 插件导出 `apply(ctx, config)`，资源用 `ctx.effect`/`ctx.on` 注册并清理。
- 当前 Host 接口已实查：`agent/pre-step` 是 waterfall `(payload, next) => Promise<PreStepDecision>`，返回 `{kind:'enter', messages}` 可保留/替换进入本步的消息；`ctx.skills.register(skill)` 可注册运行时 skill 并返回 disposer；`ctx.systemPrompt.section(section)` 可贡献常驻提示；`dsh-skill-filesystem` 的 `bundledSkillDir` 也可分发随包 skill。2G 选择不依赖私有包 import 的最薄做法：纯 Node ESM 插件 + 运行时注册 skill + `agent/pre-step` + `systemPrompt` 可选服务。
- DSH 的 skill catalog 按调用策略展示；未挂载的可选插件行不应留下同名 skill。运行时 skill 注册随插件上下文卸载而失效。
- v1 的 `roadbook/autoload` 采用技能正文注入 + 每轮常驻微提示 + 压缩 shadow 后重注；本单只借这些行为思想，代码、阈值、文案与测试全部重写。

## 目标

1. **一个可装的本机 bundle**：新增 `plugin/roadbook-2g/` 纯 Node ESM 包（无运行时第三方依赖），含 DSH 必需元数据、locale、原创图标、详情页与三个独立 Host 行：`roadbook-2g`（核心）、`roadbook-2g-clarify`（可选需求澄清）、`roadbook-2g-diagram`（可选图导）。
2. **核心持久加载**：核心行默认启用；注册核心 skill `roadbook`；在**所有 git 项目**的开发意图会话里自动把核心指导注入本回合，并每轮贡献极短 `[roadbook-2g]` 常驻提醒；已有可见核心指导不重复，用户手打 `/roadbook` 让路，上下文压缩把指导 shadow 掉后下次可重新注入；子代理默认不注入。
3. **两个真实可选扩展**：`roadbook-clarify` 与 `roadbook-diagram` 两个 skill 随包自包含，分别把 R-008 需求澄清与 R-007 图导变成可独立开关的扩展行；关闭某行后该 skill 从目录消失、核心注入不受影响；重新开启恢复。
4. **只指导，不拦截**：核心不注册 `tools/pre-execute`、不 deny/改写任何工具调用，不写目标项目文件，不读用户文本到共享日志；`gate`/回执/人裁仍靠仓库与命令行。
5. **真机可验证、可回退**：在用户批准后把本地 bundle 安装到当前 desktop profile，验证三行装载、两个可选行独立开关、核心保持 active，并记录真实宿主证据；卸载/关闭路径可恢复。
6. **边界入宪**：`AGENTS.md §6` 单独一笔改为允许本机 DSH 插件与用于本机其他项目，仍不对外发布/分发、不写独立常驻服务。

## 方案口径

### 1. bundle 与三行职责

| 行 id（Loader） | 包入口 | 默认 | 职责 | 关闭后 |
| :-- | :-- | :--: | :-- | :-- |
| `roadbook-2g` | `roadbook-2g`（`.`） | 启用 | 注册核心 skill `roadbook`；注册 `agent/pre-step` 注入器与 `systemPrompt.section` 极短常驻提示；暴露只读健康/版本元数据（不提供管理 UI） | 核心 skill、注入与常驻提示全部消失；可选扩展即使启用也不再由核心带动（核心是前置） |
| `roadbook-2g-clarify` | `roadbook-2g/clarify` | 启用（可独立关） | 仅注册可选 skill `roadbook-clarify`（R-008 协议与四包摘要/使用指引），供模型或用户按需调用 | 该 skill 不在目录；核心不受影响 |
| `roadbook-2g-diagram` | `roadbook-2g/diagram` | 启用（可独立关） | 仅注册可选 skill `roadbook-diagram`（R-007 六类选图、提问与「不画：理由」要点） | 该 skill 不在目录；核心不受影响 |

三个行都出现在 Plugin Manager 面板并带各自可辨的本地化标题/描述/图标；可选行默认开启是暂定默认（与 v1 面板「装了就有、可独立关」一致），用户可在面板或 profile patch 独立关闭，验收必须证明关闭/重新开启真实生效且互不连累。

### 2. 核心 skill 与两个可选 skill

- `skills/roadbook/SKILL.md`（核心，随包自包含，不依赖 cwd 是 RoadBook 仓库）：DSH 会话核心工作法——先读项目事实与用户目标；宽泛需求先澄清、写清可执行验收与非目标；小步实施、每步验证；建设后独立审查、must-fix 清零；人保留需求批准、must-fix 裁决、发布/装件等红线。若当前仓库有 `AGENTS.md`/`STATE.md`/`tools/flow.mjs`，按其事实源与命令走；没有时按同一流程手工留证据，**不声称目标项目已存在 2G gate 或回执工具**。
- `skills/roadbook-clarify/SKILL.md`（可选）：自包含 R-008 要点——需求分类、直通/标准/探索三档、每轮默认 ≤3 个决策问题附推荐默认、规则包兜底 + 当前 agent 追问 + 人裁决、合法借鉴/可视化确认/头脑风暴/原型按需、`## 澄清` 必填字段与四条硬条件。只在该行启用时可见。
- `skills/roadbook-diagram/SKILL.md`（可选）：自包含 R-007 要点——先选图再动手，六类阶段、每图回答什么问题/何时用、写下 `## 图示` 或「不画：理由」，图与实现一致，不为凑数全画。只在该行启用时可见。
- 扩展不自动注入提示词/不修改核心 skill 文本；它们只是进入 DSH 的技能目录，由模型按描述选择或用户显式调用（如 `/roadbook-clarify`、`/roadbook-diagram`）。核心 skill 可以一句话提示「如目录里存在这些可选 skill，可按需使用」，不复制其正文。

### 3. 核心持久加载行为（可判规则）

- **作用域（项目）**：会话当前工作目录位于某个 git 项目内才启用自动加载与常驻提示；项目根为最近含 `.git` 的祖先；家目录自身（dotfiles）不算项目根，找不到 git 根不注入。非 git 会话、纯聊天不因本插件多出任何文本。
- **触发（开发意图）**：核心行配置 `mode`，默认 `keyword`——用户本轮消息命中内置中英文开发意图词（如修 bug/实现/重构/审查/需求/插件/接口/测试/文档等），且未命中抑制词（如翻译/闲聊/天气/不用流程等）才注入核心 skill 正文；`always` 为该项目内任何用户消息都注入；`off` 为不注入且不贡献常驻提示。`keywords`/`suppressKeywords` 可配置覆盖，默认内置词表写入包文档。
- **只注一次且让路**：如果当前会话可见消息/表面已经包含本次核心注入标记（skill 正文内固定标记），不重复注入；用户本轮自己使用 `/roadbook` 或显式加载核心 skill 时让路；同一会话中插件内缓存只作派生，不写会话日志自定义事件类型。上下文压缩/可见面替换导致旧注入不可见时，下一个满足条件的 `agent/pre-step` 必须重新注入（不依赖「历史上注入过没有」）。
- **注入形态**：作为一条带固定标记的 `skill-invocation` 语义的额外 user 消息进入本步（保留原消息，不伪装成用户原话；`startsRequestSeries` 等现有字段由宿主/next 决定）；使用核心 skill 的完整正文；不截断、不拼接可选 skill 正文。
- **常驻微提示**：在 git 项目内每轮由 `systemPrompt.section` 贡献一条极短 `[roadbook-2g]` 提醒（≤300 字符；只提醒先读事实、走流程、人裁红线；不含整卡正文）；`mode: off`、非 git 项目或服务不可用时不贡献（返回空串/不注册为未运行）；服务缺失只降级该提示，不使核心注入与 skill 注册失败。
- **子代理默认不注入**：`includeSubagents` 默认 `false`；`origin` 为 `subagent` 或等价子代理标记的会话跳过注入（仍可显式调用 skill）。配置 `true` 才注入。
- **只读边界**：不写会话事件、不写目标项目、不建缓存文件/JSONL 日志/定时器/常驻进程；不调用 `tools/pre-execute`、不 deny 工具、不注册任何工具（不产生工具调用面）；仅读会话 cwd/可见面/用户消息与随包 skill 文本。
- **配置**：核心行至少支持 `mode`（`keyword`/`always`/`off`，默认 `keyword`）、`includeSubagents`（布尔，默认 `false`）、`banner`（布尔，默认 `true`）、`keywords`/`suppressKeywords`（可省略）；非法配置按宿主 Config 校验拒绝或回退文档化默认，不静默把核心禁掉。可选行无必需配置。

### 4. 包内结构（本单约定路径）

```text
plugin/roadbook-2g/
  package.json          # name=roadbook-2g, private, type=module, exports: . / ./clarify / ./diagram / ./locale/*.json / ./icon；dsh.bundle.patch；files 白名单
  cordis.patch.yml      # insert 三行（id/name/config；默认启用）
  index.js              # 核心 Host 插件 apply(ctx, config)
  clarify.js            # 可选扩展 Host 插件（仅注册 roadbook-clarify）
  diagram.js            # 可选扩展 Host 插件（仅注册 roadbook-diagram）
  lib/                  # 纯函数：git 根/触发词/去重/表面可见性/技能正文读取/版本；不依赖 DSH 私有包
  skills/roadbook/SKILL.md
  skills/roadbook-clarify/SKILL.md
  skills/roadbook-diagram/SKILL.md
  locale/zh.json、locale/en.json
  icon.svg、docs/DETAIL.md、README.md
```

实际实现可在不改变公共包名/行 id/可观察行为的前提下调整内部模块名；不引入第三方件、构建工具或安装脚本。`design/plugin.md` 留存宿主契约、三行图、生命周期、扩展接入方式与已知边界；`README.md` 增安装/启用/停用/配置/卸载用法。

### 5. 边界修改（AGENTS §6，单独一笔）

用户已明确宪法可为本机插件化修改。R-009 把 `AGENTS.md §6` 第一条从「本仓库现在只服务自己：不接其他项目、不打包分发、不写常驻服务。」改为：

> **自用优先：可作为本机 DSH 插件安装并用于本机其他项目；不对外发布或分发插件，不写独立常驻服务。**

其余两条（先小步后批量、判据宁少勿假）与 `PROCESS.md`、`gate`、回执 schema 不动。该修改单独一笔（不夹带实现），提交记录写明用户批准依据；README「当前没有的东西」随实现更新为「已有本机 DSH 核心插件，无对外发布」。

## 验收

### 1. bundle 结构、清单与元数据（离线可跑）

- `plugin/roadbook-2g/package.json` 存在：`name:"roadbook-2g"`、`private:true`、`type:"module"`、`dsh.bundle.patch` 指向 `./cordis.patch.yml`，导出 `.`、`./clarify`、`./diagram`、`./locale/*.json`、`./icon`；`files` 覆盖全部运行时文件/skill/locale/icon/docs；无 `dependencies`/`devDependencies`/安装脚本/第三方运行时导入（除 Node 内置与相对路径）。
- `cordis.patch.yml` 的 `insert` 恰含三个独立行 `roadbook-2g`、`roadbook-2g-clarify`、`roadbook-2g-diagram`，分别指向包根与 `roadbook-2g/clarify`、`roadbook-2g/diagram`，行 id 不与现有 profile 冲突，默认启用。
- `locale/zh.json`、`locale/en.json` 有对应插件标题与说明（中英不同、不是模板占位）；`icon.svg` 是有效原创矢量图且 ≤256 KiB；`docs/DETAIL.md` 写清功能、用法、限制。包内 README 写清安装、配置项、启用/停用/卸载与只读/不拦截边界。
- 逐行 `import()` 三个入口均为无副作用模块（apply 前不注册/不写盘/不读用户文件）；插件入口只用 `apply(ctx, config)` 形态，不 import DSH 私有包路径。

### 2. 核心 skill 与自动加载（先写会失败的红，再实现转绿）

新增 `tools/test/plugin-*.test.mjs`（计入 `node --test tools/test/`），用最小假 `ctx`/假 session surface 对齐上面实查的 Host 契约，至少覆盖以下矩阵（正反控都要）：

- **注册/清理**：核心 `apply` 恰好注册 `roadbook` 运行时可调用 skill（名字 kebab、模型与用户可调用、正文含固定注入标记）、一个 `agent/pre-step` 监听、一个 `systemPrompt.section`（或等价可选服务注册）、并返回/绑定正确 disposer；dispose 后重新调用同一 fake ctx 不残留 skill 或重复注入。
- **项目判定**：临时真实 git 目录（含嵌套子目录）命中；非 git 临时目录不注入、常驻 section 返回空串；家目录自身有 `.git` 的夹具不当作项目根；不存在的 cwd 安全跳过不抛。
- **意图判定**：`mode:keyword` 下代表性开发请求（修复 bug、实现功能、审查改动、加插件/接口、写测试、处理需求等）注入；非开发闲聊/翻译/「不用流程」的抑制词不注入；`mode:always` 在 git 项目任意用户消息注入；`mode:off` 不注入且常驻空串；自定义 `keywords`/`suppressKeywords` 覆盖生效；缺省/非法配置行为符合文档（非法不给假绿）。
- **去重/让路/抗压缩**：首轮无可见注入 → 注入一条带标记的核心 skill 正文并保留原消息（不丢原 user 消息）；同会话下次可见面已有标记 → 不重复；用户本轮 `/roadbook` → 不让自动加载重复；把表面改成无标记（模拟压缩 shadow）→ 再次注入；不同会话互不串状态；子代理默认跳过、`includeSubagents:true` 注入。
- **只指导不改写**：核心不注册/不调用 `tools/pre-execute`、不注册任何工具、不 deny/改写工具；不调用 `fs.writeFile*`/不写目标项目/不建缓存；用户消息文本不出现在任何写盘调用里（假 ctx 记录所有调用即可断言）。
- **常驻提示**：有 cwd 的 git 会话返回极短 `[roadbook-2g]` 文本（非空、≤300 字符、不含整篇 skill）；非 git / off / banner=false 返回空串；`systemPrompt` 服务不可用或抛出时仅不贡献提示，skill 注册与 pre-step 注入仍工作。
- **可选 skill 内容**：`roadbook-clarify` 包含三档（直通/标准/探索）、每轮 ≤3 问、`## 澄清` 硬条件、四包名称与按需探索手段；`roadbook-diagram` 包含六类阶段、先选图/不画写理由、`diagram.mjs` 与按问题选图；两份正文自包含、不引用只有 RoadBook 仓库才存在的相对文件为唯一依据。

### 3. 两个可选扩展真正独立

- 用假 ctx 分别只 apply `clarify.js` → 只注册 `roadbook-clarify`（不注册核心监听、不注册 diagram、不产生系统提示/注入）；dispose 后该 skill 注册被精确撤销；再 apply 恢复；`diagram.js` 同理只注册 `roadbook-diagram`。
- 三个入口任意组合 apply：核心始终只注册 `roadbook` + 注入/提示；开/关 optional 不改变核心注册数量、skill 正文、注入次数与提示内容；核心 `apply` 绝不注册两个可选 skill。
- 包内三份 SKILL.md 正文互不相同且不互相加载；可选 skill 禁用后目录中不出现同名项。

### 4. 真实 DSH 宿主验证（用户批准后执行；环境事实：desktop profile / DSH 0.3.0-rc.4）

- 用 `plugin_manager install_bundle` 以 `plugin/roadbook-2g` 的绝对路径安装到当前 desktop profile，读取返回的 `application`（必须 applied/已生效或等价成功）与警告；`plugin_manager list_plugins` 能列出三行并显示 active/enabled，`cordis_inspect Config.listConfigs` 能读到 `roadbook-2g` 的条目/配置（或宿主当前等价只读接口）。
- 通过 `plugin_manager set_plugin`（或宿主等价独立开关）**分别**关闭 `roadbook-2g-clarify`、`roadbook-2g-diagram` 并读回行状态；核心行保持启用/active；重新开启后恢复。记录每次调用的实际返回与行状态，不拿离线测试代替真机结果。若插件管理器按行 id/包名有差异，以实际返回的精确标识为准并记录。
- 至少完成一次本地包的重载/重新启用验证（HMR 或 `set_plugin enabled:true` 触发 profile recomposition），并保留最终恢复状态（三行默认启用）；如果实际执行卸载重装，需记录 profile 无 RoadBook 残留再重装成功。
- 真实新会话的开发意图自动注入：在真实 desktop 会话（优先用新会话）里验证核心 skill 与 `[roadbook-2g]` 提示确实进入模型上下文/产生预期行为；若工具环境无法自动读取真实会话注入，必须在审查单/STATE 写明「离线契约已证、真机装载已证、真机会话效果未机验/由人新会话确认」，不能宣称已实测。把可行的真实输出（会话事件、日志或人验收原话）留证。
- 真机验证后不把 profile 改坏：最终三行启用或按用户明确选择的状态，记录卸载/恢复方法。安装/开关是用户批准范围内的桌面 profile 变更，不写入仓库。

### 5. 宪法边界、文档与流程

- `AGENTS.md §6` 按第 5 节精确措辞单独一笔修改，提交信息记批准依据；其他骨架文件（`PROCESS.md`、`tools/gate.mjs`、回执/发布检查）零改动。`README.md`、`design/plugin.md`、`plugin/roadbook-2g/README.md` 与脚本/实现一致，列出配置、安装/停用/卸载、非目标；旧「没有 DSH 插件」表述更新。
- 新增测试先红后绿（记录真实失败）；原有 111 条测试不改仍绿，gate tests 总数增加并全绿；每批走 `node tools/receipt.mjs stage/commit`，`Roadbook-Card: R-009`、`R-009.n`，提交前后真实 gate 读数；独立子代理只读审查，must-fix 人裁清零后按发布清点交付 v0.9.0 与记录。
- 竖切验收：另一个普通 git 临时项目（不是 RoadBook 仓库）也能被核心 pattern 判定为项目并注入/提示；在 RoadBook 仓库内仍能按现有 `flow`/`gate` 事实源工作。不要求把 2G 的 gate/回执脚本自动复制进目标项目（非目标）。

## 非目标

- 不做图侧栏/图册/HTML 渲染/导出（R-010 方向）；不引入 Mermaid 渲染库或任何第三方包。
- 不做审查自动触发、多轮自动修复闭环、subagent 自动调度（后续需求）；核心只注入指导，不自动执行审查。
- 不做动作闸：不注册 `tools/pre-execute`、不 deny/改写工具、不自动阻止未读卡写盘；不自动修改用户/目标项目文件；不建独立常驻服务、数据库、遥测 JSONL 或定时器。
- 不把 2G 的 `gate`/回执/卡库/49 卡迁移进任意目标项目，不承诺在非 RoadBook 项目里已有 `tools/flow.mjs`；本单只提供可持久加载的流程 skill 与可选澄清/图导 skill。
- 不对外发布 npm/插件市场/远端仓库，不接第三方项目托管，不改 `PROCESS.md`/gate/回执/发布检查；不迁 v1 源码、文案或规则；不动 R-006/R-007/R-008 旧残余（留 IDEAS）。
- 不默认关闭可选扩展，不把可选行做成空开关；核心与两个可选扩展均须真实可观察。不做管理后台/自定义 UI 页。

## 图示

需求/集成阶段画一张三行与加载路径草图，帮助确认核心/扩展/宿主的边界；实现细节与调用图在批准后按建设阶段补。

```mermaid
flowchart LR
  subgraph HOST["DSH desktop profile · 0.3.0-rc.4"]
    P["Plugin Manager / Loader"]
    subgraph CORE["roadbook-2g 核心行（默认启用）"]
      S["ctx.skills.register('roadbook')"]
      H["agent/pre-step 注入器"]
      B["systemPrompt.section 极短常驻提示"]
    end
    subgraph OPT["可选扩展行（各自默认启用，可独立关）"]
      C["roadbook-2g-clarify → skill roadbook-clarify"]
      D["roadbook-2g-diagram → skill roadbook-diagram"]
    end
    T["工具调用：不拦截、不改写、不新增"]
  end
  P -->|"install_bundle / 独立启用停用"| CORE
  P -->|"install_bundle / 独立启用停用"| OPT
  H -->|"git 项目 + 开发意图 + 可见面无旧注入"| M["加入核心 skill 消息"]
  B -->|"git 项目且 mode != off"| Q["每轮 [roadbook-2g] 微提示"]
  C -.->|"仅目录可见，不自动注入"| K["skill 目录 / 用户显式调用"]
  D -.-> K
  T -. "核心不触碰" .- CORE
```

- **画**：以上三行加载路径草图，回答「核心/可选扩展分别由谁加载、会不会拦截工具」。
- **不画 ER/表结构图**：无数据库，插件无自有持久数据（仅宿主 profile 配置）。
- **不画侧栏 UI 线框与业务类图**：本轮无新管理界面、无领域类层次；部署细节以 DSH profile 真实安装记录为准，不抢画部署图。

## 澄清

- 类型：插件/集成（主）；CLI/流程（次）
- 澄清模式：探索（通用包 + plugin-integration 包 + 参考资料核对 DSH 安装版接口；启用合法借鉴/竞品调研看 v1 行为；未启用独立原型/问卷生成）
- 启用：通用包、插件/集成包、DSH 宿主能力实查（运行版本/服务/事件）、v1 只读行为对照；未启用：新 UI 原型、外部竞品爬取（内部参考 v1 足够）、头脑风暴发散

### 已知事实

- 当前运行 DSH `0.3.0-rc.4`、desktop profile；已有 `dsh-better-sidebar@0.35.1` 等 profile 插件，bundle 列表无 RoadBook；`AGENTS.md §6` 仍是只服务自己。
- `plugin_manager`/`cordis_inspect` 可读 profile 与运行接口；本地 bundle 装/启停/卸载由官方入口执行；Host 行可分别启用/停用。
- v1 使用主插件 + 五子行与自动加载，但 2G 不搬代码、卡与规则；R-007/R-008 已发布为磁盘能力，尚无 DSH 插件。

### 已问已答

- **问：RoadBook 以后是否需要用于其他项目，§6 是否可改？** → 答：以前只服务自己是因为只开发 RoadBook 自身，之后必然要用它开发其他项目，宪法可以修改。
- **问：R-009 第一版范围？** → 答：DSH 自用核心插件 + 可选扩展试点；一次做核心+两个可选扩展（需求澄清、图导），不把侧栏/审查自动闭环混入。
- **问：持久加载按什么口径验收？** → 答：所有 git 项目 + 开发意图自动加载，抗上下文压缩；每轮有极短常驻提醒；手打 `/roadbook` 让路。
- **问：是否做动作闸拦截？** → 答：只注入指导，不拦截工具；后续另议。
- **问：先取哪个扩展？** → 答：R-008 需求澄清与 R-007 图导两个都先做成独立可选 skill。
- **问：用户对插件操作/边界还有何授权？** → 答：可在 main 上小步提交；宪法可改，但具体条文按红线单独一笔；安装到当前 profile 的真机验证在需求批准时一并授权。

### 采用假设（随需求一起批）

1. **默认状态**：核心行与两个可选行安装后默认启用（与 v1 面板一致，用户可独立关闭）；验收须真实关闭/重新开启证明互不连累。
2. **单核心行**：一个核心行负责注册 skill、注入与常驻提示；不拆 v1 式 `skills`/`autoload` 两行，减少「关一行就断核心」的耦合面；以后可增独立扩展行。
3. **运行时注册而非独立 skill-filesystem 行**：核心/可选 skill 由各自 Host 行用 `ctx.skills.register` 注册，随行卸载清理；不依赖用户项目里存在 skill 安装目录，不修改 profile 文件。
4. **核心 skill 自包含**：在非 RoadBook 的 git 项目只提供流程指导，不携带 2G 的 gate/回执工具；RoadBook 仓库内使用现有 `flow`/`gate` 等事实源。
5. **不写遥测**：不建观测/日志文件，不把用户消息或路径写到共享盘；验证靠离线测试、真实宿主插件状态/接口与必要的新会话实测。
6. **真机边界**：本地 bundle 安装与独立开关必须真实执行；若当前工具无法自动读取真实新会话的模型上下文，须如实标「由人新会话确认」或「未机验」，不冒充实测；完成不依赖假装读取模型私有状态。
7. **§6 新措辞**按第 5 节原文；插件安装归 DSH profile 变更，不改仓库外其他用户项目。

### 待决

- 无（影响范围/验收/边界的决定已收口；内部纯函数命名、默认关键词表、图标样式在建设时定，不改变验收；真机新会话读取能力在建设中验证，读不到按假设 6 如实记，不改为需求范围）。

## 竖切验收

R-009 发布只证明本机插件能装、核心能按规则注入并抗压缩、两个可选 skill 能独立开关。真正的价值在下一轮：用插件自动加载的 `roadbook` 核心指导启动一个**非 RoadBook 仓库的普通 git 项目**开发任务，观察模型是否不再需要用户提醒就按流程先问清/小步实现/留证据；再按需打开 `roadbook-clarify`/`roadbook-diagram` 验证它们真的帮上忙。没有这次真实使用，不宣称「用 RoadBook 开发其他项目」已整体达成。

## 取卡

- `2-1 需求澄清` + `design/requirements/plugin-integration.md`：批准前已用；用「宿主/版本、核心与独立开关、持久边界、失败隔离、真实宿主验收」逐项澄清，产出 R-009 的三行职责、自动加载矩阵、真机验收与「只注入不拦截」范围。
- `2-2 需求范围`：把澄清结果收成 5 条可判验收与非目标；明确 §6 单独一笔、真机新会话读不到时如实标未机验、不把离线单测冒充宿主实测。
- `4-1 分批编码`：建设主卡。先写会失败的插件契约/自动加载测试，再实现纯函数与 Host 入口；先离线全绿再装真机；一批一笔经 `receipt.mjs stage/commit` 与真实 gate；不为变绿放松断言。
- `4-2 代码审查`：建设后交未参与实现的独立子代理，只读需求、diff、实跑与真机安装证据；重点查只读承诺、去重/抗压缩、可选行独立清理、技能正文质量、bundle 元数据/清单、§6 是否单独一笔。
- `5-1 归档（交付）`：must-fix 清零并获人放行后取；把插件宿主契约、行图/生命周期与后续扩展接入方式留在 `design/plugin.md`/`docs/decisions/`，CHANGELOG 记用卡与真机验证结果，过程文档按清点删除。
