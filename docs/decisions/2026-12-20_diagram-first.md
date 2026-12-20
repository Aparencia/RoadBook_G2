# 2026-12-20 · 图导：按阶段选图，让图与实现互相核对（R-007）

状态：已采纳（R-007 图导；待随 v0.7.0 发布归档）｜ 来源：用户意图「在软件开发过程中尽可能使用图」与六类阶段示例；需求单 `docs/specs/R-007.md`（随发布清点删除，历史可回查）｜ 审查：独立审查单随发布清点删除，历史可回查

## 背景

RoadBook 2G 已有阶段入口 `flow` 与四张流程卡，但没有任何图示指引：不知道某个阶段该考虑哪些图，也没有地方记录「为什么画 / 为什么不画」。用户不提，图就容易从流程里消失；只靠提醒，则换个会话就丢。

同时，图很容易变成装饰或形式主义：把所有类型都画一遍，或让机器数「有几张图」并不能证明图有用。R-007 要让图成为**可发现、按阶段触发、可审查**的默认动作，同时把机器判不了的部分留给人。

## 决策

1. **一份目录，一条只读入口**：`tools/lib/diagrams.mjs` 是唯一数据源，按用户给的六类收录图；每项写 `question`（回答什么问题）与 `when`（何时优先用）。`node tools/diagram.mjs` 只做查看与筛选，不读需求单、不画图、不渲染、不写盘。
2. **RoadBook 阶段映射固定、共享**：`需求→需求/分析`；`取卡→六类全部`；`建设→总体架构、详细程序、面向对象、数据库、测试维护`；`审查/已交付→测试/维护辅助`（审查同时复核建设图与实现）。`diagram --stage` 与 `flow` 调用同一份映射，不各维护一套。
3. **把提示放在人会看见的地方**：`flow --card R-xxx` 的文本多一行 `图：…`，`--json` 多 `diagrams` 数组；原字段语义与阶段判定不变，`flow` 仍只读。
4. **把取舍变成证据，而不是新门禁**：需求单新增 `## 图示`。有实际内容（图、解释或「不画：理由」）→ `flow` 的 `have` 含「图示取舍」；缺失、仅纯标题/加粗标签、仅 HTML 注释或空代码围栏 → 进 `missing`。它不改变阶段、不让 `gate` 变红；机器只核对「做过取舍记录」。
5. **四张卡闭环**：`2-2` 报批前选图；`4-1` 让图随结构/行为/测试变化同批更新；`4-2` 对照图与 diff/代码/测试，失真与误导要列 finding；`5-1` 把复用图与结论上移到决策/设计文档并在 CHANGELOG 回流。
6. **不引入第三方渲染器**：图首选 Markdown 里的 Mermaid 源码，配合表格/树/ASCII；随 git 可 diff。未实际渲染就写未渲染，不把「源码在」说成「视觉验收通过」。

## 图 1 · 系统架构/组件图

回答：图导由哪些部件组成，事实从哪里读，契约测试碰哪些入口？

```mermaid
flowchart LR
  subgraph CLI["命令入口 tools/"]
    DG["diagram.mjs<br/>--phase / --stage / --json"]
    FL["flow.mjs<br/>文本 + --json"]
  end
  subgraph LIB["库 tools/lib/"]
    CAT["diagrams.mjs<br/>PHASES / STAGE_PHASES / STAGE_HINTS"]
    FLOW["flow.mjs<br/>buildFlow / hasDiagramDecision"]
    G["git.mjs<br/>git / repoRoot / resolveCommit"]
    TR["trace.mjs<br/>findVersion / readRepo"]
  end
  subgraph BUILTIN["Node 内置模块"]
    NP["node:path<br/>解析 --cwd 与路径"]
    NF["node:fs<br/>读过程文件与卡"]
  end
  subgraph FACTS["仓库事实（只读）"]
    DOC[("docs/specs、docs/reviews、STATE、IDEAS<br/>过程文档与状态")]
    CARDS[("cards/<br/>阶段候选卡")]
    HIST[("git 历史 / tag / CHANGELOG")]
  end
  subgraph TEST["契约测试 tools/test/"]
    T1["diagram.test.mjs<br/>目录 / 筛选 / 边界 / 只读"]
    T2["flow-diagrams.test.mjs<br/>阶段提示 / 图示取舍 / 历史不回归"]
    T0["原 88 条测试<br/>不改"]
  end

  DG --> CAT
  FL --> FLOW
  FL --> CAT
  FL --> G
  FL --> NP
  FLOW --> CAT
  FLOW --> G
  FLOW --> TR
  FLOW --> NF
  FLOW --> NP
  FLOW --> DOC
  FLOW --> CARDS
  TR --> G
  G --> HIST
  T1 -->|"spawn CLI"| DG
  T2 -->|"spawn CLI"| FL
  T2 -->|"spawn CLI"| DG
  T0 -.->|"回归 CLI"| FL
  T0 -.->|"import loadCards 等"| FLOW
```

边界：全链路单进程、本地 Node，无数据库、无网络、无常驻服务；`diagram` 不写任何文件，`flow` 只读仓库。

## 图 2 · 时序图（一次 flow 调用）

回答：`node tools/flow.mjs --card R-007` 怎样把阶段事实变成图提示？

```mermaid
sequenceDiagram
  actor U as 使用者 / 开发 agent
  participant CLI as tools/flow.mjs
  participant LIB as lib/flow.mjs
  participant CAT as lib/diagrams.mjs
  participant REPO as docs / cards / git

  U->>CLI: flow --card R-007 [--json]
  CLI->>CLI: parseArgs；需求号格式；assertGit / repoRoot / resolveCommit
  CLI->>LIB: buildFlow(root, "R-007")
  LIB->>REPO: readLatestDoc(spec)、readLatestDoc(review)
  LIB->>REPO: releaseOf → git tag / readRepo / findVersion
  REPO-->>LIB: spec / review 文本、版本事实
  LIB->>REPO: readStateOrIdeas：读 STATE；未命中再读 IDEAS
  REPO-->>LIB: 状态与提及结果
  LIB->>LIB: approved；hasTakeCards；hasDiagramDecision；派生 stage / next / have / missing
  LIB->>REPO: loadCards(root) 读 cards/
  REPO-->>LIB: 候选卡（按 stage 过滤）
  LIB->>CAT: phasesForStage(stage)
  CAT-->>LIB: 图类对象（与 diagram --stage 同源）
  LIB-->>CLI: payload（含 diagrams 与原字段）
  alt 文本输出
    CLI->>CAT: 取导入的 STAGE_HINTS[stage]
    CLI-->>U: 原字段 + 一行「图：…」
  else --json
    CLI-->>U: 一行 JSON（原字段 + diagrams）
  end
```

`diagram.mjs --stage` 更短：`parseArgs → phasesForStage(stage) → 文本 render 或 JSON {ok, stage, phases}`；未知阶段退出 2，不写盘。

## 图 3 · 状态图（图在开发循环里怎么走）

回答：从看到阶段到图被留存，中间经过哪些判断，哪里回退？

```mermaid
stateDiagram-v2
  state "看阶段：flow 的「图：」行 或 diagram --stage" as Look
  state "选图：读 question 与 when" as Pick
  state "有信息增益？" as Ask
  state "画图：Mermaid / 表格 / 树" as Draw
  state "写不画：理由" as Skip
  state "落盘：需求单 ## 图示 / 设计文档" as Store
  state "对照代码与测试" as Check
  state "修订图或实现" as Fix
  state "上移留存：docs/decisions / design" as Keep
  state "圈内收口：随过程文档清点" as Done

  [*] --> Look
  Look --> Pick: 知晓适用类别
  Pick --> Ask: 先问要回答的问题
  Ask --> Draw: 有
  Ask --> Skip: 无或不适用
  Draw --> Store
  Skip --> Store
  Store --> Check: 进入建设与审查
  Check --> Fix: 图与实现不一致
  Fix --> Check
  Check --> Keep: 一致且有复用价值
  Check --> Done: 一致但仅本圈需要
  Keep --> [*]
  Done --> [*]
```

缺 `## 图示` 时 `flow` 只在 `missing` 报缺口，不会强迫走 `Draw`；`Skip` 与 `Draw` 同样算做过图示取舍。

## 图 4 · 判定表

回答：遇到什么信息缺口时，优先取哪种图？最后一行是「不画」的判定。

| 编号 | 条件：当前主要缺口 | 动作：优先取 | 搭配 / 备注 |
| :--: | :-- | :-- | :-- |
| D1 | 角色、目标、系统边界有分歧 | 用例图 | 同时有数据边界问题再加 DFD；无分歧不单独画 |
| D2 | 输入、输出、数据存储、外部接口不清 | 数据流图（DFD） | 出现长期保存的数据关系再加概念 ER 图 |
| D3 | 模块边界、依赖方向、运行位置不清 | 系统架构图 / 模块结构图 | 多节点、多服务才加部署图；组件契约不清用组件图 |
| D4 | 对象间消息顺序、失败返回不清 | 时序图 | 连接关系比时间顺序更关键时改协作图/通信图 |
| D5 | 生命周期、状态迁移或并行流程不清 | 状态图 / 活动图 | 一个对象重状态用状态图；跨角色流程用活动图 |
| D6 | 条件组合多、规则容易漏分支或冲突 | 判定表 | 规则可自然分层用判定树；组合多时与判定表互校 |
| D7 | 实体关系不清 / 物理库表约束不清 | ER 图 / 数据库表结构图 | 逻辑模型与物理结构分开；无数据库两者都不画 |
| D8 | 改动影响面或白盒覆盖路径不清 | 调用图 / 控制流图 / 程序依赖图 | 影响面用调用图；路径覆盖用控制流图；切片用依赖图 |
| D9 | 没有上述缺口，文字或一张表已更清楚 | **不画** | 在需求单 `## 图示` 写「不画：理由」，不凑装饰图 |

## 图 5 · 调用图（命令、库与测试）

回答：两个 CLI 依赖哪些库、测试从哪里进入、原测试回归哪条链？

```mermaid
flowchart TB
  F["tools/flow.mjs<br/>main / flowLines"]
  D["tools/diagram.mjs<br/>main / render"]
  B["lib/flow.mjs<br/>buildFlow / hasDiagramDecision"]
  C["lib/diagrams.mjs<br/>PHASES / phasesForStage / STAGE_HINTS"]
  G["lib/git.mjs<br/>git / repoRoot / resolveCommit"]
  T["lib/trace.mjs<br/>findVersion / readRepo"]
  P["node:path<br/>CLI 解析 --cwd"]
  FS["node:fs / node:path<br/>库内读文件、拼路径"]

  FT["tools/test/flow-diagrams.test.mjs"]
  DT["tools/test/diagram.test.mjs"]
  OLD["原 88 条测试<br/>flow.test.mjs 等"]

  F --> B
  F --> C
  F --> G
  F --> P
  B --> C
  B --> G
  B --> T
  B --> FS
  T --> G
  D --> C
  DT -->|"spawn"| D
  FT -->|"spawn"| F
  FT -->|"spawn"| D
  OLD -->|"spawn CLI"| F
  OLD -->|"import loadCards"| B
```

## 不画的候选与理由

图不是越多越好；以下候选在 R-007 中明确不画，避免装饰和重复视图：

| 候选图 | 决定 | 理由 |
| :-- | :--: | :-- |
| UML 类图 | 不画 | 实现是 ESM 模块导出的函数、冻结纯对象目录与少量内部错误类（如 `class UsageError extends Error`），没有领域模型类层次或需要建模的继承/多态关系；结构由架构图与调用图回答。 |
| 对象图 | 不画 | 没有复杂对象实例关系或需要快照的可变对象图；图目录是静态常量。 |
| 协作图/通信图 | 不画 | 调用是单进程同步函数调用，时序图与调用图已表达顺序和依赖，不重复画等价视图。 |
| ER 图（实体-关系图） | 不画 | 图导不接数据库，没有持久化实体、关系或基数约束；知识目录是 JS 常量，事实在 git。 |
| 数据库表结构图 | 不画 | 没有数据库、表、列、主外键或索引；不为了填满类别虚构库表。 |
| 部署图（总体架构、面向对象两处收录） | 不画 | 只有本地 Node CLI，单机单进程，没有服务器、容器或节点间通信；部署位置不改变设计决定。 |
| 模块结构图（单列） | 并入图 1/图 5 | 模块拆分与依赖已由系统架构/组件图和调用图共同回答，不另画一张同信息的图。 |
| 组件图（单列） | 并入图 1 | 图 1 用组件边界表达 CLI、库、仓库事实与测试，不再单列重复组件图。 |
| HIPO 图 / 层次图 | 不画 | 没有待对齐的层次式功能分解或上下级包含关系；命令→库→文件的调用关系已由调用图说清。 |
| N-S 图（盒图） / PAD 图（问题分析图） | 不画 | 没有需要专门表达嵌套结构化控制流或问题分解的算法；CLI 逻辑短小，直接读代码已足够，不硬套盒图或问题分析图。 |
| 程序流程图 | 不画 | CLI 的控制流短小直白（参数循环、帮助提前返回、未知参数退出 2、文本/JSON 分支），代码即最短说明；时序图只画成功主链路，不拿它冒充程序控制流。若分支继续增多再补。 |
| 活动图（详细、面向对象两处收录） | 不画 | 图导是本地同步短链路，没有并行分叉或跨角色工作流；状态图已表达开发循环，再画活动图只重复同一条单线流程。 |
| 判定树 | 不画 | 规则用判定表穷举与互校更清楚；没有需要逐层收窄的树形决策。 |
| 控制流图 / 程序依赖图 | 不画 | 本次没有复杂环路/切片需求；测试用真实正反控与实跑输出取证，影响面由调用图说明。 |

需求单 `## 图示` 中另已说明：需求阶段画用例图与上下文 DFD，不画 ER 图（无持久化数据）。数据库设计、面向对象设计整类均不适用于本需求。

## 被否方案与复活条件

- **先做图渲染/自动生成工具**：范围会膨胀成渲染器与第三方件，且不能保证图画得有价值；先验证流程触发与取舍。若后续频繁需要把 Mermaid 导出成评审图片，再单独立项评估渲染方案。
- **把「至少有几张图」加进 gate**：会鼓励凑图，机器也判不了图与实现一致；只保留非门禁的 `missing` 提示。若实践证明缺少记录导致图系统性消失，再由人决定是否升级流程卡或判据。
- **把完整目录复制进指南与卡片**：多处复制容易与命令输出漂移；指南只写选图原则并指向 `diagram.mjs`。若离线文档必须自含目录，再考虑由命令生成并校验同步。
