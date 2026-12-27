# R-013 从历史需求中查做法、核对证据、复用步骤 · 独立审查

- **审查者**：lead（本会话，未参与 R-013 建设；用户 2026-12-26「r13由codex建设完毕 进行审查」）
- **日期**：2026-12-26
- **审查范围**：`git diff e7ad90d..2c358f0`（HEAD `2c358f0ca2461b2ca5265a564dec778c5eb215f7`，2 笔提交 R-013.1–R-013.2）；工作树 `D:/Code/RoadBook_2G-R013`，分支 `feature/R-013`
- **需求依据**：[R-013 需求单](../specs/R-013.md)（approved）、`cards/4-2-代码审查.md`、实际 diff、本机实跑与独立临时夹具；不采信作者自评
- **审查结论**：**核心验收通过，`must-fix` 0 / `should` 1 / `nit` 1；记录为 reviewed，待人裁决是否接受 S1、合并与发布**。S1 是归档整体一致性护栏缺口，不使当前 R-011 页自身已核对的文件事实失效，故不列为阻断。
- **焦点回答**：查得到、查得回、区分未知与零、替代关系、R-011 计时配方、只读与输出稳定均已实跑满足；**被核对记录自身被篡改时会拒绝并定位**。但 `list`/`show` 不复核 `docs-archive/index.json` 与归档根，归档整体已不一致时仍返回 `ok:true`（S1）。

## 1. 范围、方法与隔离

- 起点 `e7ad90d`（R-012.6；用户批准 R-013 独立分支时的基线），终点 `2c358f0`。`git diff --shortstat e7ad90d..HEAD` 为 **8 文件、+540/−6**：新增 `tools/knowledge.mjs`、`tools/lib/knowledge.mjs`、`tools/test/knowledge.test.mjs`、`docs/knowledge.json` 与需求/审查过程文档；`README.md`、`STATE.md`、`IDEAS.md` 同步。实现不含第三方依赖、网络或常驻服务。
- R-013.1 按需求单记录的用户批准，仅在本分支把 STATE 裁决区的当前需求/下一步切到 R-013，版本与锚点仍 v0.11.0；R-013.2 未改 `AGENTS.md`、`PROCESS.md`、`cards/`、`gate`、回执、归档/计时协议、R-012 契约或既有测试。除新增的 `tools/test/knowledge.test.mjs` 外，`git diff --name-only e7ad90d..HEAD -- AGENTS.md PROCESS.md cards tools/gate.mjs tools/receipt.mjs tools/lib/receipts.mjs tools/release.mjs tools/archive.mjs tools/lib/archive.mjs tools/timing.mjs tools/lib/timing.mjs plugin design docs/decisions CHANGELOG.md` 为空。
- 主树此时在 `bb28542`（R-012.7 审查单），比 R-013 起点多一笔审查文档。`git diff main..HEAD` 表面出现删除 `docs/reviews/R-012.md`，但 merge-base 是 `e7ad90d`，R-013 未修改该文件；这是独立分支与主树各自前行的差异，不是越界删除。R-013.1–.2 未动 R-012。
- 所有写入、篡改与探针只在本机 `%TEMP%` 下由 `makeRepo()`/`mkdtemp` 新建的临时 git 仓库执行；真实仓库只做只读命令、测试、gate、回执验证。实现/测试/STATE 均未由审查者修改；本审查单以 R-013.3 单独入库。

## 2. 验收逐条结论

| # | 结论 | 我实际运行/核对到的证据 |
|---:|---|---|
| 1 | **通过** | 真实 worktree：`node tools/knowledge.mjs list --json` 退出 0，11 条、卡号 11 个唯一值，每条含 `card/version/title/status`；`list --query 计时` 只命中 R-011；独立负例 `list --query __no_such_keyword__ --json` 得 `{"ok":true,"records":[]}`、退出 0；`show --card R-012 --json` 得 `CARD_NOT_FOUND`、退出 1，未归档卡不冒充历史交付。 |
| 2 | **基本通过；整体归档校验缺口见 S1** | `show --card R-011` 默认 Markdown 与 `--json` 同组事实：现象/目标、版本、`docs-archive` 分支与 tip、首次归档 docsCommit:manifest、各文件原提交:路径/字节/SHA-256、当前账本路径与 3 个记录 ID。读取时同时校验归档 tip 文件与 manifest 指定原始提交的字节数/SHA-256；独立临时夹具篡改 `R-011/review.md` 后 `show` 退出 1、`ARCHIVE_FILE_MISMATCH` 消息含归档位置和 `R-011/review.md`、`recipe` 同样退出 1。**但**归档 tip 的 `index.json`/根条目被篡改时，`show` 仍退出 0 且 `ok:true`（S1）。 |
| 3 | **通过** | 真实 worktree：R-011 `timing.recordIds` 3 个、build `wallMs=478146`、`toolGateMs=471021`、`agentActiveMs=null`、`humanWaitMs=null`、`unknown=["agentActiveMs","humanWaitMs"]`、`open=false`，与直接 `timing.mjs report --card R-011 --json` 完全一致；R-010 `recordIds=[]`、`phases=[]`，Markdown 明示“无记录”。正式夹具的已闭合零区间得到 `wallMs=0`、`toolGateMs=0`，未知项仍为 `null`；损坏账本 `show` 退出 1、`LEDGER_CORRUPT`。 |
| 4 | **通过** | 真实元数据无替代声明，11 条状态均为“未评定”。独立夹具加一条有来源引文的 R-011→R-010 声明后：R-011 状态“已替代”、`successor.to=R-010`、配方 `verified=false` 且步骤为空；R-010 状态仍“未评定”，`predecessors[0].from=R-011`。正式测试覆盖自引用、缺目标、两卡成环、重复后继与引文/摘要不符，均退出 1、`INVALID_REPLACEMENT`；不按卡号推断。 |
| 5 | **通过** | 真实 `recipe --card R-011 --json` 的 `recipe.verified=true`、`reasons=[]`，含适用前提、顺序两步、每步预期结果、失败处理、验证版本/范围与 docsCommit 证据；Markdown 同样展示。首步与 `archive.mjs verify --tag v0.11.0 --json` 同源，第二步与 `timing.mjs report` 同源，两条真实命令都退出 0。删来源证据、改来源摘要、删版本标签、未闭合/空账本均 `verified=false` 且 `steps=[]`；已替代时也不得推荐；R-010 `recipe=null`、Markdown “无配方”。夹具需求文本内嵌的写文件命令未执行（`unexpected` 不存在）；实现无命令求值路径。 |
| 6 | **通过（所测路径）** | 正式 `node --test tools/test/knowledge.test.mjs` 4/4 绿，夹具在仓库外临时 git 仓库中先快照整个目录（含 `.git`、refs、索引、账本与 `.git/roadbook-2g/requests/sentinel.json`）后比对；未知卡 1、缺参/错参 2 由测试与独立探针复核。真实仓库连续两次 list JSON、show Markdown、recipe JSON 均逐字相等，审查前后 `git status --short --branch` 仅 `## feature/R-013`，refs 无差异，账本 SHA-256 仍 `E1DE7BF7…C374B`，未出现 `.git/roadbook-2g`。README 有复跑示例；原测试未删改；全量 gate 证据见 §4。 |

## 3. 重点独立探针（均为仓库外临时夹具）

脚本位于 `%TEMP%\rb-r013-probe.mjs`、`%TEMP%\rb-r013-later.mjs`，未入库。实际结果摘要：

1. **归档文件篡改**：在 `docs-archive` tip 的新提交里改 `R-011/review.md` → `show R-011`/`recipe R-011` 退出 1、`ARCHIVE_FILE_MISMATCH` 并指到该文件；`show R-010` 仍正常。改无关 `R-010/review.md` → `show R-010` 退出 1 并定位；`show R-011` 仍成功、`recipe R-011` 仍 `verified:true`（与 S1 的整体一致性口径有关，R-011 自身记录和来源未被改）。
2. **归档索引/根树篡改**：只改 `docs-archive/index.json` 或加入未登记根文件 → `list --json` 仍退出 0、`ok:true`；`show R-011 --json` 仍退出 0、`ok:true`，并给出该 tip；只有 `recipe` 因内部调用 `verifyArchiveTag` 得 `verified:false`，原因分别为 `ARCHIVE_INDEX_MISMATCH`、`ARCHIVE_UNEXPECTED_ROOT_ENTRY`（S1）。
3. **元数据缺失与损坏**：删 `docs/knowledge.json` 后 `show` 仍可读归档，R-011 状态“未评定”，配方 `verified=false`、`steps=[]`；文件为坏 JSON 时退出 1、`INVALID_METADATA`。
4. **后续正常归档不误杀配方**：夹具有 R-010、R-011 后，再追加一条 R-012/v0.12.0 归档并打 tag；R-011 配方在追加前后都保持 `verified:true`，tip 指向最新归档，`docsCommit` 仍是 R-011 首次归档提交，`pageTipMatches=true`。
5. **无归档分支**：`list` 退出 0、空列表；`show R-011` 退出 1、`CARD_NOT_FOUND`，不崩溃。
6. **账本/用法错误**：损坏账本由正式测试得 `LEDGER_CORRUPT`；`show --card R-999` 退出 1；`show` 缺参、`R-12` 非法格式、`list --query` 缺值均退出 2、`USAGE_INVALID`。

## 4. 复跑命令、真实输出与负控

| 记号 | 实际命令（审查时 HEAD `2c358f0`） | 真实结果 |
|---|---|---|
| T0 | `node tools/gate.mjs`（2026-12-26 本轮审查实跑，耗时 **485528 ms**） | **exit 0**；原文：`gate · RoadBook_2G-R013 @ 2c358f0` / `[绿] tests 189/189` / `[绿] receipts 126/126` / `gate = 0`。原始尾行：`GATE_EXIT=0`、`ELAPSED_MS=485528`。 |
| T1 | `node --test tools/test/knowledge.test.mjs`（2026-12-26T11:49:19+08:00 结束） | **exit 0**；`tests 4` / `pass 4` / `fail 0`；`duration_ms=96094.4196`；脚本计时 `ELAPSED_MS=96232`。 |
| T2 | `node tools/receipt.mjs verify --range e7ad90d..HEAD` | **exit 0**；`0a5cbd5 R-013.1`、`2c358f0 R-013.2` 两笔均绿；`合计 2 绿 / 0 黄 / 0 红`。 |
| T3 | `git diff --check e7ad90d..HEAD`；`git status --short --branch` | 均为 exit 0；diff 无输出、无空白错误；状态只有 `## feature/R-013`。 |
| P1 | 真实仓库 `list --json`、`show --card R-011 --json`、`recipe --card R-011 --json`、`archive.mjs verify --tag v0.11.0 --json`、`timing.mjs report --card R-011 --json` | 全部 exit 0。list 11 条唯一；配方 `verified:true`；archive verify 返回 `code:"OK"`、`docsCommit=10c515ce…`；report 的 build 五项见 §2 #3。 |
| P2 | `node %TEMP%\rb-r013-probe.mjs`（至少 6 组临时夹具） | exit 0；摘要见 §3 与 S1；覆盖无归档、索引/根树篡改、无关/目标记录篡改、缺失/坏元数据、有效替代、账本变化、用法错误。 |
| P3 | `node %TEMP%\rb-r013-later.mjs`（临时仓库再追加 R-012 归档并打 tag） | exit 0；`before.verified=true`、`after.verified=true`、`reasons=[]`；tip 从 `9cafd41…` 变为 `56c96ef…`，`docsCommit` 保持 `9cafd41…`。 |
| P4 | 真实仓库重复执行 list/show/recipe 并比对；前后 refs/账本/状态 | JSON 两次 equal、Markdown 两次 equal、recipe JSON 两次 equal；`git status` 干净；refs 无差异；账本哈希不变；无隐藏请求账。 |

**红绿/负控判断**：新增 4 条正式测试含真实正反例：归档文件篡改、账本损坏、未知卡/用法错误、自引用/缺目标/成环/缺引文、删证据/坏摘要/未闭合/空账本/删 tag 都会触发预期错误或降为不推荐；不是只测成功路径。它们没有覆盖 S1 的索引/根树和无关记录篡改，故本次用 P2 补探并发现该边界；未观察到现有 170 条测试被删改或门禁被削弱。

## 5. 六项清单、状态与承诺

1. **范围**：通过。8 文件均在 R-013 需求内；无新服务、网络、数据库、第三方依赖，未改归档/计时/回执/门禁协议或 R-012 文件；R-013.1 的裁决区变更按需求单记录的用户批准执行。
2. **验收**：逐条见 §2；六项核心接口均有实跑支持，其中验收 2 的记录级校验通过、归档整体一致性有 S1。
3. **红绿/负控**：见 §4；测试有真实鉴别力，缺口并入 S1。未发现“为绿而放宽断言”。
4. **证据/回执**：T2 两笔均绿；`show --rev HEAD --json` 字段自洽，Card 均为 R-013、Batch 为 R-013.1/.2、Anchor 前后相接、Scope-Sha 与 Gate 计数与提交前读数一致。按 AGENTS §2，工具生成与手写不可由机器区分——本项格式/来源由**人判**，我只报告无字段可疑。
5. **状态**：审查开始时干净、HEAD `2c358f0`；裁决区当前 R-013、下一步仍“R-013 建设”，版本/锚点 v0.11.0 与 tag 一致；未合并/发布，符合用户授权。记录区的后置门禁缺记见 N1。本审查单单独入库后 HEAD 前进到 R-013.3，不改实现与裁决区。
6. **承诺**：README 的 11 条、两命令默认 Markdown/JSON 用法、来源核对、零/未知、替代关系、首版 R-011 配方与“仅 `verified=true` 时取 steps”与代码和测试一致；需求单图表与实际路径一致。未把离线/临时夹具写成真机或已发布。唯一语义边界是“归档整体校验”不如 `archive verify --all` 严格（S1）。
7. **图示**：需求单 DFD 已把计时账本→配方、版本/归档→验证、验证失败→原因与空步骤画出，与 `knowledge()` → `relationships()` → `timingRecipe()` → `verifyArchiveTag()`/`buildReport()` → 输出一致；无数据库/对象层次/部署的“不画”理由成立。

## 6. Findings

### must-fix（不改不能交付）

无。

### should（应改，写清影响）

#### S1. 归档整体已不一致时，`list`/`show` 仍返回 `ok:true`；完整性只覆盖被读取的归档记录

- **位置**：`tools/lib/knowledge.mjs:27-49`（`catalog` 只用 `listArchive` 和逐个文件校验，没有核对归档索引/根树）、`:123-162`（list/show 直接基于 catalog/page 返回；只有 `timingRecipe` 调 `verifyArchiveTag`）；复用的 `tools/lib/archive.mjs:154-164` 仅读 manifest，索引核对在另一路径。
- **触发与实跑（P2）**：临时夹具在 `docs-archive` tip 的新提交里只把 `index.json` 改坏（或新增一个未登记根文件），不改 R-011 记录：`node tools/knowledge.mjs list --json` 仍 exit 0、`ok:true`；`show --card R-011 --json` 仍 exit 0、`ok:true` 并报告 `archive.tip`；只有 `recipe`（因内部调用 `verifyArchiveTag`）给出 `verified:false` 与 `ARCHIVE_INDEX_MISMATCH`/`ARCHIVE_UNEXPECTED_ROOT_ENTRY`。同类地，改无关 `R-010/review.md` 后 `show R-011` 仍成功、`recipe R-011` 仍 `verified:true`；`show R-010` 才拒绝。
- **影响**：验收 2 的“临时副本篡改归档后拒绝输出可信页”只对**所读卡自身的文件/文件摘要**成立。如果调用方把 `show` 的 `ok:true` 当作整个 `docs-archive` 一致性证明，可能在索引/其他记录已损坏时继续复用；当前 R-011 页的正文、来源和计时数值在目标记录完好时仍可核验，故列 should，不阻断核心交付。索引是派生物，不影响已核对记录的事实，但页面给出的归档 tip 已不是可全量验证的归档。
- **建议**：在 `catalog`/show 的边界统一调用现有的索引/根树核对（或 `verifyArchiveTag` 同等口径），或明确在契约/错误码上区分“记录级可读”与“归档整体通过”。补临时夹具回归：篡改 `index.json`、加入未登记根条目、篡改无关记录后，断言预期的拒绝或已验证状态。测试不能只改 `R-011/review.md` 一处。

### nit（可选）

#### N1. STATE 记录区未回写 R-013.2 提交后的门禁读数

- **位置**：`STATE.md:21` 写“R-013.2 收口以提交后的 git status -sb 为准”，`STATE.md:41` 只记 R-013.1 提交后 gate `185/185、125/125`，没有 R-013.2 提交后读数。
- **实际**：审查时 HEAD `2c358f0`、工作树干净；T0 实跑为 tests **189/189**、receipts **126/126**、exit 0（485.5s）。这不影响代码与验收；建议在审查后下一笔记录区回写中补上（裁决区不动）。

## 7. 结论与下一步

- **must-fix 0**；核心验收 1–6 均通过，审查结论为**通过（reviewed）**；**should 1（S1，归档整体完整性护栏）**、**nit 1（N1，STATE 后置读数）** 不阻断。
- **交人裁决**：是否接受 S1 留待后续小修，或先修 S1 再合并；是否合并 `feature/R-013`、是否发布 v0.13.0，均未由审查者代决，也未执行。R-012 现场保持原状。
- **未验/边界**：本次只在当前 Windows/Node/Git 本机用真实临时仓库验证；未发布、未打 tag、未归档 R-013、未运行外部模型或持久服务。临时探针未入库，正式回归以 `tools/test/knowledge.test.mjs` 为准。
