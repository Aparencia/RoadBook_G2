# R-007 独立审查（最终复检单 · 第三轮）

- 审查者：`reviewer`（独立子代理，未参与实现）
- 日期：首轮 2026-12-20 17:24:55；第二轮 18:00:54；第三轮 18:17:33（均为 Asia/Shanghai，2026-12-20）
- 仓库／分支：`D:\Code\RoadBook_2G`／`test/R-007-diagrams`
- 起点：`8176285094ca5de9ab2794f23a64425b57f98901`（main，R-006.8）
- 首轮审查头：`c7b5073c43bbbfbd5959d03d590dba7e6d44dc25`（R-007.7）
- 第二轮审查头：`9eff13bebbe9af3eaff3acf63502187f22f77938`（R-007.10）
- **最终复检头：`406a212222b98e1b82497a7f187bb72632d32498`（R-007.11）**
- 最终完整范围：`git diff 8176285..406a212`，16 个文件、+1441 / -13、11 笔提交；`HEAD` 共 70 个提交
- 首轮范围：`git diff 8176285..c7b5073`（16 文件、+1266 / -12、7 笔）；第二轮增量 `git diff c7b5073..9eff13b`（7 文件、+136 / -43、3 笔）
- **第三轮增量**：`git diff 9eff13b..406a212`，仅 `tools/lib/flow.mjs`、`tools/test/flow-diagrams.test.mjs` 两个文件，+100 / -19，一笔 `406a212`（R-007.11）
- 审查依据：`docs/specs/R-007.md`、完整 diff、`AGENTS.md`、`PROCESS.md`、`cards/4-2-代码审查.md`、用户给出的门禁与执行事实。第一、二轮记录原文保留在文末，供追溯。
- 只读取证：真实仓库只写本审查单；三轮变异分别在 `%TEMP%\rb-r007-review-101a0fc7`、`%TEMP%\rb-r007-rereview-f010b8b9`、`%TEMP%\rb-r007-round3-5c926a17`，三个临时克隆均已删除；未改真实仓库的索引、HEAD、tag 或其它文件，未 add/commit。第三轮开始与结束时真实仓库唯一改动都是未跟踪的本审查单。
- 限制：仓库没有 Mermaid/Graphviz 等渲染器，三轮都**没有做视觉渲染验证**，只核对源码、参数、文件与运行事实；图的观感、清楚度与是否值得画留给人判。

## 最终结论（第三轮复检）

**通过。** 最终 still-open 计数：must-fix **0**、should **0**、nit **1**（仅第三轮新记的 F9 残余建议，**非阻断**；若人裁无需处理，可按 0 / 0 / 0 收口）。

首轮 F1–F6（2 must、2 should、2 nit）已全部关闭；第二轮 F7（should：字数/标点启发式误拒短正文又放过长加粗句号与空表）和 F8（nit：长标题缺独立负控）在 R-007.11 **均已关闭**。第三轮只针对增量 `9eff13b..406a212`，未发现新 must-fix 或 should；只见一个可选语法边界 F9（无外侧管道的空 Markdown 表会绕过表格判定），不阻断交付。是否要求再改 F9 由人裁。

### F7 / F8 核销表（第三轮）

| ID | 上轮位置／级别 | 第三轮状态 | 核销依据 |
| :-- | :-- | :-- | :-- |
| F7 | `tools/lib/flow.mjs:132`／should | **已关闭** | R-007.11 删掉 8/24 字阈值与标点打分，改为剔标题/分隔线/目录图名/整行空标签/空壳表，其余非空正文算写过取舍（`:111–177,180–225`）。直接探测上轮点名六类全部修正：`- 不画，无数据库。`、`无数据库。`、未围栏 `A --> B` → true；`**…长标签。**`（句号在加粗内）、仅表头/分隔线空表、`\| \| \|` → false；原正反例与数据行表仍正确，详见下表。 |
| F8 | `tools/test/flow-diagrams.test.mjs:182`（上轮行号）／nit | **已关闭** | 新夹具 `longHeading`（现 `:58–60`，>24 字）加入负例列表 `:201`。独立临时克隆删除标题正则（现 `tools/lib/flow.mjs:136`）后，过滤测试 exit 1 真红；未改夹具时首个红灯是 `headingOnly 不应算已有`，只保留 `longHeading` 时红灯是 `longHeading 不应算已有`。当前代码 `headingOnly=false`、`longHeading=false`，标题负控已独立。 |

## 第三轮增量复检

### 范围、只读与回执

- `git diff --name-status 9eff13b..406a212` 仅 `M tools/lib/flow.mjs`、`M tools/test/flow-diagrams.test.mjs`；`git diff --check` 无输出。无新增文件、无新依赖（`flow.mjs` 原先已从 `diagrams.mjs` 导入 `phasesForStage`，现在同一 import 多取 `PHASES` 用于从唯一目录派生图名标签）、无写盘、无文档越界。硬规则/gate/回执 schema/发布检查/原 flow 与 release 测试相对起点的 diff 仍为空。
- 唯一新回执：`406a212`，`Roadbook-Card: R-007`、`Roadbook-Batch: R-007.11`、`Roadbook-Anchor: 9eff13b…`（精确等于父）、`Roadbook-Scope-Sha: df708bf62ded`（独立按两路径集合重算一致；与 R-007.8/.9 同值合法，都是同一对路径）、`Roadbook-Gate: gate=0;tests=99/99;receipts=69/69`。`node tools/verify.mjs --range 9eff13b..406a212 --json` → exit 0，`ok:1,warn:0,red:0`；完整范围 `8176285..HEAD` → `ok:11,warn:0,red:0,total:11`，11 笔全绿。
- 父提交 `9eff13b` 可达回执 69，本笔提交前 `receipts=69/69` 对账相符；本笔后 HEAD 计 70，与审查者 gate 的 `70/70` 相符。测试仍为 99 条（只扩充既有测试函数内的夹具列表，未新增 `test()`），`tests=99/99` 与提交前工作树/最终头实跑一致。Card/Batch 连续至 R-007.11；工具生成与否仍不可机器证明，未发现可疑项。
- 真实仓库 `main` 仍 `8176285`、HEAD `406a212`、分支 `test/R-007-diagrams`；仍只有 6 个 tag（到 `v0.6.0`），无 `v0.7.0`、未发布；STATE/CHANGELOG 未动，收尾未到期不判。开始与结束 status 均只有 `?? docs/reviews/R-007.md`；未改其它文件。

### 独立门禁实跑

审查者在真实仓库执行 `node tools/gate.mjs`（开始 `2026-12-20T18:12:44.3925744+08:00`，结束 `2026-12-20T18:17:27.3432391+08:00`，283 s，exit 0；Node `v26.13.0`）：

```
gate · RoadBook_2G @ 406a212
[绿] tests 99/99
[绿] receipts 70/70
gate = 0
```

与 lead 给出的 99/99、70/70、约 265 s、exit 0 一致（耗时随机器负载略有差异）。运行前后 status 都只有未跟踪审查单。gate 内已实际执行更新后的全部测试；第三轮未改 diagram CLI/目录/阶段映射/文档图，故只读针对性复核增量相关 `hasDiagramDecision` 与 F8 变异，前两轮的全量证据保留在文末。

### F7 直接探测（最终 `406a212`）

输入均为 `## 图示` 节内正文，实际调用最终 `hasDiagramDecision`：

| 形态 | 实际 | 判定 |
| :-- | :-: | :-- |
| 无节、仅空白/Tab、仅 HTML 注释、仅空 ```` ``` ```` / `~~~` 围栏 | false | 原负例保持 |
| `### 用例图`、>24 字普通标题、>24 字引用块内标题、Setext 标题、仅 `---` | false | 标题/分隔空壳保持 |
| `**用例图**`、`- **用例图**：`、`**用例图**。`、`用例图。`、无标点 `用例图`、目录派生名 `通信图。` | false | 加粗/普通标签与目录图名保持 |
| `**…长加粗标签**`、`**…长加粗标签。**`（句号在加粗内） | false | **上轮假阳性已修** |
| `**不画：**`、`不画：`、`**用例图：**` | false | 空冒号标签拒绝 |
| `\| 候选图 \| 决定 \|\n\| --- \| --- \|`、带对齐/空数据行的外侧管道空表、`\| \| \|` | false | **上轮空表假阳性已修** |
| `- 不画，无数据库。`、`无数据库。`、未围栏 `A --> B` | true | **上轮短正文/ASCII 假阴性已修** |
| `不画：无数据库。`、`**不画：无持久化数据**`、`**不画：无数据库。**`、`**不画，因为无数据库。**` | true | 冒号理由、加粗理由、加粗内部逗号正例 |
| 真实 Mermaid 图、围栏内 ASCII、带一条实际决定的数据行表（`\| 用例图 \| 画：… \|`） | true | 原正例/数据表正例 |

实现事实：`tools/lib/flow.mjs:111–129` 从唯一 `PHASES` 生成图名标签集合（去空白/小写，去中文括注并按 `/` 拆子名）；`:132–162` 只剔标题/横线/目录图名/空冒号标签/整行加粗标签，不再按字数或标点给正文打分；`:164–177` 用表头+分隔线+非空数据行判有效表；`:180–225` 统一处理围栏、Setext 标题与表格块。**F7 关闭，无仍开放的 must/should。**

语义边界（非 finding）：新口径下 `不画。`、`图一。` 这类非空但未写完整理由的普通正文会算“写过取舍”，而 `**不画。**` 仍 false；这是“其余非空正文都算，理由是否充分由人判”的直接取舍，机器不再猜语义/字数。若人要求“必须写足理由”，应由审查卡人判或另立判据，不属本轮遗漏。唯一仍记的可选结构边界见 F9。

### F8 变异实跑（第三轮临时克隆）

- 临时克隆 `%TEMP%\rb-r007-round3-5c926a17` 位于 `406a212`，工作树干净。**M9**：删除 `tools/lib/flow.mjs:136` 的标题判定 `if (/^#{1,6}(?:\s|$)/.test(unquoted)) return false;`，执行 `node --test --test-name-pattern='缺失、仅注释、空围栏' tools/test/flow-diagrams.test.mjs` → **exit 1**，`AssertionError [ERR_ASSERTION]: headingOnly 不应算已有`（现夹具 `:212`）。新实现无长度兜底，任何标题失去显式分支都会被当成普通正文。
- **M9b（专门隔离 longHeading）**：同一变异，只在临时克隆把该负例循环临时缩为仅 `longHeading`，再执行同一命令 → **exit 1**，`AssertionError [ERR_ASSERTION]: longHeading 不应算已有`（临时夹具 `:200`，约 3 s）。说明新增 >24 字长标题夹具本身确实能捕住标题分支回归，不只是靠 `headingOnly` 顺带变红。未变异时直接探测 `headingOnly=false`、`longHeading=false`。复位后克隆 `git status` 为空，克隆已删除。**F8 关闭。**

### 第三轮 Findings（最终 still-open）

tools/lib/flow.mjs:164 | nit | `isTableLine` 只认首尾都有 `\|` 的表，合法的无外侧管道 Markdown 空表（只有表头与分隔线）绕过 `tableHasContent`，被后面的正文分支当成有内容。

- 触发条件：在 `## 图示` 写 `候选图 | 决定` 换行 `--- | ---`（或再加一行空单元格），没有实际数据行；`isTableLine` 因不以 `|` 开头/结尾返回 false，整个块按普通正文逐行判断，表头行不是目录图名、也非空冒号标签，`:161` 返回 true。直接探测最终头：`unpipedEmptyTable=true`、`unpipedEmptyTableWithBlankRow=true`；而外侧管道的 `| 候选图 | 决定 |\n| --- | --- |`、对齐空表、`| | |` 均为 false。`tools/test/flow-diagrams.test.mjs:62–67` 只覆盖外侧管道两种空表。
- 影响与建议：仅影响非门禁的图示取舍提示，触发限于无外侧管道的空表语法；有数据行的无管道表本来就按正文算，正例不受影响。属可选残余 nit，**不阻断本轮通过**。若顺手修：把“当前行含 `|` 且下一行是 `--- | ---` 形式分隔行”也纳入表格块识别，或统一按去外侧管道后的单元格判定；补一条无外侧管道空表夹具即可。
- 第三轮未发现其它新 must-fix / should / nit；本轮增量文档无改动，前两轮的图、卡、README、需求单与证据核对结论继续有效。

---

## 第二轮原始记录（保留；其中的 F7 should / F8 nit 已由第三轮核销）

### 第二轮时的首轮 findings 核销表

| ID | 首轮位置／级别 | 第二轮状态 | 核销依据 |
| :-- | :-- | :-- | :-- |
| F1 | `tools/lib/flow.mjs:123`／must | **已关闭（原触发）** | R-007.8/.9 新增 `isDiagramProseLine` 与围栏状态；`### 用例图`、长标题、`**用例图**`、`- **用例图**：`、`**用例图**。`、`用例图。`、长加粗标签、空围栏、HTML 注释均判缺；真实 Mermaid、普通理由、`**不画：无持久化数据**`均判有。负例循环扩到 9 个模式（新增 6 个），另新增 1 个加粗理由正例；M8 变异真红。边界遗留另列 F7/F8，不改写首轮结论。 |
| F2 | `docs/specs/R-007.md:148`／must | **已关闭** | 最终 DFD（spec:134–164）拆出 S（specs/reviews）、W（STATE/IDEAS）、K（cards）、R（git/tag/CHANGELOG）、CAT（静态目录）、L（留存图/指南，虚线标“人读，flow 不读”）；S/W/K/R/CAT 的箭头都指向 F，CAT→G，A 写 S/W/L。与最终 `buildFlow` 的读源逐一相符，见下。 |
| F3 | `docs/decisions/2026-12-20_diagram-first.md:161`（及 `:47`）／should | **已关闭** | 图 1 与图 5 已拆 G/TR、补 Node 内置节点；FL→CAT/G/NP、FLOW→G/TR/NF/NP、T0→FL 与 T0→FLOW 均已画；图 5 补 F→G、F→P、OLD→F 与 OLD→B。与实际 import/spawn 一致，见下。 |
| F4 | `docs/decisions/2026-12-20_diagram-first.md:181`／should | **已关闭** | 最终 :203 改为“函数、冻结纯对象目录与少量内部错误类（如 `class UsageError extends Error`），没有领域模型类层次或需要建模的继承/多态关系”，与 `diagram.mjs:17`、`flow.mjs:19` 等源码相符，结论仍成立。 |
| F5 | `docs/decisions/2026-12-20_diagram-first.md:191`／nit | **已关闭** | 最终 :212–214 已把 N-S/PAD、程序流程图、活动图拆开：程序流程图明确“CLI 控制流短小直白…代码即最短说明；时序图只画成功主链路，不拿它冒充程序控制流”；活动图另以“无并行分叉/跨角色、状态图已表达单线开发循环”为由。与实际分支和图示范围一致。 |
| F6 | `docs/decisions/2026-12-20_diagram-first.md:78`／nit | **已关闭** | 最终图 2（:86–105）按实际顺序写：CLI 校验→buildFlow→spec/review→releaseOf→STATE/IDEAS→approved/hasTakeCards/hasDiagramDecision/派生→loadCards→phasesForStage→payload→文本/JSON。已把 `releaseOf` 放回前段、把 `loadCards` 放在派生后、把 `phasesForStage` 放在其后。 |

## 第二轮原始记录 · 复检过程

### 增量范围与只读性

- 起点 `main` 仍 `8176285`；分支 `test/R-007-diagrams` 在 `9eff13b`；`HEAD` 共 69 个提交、可达回执 69。仅 6 个 tag（`v0.1.0`…`v0.6.0`），无 `v0.7.0`。真实仓库在首轮写入本单前 status 为空；自首轮写入后至第二轮结束，`git status --porcelain=v1 --untracked-files=all` 始终只有 `?? docs/reviews/R-007.md`。
- `git diff --check c7b5073..9eff13b` 无输出。增量文件仅：`tools/lib/flow.mjs`、`tools/test/flow-diagrams.test.mjs`（R-007.8/.9）以及 `docs/specs/R-007.md`、`docs/decisions/2026-12-20_diagram-first.md`、`README.md`、`design/diagrams.md`、`cards/2-2-需求范围.md`（R-007.10），全部在 R-007 范围内，无越界。
- `git diff --name-only 8176285..9eff13b -- AGENTS.md PROCESS.md tools/gate.mjs tools/receipt.mjs tools/lib/receipts.mjs tools/release.mjs tools/lib/release.mjs tools/test/flow.test.mjs tools/test/release.test.mjs` 为空：硬规则、gate、回执 schema、发布检查、原 flow/release 测试未被改动。`tools/diagram.mjs`、`tools/lib/diagrams.mjs`、`tools/test/diagram.test.mjs` 在本轮增量中零改动。
- R-007.8/.9 只改 `hasDiagramDecision` 及其内部辅助函数与相应夹具，未改阶段派生、`have/missing` 文案、`diagrams` 输出或其它 flow 语义；R-007.10 只改文档/指南/卡与需求单图示/验收负例说明。无新依赖、无新文件、无写盘。

### 门禁、夹具与受影响验收

- 审查者在写本最终单前独立执行 `node tools/gate.mjs`：开始 `2026-12-20T17:55:34.9893587+08:00`，结束 `2026-12-20T17:59:17.6775728+08:00`，223 s，exit 0：

```
gate · RoadBook_2G @ 9eff13b
[绿] tests 99/99
[绿] receipts 69/69
gate = 0
```

  与 lead 给出的 99/99、69/69、约 230 s、exit 0 一致；运行前后 status 都只有本审查单。gate 内已真实执行全部 99 条测试；测试文件只新增夹具模式/断言，没有新增 `test()`，故总数仍 99（原 88 + 新 11）。
- 定向实跑 `node --test --test-name-pattern='图示取舍' tools/test/flow-diagrams.test.mjs` → exit 0，2 pass / 0 fail（约 20.4 s）：更新后的“缺失、仅注释、空围栏、空壳标题/标签都记缺口”与“不画理由或真实图内容算已有；缺它不改建设/审查阶段”均通过。首轮的阶段/只读/历史夹具仍由 gate 中完整文件通过。
- `node tools/flow.mjs --card R-007 --json`（本审查单已在工作树）→ exit 0，`stage=审查`，`have` 含图示取舍与独立审查单，`missing` 仅已发布版本，`diagrams=[测试/维护辅助]`；文本 exit 0 带正确 `图：… node tools/diagram.mjs --stage 审查`。本审查单出现前阶段为「建设」，现在审查证据生效，与 STATE“下一步：R-007 建设”不矛盾（裁决区属人，归档时回写）。`R-001`…`R-006` 逐个 exit 0，仍 `已交付`、`missing=[]`。
- 未受本轮代码改动影响的入口复跑：`node tools/diagram.mjs --json` exit 0、6 类 33 条；五阶段 `--stage` 全 exit 0 且映射未变；README 的 `--phase 详细/程序设计`、`--stage 建设`、`--stage 审查 --json` 全 exit 0；`--wat` 仍 exit 2。无回归。

### F1 边界矩阵（实跑 `hasDiagramDecision`）

输入均为 `## 图示` 节内的正文；下表为最终 `9eff13b` 实际返回，不是照抄测试名。

| 形态 | 实际 | 期望／判定 |
| :-- | :-: | :-- |
| 无节、只有空白/Tab | false | 通过 |
| 仅一行或多行 HTML 注释 | false | 通过 |
| 仅空 ```` ```mermaid ```` 围栏、仅空 `~~~` 围栏 | false | 通过 |
| `### 用例图`（原 F1 触发） | false | 通过，已关闭 |
| 超过 24 字的纯 Markdown 标题 | false | 通过（显式标题分支） |
| `**用例图**`、`- **用例图**：`、`**用例图**。`、`用例图。` | false | 通过 |
| `**实体关系图（数据库设计阶段）用来占位但没有任何正文说明的长标签**` | false | 通过 |
| 普通理由 `- 用例图：不画。理由：…` | true | 通过 |
| 加粗理由 `**不画：无持久化数据**`、`**不画：无数据库。**` | true | 通过 |
| 规范冒号短理由 `不画：无数据库。` | true | 通过 |
| 真实 Mermaid 图、围栏内 ASCII `A --> B` | true | 通过 |
| `- 不画，无数据库。`、`无数据库。`、未加围栏的 `A --> B` | **false** | **误判，见 F7** |
| `**实体关系图…长标签。**`（长加粗占位，句号写在加粗内） | **true** | **误判，见 F7** |
| 只有表头/分隔线的空表 `\| 候选图 \| 决定 \|\n\| --- \| --- \|`、`\| \| \|` | **true** | **误判，见 F7** |

实际需求单的图示为正例（真实 Mermaid），因此 R-007 自己仍 `have: 图示取舍`；新负控让首轮点名的空壳被正确拒绝。但新启发式把“实际理由”收紧成标点/冒号/长度门槛，造成短正文假阴性，同时仍放过带句号的长加粗占位与空表格；详见 F7。它不阻断 gate/阶段，属非阻断 should。

### 红绿复核（仅临时克隆）

- **M8（新负控有效）**：临时克隆删除 `isDiagramProseLine` 的 `if (emphasisOnly) return false;`，运行 `node --test --test-name-pattern='缺失、仅注释、空围栏' tools/test/flow-diagrams.test.mjs` → exit 1，`AssertionError: longBoldLabel 不应算已有`（夹具 :194）。说明新增长加粗标签反例是真负控，不是摆设。
- **M7（标题分支的负控不独立）**：临时克隆删除 `if (/^#{1,6}(?:\s|$)/.test(raw)) return false;`，运行同一命令 → exit 0，1/1 通过，输出显示该测试仍绿。原因是唯一标题夹具 `### 用例图` 只有 7 个字符，又被后面的“无标点且不足 24 字”兜底判 false；没有长标题夹具单独约束标题分支。最终代码对长短标题行为都正确（直接探测 `longHeading=false`），但这条分支缺独立红证据，记 F8 nit。变异已复位并删除克隆。

### 新增三笔证据对账

`node tools/verify.mjs --range c7b5073..9eff13b --json` → exit 0，`summary={ok:3,warn:0,red:0,total:3}`；独立按 `git diff-tree -z` 重算路径集合 sha256 前 12 位一致。

| 批次 | 提交 | 改动文件 | Card / Batch | Anchor=父 | Scope 声明=重算 | Roadbook-Gate |
| :-- | :-- | :-- | :-- | :-: | :-- | :-- |
| R-007.8 | `3f95f2b` | tools/lib/flow.mjs、tools/test/flow-diagrams.test.mjs | R-007 / R-007.8 | 是（c7b5073） | `df708bf62ded` ✓ | `gate=0;tests=99/99;receipts=66/66` |
| R-007.9 | `12b4660` | tools/lib/flow.mjs、tools/test/flow-diagrams.test.mjs | R-007 / R-007.9 | 是（3f95f2b） | `df708bf62ded` ✓ | `gate=0;tests=99/99;receipts=67/67` |
| R-007.10 | `9eff13b` | README、2-2 卡、design/diagrams.md、决策文、需求单 | R-007 / R-007.10 | 是（12b4660） | `4fa47101ecfd` ✓ | `gate=0;tests=99/99;receipts=68/68` |

R-007.8 与 R-007.9 的 Scope 相同是允许的：Scope 只证明路径集合，二者改的是同一对路径、不同内容，diff-tree 重算均等于 `df708bf62ded`。父提交可达回执数依次 66、67、68，与各笔 `receipts` 一致；当前 HEAD 计 69，与审查者 gate 的 69/69 一致。三笔测试总数均 99（R-007.8/.9 只扩充既有测试函数，R-007.10 只改文档），与提交前工作树实跑口径一致。五字段齐全、无重复、Card 同属 R-007、Batch 连续至 .10、Anchor 父哈希准确。工具生成与否仍不可机器证明，未发现可疑项。R-007.3 的历史瞬红说明见首轮记录，第二轮 gate 与历史交付夹具都绿，无新增瞬红。

### 最终图示与代码事实逐项核对（F2–F6 复检）

- **最终 DFD（spec:134–164）**：`buildFlow` 实际 `readLatestDoc(docs/specs/R-007.md)`、`readLatestDoc(docs/reviews/R-007.md)`（`tools/lib/flow.mjs:202-203`），缺失时各自回 git 历史；DFD 的 S=specs/reviews 标“缺失时查历史”、S→F 正确。`releaseOf` 读 git tag/readRepo/findVersion/CHANGELOG（:173–190、:204）；R→F“版本事实”正确。STATE/IDEAS（:206–214）用 W→F，cards（:268–271 经 `loadCards`）用 K→F，`phasesForStage`（:272）来自 CAT→F；A/G 的请求与 CAT→G 静态条目、A 写 S/W/L 的流程角色都成立。L 明确虚线“人读，flow 不读”，不再把 `docs/decisions` 当 flow 输入；首轮缺失的 `docs/reviews`、`cards` 读边均已补。**旧 F2 关闭，未发现新错误边。**
- **最终架构图（decision:20–72）**：实读 import：`tools/flow.mjs:4-7` → `node:path`、`lib/git.mjs`、`lib/flow.mjs`、`lib/diagrams.mjs`；`tools/lib/flow.mjs:3-7` → `node:fs`、`node:path`、`lib/git.mjs`、`lib/trace.mjs`、`lib/diagrams.mjs`；`lib/trace.mjs:3` → `lib/git.mjs`；`tools/diagram.mjs:4` → `lib/diagrams.mjs`。图中 FL→FLOW/CAT/G/NP、FLOW→CAT/G/TR/NF/NP、TR→G、DG→CAT 全部有源码依据；FLOW→DOC/CARDS 与读文件对应。测试边 T1→DG，T2→FL/DG，T0→FL（spawn CLI）与 T0→FLOW（`flow.test.mjs:10,286` 直接 import/调用 `loadCards`）均真实。**旧 F3 的架构半关闭。**
- **最终调用图（decision:161–195）**：F→B/C/G/P（`flow.mjs` 四个直接 import），B→C/G/T/FS（`lib/flow.mjs` 的 fs/path 与三库），T→G，D→C，DT→D，FT→F/D，OLD→F/B 与 import/spawn 源码一致。旧漏的 F→G、CLI→node:path、FL→CAT、OLD→lib/flow 全部补上；图中已有边未发现虚假。**旧 F3 全部关闭。**
- **最终时序图（decision:74–108）**：`main` 先 parseArgs/需求号/路径与 git 校验，再 `buildFlow`；后者顺序为 spec→review→releaseOf（tag→readRepo→findVersion）→STATE/IDEAS→approved/hasTakeCards/hasDiagramDecision→stage/next/have/missing→loadCards→phasesForStage→返回；文本分支读导入的 `STAGE_HINTS`，JSON 输出含 diagrams。图与 `tools/flow.mjs:63-125`、`tools/lib/flow.mjs:197-275` 对齐，`releaseOf` 已在前段并注明读 git，`loadCards` 已在派生后，`phasesForStage` 在 cards 后。**旧 F6 关闭。**
- **状态图（decision:110–143）与判定表（:145–159）**：本轮未改；状态图仍是人的开发循环（看阶段→选图→信息增益→画/不画→落盘→核对→修订/留存/完成），与四卡和“缺图示只 missing 不强迫画”一致；D1–D9 与最终 `PHASES` 目录逐条仍一致，D9 不凑装饰。无新问题。
- **最终“不画”理由（decision:197–218）**：UML 类图新理由明确承认 `UsageError extends Error` 等内部错误类，只否认领域模型类层次，符合源码；属性/对象/协作/ER/表结构/部署/模块结构/组件/HIPO/层次/N-S/PAD/程序流程图/活动图/判定树/控制流/依赖图的理由与实现和“不画非偷懒、不凑装饰”一致。程序流程图与活动图已分开，程序流程图明确不拿时序图冒充控制流，活动图限定在无并行/跨角色的单线开发循环；不再有首轮的事实错误。**旧 F4/F5 关闭。**

### 第二轮状态

- 第二轮复检期间 `HEAD=9eff13b`、分支 `test/R-007-diagrams`、main=`8176285`；未发布、无 `v0.7.0`、CHANGELOG/STATE 收尾未做，仍属未到期，不判失败。STATE 裁决区与批准记录的关系同首轮（R-007 / 下一步 R-007 建设 / v0.6.0 锚点）；当前工作树因本审查单存在，`flow --card R-007` 派生审查，符合流程。
- 本轮真实仓库唯一写入是更新本审查单；所有变异仅在已删除的临时克隆 `rb-r007-rereview-f010b8b9` 中完成（M7/M8），克隆删除前 `git status` 为空；真实仓库未变其它文件。

## 第二轮原始记录 · Findings（F7/F8，均已核销）

tools/lib/flow.mjs:132 | should | 新判据用“标点/冒号/长度 ≥8 或 ≥24”的启发式判断正文，误拒了合法的极短不画理由/未围栏 ASCII 图，同时仍把带句号的长加粗占位与空 Markdown 表格当有内容。

- 触发条件：需求单写 `- 不画，无数据库。`、`无数据库。` 或未围栏的短 ASCII 图 `A --> B`，会被判 `missing`；反过来长加粗占位标签把句号写在加粗内（`**实体关系图…长标签。**`）或只有 `| 候选图 | 决定 |`/`| | |` 的空表，会被判 `have`。冒号写法 `不画：无数据库。` 和围栏内 ASCII 正常通过，所以不是全盘失效。
- 可验证依据：`tools/lib/flow.mjs:124` 对任何含两个 `|` 的行先返回 true（含空表头/空单元格）；`:132` 要求带句读的短正文去标点后至少 8 字，`:134` 要求无标点短正文至少 24 字；`:133` 的 `emphasisOnly` 在 `:132` 之后，长加粗标签句号在 `**` 内时先被 `:132` 放行。直接探测最终头：`shortCommaReason=false`、`shortPlainExplanation=false`、`shortAsciiOutsideFence=false`、`fencedAscii=true`、`longBoldLabelWithInnerPeriod=true`、`emptyTableHeaderOnly=true`、`emptyTablePipes=true`。最终需求单 :71 只把“纯标题/加粗标签等无正文占位”列为缺，未说短理由或未围栏图不算；README/指南/卡也仍承诺“有实际内容（解释/不画理由/至少一行非空图内容）→ have”。旧实现对这些短正文均接受，故假阴性是 R-007.8/.9 新收紧引入的回归；空表误判是首轮 F1 同类边界残留。
- 影响与建议：只影响非门禁的取舍提示，按指南用冒号/围栏写法可绕开；不阻断本轮交付，列 should。建议不要用隐藏的中文字数阈值猜语义：仅剔纯 Markdown 标题/分隔/整行标签等空壳，把其余非空正文视为“有写取舍”；若坚持启发式，至少在文档公开边界并给上述短理由、未围栏图、长加粗带句号、空表补正反夹具。

tools/test/flow-diagrams.test.mjs:182 | nit | `headingOnly` 只测 7 个字符的短标题，删除标题分支的 M7 变异仍 1/1 全绿；标题规则实际由 24 字长度阈值兜底，缺独立的标题负控。

- 触发条件：以后调整 `:134` 的长度阈值或调整启发式顺序时，标题处理可能悄悄回归而现有夹具不红。
- 可验证依据：最终代码对 `### 用例图` 与 >24 字长标题均正确返回 false；但临时克隆删除 `tools/lib/flow.mjs:115` 的标题正则后，过滤测试仍 exit 0、1 pass；直接探测长标题当前为 false。只需把 “>24 字的纯 Markdown 标题” 加入负例即可独立锁住分支。属可选测试加固，nit。

---

以下为首轮审查单原文：其中“退回建设”的结论与 2/2/2 计数均为首轮历史记录，已由第二轮复检逐条核销；保留供追溯。

## 首轮原始记录 · 总览

| 项 | 结论 | 要点 |
| :-- | :-- | :-- |
| 1 选图目录与只读入口 | 通过 | 六类、顺序、33 条、字段、筛选、help、exit 2、只读均实跑通过 |
| 2 阶段映射与 flow 提示 | 通过 | 五阶段映射与 `diagram --stage` 同一份；R-007 文本/JSON 均带提示；历史六卡不回归 |
| 3 图示取舍证据 | **不完全通过（F1）** | 空节/注释/空围栏/缺失均正确判缺；但只写标题或加粗标签被误判已有 |
| 4 卡、指南与 README | 通过 | 四卡四类动作齐、README 命令与数字实跑一致；CHANGELOG 记录未到期；标题反例承诺见 F1 |
| 5 R-007 用图且与事实一致 | **不通过（F2–F6）** | 五类要求图都在且非装饰，但需求单 DFD、架构/调用图、时序顺序及两条“不画”理由有不一致 |
| 6 工程与流程 | 通过 | 原 88 条未改，新增 11 条，全量 99/99；gate exit 0；7 笔回执字段、范围、读数自洽；见瞬红说明 |

## 首轮原始记录 · 验收逐条复跑

以下均为审查者在本审查头独立执行；除特别注明外 cwd 为真实仓库、Node `v26.13.0`。

### 验收 1 · 选图目录与只读入口：通过

- `node tools/diagram.mjs --json` → exit 0，一行 JSON，`ok=true`，`phases.length=6`；依次 `requirements`（需求/分析，3 条）、`architecture`（总体/架构设计，6 条）、`detailed`（详细/程序设计，10 条）、`oo`（面向对象设计，9 条）、`database`（数据库设计，2 条）、`maintenance`（测试/维护辅助，3 条），共 33 条；空 `id/name/intent/question/when` 计数 0。图名与需求单验收 1 的六组全集逐一一致。
- `node tools/diagram.mjs` → exit 0，80 行、6 个类标题、33 个 `何时用：`。
- 六个 `node tools/diagram.mjs --phase <名称>` → 各 exit 0；条目数 3/6/10/9/2/3；每轮其余五类名称泄漏数均 0。`--phase database`（按 id）亦 exit 0，只回数据库设计 2 条。
- `node tools/diagram.mjs --help` → exit 0，含 `--phase`、`--stage`、`--json`。
- 错误路径分别实跑（stdout 空、错误在 stderr）：

| 参数 | 退出码 | stderr 首行要点 |
| :-- | :-: | :-- |
| `--phase 不存在` | 2 | `未知图类：不存在；可用名称：…` |
| `--stage 设计` | 2 | `未知 RoadBook 阶段：设计；可用阶段：需求、取卡、建设、审查、已交付` |
| `--phase` | 2 | `--phase 缺值` |
| `--stage` | 2 | `--stage 缺值` |
| `--phase 需求/分析 --stage 建设` | 2 | `--phase 与 --stage 只能同时给一个` |
| `--wat` | 2 | `未知参数：--wat` |

- 只读：`tools/test/diagram.test.mjs` 从仓库外连跑默认/JSON/`--phase`/`--stage`，仓库 status/HEAD/index/文件清单与 cwd 快照一致；审查者另在真实仓库前后比 status、HEAD、index、文件清单，`snapshot_equal=True`、status 空。

### 验收 2 · 阶段映射与 flow 提示：通过

- `node tools/diagram.mjs --stage <阶段> --json` 五阶段均 exit 0、`ok=true`，`stage` 回显，`phases[].name` 精确等于需求单表格：

| RoadBook 阶段 | 实际返回的图类（实跑） |
| :-- | :-- |
| 需求 | 需求/分析 |
| 取卡 | 需求/分析、总体/架构设计、详细/程序设计、面向对象设计、数据库设计、测试/维护辅助 |
| 建设 | 总体/架构设计、详细/程序设计、面向对象设计、数据库设计、测试/维护辅助 |
| 审查 | 测试/维护辅助 |
| 已交付 | 测试/维护辅助 |

  对应人工输出均 exit 0，首行 `图导 · RoadBook 阶段：<阶段>`。`审查 --json` exit 0、`ok=true`、1 类。
- `node tools/flow.mjs --card R-007`（写本单前的干净审查头）→ exit 0：
  `flow · R-007 · 阶段：建设`；已有含 `图示取舍（需求单 ## 图示）`；缺失仅 `独立审查单 docs/reviews/R-007.md；已发布版本（注解 tag + CHANGELOG 本节）`；`图：总体/架构设计、详细/程序设计、面向对象设计、数据库设计、测试/维护辅助（从结构到行为、数据与测试逐步取用）；先选图，不画写理由 → node tools/diagram.mjs --stage 建设`；`卡：4-1 分批编码`。
- `node tools/flow.mjs --card R-007 --json` → exit 0，字段为 `ok,card,stage,have,missing,next,cards,diagrams`，`diagrams` 为上述五个图类对象，原六字段仍在。
- `node tools/flow.mjs --card R-001`…`R-006 --json` 各 exit 0：`stage=已交付`、`missing=[]`、`diagrams=[测试/维护辅助]`（R-005 首次查询较慢，后台任务随后完成，六卡全部 exit 0）。
- 五阶段流程语义由新夹具测试覆盖：`node --test tools/test/flow-diagrams.test.mjs` 的“阶段提示”用例逐阶段比对 `flow` 的 `diagrams` 与 `diagram --stage`，并检查文本 `图：` 行含全部类名和准确命令；通过。
- 只读：真实仓库运行 `flow` 文本/JSON 与 `diagram` 后 `snapshot_equal=True`、status 空；新测试在临时仓库外再跑文本/JSON/spawn 后 HEAD、status、index、仓库文件与 cwd 快照不变。

### 验收 3 · 图示取舍证据：不完全通过（F1）

- `node --test --test-name-pattern='缺失、仅注释、空代码围栏' tools/test/flow-diagrams.test.mjs` 等价用例在未变异全量中通过；`draft` 配 `none`/`comment`/`emptyFence` 都仍派生「需求」，`图示取舍` 只在 `missing`。
- 直接调用 `hasDiagramDecision`（只读 stdin 脚本）的实际返回：

| 输入形态 | 结果 |
| :-- | :-- |
| 无 `## 图示` | false |
| 仅空行/空白/Tab | false |
| 仅单行或多行 HTML 注释 | false |
| 仅空 ```` ```mermaid ```` 围栏 | false |
| 仅空 `~~~` 围栏 | false |
| 不画理由 | true |
| 真实 Mermaid 图 | true |
| **只有 `### 用例图` 小标题** | **true（应为 false）** |
| **只有 `**用例图**` 加粗标签** | **true（应为 false）** |

- 需求单正文、`have` 在真实 R-007 头为已有；`flow` 不改变阶段、不接 gate 的其余边界由负控与变异 M1/M2/M6 证实。缺陷在“有实际内容”的正例判定过宽，见 F1；不是现有空围栏/注释负控失效。

### 验收 4 · 流程卡、指南与用法：通过（未到期项除外）

- `design/diagrams.md` 存在：先问再画、三步用法、六类入口表、Mermaid/纯文本落盘、`## 图示` 写法与 ER 不画样例、留存规则、机器/人判边界均具备；入口表标注“示例非穷举”，所列名称全部存在，未发现与目录冲突的第二份不同清单。其“只放标题不算”承诺与实现不符，归 F1。
- 四卡 diff 逐一核对：`2-2` 产物加 `## 图示`，审批前跑 `diagram --stage 需求`、写图或理由、验收前复核；`4-1` 产物加与实现一致的图，开工前跑 `--stage 建设`、图随边界/行为/数据/测试同批更新、收尾记图示落点；`4-2` 新增第 7 项图示审查（实际内容、角色/命令/文件/分支与代码测试一致、该画未画、误导/失真）；`5-1` 要求复用图上移、删除过程文档不丢图、CHANGELOG 回流画了什么/为何不画/存哪/哪张卡改变决定。四卡相对链接的目标存在。
- README 新增「图导」节；实跑其示例：`node tools/diagram.mjs`、`--phase 详细/程序设计`、`--stage 建设`、`--stage 审查 --json` 全部 exit 0；“99 条契约测试”与实跑 `tests 99 / pass 99` 一致；只读、非门禁、不渲染、无渲染器/自动画图等边界与代码、依赖一致；状态“建设中、独立审查与发布尚未完成”与审查头一致。
- `git diff --name-only 8176285..c7b5073 -- AGENTS.md PROCESS.md tools/gate.mjs tools/receipt.mjs tools/lib/receipts.mjs tools/release.mjs tools/lib/release.mjs tools/test/flow.test.mjs` 为空：规约、gate、回执 schema、发布检查、原 flow 测试未改。
- CHANGELOG 记录四卡改变的决定属发布归档动作，尚未到期，不判。

### 验收 5 · R-007 自己用图且与事实一致：不通过（图示专项见下，F2–F6）

五类要求的图均实际存在、有标题并指向问题，非同一张装饰图：

1. 需求单 `## 图示`：用例图（人/开发 agent 与四类用例）+ 上下文 DFD（Mermaid），ER 不画并写明无持久化数据。
2. 决策文档图 1 系统架构/组件图；图 2 时序图（一次 flow 调用）；图 3 状态图（图在开发循环怎么走）；图 4 判定表 D1–D9；图 5 调用图。全部有“回答：…”问题句。
3. 未渲染，无视觉声明；审查只做源码与事实对账。

发现的不一致见 F2–F6，其中 DFD 数据边界错误与“依赖图漏真实依赖”使验收 5 不能判通过。

### 验收 6 · 工程与流程：通过

- 新增测试：`tools/test/diagram.test.mjs` 6 个 `test()`、`tools/test/flow-diagrams.test.mjs` 5 个 `test()`，合计 11；原 88 条文件零改动。
- `node --test tools/test/diagram.test.mjs tools/test/flow-diagrams.test.mjs` → exit 0，`tests 11 / pass 11 / fail 0`（145.0 s）。
- `node --test tools/test/` → exit 0，`tests 99 / pass 99 / fail 0 / skipped 0`（183 s；`duration_ms 182383.72`）。新增测试计入且真实执行。
- `node tools/gate.mjs` → 见下，exit 0。
- 逐笔回执与 Card/Batch/Scope/Anchor/Gate 对账见「证据」；发布与归档动作未到期。

## 首轮原始记录 · 门禁实跑与已知瞬红

审查者在干净审查头独立执行：

```
> node tools/gate.mjs
gate · RoadBook_2G @ c7b5073
[绿] tests 99/99
[绿] receipts 66/66
gate = 0
```

开始 `2026-12-20T17:14:46.2668184+08:00`，结束 `2026-12-20T17:18:21.8076597+08:00`，耗时 216 s，exit 0；运行前后工作树均空。与给定的作者读数（99/99、66/66、约 211 s、exit 0）一致。

**对 R-007.3 后瞬红的判断：不构成针对本 diff 的 finding。** 已知事实是提交后复跑在既有 `tools/test/release.test.mjs` 的临时仓库 `git add` 阶段遇 Windows `Permission denied`，87/88 红，无断言不符；单文件 17/17 exit 0，全量随后 88/88、94/94、99/99 均绿，审查者又在真实头跑出 99/99 与 gate exit 0，在临时克隆的 main 与 R-007.4 分别跑出 88/88、94/94。该测试文件不在本 diff 中，R-007.3 回执的提交前读数 88/88 也不与这次提交后瞬红矛盾。根因（文件占用/杀软/临时目录清理竞态等）**判不了**，缺红时的原始完整输出与系统侧证据；只能记为已恢复的间歇性执行风险，不能归责为本次实现失败，也不拿它抹掉真实失败。若后续重复出现，应另立问题并保留原始输出。

## 首轮原始记录 · 红绿与变异负控

变异只在临时克隆内做，每轮 `git checkout -- <file>` 复位；未触碰真实仓库。命令 cwd 均为该临时克隆。

| 变异 | 改法（临时副本） | 命令 | 退出码 | 真实红输出要点 |
| :-- | :-- | :-- | :-: | :-- |
| M1 空代码围栏 | `hasDiagramDecision` 去掉围栏行过滤，仅在 `trimmed !== ''` 即算有内容 | `node --test --test-name-pattern='缺失、仅注释、空代码围栏' tools/test/flow-diagrams.test.mjs` | 1 | `AssertionError [ERR_ASSERTION]: emptyFence 不应算已有`（夹具测试 175 行） |
| M2 仅 HTML 注释 | 去掉 `.replace(/<!--[\s\S]*?-->/g, '')` | 同上 | 1 | `AssertionError [ERR_ASSERTION]: comment 不应算已有` |
| M3 阶段映射 | `STAGE_PHASES.建设` 删去 `maintenance` | `node --test tools/test/diagram.test.mjs` | 1 | `--stage：五个 RoadBook 阶段的映射精确且复用同一目录` 深比较差异 `- '测试/维护辅助'` |
| M3 联动 | 同上 | `node --test --test-name-pattern='阶段提示' tools/test/flow-diagrams.test.mjs` | 1 | `阶段提示：flow 文本与 JSON 都带正确图类…` 实际四类、期望五类，证明共享映射也被守 |
| M4 未知参数 | `diagram.mjs` 的未知参数分支不再 `throw UsageError` | `node --test tools/test/diagram.test.mjs` | 1 | `--wat 应退出 2`；`0 !== 2`（5 pass / 1 fail） |
| M5 破坏只读 | `diagram.mjs` 顶部加入：每次启动向仓库根写一个 PID/随机后缀 `.diagram-write-*` 文件 | `node --test tools/test/diagram.test.mjs` | 1 | `只读：从仓库外连跑默认/JSON/--phase/--stage，仓库与 cwd 文件快照不变` 深比较失败；克隆内实际出现 27 个标记文件（5 pass / 1 fail） |
| M6 缺图改阶段 | `buildFlow` 把 `else if (!reviewed)` 改成 `else if (!reviewed && diagramDecided)` | `node --test --test-name-pattern='缺它不改建设' tools/test/flow-diagrams.test.mjs` | 1 | `'审查' !== '建设'`，缺 `## 图示` 的建设夹具被改派审查 |

结论：现有负控对空围栏、仅注释、映射、未知参数、只读和阶段派生是真实有效的，不是自说自话。缺口在标题/加粗占位：实跑返回 true，而新测试只覆盖 `none/comment/emptyFence/reason/mermaid`，没有“只有标题”反例；指南和 2-2 卡却明文承诺不算。这是 F1，补修时应加入负控（至少 `### 用例图`，可连带 `**用例图**` 与只含标题的围栏）。

## 首轮原始记录 · 证据：逐笔回执对账

`node tools/verify.mjs --range 8176285..HEAD --json` 输出 `summary={ok:7,warn:0,red:0,total:7}`；另以 Node 独立读 `git diff-tree -z`、按 UTF-8 字节序排序去重后 sha256 前 12 位重算 Scope，与 trailer 逐笔一致。

| 批次 | 提交 | 改动文件 | Card / Batch | Anchor=父 | Scope 声明=重算 | Roadbook-Gate |
| :-- | :-- | :-- | :-- | :-: | :-- | :-- |
| R-007.1 | `e08afbe` | IDEAS.md、docs/specs/R-007.md | R-007 / R-007.1 | 是（8176285） | `f39f01aa05e6` ✓ | `gate=0;tests=88/88;receipts=59/59` |
| R-007.2 | `9ad9986` | STATE.md、docs/specs/R-007.md | R-007 / R-007.2 | 是（e08afbe） | `224f8658cc69` ✓ | `gate=0;tests=88/88;receipts=60/60` |
| R-007.3 | `2f3d7f1` | docs/specs/R-007.md | R-007 / R-007.3 | 是（9ad9986） | `52b94696a08b` ✓ | `gate=0;tests=88/88;receipts=61/61` |
| R-007.4 | `aff093a` | tools/diagram.mjs、tools/lib/diagrams.mjs、tools/test/diagram.test.mjs | R-007 / R-007.4 | 是（2f3d7f1） | `3d4de95db4ef` ✓ | `gate=0;tests=94/94;receipts=62/62` |
| R-007.5 | `4f79683` | tools/flow.mjs、tools/lib/flow.mjs、tools/test/flow-diagrams.test.mjs | R-007 / R-007.5 | 是（aff093a） | `ec0e2482fe5d` ✓ | `gate=0;tests=99/99;receipts=63/63` |
| R-007.6 | `d1121a8` | README、四卡、design/diagrams.md、决策文 | R-007 / R-007.6 | 是（4f79683） | `ed84a82fe609` ✓ | `gate=0;tests=99/99;receipts=64/64` |
| R-007.7 | `c7b5073` | docs/decisions/2026-12-20_diagram-first.md | R-007 / R-007.7 | 是（d1121a8） | `4176af00c08e` ✓ | `gate=0;tests=99/99;receipts=65/65` |

五字段齐全、无重复、无空值；Card 全为本需求，Batch 连续 `R-007.1`…`R-007.7`，Anchor 全是单父精确哈希，Scope 全等。提交哈希：7 个都在起点之后、无 merge。格式化人判为合规；是否由 `receipt.mjs commit/stage` 生成机器不可区分，只列可疑项，本次未发现可疑。

**Gate 读数与提交前真实读数对账：**

- `receipts` 是提交前 HEAD 可达回执数，可用 `git rev-list --count <父>` 机械复算：父提交依次为 59、60、61、62、63、64、65，与七笔 trailer 全部一致。审查者在临时克隆对 main 实跑 `node tools/gate.mjs`，得到 `tests 88/88`、`receipts 59/59`、exit 0（174 s），正是 R-007.1 的提交前读数，也与 R-006.8 的 58/58 形成“本笔含父、不含自己”的连续计数。
- `tests` 是提交前工作树（已含本笔将提交的新测试）的真实通过数：R-007.1–.3 未动测试，均 88/88；R-007.4 加入 6 条，提交后树 `aff093a` 实跑 `node --test tools/test/` 为 `tests 94 / pass 94 / fail 0`（141 s），故其提交前/本笔树为 94/94；R-007.5 再加 5 条，本审查头全量实跑 99/99，且 R-007.6/.7 未动测试，99/99 一致。不存在“把提交后 receipts 数提前写进本笔”的不自洽：tests 与 receipts 分别对应当前工作树与当前 HEAD，两个口径都真实可复算。
- R-007.7 提交后复跑为 `66/66`（审查者实跑），与最后一笔的提交前 `65/65` 正好差本笔自身。R-007.3 的瞬红是提交后环境失败，不改变该笔提交前 88/88 的真实性，也不被用作任何一笔的绿色读数。

## 首轮原始记录 · 状态

- 分支 `test/R-007-diagrams` 在 `c7b5073`；`main` 仍在起点 `8176285`；真实仓库写本单前 `git status --porcelain=v1 --untracked-files=all` 为空。写本单后唯一变化是本审查单（未跟踪），符合审查者只写审查单的边界。
- Tags 仅 `v0.1.0`…`v0.6.0` 六个；`v0.6.0` 是注解 tag（tag 对象 → commit `544f379d6ae8aafc415217f35feb54c0126343c4`），与 STATE 版本/锚点行一致。无 `v0.7.0`，R-007 未发布。
- STATE 裁决区：`当前需求：R-007（图导：让 RoadBook 开发过程按阶段用图）`、`下一步：R-007 建设`、版本/锚点仍 `v0.6.0`。批准记录 `9ad9986`（R-007.2）把需求单改为 `approved（2026-12-20；用户选择「批准 R-007，按单建设」）`，同笔把裁决区从“无/待意图”落为 R-007 与“R-007 建设”，并在最近完成留 `R-007.2` 行。**裁决区与批准记录一致**；该区由人裁后落笔，审查者不改。写本单前 `flow --card R-007` 独立派生「建设」，也与“下一步：R-007 建设”一致；本审查单出现后 flow 会据工作树派生「审查」，这是审查证据生效，不是 STATE 矛盾。
- 记录区仍是上一圈收尾状态（圈状态 `R-006 released`、已发布版本 6、未决含 R-007 竖切第一跑，最近完成仅新增 R-007.2 批准行）。R-007 尚未发布，AGENTS §5 的每圈收尾回写、已发布版本更新、未决重排均**未到期**，不因尚未发布或记录区尚未改判失败；交付时应补齐。
- 工作树在写单前干净与回执/STATE 的描述一致；没有脏树留给下一圈。审查单尚未提交是审查者只读边界的结果，交由 lead/作者按流程入库。

## 首轮原始记录 · 承诺对账

| 来源 | 承诺 | 实跑/源码核对 | 结论 |
| :-- | :-- | :-- | :-- |
| README | 六类选图、99 条测试、四条示例命令、flow 文本/JSON 加图示、取舍缺失/仅注释/空围栏只记 missing、四卡接图、不渲染、只读 | 数字 99/99 与命令全部实跑；实现与测试一致 | 一致；标题承诺缺口看指南/卡 |
| design/diagrams.md | 目录以命令为唯一数据源；三步用法；`只放标题、HTML 注释或空代码围栏不算取舍` | 入口表非穷举、所列名称都有；`--stage` 等实跑可用；**标题/加粗空壳实跑为已有** | 其余一致；标题条见 F1 |
| cards/2-2 | `diagram --stage 需求` 可用；`只有标题、注释或空代码围栏不算做过取舍` | 命令 exit 0；标题/加粗实跑 true | 命令一致；标题条见 F1 |
| cards/4-1 | `--stage 建设`；图落在需求单/决策/设计；图随实现同批更新 | 命令 exit 0，目标文件存在，规则可执行 | 一致（规则本身是待执行承诺） |
| cards/4-2 | 图示专项审查 7 项 | 本审查单按该项执行并另述图示专项 | 一致 |
| cards/5-1 | 复用图与结论上移到 docs/decisions 或 design；CHANGELOG 回流 | 决策文与 design 指南已存在；CHANGELOG 归档未到期 | 一致/未到期 |
| 需求单 | 验收 1–4 的目录、映射、证据、四卡/README；原 88 条不改、新增计入；每批 stage/commit+真实 gate | catalog/映射/证据/四卡实跑；旧测试 diff 空、11 条新增、gate 99/99；回执七笔自洽 | 验收 1/2/4/6 一致；验收 3 标题见 F1；验收 5 见图示专项 |
| 需求单取卡记录 | 四卡均取用；机器只判有没有写，不判图好坏 | 四卡确有图示动作；机器只核对文本形态，不检查 Mermaid 语法/质量 | 一致；实现过宽处见 F1 |
| 决策文 1–6 项决定 | 唯一目录、共享映射、flow 只读提示、图示取舍、四卡闭环、不渲染 | 源码与实跑均支持 | 一致；取舍判定边界见 F1 |
| 决策文 T0 | “原 88 条测试不改”“原测试只回归 flow” | 原 88 条文件零改动为真；但 `flow.test.mjs` 直接 `import { loadCards } from '../lib/flow.mjs'`，不只在 CLI 层回归 | 图 5/图 1 的边缺直接库调用，见 F3 |
| 决策文“不画” | 理由需站得住 | 无数据库/无部署节点/无领域类层次等结论基本成立；`没有 class、继承` 与源码不符；程序流程图理由混用活动图判据 | F4、F5 |

## 首轮原始记录 · 图示专项

**未做视觉渲染验证；以下只审 Mermaid/表格源码与运行事实。** 没有以张数或风格偏好判 finding。

- **需求单图 1 用例图（spec:115–132）**：角色人为批需求/裁 must-fix/放行、开发 agent 为使用者；人→审阅带图产物，agent→审阅、按阶段查看、记录取舍、画图并对照实现。与需求假设（人是裁决者、开发 agent 主要画图者）及 flow/diagram 实际使用者一致。没有把机器判图质量画成角色能力。通过。
- **需求单图 2 上下文 DFD（spec:134–162）**：A/H/F/G/S/C/R 角色与命令基本齐，A→F 查需求、A→G 问建议、G→A 回候选、A→S 写取舍/画图、A→R 上移证据均与流程一致；S 的 A 写入、C 的卡/指南对人指导也成立。**但 F 的读边与最终代码不符**：S 含 `docs/decisions`、留存图，实际 `buildFlow` 从不读它们；F 真正读的 `docs/reviews` 未列入 S，`cards/` 只由 C 虚线指人、F→C 的候选卡读取完全没画；F 输出的“图示建议”其实来自 `phasesForStage` 的静态目录，也没有对应数据来源边。见 F2。
- **决策图 1 架构/组件（decision:20–59）**：DG→CAT、FL→FLOW、FLOW→CAT/GT/DOC/CARDS、GT→HIST、T1→DG、T2→FL/DG、T0→FL 的已画边均真；DOC 内容改后确为 specs/reviews/STATE/IDEAS，cards 与 git 历史分开正确，T0 不再指向 DG 正确（原 88 条不测新 diagram CLI）。**漏 FL→CAT**：CLI 为取 `STAGE_HINTS` 直接 import 新库，图 5 也画了 F→C；还漏 FL 直接向 `lib/git.mjs` 做 `assertGit/repoRoot/resolveCommit` 校验及 `node:path` 依赖，FLOW→GT 只表达库层传递，不能替代直接边。见 F3。
- **决策图 2 时序（decision:61–90）**：输入、参数/格式校验、buildFlow、仓库读取、阶段/证据派生、phasesForStage、文本取 STAGE_HINTS 与 JSON 分支的主要链路正确；未知阶段 exit 2、不写盘的补充说明正确。**调用顺序被压缩得失真**：图中把 `releaseOf` 与派生放成一条“派生 stage；hasDiagramDecision；hasTakeCards；releaseOf”自调用且列在最后，实际 `releaseOf` 在 `buildFlow` 前段先读 tag/历史、`hasTakeCards/hasDiagramDecision` 先于 stage 派生、`loadCards` 后才 `phasesForStage`；卡片读取被挤到前置的一次 REPO 往返。见 F6（nit）。
- **决策图 3 状态（decision:92–125）**：看阶段→选图→问信息增益→画/写不画理由→落盘→建设与审查对照→不一致回修→上移留存或仅本圈完成。是人的开发过程状态图，不是自动机；与四卡动作和发布留存口径一致。`Skip` 与 `Draw` 均能留下图示取舍的说明正确（标题空壳例外属 F1，不是本图错）。通过。
- **决策图 4 判定表（decision:127–141）**：D1–D8 的触发问题/首选图/搭配逐项对照 `diagrams.mjs` 的 `question`、`when` 全部有目录依据：用例/DFD/ER、架构/模块/部署/组件、时序/协作、状态/活动、判定表/判定树、ER/表结构、调用/控制流/依赖图均一致；D9“无缺口、文字或一张表更清楚→不画、写理由、不凑装饰图”与指南、四卡一致。未发现与目录冲突的选择规则。通过。
- **决策图 5 调用图（decision:143–173）**：F→B/C、D→C、B→C/G/T/FS、T→G、DT→D、FT→F/D 均与 import/spawn 实情一致；C 无出边正确。**缺真实直接边**：`tools/flow.mjs:5` 直接 import `lib/git.mjs`、`:4` import `node:path`；`tools/test/flow.test.mjs:10` 直接 import `lib/flow.mjs`，OLD→F 不足以表达原测试对 lib 的直接覆盖。见 F3。
- **不画的候选（decision:175–195）**：数据库类（ER/表结构）无数据库、无持久化实体，理由成立；部署图单机本地 CLI、协作图单进程同步、对象图无复杂实例快照、模块结构/组件图以图 1/5 表达、HIPO/层次/N-S/PAD/判定树/控制流/依赖图的信息增益判断基本合理，不是拿无关装饰图凑数；需求单已明确需求阶段只画用例图与 DFD、ER 不画。**不成立/需改写的两条**：UML 类图理由宣称“没有 class、继承、类型层级”，实际 `tools/diagram.mjs:17` 与 `tools/flow.mjs:19` 都有 `class UsageError extends Error`（工具里还有别的同类错误类）；正确说法应是“没有领域模型类层次，仅内部错误类”，不画结论仍可成立（F4）。程序流程图/活动图合用一条理由，其中“同步、短链路、无并行/跨角色”只适用于活动图；diagram/flow 实有参数循环、help/错误/JSON/文本分支与 0/2 退出码，时序图只讲成功路径、状态图讲开发过程、判定表讲选图，不能声称它们覆盖了程序控制流；代码短小可以不画，但理由应改为“代码即最短说明”，不要用已覆盖作依据（F5）。
- **机器边界**：README、design/diagrams.md、决策文都明确不渲染、不校验语法/质量、非门禁；与 `tools/diagram.mjs` 只做目录/筛选、`hasDiagramDecision` 只看一节文本、gate 无图判据一致。指南没有声称已经视觉验收。通过，唯一机器语义偏差是 F1。

## 首轮原始记录 · Findings（F1–F6，均已核销）

tools/lib/flow.mjs:123 | must | 只写小标题或加粗标签的占位 `## 图示` 被 `hasDiagramDecision` 判为已有图示取舍，flow 会误报 `have: 图示取舍`，违反验收 3 的“有实际内容”以及指南/2-2 卡“只放标题不算”的承诺。

- 触发条件：需求单写 `## 图示` 后仅有 `### 用例图`（或仅 `**用例图**`），没有任何解释、不画理由或图内容。
- 可验证依据：直接调用实际返回 `headingOnly=true`、`boldLabelOnly=true`；同轮 `absent/blank/comment/emptyFence/emptyTildeFence=false`、`reason/mermaid=true`。`tools/lib/flow.mjs:122-126` 只剔除 HTML 注释和以围栏开头的行，任何其它非空行（包括 ATX 小标题/加粗标签）都算内容；`design/diagrams.md:56` 与 `cards/2-2-需求范围.md:23` 明文承诺只放标题不算。新测试 `flow-diagrams.test.mjs:49-59,168-208` 没有标题/标签反例。
- 影响与修复方向：机器证据可被空壳标题满足，`missing` 失去应报缺口；应把纯 Markdown 标题/仅标签等无正文行排除（至少按文档承诺排除标题），增加对应负控，同时保持真实图行、`不画：理由`、解释和代码围栏内真实内容为正例。现有空围栏/注释负控有效，变异 M1/M2 均真红，不要改松它们。

docs/specs/R-007.md:148 | must | 需求单上下文 DFD 把 `flow.mjs` 画成读取含 `docs/decisions`/留存图的 S，并漏掉它实际读取的 `docs/reviews` 与 `cards/`，数据边界与最终实现不一致。

- 触发条件：按该图回答“阶段与建议从哪里读出、取舍写回哪里”，或按图核对 flow 的只读输入。
- 可验证依据：DFD 节点 S（spec:142）写 `docs/specs、docs/decisions`，边 `F -->|读| S`（:148）；C（:143）写 `cards/、design/diagrams.md` 但只有 `C -.->|指导动作| A`（:154），没有 F→C。实际 `tools/lib/flow.mjs:159-160` 读 `docs/specs/R-007.md` 与 `docs/reviews/R-007.md`，`:164-171` 读 STATE/IDEAS，`:226` 经 `loadCards` 读 `cards/`，`:130-148` 经 git 读 tag/历史/版本；全文件无 `docs/decisions` 或 `design/` 读取。建议边 F→CAT 的静态目录来源也未被画出。
- 影响与修复方向：读者会误以为阶段/建议取自留存决策图或指南，漏看审查单、卡和静态目录才是真实输入；这是验收 5 的实质失真。应据代码重画 F 的读边/数据存储并明确 G、CAT 的静态来源；A 的写入 S/R 可保留。

docs/decisions/2026-12-20_diagram-first.md:161 | should | 留存调用图（以及图 1 架构图 :47）漏了 `tools/flow.mjs` 对 `lib/git.mjs`、`node:path` 和 `lib/diagrams.mjs` 的直接依赖，并把原 `flow.test.mjs` 对 `lib/flow.mjs` 的直接 import 省略成只回归 CLI。

- 触发条件：按图 5“两个 CLI 依赖哪些库、原测试从哪里进入”或按图 1“契约测试碰哪些入口”评估影响面。
- 可验证依据：`tools/flow.mjs:4-7` 直接 import `node:path`、`./lib/git.mjs` 的 `assertGit/repoRoot/resolveCommit`、`./lib/flow.mjs`、`./lib/diagrams.mjs` 的 `STAGE_HINTS`（:48 使用）；图 5 只有 `F --> B`、`F --> C`（decision:161-162），图 1 只有 `FL --> FLOW`（:47），均无 FL/F→CAT 和 F→G。`tools/test/flow.test.mjs:10,286` 直接 `import { loadCards } from '../lib/flow.mjs'` 并调用，图 5 只有 `OLD -.-> F`（:172），图 1 只有 `T0 -.-> FL`（:56）。
- 影响与修复方向：已画边都真，核心主链也画到了，故列 should 而非 must；但“依赖哪些库/测试碰哪些入口”的答案不完整，且图 1 与图 5 自相矛盾（图 5 已画 F→C，图 1 没画）。补 FL→CAT、FL→GT（及 node:path 可并入 builtin 节点）、图 5 的 F→G/F→FS 与 OLD→B 即可。

docs/decisions/2026-12-20_diagram-first.md:181 | should | “没有 class、继承或类型层级”的不画理由与实现不符：`diagram.mjs` 与 `flow.mjs` 都有 `class UsageError extends Error`。

- 触发条件：以该理由判断仓库是否真的没有任何类/继承，或按它复核实际代码。
- 可验证依据：`tools/diagram.mjs:17` `class UsageError extends Error {}`；`tools/flow.mjs:19` 同样定义；`tools/verify.mjs:42` 也有。`tools/lib/diagrams.mjs` 的目录本身确实是函数+冻结对象、没有领域类层次。
- 影响与修复方向：不画 UML 类图的结论仍可成立，但理由的事实陈述错误，验收 5 要求“不画理由站得住”。改写为“无领域模型/类层次，只有私有错误类；职责由架构图与调用图回答”，不要宣称全仓没有 class/继承。属该改、不阻断的错误理由。

docs/decisions/2026-12-20_diagram-first.md:191 | nit | 程序流程图与活动图合用“同步、短链路、无并行/跨角色；时序图+状态图+判定表已覆盖”的理由，只对活动图成立，程序控制流的分支/退出码并未被这三张图覆盖。

- 触发条件：按此理由认为 CLI 分支已被其他图表达，或据此声称程序流程图无信息增益。
- 可验证依据：`tools/diagram.mjs:19-33,63-106` 有参数循环、help 提前返回、未知图类/阶段 exit 2、JSON 与 render 分支；`tools/lib/flow.mjs:182-201` 有阶段分支；所示时序图（decision:61-88）只画成功路径，状态图（:92-123）是人的开发循环，判定表（:127-141）是选图规则，都不表达 CLI 内部控制流。
- 影响与修复方向：代码短小、直接读代码即可，所以**不画本身可以成立**；但理由应改为“逻辑短且直白，代码即最短说明”，与活动图分开，不要用“已覆盖”作依据。属可选措辞校正，不是要求为了凑数补画。

docs/decisions/2026-12-20_diagram-first.md:78 | nit | 图 2 把一次 `flow` 调用的实际顺序压缩得失真：`releaseOf` 是前段读 git/tag 的调用却被列在派生之后的自调用，`loadCards` 的后续读卡与 `phasesForStage` 的相对顺序也未呈现。

- 触发条件：把图 2 当作“从输入到提示的调用顺序”追读实现。
- 可验证依据：`tools/lib/flow.mjs:159-161` 先读 spec/review 并调用 `releaseOf`；:176-180 才 `hasTakeCards/hasDiagramDecision`；:182-201 派生 stage；:225-229 先 `loadCards` 再 `phasesForStage`。图 2（decision:76-81）则把读卡列进前置 REPO 往返，把 `releaseOf` 列在“派生 stage；hasDiagramDecision；hasTakeCards；releaseOf”这一条 LIB 自调用内。
- 影响与修复方向：主链路与分支答案仍正确，不影响验收结论；如需当可逐步对照的时序图，按实际调用重排即可。属实现对照的精度 nit，不是风格偏好。
