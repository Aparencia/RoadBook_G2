# R-011 分段计时账本 · 代码审查

> **第四轮复审导航（2026-12-25）**：最新复审对象为 **`173b007`**（全量 `62890d6..173b007`，增量 `f8627b0..173b007`）。前三轮原文、历史计数与当时结论全部保留；M5 的最终核销、新 nit 与**当前有效结论只看文末“第四轮独立复审”**。此前导航中的“当前/最新”均为当时轮次。

> **第三轮复审导航（2026-12-24）**：最新复审对象为 **`f8627b0`**（全量 `62890d6..f8627b0`，增量 `e23b1a9..f8627b0`）。前两轮原文、历史计数与当时结论全部保留；M3/M4/S5/S6 的本轮核销、新发现与**当前有效结论只看文末“第三轮独立复审”**。第二轮导航中的“当前”仅指第二轮当时。

> **复审导航**：本文件前半（至「第二轮独立复审」前）是首轮 `62890d6..1c976a1` 的记录，原文与历史计数保留。当前复审对象是 **`e23b1a9`**；首轮 findings 的关闭情况和当前有效结论只看文末“第二轮独立复审”。首轮行号对应 `1c976a1`，本轮新 finding 行号对应 `e23b1a9`。

- **审查者**：独立只读子代理 `reviewer-r011`（未参与本次编码）
- **日期**：2026-12-24
- **审查范围**：`git diff 62890d6..1c976a1`，HEAD `1c976a1e3ce4af2e107fcc02ad90f1ca0dd3fa93`，4 笔提交（R-011.1–R-011.4）
- **需求依据**：[R-011 需求单](../specs/R-011.md)（approved）、实际 diff、门禁/回执证据；不采信作者自评或提交正文中的自述作为通过依据
- **审查结论**：**不通过，退回建设修复**。`must-fix` 2 项（M1、M2），`should` 4 项（S1–S4），`nit` 2 项（N1–N2）。M1、M2 清零并重审前不得交付。

## 1. 范围、方法与隔离

已先读 approved 需求单、`cards/4-2-代码审查.md`、`AGENTS.md` 与实际 diff，再读最终文件。起点 `62890d6` 为 R-010.11，审查边界为 4 笔 R-011 提交；基线 diff 干净（`git diff --check` 退出 0）。

所有写入、损坏、并发、变异实验均在仓库外的 `%TEMP%\r011-review-independent\` 下新建的临时 git 仓库/临时 `tools` 副本中执行。真实仓库只运行只读 git、`node --test tools/test/timing.test.mjs`、`report` 与回执校验；已确认计时测试全部经 `helpers.mjs` 的 `makeRepo()` 建在系统临时目录，CLI 均接收指向临时仓库的 `--cwd`（`--` 之前）。全量 `node tools/gate.mjs` 采用任务提供的当前 HEAD 真实输出，未由本审查重复跑完 514 秒。

**审查执行事故（如实留档，非产品 finding）**：第一版临时实验夹具误把 `exec` 的 `--cwd <临时仓库>` 接在 `--` 之后，子 Node 收到该参数后退出 9，而真实 CLI 以当时工作目录（真实仓库）运行并向 `docs/timing/ledger.jsonl` 误追加 1 行（`id=t-my16d6ra-56e831a6`，`exitCode=9`）。发现后仅执行 `git restore --worktree -- docs/timing/ledger.jsonl` 撤销本次由我造成的未提交变化；恢复后 worktree 与 HEAD blob 均为 `c20630365f6649275d77eee573348ea6d1a86677`，471 bytes、3 行，`git diff --exit-code -- docs/timing/ledger.jsonl` 退出 0、工作树干净，lead 已独立核验。此后夹具均把 `--cwd` 插入 `--` 之前，并核验写入只发生在临时仓库；未再对真实账本执行写命令。

实跑索引（脚本均为仓库外临时夹具，命令中的临时仓库各不相同）：

| 记号 | 实际命令 | 退出/结果 |
|---|---|---|
| T1 | `node --test tools/test/timing.test.mjs`（cwd 真实仓库） | exit 0；tests 8 / pass 8 / fail 0；`duration_ms=29352.9669`，墙钟 29582ms |
| T2 | `node %TEMP%\r011-review-independent\acceptance-a.mjs` | 夹具 exit 0；对真实 CLI 建 8 个临时仓库，实跑验收 1–4 正控及注入探针 |
| T3 | `node %TEMP%\r011-review-independent\acceptance-b.mjs` | 夹具 exit 0；实跑验收 5–6、损坏/编码/参数边界、exec 启动与落账失败 |
| T4 | `node %TEMP%\r011-review-independent\property.mjs` | exit 0；`PROPERTY_CASES=1500 cardsPerCase=3 … mismatches=0 distinctReportShapes=2385` |
| T5 | `node %TEMP%\r011-review-independent\mutations.mjs` | 夹具 exit 0；基线副本 8/8；6 个变异体均 exit 1（详见 §3） |
| T6 | `node %TEMP%\r011-review-independent\concurrency.mjs`；`concurrency-barrier.mjs` | 自然并发 2–64 进程未复现错写；快照屏障 8 进程可复现（详见 S4） |
| T7 | `node tools/receipt.mjs verify --range 62890d6..1c976a1`；逐笔 `receipt.mjs show --rev <sha>` | 均 exit 0；范围 4 绿 / 0 黄 / 0 红 |

## 2. 八条验收逐条结论与实跑证据

以下 CLI 均为真实 `tools/timing.mjs` 在独立临时 git 仓库上运行；`--json` 模式的成功输出为真实 stdout，未改写数值。为节省篇幅，命令以验收原样参数展示，实际均由 T2/T3 以 `--cwd <该临时仓库>` 调用并记录完整输出。

| # | 结论 | 我实际运行的命令、退出码与关键输出 |
|---:|---|---|
| 1 | **通过** | 空仓库 `report --card R-011 --json` exit 0：`{"ok":true,…,"phases":[]}`，报告后账本仍不存在。`start --card R-011 --phase build --at 2026-12-24T01:00:00Z --json` exit 0；`stop … --at 2026-12-24T01:10:00Z --json` exit 0；账本 2 行 `phase_start,phase_end`、`closesMatches=true`、原始字节 LF 且无 CR。`report --json` exit 0：`wallMs=600000, agentActiveMs=null, humanWaitMs=null, toolGateMs=null, unknown=["agentActiveMs","humanWaitMs","toolGateMs"], open=false, openSince=null`；文本为 `agentActiveMs=未知 humanWaitMs=未知 toolGateMs=未知`。另仅 start 后报告 exit 0：四类全 `null`、`unknown` 含四类、`open=true, openSince=2026-12-24T01:00:00.000Z`；文本全显示“未知”。 |
| 2 | **通过** | 同窗口 `01:00–01:10` 写入 agent `01:01–01:04`、`01:03–01:05`，human `01:05–01:06`，tool `01:06–01:07` 与窗外 `01:20–01:21`；全部 exit 0。`report --json` exit 0：`wallMs=600000, agentActiveMs=240000, humanWaitMs=60000, toolGateMs=60000, unknown=[]`。重开 `build 01:30–01:32`：重开未关时仍 `wallMs=600000, open=true, openSince=01:30`，关闭后 `wallMs=720000`；随后开 `review`：build `open=false`，review 四类 `null`、`unknown` 四类、`open=true`。另独立构造仅窗外 tool 记录和跨界 agent 记录：`toolGateMs=0` 且不在 `unknown`、`humanWaitMs=null`，跨界 agent 只算窗内 `60000`。T4 用独立分钟集合参考模型逐项比对并集/裁剪/未知/open，1500 组×3 卡无差异（含零时长窗、重开、窗外、未闭合）。 |
| 3 | **通过（验收要求范围）** | 实跑 `exec --card R-011 --phase build --label gate --json -- node -e "setTimeout(() => process.exit(7), 30)"`：工具 exit **7**；记录 `kind=tool_gate,label=gate,exitCode=7,source=timing:exec,start=2026-12-24T06:23:09.332Z,end=2026-12-24T06:23:09.578Z`，`start<end`；关阶段后报告 exit 0：`wallMs=1134, toolGateMs=246, agentActiveMs=null, humanWaitMs=null, unknown=["agentActiveMs","humanWaitMs"]`。另成功子命令 exit 0，报告 `wallMs=1121, toolGateMs=241`。`agent_active`/`human_wait` 仍为 `null`。启动不存在命令：exit 2、已落一条 `exitCode:null` 的真实区间；只读账本导致追加失败：exit 1 `LEDGER_WRITE_FAILED`、子进程仍已运行但账本未改。Windows 下自终止探针被 Node 报为整数 exit 1 而非 `signal`，POSIX 信号分支本次**判不了**（缺可控信号环境；仅静态见 `tools/timing.mjs:179-186`）。 |
| 4 | **通过** | 临时仓库先写 `R-011/review 02:00–02:01`、`R-011/build 01:00–01:10`、`R-012/build 03:00–03:08`、各自区间；全部 exit 0。`report --card R-011 --json` exit 0：阶段顺序 `["build","review"]`、build `wallMs=600000, agentActiveMs=180000`，review `wallMs=60000` 且其余未知；未混入 R-012 的 human `60000`。文本报告逐项同值：`build wallMs=600000 agentActiveMs=180000 humanWaitMs=未知 toolGateMs=未知`、`review wallMs=60000 …`。`report --card R-012 --json` 仅见 R-012 `wallMs=480000,humanWaitMs=60000`；合法但无记录的 `R-999` 返回 `phases:[]` exit 0。字段集合/顺序与 T4 比对一致。 |
| 5 | **不通过（M1、M2；另 S1、S2）** | 已在 build 打开后实跑 13 个拒绝用例：重复 start→exit 1 `PHASE_ALREADY_OPEN`；错阶段 stop→exit 1 `PHASE_NOT_OPEN`；stop 早于 start、log reverse→exit 1 `TIME_ORDER_INVALID`；非法卡/阶段/kind/缺阶段/缺时区/不可解析时间/非法 id→exit 2；exec 缺 `--`→exit 2 `USAGE_INVALID`；`exec … --` 无命令→exit 2 `EXEC_COMMAND_REQUIRED`；13 次后账本与原字节完全相同。关闭后再 stop→exit 1 `NO_OPEN_PHASE`。既有账本追加带换行的坏 JSON 第 3 行：report 与写命令均 exit 1 `LEDGER_CORRUPT`，消息“第 3 行：不是合法 JSON”，账本不变。**但**缺末尾换行的截断账本 exit 1 却没有行号（M1）；`2026-02-30T01:00:00Z`/`2026-04-31…` 被 exit 0 接受并改写为 3 月 2 日/5 月 1 日并落账（M2）；符合公布正则的阶段/幂等 id 被 exit 2 拒绝（S1）；JSON 模式解析阶段错误不是 JSON（S2）。 |
| 6 | **通过（规格的顺序契约）** | 临时仓库含已提交 `README.md`、`docs/timing/.keep`，先快照全部文件（含 `.git`）内容哈希。`report` exit 0，快照变化 0、不创建账本。首次 `log --kind agent-active --id evt.1 --start …10:00+08:00 --end …10:05+08:00 --json` exit 0，规范化为 `kind=agent_active,start=02:00Z,end=02:05Z`；全树仅新增 `docs/timing/ledger.jsonl`。原命令重试与等价规范形式（下划线、Z 时间）重试均 exit 0 `code:"NOOP"`、账本字节不变；改 label 后同 id exit 1 `ID_CONFLICT`、账本不变。两次不带 id 的 log 均 exit 0，生成 `t-my16f34h-640a9b84`、`t-my16f3gk-b9359802`，互异且符合 `ID_RE`。最终 HEAD 未变、staged 为空、`git status --porcelain --untracked-files=all` 仅 `?? docs/timing/ledger.jsonl`；所有写入后的全树变化仅该账本，原 3 行 LF、无 CR、旧前缀逐字节保留。**并发调用不满足此保证，见 S4。** |
| 7 | **通过（可核验范围）** | 真实 `docs/timing/ledger.jsonl` 3 行：05:53:04.376Z 开 build；05:53:07.853Z–06:00:58.874Z `source=timing:exec,label=gate,exitCode=0`；06:01:02.522Z 关并 `closes` 开记录。独立算术：墙钟 478146ms、工具 471021ms，均位于闭合窗内。真实运行 `node tools/timing.mjs report --card R-011 --json` exit 0：`wallMs=478146,agentActiveMs=null,humanWaitMs=null,toolGateMs=471021,unknown=["agentActiveMs","humanWaitMs"],open=false`；文本为 `wallMs=478146 agentActiveMs=未知 humanWaitMs=未知 toolGateMs=471021`。R-011.3 提交于 05:52:59Z、R-011.4 于 06:09:58Z，时序自洽，未见补零或编造另两类。历史“确由该 gate 进程产生”单凭文件不能独立重现，只能判不了；但账本形态、算术、提交时序与当前门禁证据无矛盾。 |
| 8 | **部分完成：建设侧通过，发布侧未到** | 仓库外实跑新增测试 8/8；当前门禁证据 `tests 167/167`、`receipts 112/112`、exit 0；diff 中原有测试零改动，仅新增 `tools/test/timing.test.mjs`。`design/timing.md` 有命令、schema、计算口径、退出码/错误码与 DSH 边界，`README.md` 有用法/状态；AGENTS/PROCESS/cards/gate/旧工具/插件/归档均无 diff。范围 4 笔回执 `verify` 4 绿（§4）。但本审查尚有 M1、M2 未清零，不能称独立审查通过；按流程，定稿归档、带 `Docs-Commit` 的 v0.11.0 tag/bundle、人放行与发布回滚验证属审查后的步骤，当前 HEAD 无 v0.11.0 tag，后置项**未到/未验**，不预判通过。 |

**门禁证据（任务提供，当前 HEAD 作者真实工作树）**：命令 `node tools/gate.mjs`，cwd `D:\Code\RoadBook_2G`，HEAD `1c976a1`，退出码 0，耗时 514s；实际输出原文：

```text
gate · RoadBook_2G @ 1c976a1
[绿] tests 167/167
[绿] receipts 112/112
gate = 0
```

## 3. 红绿与负控检查

**基线**：真实仓库 `node --test tools/test/timing.test.mjs` exit 0，8/8；临时副本未变异也 8/8。作者在提交正文声称先红后绿，但新增测试与实现同在 R-011.3、仓库无独立先红输出可复核，不能据此确认历史 TDD；以下以独立变异实跑判断判据是否真会红。

把整个 `tools/` 复制到仓库外，分别对副本中的一行实现做定向破坏，运行副本自己的 `node --test tools/test/timing.test.mjs`（不触碰真实代码/账本）：

| 变异 | 破坏内容 | 实跑结果 |
|---|---|---|
| V0 基线副本 | 无 | exit 0；8 pass / 0 fail |
| V1 并集 | `mergeIntervals` 改为每段直接保留、不合并 | exit 1；7 pass / **1 fail**（“区间并集与窗口裁剪，多阶段隔离且排序稳定”） |
| V2 裁剪 | `clippedUnionMs` 直接返回 `unionMs(intervals)`，不裁窗 | exit 1；7 pass / **1 fail**（同上，窗外 tool 使其不通过） |
| V3 未知 | 无 kind 记录时由 `null` 改为 `0` | exit 1；5 pass / **3 fail**（阶段未知、并集/未知、exec 三类测试） |
| V4 退出码 | `exec` 一律 `exitCode=0` | exit 1；7 pass / **1 fail**（exec 退出码保留测试） |
| V5 幂等 | 禁用同 id 同内容 `NOOP` 分支 | exit 1；7 pass / **1 fail**（幂等/冲突测试） |
| V6 只追加 | `appendFileSync` 换成 `writeFileSync` | exit 1；2 pass / **6 fail**（含只追加/旧前缀测试） |

结论：现有测试不是自说自话，核心计算与 CLI 行为被改坏确实会红。但覆盖有具体空洞，解释了 M1/M2/S1–S4 为何在 8/8 绿时仍存在：

- [timing.test.mjs:228-242](../../tools/test/timing.test.mjs#L228-L242) 只追加“带末尾换行的坏 JSON”并断言行号；没有“合法前缀缺末尾 LF/最后一行截断”的用例，故 M1 漏网。
- 没有非法日历日期（如 2 月 30 日）或等价正例，故 M2 漏网；非零且严格 `start<end` 的断言只覆盖 40ms 正常子进程，未覆盖日期规范化边界。
- 没有符合公布正则但值含连续 `--` 的 phase/id 正控，也未测 label/source 缺值后紧跟 flag，故 S1 漏网；JSON 模式错误只测业务/语义错误，没有测解析期错误，故 S2 漏网。
- 没有 CRLF/非法 UTF-8 既有账本的损坏负控（S3）；没有并发读—校验—追加用例（S4）；“所有区间都在窗外应报 0 而非 null”仅由本审查 A2b/T4 验证，未被现有测试单独锁定。

## 4. 证据与回执

- 四笔均 `Roadbook-Card: R-011`，`Roadbook-Batch` 依次 R-011.1、.2、.3、.4；`receipt.mjs verify --range 62890d6..1c976a1` exit 0：“4 提交…合计 4 绿 / 0 黄 / 0 红”。逐笔 `receipt.mjs show --rev` 均 exit 0，Anchor 均指向实际父提交，Scope 校验由 verify 通过。
- Gate trailer 链自洽：R-011.1 `tests=159/159;receipts=108/108`；.2 `159/159;109/109`；.3 `167/167;110/110`；.4 `167/167;111/111`，均 `gate=0`。任务提供 HEAD 复跑为 `167/167;112/112;gate=0`，每笔多一条回执、最终比 .4 的读数多 1，和当前计数吻合。
- 回执字段自洽不证明经 `receipt.mjs commit` 生成；按 AGENTS §2 这一点人判。未发现可疑的错 Card/Batch/Anchor/Scope/Gate；不把格式自洽声称为工具取证的独立证明。
- 真实当前 HEAD 全量门禁原文见 §2；本审查只复跑其余必要定向与外部副本，不伪称自己跑过 514 秒全量门禁。

## 5. 逐项清单（4-2 卡七项）

1. **范围：通过。** 9 个变更文件均可归入 R-011：`IDEAS.md`（入池/激活）、`STATE.md`（批准后落当前需求）、`docs/specs/R-011.md`（需求单起草/转 approved）、`README.md` 与 `design/timing.md`（用法/设计）、`tools/timing.mjs`+`tools/lib/timing.mjs`+`tools/test/timing.test.mjs`（实现/测试）、`docs/timing/ledger.jsonl`（自用证据）。无 AGENTS/PROCESS/cards/gate/回执 schema/flow/trace/archive/release/plugin 改动，无第三方依赖；`git diff --numstat tools/test` 仅新增 282 行测试，原有测试零改动。未发现越界功能。
2. **验收：见 §2。** 1、2、3、4、6、7 通过（6 的顺序范围）；5 不通过（M1、M2，另有 S1、S2）；8 建设侧通过、发布后置项未到且 must-fix 未清零。数学核心的正控与独立参考模型支持并集、裁剪、重叠、未知、开/关/重开、多卡隔离、排序与文本/JSON 一致性。
3. **红绿：见 §3。** 现有 8 条测试有真实鉴别力（6 个变异全部转红）；但截断行号、无效日期、解析边界、编码和并发覆盖不足，不能仅据 8/8 判验收全过。
4. **证据/回执：通过。** 4 笔回执范围校验全绿、字段链自洽；门禁证据原文计数一致。工具生成与否属人判，不虚称机器可辨。
5. **状态：基本一致，有滞后 nit（N2）。** 审查时 HEAD 正确、工作树干净（写入本审查单前）；`STATE.md:13-16` 当前需求 R-011、版本/锚点 v0.10.0 与带注解 tag 指向 `7bbe459d…` 一致，HEAD 无 v0.11.0 tag；下一步仍指向真实需求 R-011 而非虚指。`STATE.md:20` 仍写 R-010 released、`:14` 仍写 R-011 建设，`IDEAS.md:36` 更写“草稿待批”，与已批准且已实现待审查不符，见 N2。
6. **承诺：不完全一致。** 已兑现有：命令面/退出码主路径、四类并集裁剪/未知、顺序幂等、追加不改索引/HEAD、exec 直接数组启动并保留非零退出码、无 DSH 接入、文档命令与测试计数（README 132+27+8=167）。不一致处逐条即 M1（截断无行号）、M2（不存在日期本应退出 2 却落账）、S1（公布正则与可接受值不一致及吞 flag）、S2（设计称 JSON 失败为 stdout 一行，解析阶段相反）、S3（文档称 UTF-8 LF/畸形不跳过，CRLF 与坏 UTF-8 被接受）、S4（只追加/幂等仅在无并发重叠时成立，需收窄承诺或加互斥）。`exec` 启动失败/落账失败已实跑符合设计；POSIX 信号分支在 Windows 判不了，不据此加减分。
7. **图示：通过。** 需求单 `## 图示` 的数据流图有实际内容：人/agent 的 start/stop、显式 log、exec 真测量进入 CLI，append ledger，再按 card/phase 校验/并集/裁剪到 JSON/文本，DSH 虚线明确“本版不接/未来适配器”；与代码入口、lib、账本路径和测试一致，不是装饰图。状态图覆盖开、关、重开、open/openSince；设计图 `design/timing.md:102` 进一步明确重复 start 不允许（代码 `PHASE_ALREADY_OPEN` 与现有测试一致）。ER/类/部署不画的数据/无独立对象生命周期/本机 CLI 无服务理由成立，无图上成立而代码不成立之处需单列。

## 6. Findings

### must-fix（不改不能交付）

#### M1. 缺末尾换行/截断的账本报 `LEDGER_CORRUPT` 却不带行号

- **位置**：`tools/lib/timing.mjs:59`
- **触发条件**：既有账本末尾缺 LF；包括合法前缀后最后一行被截断的常见损坏形态，`report`、`start`、`stop`、`log`、`exec` 任一读账本路径。
- **影响**：退出码虽为 1 且拒绝追加，但返回 `{"ok":false,"code":"LEDGER_CORRUPT","message":"账本末尾缺少换行（截断或手改）"}`，没有要求定位的损坏行号；直接违反验收 5“畸形/截断…报 LEDGER_CORRUPT（含行号）”，自动化无法按行定位，且现有测试只覆盖带换行的坏 JSON。
- **可验证检查**：临时仓库写两行合法 JSON，去掉最后两字节使无末尾 LF；运行 `node tools/timing.mjs report --card R-011 --json --cwd <临时仓库>`，实跑 exit 1、`hasLineNumber=false`；同类 `log` exit 1 账本字节不变。应带最后一行行号（并为缺末尾 LF 与部分截断各留回归）。

#### M2. 不存在的日历日期被静默滚到别的日期并写入账本

- **位置**：`tools/lib/timing.mjs:35-41`（实际缺陷在 `:39-41` 仅用 `Date.parse`/有限数判定，不回验日历分量；CLI 入口 `tools/timing.mjs:94-102`）
- **触发条件**：`start/stop --at` 或 `log --start/--end` 使用符合正则但日历不存在的 ISO 写法，如 `2026-02-30T01:00:00Z`、`2026-04-31T01:00:00Z`；账本中既有此类非法日期也会被当作合法记录读入。
- **影响**：实跑 `start … --at 2026-02-30T01:00:00Z --json` **exit 0**，写入 `"at":"2026-03-02T01:00:00.000Z"`；同一仓库 `log … --start 2026-04-31T01:00:00Z --end 2026-04-31T01:01:00Z --json` **exit 0**，写入 `start:"2026-05-01T01:00:00.000Z"`。把无效输入变成另一天，会直接污染墙钟/工具区间并违反设计“日期不存在是用法错误退出 2”、验收 5“不可解析时间退出 2、失败不追加”，属计时正确性缺陷。
- **可验证检查**：在全新临时仓库运行上述两条命令；期望 exit 2 `TIMESTAMP_INVALID`、无账本变化，实际 exit 0 且各追加一行。应严格校验年月日/时分秒及偏移的日历有效性，防 `Date.parse` 自动归一化，并覆盖闰年/小月边界。

### should（应改，写清影响；不单独充作本次 must-fix）

#### S1. 参数解析用“值含 `--`”猜缺值：拒绝合法 slug/id，且 label/source 会吞下一个 flag

- **位置**：`tools/timing.mjs:61-66`（`value.includes('--')` 启发式；`label`/`source` 被豁免）
- **触发条件**：① `--phase` 或 `--id` 按需求公布的正则合法但含连续连字符，如 `build--qa`（符合 `^[a-z][a-z0-9-]{0,31}$`）、`evt--1`（符合 `^[A-Za-z0-9._-]{1,80}$`）；带 `--` 的合法 `--cwd` 路径同样中招。② 可选 `--label`（或 `--source`）漏值、后面紧跟 `--json`/`--source` 等开关。
- **影响**：①实跑 `start … --phase build--qa … --json` exit 2、stderr `--phase 缺值`；`log … --id evt--1 … --json` exit 2、`--id 缺值`，无账本写入；两个值独立正则检验均为 true。②实跑 `log … --label --json` exit 0，账本 `label:"--json"`，并因 `--json` 被当作值而输出文本模式。前者拒绝契约允许的输入，后者静默录错 label、背离调用意图；解析器不应靠值内容猜边界，应要求选项后确有值且区分已知 flag/缺值。
- **可验证检查**：临时仓库执行上述三条（S1①两条、②一条），对照退出码与账本 label。补 `phase=build--qa` 与 `id=evt--1` 的合法正控，以及“`--label` 缺值后接 `--json` 必须 exit 2”负控。

#### S2. `--json` 模式在解析阶段失败时仍输出纯文本/用法，不是一行 JSON

- **位置**：`tools/timing.mjs:194-197`；同类早退 `:205-208`、`:218-221`（未走使用 `opts.json` 的 `fail()`）
- **触发条件**：shell/自动化调用带 `--json`，但出现未知参数、未知子命令、无子命令或选项缺值等解析期错误，如 `start --json --bogus`、`wat --json`、`start --json --card`。
- **影响**：三条均实跑 exit 2、stdout 为空、stderr 为“未知参数/未知子命令/…缺值 + 用法”纯文本；同文件 `start --json`（缺 card）却 stdout 一行 `{"ok":false,"code":"CARD_INVALID",…}`。设计 `design/timing.md:47` 承诺“JSON 模式失败输出 `{ok:false,code,message}` 到 stdout 一行”，行为随错误阶段变化，机器调用者不能统一解析；应在解析错误时也记住已见 `--json`（或先做轻量标志扫描）并保持退出 2。
- **可验证检查**：分别运行上述四条，比较 stdout 可 JSON.parse 且含 `ok:false/code/message`；实际后三条仅纯文本 stderr。

#### S3. 账本格式校验接受 CRLF 与非法 UTF-8，未做到严格 UTF-8 LF/不静默跳过

- **位置**：`tools/lib/timing.mjs:59-74`（仅按 LF 切分且 JSON.parse 容许行尾 CR/空白）与 `:128-136`（`:129` 以 `utf8` 宽松解码，坏字节变 U+FFFD）
- **触发条件**：既有账本被编辑器改成 CRLF，或字符串字段内混入非法 UTF-8 字节（其余 JSON 结构仍完整）。
- **影响**：实跑将两行合法账本转 CRLF 后 `report --json` exit 0 并正常报告 `wallMs=300000`；再 `log` exit 0，之后字节统计为 CRLF=2、单独 LF=1，形成混合行尾并继续往非 LF 账本追加。另将 `label:"ok"` 内两字节改为 `ff fe` 后 `report --json` 仍 exit 0，`humanWaitMs=60000`，坏字节被宽松解码掩掉，违反设计 `design/timing.md:13`“UTF-8、LF…畸形不跳过”和需求 6 的格式承诺。应拒绝非 LF 行尾及解码替换/非法 UTF-8（例如先读原始字节严格解码，再验证行内容）。
- **可验证检查**：上述两次临时账本改写及 `report --json`；期望 `LEDGER_CORRUPT` 带行号、不追加。实际两次 report 均 exit 0；CRLF 场景还成功追加形成混合行尾，坏编码字段被静默接受。

#### S4. 读—校验—追加之间无互斥：读快照重叠的并发调用返回成功却写坏账本

- **位置**：`tools/timing.mjs:290-301`（start 读后查内存 open 再 append）、`:368-394`（log 读后比对 id 再 append）、`:150-173`（exec 同型）；无锁的追加在 `tools/lib/timing.mjs:139-143`
- **触发条件**：两个以上进程并发对同一仓库写账本，且其读账本到追加的临界区发生重叠（同一 id 重试或同卡同时 start）；规格未明示并发支持，但 CLI/未来适配器/多个终端并无互斥保护。
- **影响**：自然无屏障并发 2/4/8/16/32/64 个同 id log 与 2/4/8/24/48 个同 start 未复现（启动错开）；随后仅在子进程预载中把目标 `readFileSync` 的返回快照统一到屏障后释放（不改仓库实现），8 个真实 CLI 进程均在释放前取得同一旧快照：同 id 场景 **8/8 exit 0、8/8 `code:"OK"`、账本 8 行**，随后 report exit 1：`LEDGER_CORRUPT 第 2 行：id 重复：same-event`；同 start 场景 **8/8 exit 0 OK、8 行 phase_start**，report exit 1：`第 2 行：R-011 已有未闭合阶段 build`。check-then-append 的 TOCTOU 真实存在：一旦窗口重叠，单开约束与同 id 幂等被破坏，后续正常读取即持续 `LEDGER_CORRUPT`，工具自身无法再追加修复。
- **可验证检查**：用屏障夹具使 N 个进程取得同一旧账本后同时继续，统计成功数/账本行数/随后 report；已复现 8/8 成功即损坏。至少需跨进程互斥或原子追加+CAS/lock 协议（含 Windows），并对冲突给出稳定错误码，不把成功已落盘的重复记录留给下次读取报损坏；因验收未明示并发，本项判 should，若将并发纳入正式支持面则应升格 must-fix。

### nit（可选）

#### N1. 自动 id 仅靠毫秒+32 位随机后缀，start/stop/exec 分配时未检查已有 id

- **位置**：`tools/lib/timing.mjs:225-227`；无查重使用点 `tools/timing.mjs:163`、`:300`、`:334`（log 分配会自动进入已有 id 检查，碰撞会 `ID_CONFLICT`）
- **触发条件**：同一毫秒内两次 `newId()` 的随机后缀相同（自然概率约 2^-32/同毫秒对，极低；或嵌入环境替换时钟/随机源）。
- **影响**：在临时副本以仅测试预载固定 `Date.now()` 与 `Math.random()` 实跑 start、stop：两次均 exit 0 `OK`，两条记录 id 同为 `t-mxzmrz0g-8`；随后 `report --json` exit 1 `第 2 行：id 重复`。这是生成唯一性与损坏防线的小概率缺口，正常顺序实跑 2 个自动 id 互异。
- **可验证检查**：预载固定时钟/随机数后临时仓库 `start` 再 `stop`（均不供 id），观察两次成功同 id、report 失败。建议用内置 `crypto.randomUUID()`/充足熵并在追加前对照已用 id 重试；优先级低。

#### N2. 批准与建设状态在 IDEAS/STATE 记录区滞后

- **位置**：`IDEAS.md:36`（仍“草稿待批”）；`STATE.md:14`（下一步仍“R-011 建设”）、`:20`（圈状态仍“R-010 released”）
- **触发条件**：阅读想法池/事实源判断当前阶段。需求已于 R-011.2 approved，README 已写“已实现，待审查与发布”，IDEAS 却称草稿待批；STATE 裁决区当前需求正确、下一步仍是真实 R-011，但阶段停在建设且记录区未反映已交审。
- **影响**：不改变运行行为或提交/tag 一致性，但会误导人或后续 agent 对审批/进度的事实读取。
- **可验证检查**：`git grep -n -E '草稿待批|下一步：R-011|圈状态' -- IDEAS.md STATE.md` 对照需求首行 approved；将状态文字同步到实际阶段。属文档 nit，不阻断功能判定。

## 7. 结论与计数

| 严重度 | 编号与计数 | 处理要求 |
|---|---|---|
| **must-fix** | **M1、M2，共 2 项** | 必须修复并补能转红的回归后，在修复 diff 上重审；清零前不得进入交付/发布 |
| **should** | **S1、S2、S3、S4，共 4 项** | 应处理；尤其 S4 若纳入并发使用需按阻断级重新裁定 |
| **nit** | **N1、N2，共 2 项** | 可选改进，不单独阻断 |

**总体结论：当前 `62890d6..1c976a1` 不通过。** 时间并集/裁剪/重叠/未知的核心数学、顺序幂等与只追加、真实自用时长、回执和范围总体扎实；但 M1 直接违反“截断账本报错带行号”的验收 5，M2 会把不存在的日期静默改日并成功落账，必须先修复 M1、M2。审查者只报告，不修代码、不发布；must-fix 的最终裁定权在人。

---

# 第二轮独立复审

- **审查者**：仍为未参与编码的独立只读子代理 `reviewer-r011`
- **日期**：2026-12-24
- **复审对象**：全量 `62890d6..e23b1a9`（5 笔提交）；重点工作增量 `1c976a1..e23b1a9`（R-011.5=`e23b1a9348b6d6095814746409d72fb2b9686f9e`，8 文件）
- **依据**：approved 需求单、真实 diff、当前门禁证据、独立临时仓库复跑；不采信提交正文自评或作者所称红绿过程
- **当前结论**：**仍不通过，退回修复锁协议**。首轮 M1、M2、S1、S2、S3、N1、N2 关闭；**S4 未完全关闭，其残余由新 must-fix M3、M4 承接**。当前剩余 **must-fix 2（M3、M4）/ should 2（S5、S6）/ nit 0**。

## A. 本轮范围、实跑索引与工作树

R-011.5 实际改动为 `tools/lib/timing.mjs`、`tools/timing.mjs`、`tools/test/timing.test.mjs`、`design/timing.md`、`README.md`、`IDEAS.md`、`STATE.md`，并把首轮 `docs/reviews/R-011.md` 原文入库；`git diff --name-status 1c976a1..e23b1a9` 不含需求单、真实账本、账本格式数据、AGENTS/PROCESS/cards/gate/回执 schema/旧工具/插件。`git diff --check 62890d6..e23b1a9` exit 0，HEAD 无 v0.11.0 tag，真实 `docs/timing/ledger.jsonl` 仍是 HEAD blob `c20630365f6649275d77eee573348ea6d1a86677`（471 bytes、3 行），增量对它零改动。既有 `tools/test/timing.test.mjs` 只在文件头部补导入/异步夹具、原测试体未改，末尾追加 3 个测试；其余 159 条测试文件零改动。

本轮探索全部在仓库外 `%TEMP%\r011-review-round2\` 的新临时 git 仓库、真实 CLI 的独立子进程和仓库外 `tools` 副本中进行；CLI 夹具强制校验 `--cwd` 指向该临时根目录并插在 `--` 之前。没有对真实仓库运行任何 timing 写命令；真实仓库只读 `git`、`node --test`、回执与纯函数导入。实验创建的锁/墓碑已按临时仓库哈希清理并复查 `roadbook-2g-timing-*` 计数为 0，所有子进程均已结束。审查时真实 worktree 干净；本轮只改本审查单。

| 记号 | 本轮实际命令 | 退出/关键结果 |
|---|---|---|
| R1 | `node --test tools/test/timing.test.mjs`（cwd 真实仓库，已确认测试用临时仓库） | exit 0；tests 11 / pass 11 / fail 0；`duration_ms=48989.5383`，墙钟 49299ms；运行前后系统临时目录 `roadbook-2g-timing-*` 均 0 个 |
| R2 | `node %TEMP%\r011-review-round2\functional.mjs` | 夹具 exit 0；真实新 CLI 在 8 个临时仓库实跑 M1/M2/S1/S2/S3/N1 与边界，含下方新 finding |
| R3 | `node %TEMP%\r011-review-independent\property.mjs` | exit 0；1500 组 × 3 卡，`mismatches=0 distinctReportShapes=2385`，核心数学无回归 |
| R4 | `node %TEMP%\r011-review-round2\lock-race.mjs`；`lock-timeout-cli.mjs`；`live-holder-cli.mjs` | 夹具 exit 0；自然并发/纯函数超时与 CLI 默认 35s 超时通过；L4/L5/L6 与默认 CLI 挂起动作作为新 finding 证据 |
| R5 | `node %TEMP%\r011-review-round2\round2-mutations.mjs`；实际 decoder 分支的 `m1-mutant.mjs` | 副本基线 11/11；5 个实际缺陷变异均 exit 1 且对应测试 fail（见 C） |
| R6 | `node tools/receipt.mjs verify --range 62890d6..e23b1a9`；`show --rev e23b1a9` | exit 0；5 提交合计 5 绿 / 0 黄 / 0 红；R-011.5 回执字段完整 |

**当前 HEAD 全量门禁证据（任务提供，作者在真实工作树运行，本审查未重复 534 秒全量门禁）**：

```text
命令：node tools/gate.mjs    cwd：D:\Code\RoadBook_2G    HEAD：e23b1a9    退出码：0    耗时：534.3s
gate · RoadBook_2G @ e23b1a9
[绿] tests 170/170
[绿] receipts 113/113
gate = 0
```

R-011.5 回执：`Roadbook-Card: R-011`、`Roadbook-Batch: R-011.5`、Anchor=`1c976a1…`、Scope=`c7bae6e5dbd6`、`gate=0;tests=170/170;receipts=112/112`。提交前读数 170/112 与任务提供提交后复跑 170/113 相差的正是新增 R-011.5 回执，自洽；实际由 `receipt.mjs commit` 生成与否仍按规则属人判。

## B. 首轮 findings 逐条核销

| 首轮编号 | 本轮状态 | 独立实跑证据与结论 |
|---|---|---|
| **M1** | **已关闭** | 三行合法账本去末尾 LF、最后一行截去部分字节，`report --json` 均 exit 1 `LEDGER_CORRUPT` 且消息含真实最后一行“第 3 行”（内部 `line` 为 3；CLI 信封在 message 给出行号），`log` 同 exit 1、原字节不变。BOM 在第 1 行被判非法 JSON。`decodeLedgerBytes` 实际负责截断分支；在仓库外去掉该分支行号的变异使新测试 `10 pass / 1 fail` exit 1，回归有效。 |
| **M2** | **已关闭** | 实跑 16 个非法日期/时刻/偏移（2 月 30、平年 2 月 29、1900/2100 非闰世纪、4 月 31、月 00/13、日 00、时 24/25、分 60、秒 60、偏移 +24:00/+08:60/缺时区等）全部 exit 2 `TIMESTAMP_INVALID`，失败后无账本文件。2000/2024/2400 闰日及 `2024-02-29T23:30:00-02:00 → 2024-03-01T01:30:00Z` 实跑 exit 0，墙钟正确 600000。原不存在日期污染关闭；新发现的四位年跨 UTC 上下界见 S5，不是原 M2 回归。 |
| **S1** | **已关闭** | `start --phase build--qa`、`stop` 成功；`log --kind tool-gate --id evt--1 --label gate--v2` 均 exit 0 并原样读回；仓库路径名含 `build--qa` 的 `--cwd` 也正常。`--label --json`、`--source --json` exit 2 `USAGE_INVALID`（JSON  stdout 一行）、账本不变；`--label=--json`、`--label=-h` 成功写入指定 label。 |
| **S2** | **已关闭** | 实跑未知参数在 `--json` 前后、未知子命令、无子命令、缺 card 值、flag 充当值、多余位置参数，共 7 种解析错误：exit 2、stdout 恰一行可解析 `{ok:false,code:"USAGE_INVALID",message}`、stderr 空；语义时间错误走 JSON `TIMESTAMP_INVALID`。`exec --json … -- node … -- --json --bogus` 实跑子进程收到字面 flag、父仍输出成功记录；仅在 `--` 后给子进程 `--json` 不会触发父信封。 |
| **S3** | **已关闭** | 多字节中文/emoji 重音 label 实跑可写、读回、同 id 重试 `NOOP`，原文件无 CR、末尾 LF。把第 2 行 label 字节改成 `ff fe`：report/start 均 exit 1 `LEDGER_CORRUPT` 消息“第 2 行：不是合法 UTF-8”，原字节不变；仅把第 1 行行尾改 CRLF：exit 1“第 1 行…包含 CR”；末尾缺 LF 且带非法尾字节：exit 1“第 3 行：不是合法 UTF-8”。首字节 UTF-8 BOM 被 exit 1 拒绝。 |
| **S4** | **未完全关闭：由新 M3、M4 承接** | 正常路径已经实质修复：20 个并发同 id log 全 exit 0（1 `OK`+19 `NOOP`、账本1行）；20 个并发同卡 start 为1成功+19 `PHASE_ALREADY_OPEN`、账本1行、无锁残留。纯函数争用90ms 返回 `LEDGER_LOCKED`；默认 CLI 真实等待 35466ms 后 exit1 JSON `LEDGER_LOCKED`、未写账本、释放后锁目录消失；不存在的根返回 `LEDGER_LOCK_FAILED`。锁目录位于系统 Temp，正常写后临时锁清空，仓库内旧只追加/HEAD/索引测试 11/11 含旧测试通过。但默认 CLI 活跃挂起>30s 可被夺锁并成功写坏账本（M3），释放/回收竞态可误删新锁（M4）；这两项阻断，首轮 S4 不作为独立 should 重复计数。 |
| **N1** | **已关闭** | `newId()` 5000 次全部互异且匹配 `^t-[0-9a-f-]{36}$`；在隔离进程临时替换 `crypto.randomUUID`，首个返回值已存在时第二次调用即避开，`calls=2`。CLI 在写锁内传入全量 `ledger.records` 查重，正常并发生成 id 测试也通过。自然 UUID 碰撞概率可忽略；原 32 位弱唯一性问题关闭。 |
| **N2** | **已关闭** | `IDEAS.md:36` 已更正为“R-011 已批准 / …待复审”；`STATE.md:20` 记录区改为 `R-011 in-review-fix` 并补记 .1/.3/.4/.5。裁决区 `STATE.md:13-16` 相对首轮/起点未改（当前需求仅 R-011.2 按批准落笔），未擅自改下一步/版本/锚点，符合 AGENTS §3 红线；裁决区仍写“R-011 建设”属待人类更新的历史措辞，不算 agent finding。 |

## C. 红绿、回归与整体验收

**独立红绿**：`round2-mutations.mjs` 将当前 `tools/` 复制到仓库外，每次仅破坏一行实现后运行副本的 11 条测试。基线副本 exit 0、11/11；以下全部 exit 1、对应测试转红：

| 变异 | 被破坏实现 | 结果 |
|---|---|---|
| V1 | `mergeIntervals` 不合并重叠 | 10/11；并集/裁剪测试失败 |
| V2 | `decodeLedgerBytes` 缺 LF 不再带行号 | 10/11；严格时间/格式测试失败 |
| V3 | 禁用月份最大日校验 | 10/11；严格时间/格式测试失败 |
| V4 | 禁用 `usageFailure` JSON 分支 | 10/11；参数边界/JSON 信封测试失败 |
| V5 | `acquireLedgerLock` 直接返回假成功不建锁 | 10/11；并发互斥测试失败 |

新回归对 M1/M2/S2 和正常锁等待有真实鉴别力；核心并集也有回归保护。覆盖仍有四个具体空洞，正好解释新问题漏网：并发测试只覆盖正常释放和顺序“旧持有者后释放”，不覆盖仍在 append 的慢持有者或释放/回收间竞态（M3/M4）；日期负控不含 4 位年经合法偏移跨出 UTC 四位范围（S5）；参数测试不覆盖空 `--cwd`（S6）。

**整体验收重新判定（当前 HEAD）**：

| # | 当前结论 | 核销后证据 |
|---:|---|---|
| 1 | 通过 | R1 旧 8 条仍绿、R2 独立报告/未知探针与 R3 一致；真实账本未改。 |
| 2 | 通过 | R3 独立分钟集合参考模型 1500 组 × 3 卡零差异，核心函数未改且有 V1 红检。 |
| 3 | 通过 | 旧 exec 退出码/真测量回归绿；新锁只在子进程结束后落账，不在命令时长内。POSIX 信号环境边界同首轮，仍不据此加减分。 |
| 4 | 通过 | R1 多阶段/隔离/文本测试与 R3 零差异，字段和排序无回归。 |
| 5 | 通过原验收场景；另见 should S5 | 原 M1/M2/S1/S2 的实际复跑均符合；16 个非法时间均 exit2、不建账。S5 是合法极端四位年经偏移导致归一化越界的新边界，未作为原 M2 未修。 |
| 6 | **不通过（锁边界）** | 顺序幂等、只追加、旧前缀、无仓库内锁文件、正常自然并发与 CLI 超时通过；默认 CLI 在活跃持锁者挂起>30s 时两次 exit 0 `OK` 写两条同 id，随后 report exit1 `LEDGER_CORRUPT`（M3）；锁释放/回收竞态还可失去互斥（M4）。 |
| 7 | 通过（可核验范围不变） | 真实账本 blob 与 e23b1a9 HEAD 相同，仍3行、墙钟478146ms/工具471021ms、另两类 null/unknown；R-011.5 未动账本或补造时间。 |
| 8 | 建设侧完成；当前仍需修复重审 | R1 11/11、给定 HEAD 全量门禁 170/170、receipts113/113、exit0；回执5绿；文档同步170。独立复审仍有 M3/M4 未清零，不能称通过；归档/tag/bundle/发布后置项尚未到。 |

## D. 本轮新增 findings

### must-fix

#### M3. 陈旧判据只看目录创建 mtime：仍活跃的持锁者挂起超过 30 秒即被夺锁，两个正常 CLI 均成功并写坏账本

- **位置**：`tools/lib/timing.mjs:277-293`（`stale = Date.now() - stat.mtimeMs > staleMs` 后仅按路径回收）；调用方 `tools/timing.mjs:334-351`、`:362-388`、`:416-449`、`:191-223` 在取得锁后追加前不再验证所有权，也没有 fencing token/心跳。
- **触发条件**：进程已取得锁并读完旧账本，但在真正 append 前停顿超过默认 `LOCK_STALE_MS=30_000`（GC/磁盘阻塞、进程挂起/调试、机器休眠后恢复等），另一进程正常写同一仓库。
- **影响与实跑**：`live-holder-cli.mjs` 只在旧进程（A）`fs.appendFileSync` 调用前加暂停（未改时钟、未改默认 stale/timeout、未让 B 加载预载、未改实现），等目录实际年龄 **30.59s** 后启动完全普通的 CLI B，二者都执行同 id `human_wait` log：
  - B exit **0**：`{"ok":true,"code":"OK","record":{…,"id":"live-same"…}}`，账本由空变 1 行，B 正常释放新锁。
  - 放行 A 后 A 也 exit **0**：`{"ok":true,"code":"OK",…id:"live-same"…}`，账本变 2 行，两行 id 均 `live-same`。
  - 随后普通 `report --json` exit **1**：`LEDGER_CORRUPT`，`第 2 行：id 重复：live-same`；锁目录已清空无残留。
  旧持有者恢复后并不因已失锁停止写入，因此原 S4“同 id 重试/单开约束”被破坏，且两个调用均返回成功、下次读才暴露损坏。设计 `design/timing.md:47`“两个并发调用不会…各追加一行”的承诺在默认设置下不成立；这不同于已关闭的正常并发路径，是上线前应修的互斥正确性缺陷。
- **可验证检查**：临时仓库启动 A 并在锁内 read→append 间暂停超过 30s；不暂停 B 直接运行同 id log，再恢复 A；观察两者均 exit0 OK、账本两行重复、report 损坏。修复需使失去租约的旧持有者无法成功提交（例如可验证心跳+fencing/所有权原子校验，或安全判定持有者已死），不能仅靠创建时 mtime 把慢进程当死进程。

#### M4. 释放与陈旧回收均为“检查后按路径删除/改名”：竞态可误删全新锁，旧持有者“不会误删新锁”的保证不成立

- **位置**：`tools/lib/timing.mjs:264-269`（release：读 owner 比 token、再 `unlinkSync(ownerPath)`、`rmdirSync(lockPath)` 是三个分离操作）及 `:277-292`（先 `statSync(lockPath)` 判断 stale，再 `renameSync(lockPath,tombstone)`，期间无身份复核）。
- **触发条件与实跑**（用导出的纯锁函数、缩短 `staleMs` 至 50/20ms 加快复现，仅预载暂停本实验子进程在检查与删除/改名之间；不改代码）：
  1. **旧持有者误删新锁（L4）**：A 取得旧锁；A 调 `release()`，已读到自己的 owner token 后在 unlink 前暂停。回收者 B 等过期后把旧锁改名墓碑并新建自己的锁成功（此时 `fs.existsSync(lockPath)=true`）。恢复 A 后，A 的 `release()` 返回 `{ok:true}`，但 `unlink(owner)`/`rmdir(lock)` 删的是**路径上 B 的新锁**；A 返回后新锁存在=false，B 的 `release()` 才得到 `{ok:true,lost:true}`。
  2. **回收者误搬全新锁（L5）**：回收者 B 已 `stat` 判定旧锁 stale，在 rename 前暂停。旧持有者 A 正常释放旧锁，新的 C 随后正常取得一把全新锁（owner 为 C，mtime 全新）。恢复 B 后，B 仍对同一路径执行 rename→墓碑删除，把 C 的全新锁移走并删掉，然后为自己建锁返回 `ok:true`。结果 C 的 owner token 丢失、C `release()` 返回 `lost:true`，B 的锁仍在；C 与 B 都曾认为持有同一仓库锁，C 的临界区可与 B 重叠。
- **影响**：token 比较只在读取瞬间正确，不能防止之后路径指向已换的新目录；`rename` 本身原子也不保护“先 stat 后 rename”的陈旧判断。一旦新锁被误删，第三进程可进入，原 S4 的并发损坏可重现，且正常 `release()` 甚至报告成功。直接违反 `design/timing.md:47`“旧持有者恢复后不会误删新锁”。属新锁协议本身的必须修复缺陷，不应仅以低概率忽略。
- **可验证检查**：在仓库外纯函数夹具中分别暂停 release 的 read→unlink 与回收的 stat→rename 窗口；L4 已见旧 `release ok:true` 后新锁消失，L5 已见 waiter 把新锁 owner 换掉且 C `lost:true`。修复需把所有权校验与释放/回收做成不可被同路径新锁混淆的原子操作（如持有目录句柄/唯一身份校验后只操作移出的私有墓碑），并覆盖这两条交错回归；修复后本轮必须再验默认 CLI 的检查—操作竞态与正常并发。

### should

#### S5. 合法四位年经合法偏移归一化到五位/负年份，exit 0 写入后账本立即无法读回

- **位置**：`tools/lib/timing.mjs:19`（账本时间正则只认四位年）与 `:37-61`（校验输入分量后 `:59-61` 直接 `Date.parse`/`toISOString()`，不检查归一化年份仍在四位范围）。
- **触发条件**：接受范围内的边界年加使其跨 UTC 年界的偏移，例如 `9999-12-31T23:59:59-14:00` 或 `0000-01-01T00:00:00+14:00`。
- **影响与实跑**：隔离临时仓库 `start --at 9999-12-31T23:59:59-14:00 --json` exit **0**，写入 `at:"+010000-01-01T13:59:59.000Z"`；同一仓库下一次普通 `report --json` exit **1** `LEDGER_CORRUPT`：“第 1 行：时间必须是带时区的 ISO 8601：+010000-…”。另一仓库 `0000-01-01T00:00:00+14:00` exit0 写入 `-000001-12-31T10:00:00.000Z`，随后 report 同样 LEDGER_CORRUPT。独立纯函数探针也返回 `ok:true`。一次被接受的写入便自造不可读账本，违反只追加账本可继续读取的完整性；日期极端，列为 should。
- **可验证检查**：新建临时仓库运行上述两条 start/随后 report；应拒绝使规范 UTC 超出四位年的输入（exit2 不落账），或让 parser/normalizer 对扩展年可往返；补 0000/9999 ±偏移边界正反控。

#### S6. `--cwd=` 或 `--cwd ""` 被当作未提供，静默回退到调用者当前目录并写入其账本

- **位置**：`tools/timing.mjs:63-68` 接受等号/独立空值，`:281` `opts.cwd ? path.resolve(opts.cwd) : process.cwd()` 将空串回退当前目录。
- **触发条件**：脚本用未设置变量拼 `--cwd=`/`--cwd "$DIR"`（DIR 为空）调用写命令；或误传空路径。
- **影响与实跑**：在仓库外以某临时仓库为子进程 cwd，分别运行 `start … --cwd= --json` 与 `start … --cwd "" --json`，两条均 exit **0** `OK`，并把 `phase_start` 写入该 cwd 临时仓库的 `docs/timing/ledger.jsonl`（两次测试各确认 ledgerExists=true）。工具没有报缺值/用法错误；若自动化外层 cwd 是真实仓库，空变量会直接写到错误仓库的真实账本。属既有空值处理缺口，本轮全量复审新留档，列 should。
- **可验证检查**：安全地在临时仓库作为 cwd、传入 `--cwd=` 与 `--cwd ""`；期望 exit2 缺值、无账本变化，实际 exit0 写当前临时仓库。应在校验阶段拒绝显式空 cwd，而不是用 truthy 判断回退默认。

### nit

无新增 nit。首轮 N1、N2 已关闭，原文档滞后不续计。

## E. 第二轮结论与计数

| 严重度 | 当前剩余编号 | 计数 | 处理要求 |
|---|---|---:|---|
| **must-fix** | **M3、M4** | **2** | 默认 CLI 可复现活跃持锁者被夺后双成功写坏账本；锁释放/回收检查—操作间隙可误删新锁。必须修复并补竞态回归、在本文件续记第三轮复审；清零前不得交付/发布 |
| **should** | **S5、S6** | **2** | 四位年跨 UTC 范围的账本自损边界；空 cwd 静默回退误写风险 |
| **nit** | — | **0** | 无新增；N1/N2 关闭 |

**当前总体结论：`62890d6..e23b1a9` 独立复审不通过。** 首轮所有原 must-fix 均已真实修复，S1–S3、N1、N2 也已关闭，正常并发的 20+20 实跑、默认超时、临时目录隔离和仓库只追加均通过，修复质量总体明显改善；但新跨进程锁在“活跃慢持有者”和“检查后按路径误删新锁”两种并发交错下仍失去互斥，默认 CLI 已复现两个 exit 0 成功调用制造 LEDGER_CORRUPT。故必须修复 **M3、M4**，并重审锁协议与整体回归后再决定是否交付。

---

# 第三轮独立复审

- **审查者**：未参与编码的独立只读子代理 `reviewer-r011`
- **日期**：2026-12-24
- **复审对象**：全量 `62890d6..f8627b0`（6 笔提交）；重点增量 `e23b1a9..f8627b0`，R-011.6=`f8627b0c5a62424e32988918aa30a3024b886336`（8 文件）
- **依据**：approved 需求单、实际 diff、当前门禁证据与仓库外独立复跑；不采信作者自评或其所述红绿过程
- **当前结论**：**仍不通过**。M3、M4、S5、S6 关闭；新发现 **M5 must-fix**：正常释放/退出的旧持有者与迟到等待者形成新的 ABA，误搬全新持有者的锁。剩余 **must-fix 1（M5）/ should 0 / nit 0**。

## A. 范围、隔离与实跑索引

R-011.6 增量仅 `tools/lib/timing.mjs`、`tools/timing.mjs`、`tools/test/timing.test.mjs`、`design/timing.md`、`README.md`、`IDEAS.md`、`STATE.md` 与第二轮审查单原文；无需求单、真实账本、AGENTS/PROCESS/cards/gate/回执 schema/旧工具/插件 diff。`git diff --check 62890d6..f8627b0` exit0，HEAD 无 v0.11.0 tag；真实 `docs/timing/ledger.jsonl` worktree 与 HEAD 仍同为 blob `c20630365f6649275d77eee573348ea6d1a86677`，471 bytes、3 行，本轮未对其写。既有 159 条测试文件零改动，`timing.test.mjs` 仅扩充上一轮新增的 3 条及必要夹具/导入，条数仍 11。

全部实验在仓库外 `%TEMP%\r011-review-round3\` 的新临时 git 仓库、独立子进程、仓库外 `tools` 副本中完成；真实仓库只读 git、`node --test`/`receipts` 与纯函数导入。CLI 实验参数都在 `--` 前传给独立临时仓库；未对真实仓库执行 timing 写命令。本轮的 `.dead-*`、`.candidate-*`、`.release-*` 和故意制造的假锁均按测试临时仓库哈希只清理自己的产物；复查系统 Temp `roadbook-2g-timing-*` 计数为 0，子进程全部结束。

| 记号 | 本轮实际命令 | 退出/关键结果 |
|---|---|---|
| Q1 | `node --test tools/test/timing.test.mjs`（真实仓库 cwd，已确认临时隔离） | exit0；tests 11 / pass 11 / fail 0；`duration_ms=54101.9151`，墙钟 54437ms；运行前后系统 Temp 的 `roadbook-2g-timing-*` 数量均 0 |
| Q2 | `node %TEMP%\r011-review-round3\positive-locks.mjs`；`lock-timeout-cli.mjs` | 夹具 exit0；活跃/回拨 mtime、默认 35s 超时、真实 ESRCH 崩溃并发恢复、同死代墓碑、私有化释放暂停、PID 复用模拟全部按设计；M5 另由正常释放竞态复现 |
| Q3 | `node %TEMP%\r011-review-round3\normal-release-race.mjs` | 夹具 exit0；真实锁函数+正常 H 释放退出、正常 N 获取，复现迟到 W 误搬 N 的新锁（M5） |
| Q4 | `node %TEMP%\r011-review-round3\boundaries.mjs` | 夹具 exit0；S5 四位年边界拒绝/合法往返、S6 四种空/空白 cwd 拒绝与正常控制通过 |
| Q5 | `node %TEMP%\r011-review-round3\round3-mutations.mjs`；R3 的 `%TEMP%\r011-review-independent\property.mjs` | 副本基线 11/11；3 个新缺陷变异各 exit1、10/11；独立参考模型 1500 组 × 3 卡 mismatch 0 |
| Q6 | `node tools/receipt.mjs verify --range 62890d6..f8627b0`；`show --rev f8627b0` | exit0；6 提交合计 6 绿 / 0 黄 / 0 红；R-011.6 回执字段完整 |

**任务提供的当前 HEAD 全量门禁真实输出（作者真实工作树运行；本审查未重复 535 秒全量门禁）**：

```text
命令：node tools/gate.mjs    cwd：D:\Code\RoadBook_2G    HEAD：f8627b0    退出码：0    耗时：535.1s
gate · RoadBook_2G @ f8627b0
[绿] tests 170/170
[绿] receipts 114/114
gate = 0
```

R-011.6 回执：Card=`R-011`、Batch=`R-011.6`、Anchor=`e23b1a9…`、Scope=`c7bae6e5dbd6`、Gate=`gate=0;tests=170/170;receipts=113/113`。提交前 170/113 与提交后 170/114 差一条新回执，自洽；是否实际经提交工具生成仍属人判。

## B. 第二轮 findings 逐条核销

| 第二轮编号 | 本轮状态 | 独立实跑证据与结论 |
|---|---|---|
| **M3（活跃慢持有者）** | **已关闭** | 新实现完全不读 mtime 判死。P1 父进程真实持有锁、把目录 mtime 回拨 120s，第二个 `acquireLedgerLock(timeout90ms)` 仍返回 `LEDGER_LOCKED`，owner token 未变；释放 `{ok:true}`、无残留。默认常量 CLI 探针：持有者保持存活且回拨 mtime 10 分钟，普通写 CLI 实际等 **35479ms** 后 exit1 JSON `LEDGER_LOCKED`、不建账本；结束后锁仍归原 token，释放后临时产物 0。`pidIsAlive` 仅明确 ESRCH 返回 false，其余/EPERM 返回 null 不回收；模拟 owner PID 为无关存活进程，等待超时 `LEDGER_LOCKED` 且 owner 原样。无按时间夺锁路径。 |
| **M4（释放/回收误删新锁）** | **原两条复现已关闭** | ① P4：旧持有者已原子改名到 `.release-<旧token>` 并读完私有 owner，固定路径已为空；此时新 B 正常取得固定锁。放行旧持有者后其只删私有目录、返回 `{ok:true}`，B 的固定锁仍在且 owner token 仍属于 B，旧私有目录消失；B 释放后无残留。② P3：真实 ESRCH 死锁 tokenH 被新持有者正常回收为 `.dead-tokenH` 后，曾提前读到该死 owner 的迟到等待者恢复，尝试回收被已有墓碑挡住，最终 `LEDGER_LOCKED`；新持有者仍是固定锁 owner，墓碑不增。旧 L4“旧持有者删新锁”和旧 L5“回收者搬新锁”的代码路径均被替换且上述暂停窗口不再出错。**但正常释放代际形成不同 ABA，见新 M5。** |
| **S5（四位年跨 UTC 自损）** | **已关闭** | 纯函数对 `9999-12-31T23:59:59-14:00`、`0000-01-01T00:00:00+14:00` 及 ±23:59 同型边界均 `ok:false`；CLI 两例 exit2 `TIMESTAMP_INVALID`，不创建账本。合法边界 `9999-12-31T23:59:59+14:00 → 9999-12-31T09:59:59Z` 实跑 start/stop/report exit0、墙钟1000ms；`0000-01-01T00:00:00-14:00 → 0000-01-01T14:00:00Z` 同样可读回、墙钟10000ms。普通闰年和非法日历回归仍绿。 |
| **S6（空 cwd 回退误写）** | **已关闭** | 以安全临时仓库作为子进程 cwd，`--cwd=`、`--cwd ""`、`--cwd "   "`、`--cwd= \t ` 四种实跑全部 exit2、stdout 恰一行 JSON `USAGE_INVALID`、stderr 空、无账本变化/创建。正常控制：省略 `--cwd` 仍 exit0 写该临时 cwd 仓库；显式非空 `--cwd=<临时仓库>` exit0 正常落账；正常写后临时锁残留 0。 |

**残留物观察（设计接受，不计 finding）**：P2 用独立子进程取得真实锁后不释放直接退出，确认其 PID `ESRCH`；8 个普通 CLI 并发同 id log 全 exit0（1 `OK`+7 `NOOP`），账本恰1行、report exit0、固定锁最终不存在，而系统 Temp 留下唯一非空 `.dead-<旧token>`。随后重复同 id 仍 `NOOP`，墓碑不变。观察后已删除该临时夹具墓碑并复查0。正常释放没有 `.release-*`/`.candidate-*` 残留。

## C. 红绿、回归与整体验收

**独立红绿**：把当前 `tools/` 整树复制到仓库外，每次仅破坏一行实现后运行副本 11 条测试（Q5）。基线副本 exit0、11/11；下列全部 exit1、10 pass / 1 fail：

| 变异 | 被破坏实现 | 实际转红测试 |
|---|---|---|
| W1 | 关闭 `normalizeTimestamp` 的 UTC 年 0000–9999 检查 | “严格时间与账本格式…”失败 |
| W2 | 关闭 `opts.cwd.trim()===''` 拒绝分支 | “参数边界…”失败 |
| W3 | 让 `pidIsAlive` 一律返回 false（把存活当死） | “并发写互斥：存活持有者不被夺锁…”失败 |

新测试对 S5、S6 和存活判据有真实鉴别力；第一轮已核销的行号/UTF8/参数/并集回归仍绿。**测试覆盖缺口**：并发测试只有存活等待、真实死锁的并发恢复和顺序释放，没有“等待者先读到仍存活旧 owner → 旧持有者正常释放且进程退出 → 新持有者获得锁 → 等待者恢复做 PID 探测”的时序，所以 M5 在 11/11 绿时漏网。不把作者所称旧提交先红自评当作独立证据。

**整体验收重新确认（HEAD `f8627b0`）**：

| # | 当前结论 | 证据 |
|---:|---|---|
| 1 | 通过 | Q1 原开关/未知/墙钟回归绿，Q4 极端合法四位年也可写读回；真实账本未动。 |
| 2 | 通过 | 核心算法未改，Q5 独立参考模型 1500 组 × 3 卡零差异，并集回归仍绿。 |
| 3 | 通过 | exec 未改，退出码/失败后落账/真测量回归绿；POSIX 信号环境边界同前。 |
| 4 | 通过 | 原多阶段隔离/排序/文本回归绿；参考模型无回归。 |
| 5 | 通过 | 原非法日期/截断/UTF8/参数问题均已关闭，S5/S6 新边界也已实跑修复，无验收5剩余项。 |
| 6 | **不通过（新锁 ABA）** | 正常并发、活跃慢持有者/回拨 mtime/默认 35s timeout、真实死锁 ESRCH 多进程回收及同死代墓碑、私有化释放暂停均已正确；但正常释放代际的迟到等待者误搬新锁（M5），互斥仍可在无时间租约的普通操作中失效。 |
| 7 | 通过（可核验范围不变） | 真实账本 worktree/HEAD blob 相同、3行、478146ms/471021ms、另两类 null/unknown，本轮无补造/改写。 |
| 8 | 建设侧完成；仍需修复重审 | Q1 11/11、给定全量 gate170/170 receipts114/114 exit0、回执6绿、README/设计/状态同步170与两轮待复审；M5 未清零不能交付，归档/tag/bundle/发布后置项仍未到。 |

## D. 本轮新增 finding

### must-fix

#### M5. 正常释放并退出的旧代际仍会被迟到等待者误认：无墓碑可挡，回收者把全新 N 的锁搬进 `.dead-<旧H token>`，随后自建 W 锁

- **位置**：`tools/lib/timing.mjs:315-323`（从固定路径读 `existing=readLockOwner(lockPath)`，之后才调用 `pidIsAlive(existing.pid)`；为 false 时以 `existing.token` 拼 sentinel，并把当前 `lockPath` 原子改名过去）；相关 `readLockOwner` `:225-234`、`pidIsAlive` `:237-245`。`tools/timing.mjs:129-130` 又将 `release()` 的 `{ok:true,lost:true}` 当成功，只在 `!released.ok` 时告警，失去所有权的新持有者不会在追加前被阻断。
- **触发条件**：等待者 W 针对旧持有者 H 发布失败后读到 **仍存活的 H owner**；在 PID 探测/回收之前被调度挂起。此后 H **正常**调用释放并退出（不是崩溃，所以不会产生 `.dead-<H token>`）；新持有者 N 正常取得固定锁。W 恢复后仍用先前读到的 H owner/pid：H 已退出使 `pidIsAlive(H.pid) === false`，以 H.token 为名的墓碑并不存在，`rename(lockPath, sentinelH)` 便成功搬走路径上实际属于 N 的新锁，然后 W 自己发布新锁。
- **实际复现（Q3，真实当前锁函数，无改代码/时钟）**：仅在 W 子进程 `readFileSync(L/owner)` 返回后做暂停，H 是正常 acquire→release→退出，N 是另一正常 acquire：
  1. H 获得锁（PID19104、token `1e7cd553-…`）；W 读取到该 owner 后暂停，此时 owner/pid 都确认仍是 H、H 存活。
  2. H 正常释放返回 `{ok:true}`、exit0；退出后 PID 探针 `ESRCH`，固定锁为空，产物 0。
  3. 新 N 正常取得锁（`ok:true`），固定 owner=`{version:2,token:"2d645154-…",pid:20144}`，`.dead-Htoken` 不存在。
  4. 放行 W，W exit0/ok；`.dead-1e7cd553-…` 出现，但其中的 owner token 是 **N 的 `2d645154-…`**，不是 H；固定锁 owner 已变成 **W 的 `69592d22-…`**。W 返回的 token/pid 与固定 owner 一致，N 的锁被当旧代际移走。
  5. 新 N 调 `release()` 实得 `{ok:true,lost:true}`：它已不拥有固定路径，恢复动作把 W 的锁按 N 的私有名移出后重命名回固定路径，固定 owner 仍是 W。N 曾取得锁却已丢失，W 也自认持有，同一仓库确有两个 outstanding holder；若两者在 N 察觉前并发执行读—追加，即可重新制造重复 id/单开破坏。
- **影响**：这是与第二轮 M3（按时间夺锁）不同的新 ABA：旧持有者 **正常退出** 不产生哨兵，故“按旧 token 墓碑挡住同一旧代迟到者”的论据不成立；只有该墓碑已存在时才安全，不存在时旧 token 被用作目标名，反而把路径上另一代的新锁搬走。无时间阈值也可能发生，真实进程只需在“读 owner → 探测/改名”之间被抢占，而 H 恰好完成释放/退出、N 恰好取得。设计 `design/timing.md:53`“迟到回收者…不可能把后来新 token 的锁搬走”不成立。它直接破坏跨进程互斥，列 must-fix。
- **可验证检查**：按 Q3 时序在临时仓库复现：`.dead-<Htoken>/owner.token` 应证明是 N 而非 H，固定 owner=W，N.release 返回 `lost:true`；本次已实际观察到这些值。修复需让回收在真正移除/改名固定路径时确认“当前锁仍是被判定死亡的那一代”，而不是把早期快照的 token 当墓碑文件名后直接对路径操作；可在同一次原子操作中防止旧快照作用于已被正常释放腾空再发布的新代（例如基于唯一物理身份/受保护句柄的条件回收），并补“活旧持有者正常释放退出 + 新持有者发布 + 迟到等待者恢复”的回归。修复后需重验正常并发、存活慢持有者、真实崩溃回收、私有化释放与 M5；M3/M4 各自原复现的关闭结论保持，新 M5 独立计数，清零前仍不得交付。

### should / nit

无新增 should 或 nit。M3、M4、S5、S6 关闭；首轮 N1、N2 仍关闭。

## E. 第三轮结论与计数

| 严重度 | 当前剩余编号 | 计数 | 说明 |
|---|---|---:|---|
| **must-fix** | **M5** | **1** | 正常释放/退出代际无哨兵，迟到等待者误搬新持有者 N 的锁并自建 W 锁；两个 holder 并存，必须修复回归后复审 |
| **should** | — | **0** | S5、S6 已关闭；第一轮 S4 的旧时间/竞态复现已由 M3/M4 关闭，本轮新 M5 单独计，不重复累计 |
| **nit** | — | **0** | 无新增；N1、N2 关闭 |

**当前总体结论：`62890d6..f8627b0` 第三轮独立复审仍不通过。** R-011.6 对 M3、M4、S5、S6 的原复现路径均有真实修复：存活慢持有者/回拨 mtime/默认超时不再被夺锁，真实 ESRCH 崩溃回收可并发幂等恢复，按死 token 的墓碑能挡同一死代迟到者，私有化释放不再误删，年份与空 cwd 边界正确，范围/旧测试/账本未变。仍必须修复 **M5**（正常释放代际的 ABA 误搬新锁），补上该交错回归并续审；清零前不得进入交付/发布。

---

# 第四轮独立复审

- **审查者**：未参与编码的独立只读子代理 `reviewer-r011`
- **日期**：2026-12-25
- **复审对象**：全量 `62890d6..173b007`（7 笔提交）；重点增量 `f8627b0..173b007`，R-011.7=`173b007539c2d3db6318e9bfc3a5e2f0772d9890`（7 文件）
- **依据**：approved 需求单、实际 diff、当前门禁证据与独立临时仓库/子进程实验；不采信作者自评、提交正文或任务摘要
- **当前结论**：**通过（本次独立复审无剩余 must-fix / should；有 1 项不阻断的 nit）**。M5 已关闭，M3/M4/S5/S6 与此前关闭项保持关闭；新 **N3 nit** 仅为硬杀在临时登记改名前的隐藏 `.tmp-*` 残留，不影响互斥、账本或正常清理。发布仍由人按流程放行，不是审查者裁决。

## A. 范围、隔离与实跑索引

增量只改 `tools/lib/timing.mjs`、`tools/test/timing.test.mjs`、`design/timing.md`、`README.md`、`IDEAS.md`、`STATE.md` 并把第三轮审查单原文入库；`tools/timing.mjs` 本轮未改，调用面仍只用 `acquireLedgerLock` 的返回句柄。没有需求单、真实账本、AGENTS/PROCESS/cards/gate/回执 schema/旧工具或插件 diff；`git diff --check 62890d6..173b007` exit0；HEAD 无 v0.11.0 tag，真实 `docs/timing/ledger.jsonl` worktree/HEAD 仍同为 blob `c20630365f6649275d77eee573348ea6d1a86677`（471 bytes、3 行），本轮未写。旧 159 条测试文件零改动，`timing.test.mjs` 仍 11 条、总测试仍 170，新增修改只围绕并发测试和新队列句柄字段。

全部实验在仓库外 `%TEMP%\r011-review-round4\` 的临时 git 仓库、独立子进程、仓库外 `tools` 副本中完成。真实仓库只读 git、`node --test`、回执与纯函数导入，未执行 timing 写命令；CLI 参数均指向临时仓库。预载仅暂停真实代码的指定检查窗口或为同号排序研究固定随机 UUID；不改被测实现。所有本轮队列目录（含故意制造的死登记/孤儿临时文件）和子进程均已清理，末尾系统 Temp `roadbook-2g-timing-*` 计数 0，无本审查残留 Node 进程。

| 记号 | 本轮实际命令 | 退出/关键结果 |
|---|---|---|
| U1 | `node --test tools/test/timing.test.mjs`（真实仓库 cwd，已确认测试隔离） | exit0；tests 11 / pass 11 / fail 0；`duration_ms=26157.5152`，墙钟 26299ms；运行前后 Temp 队列/登记产物均 0 |
| U2 | `node %TEMP%\r011-review-round4\bakery-races.mjs` | 夹具 exit0；独立 T1 M5 同类交错、T2 choosing 窗口、T3 同号 token/后来者、T4 死 choosing、T5 mtime/死 ticket/PID 复用全部通过；观察后清理所有队列 |
| U3 | `node %TEMP%\r011-review-round4\cli-stress.mjs` | exit0；真实 CLI 40 同 id、40 同 start、30 唯一 log 全通过，见 C；结束后队列残留0 |
| U4 | `node %TEMP%\r011-review-round4\pure-stress.mjs` | exit0；8 进程×80 次=640 次获取/释放，0 失败、0 释放异常、临界区标记总重叠 **0**、残留标记0、队列残留0 |
| U5 | `node %TEMP%\r011-review-round4\timeout-cli.mjs` | exit0；默认 35s 常量真实等待35205ms后 exit1 JSON `LEDGER_LOCKED`、不建账，只保留原持有者 ticket，释放后清空 |
| U6 | `node %TEMP%\r011-review-round4\orphan-tmp.mjs` | exit0；硬杀在 `.tmp-choosing.*` 落盘后、改名前的残留观察，见 N3；观察后已清理 |
| U7 | `node %TEMP%\r011-review-round4\round4-mutations.mjs`；R3 的 `%TEMP%\r011-review-independent\property.mjs` | 基线副本11/11；禁用等待条件变异 exit1/10 pass1 fail；参考模型1500组×3卡 mismatch0 |
| U8 | `node tools/receipt.mjs verify --range 62890d6..173b007`；`show --rev 173b007` | exit0；7 提交合计 7 绿 / 0 黄 / 0 红；R-011.7 回执字段完整 |

**任务提供的当前 HEAD 全量门禁真实输出（作者真实工作树运行；本审查未重复 277.8 秒全量门禁）**：

```text
命令：node tools/gate.mjs    cwd：D:\Code\RoadBook_2G    HEAD：173b007    退出码：0    耗时：277.8s
gate · RoadBook_2G @ 173b007
[绿] tests 170/170
[绿] receipts 115/115
gate = 0
```

R-011.7 回执 Card=`R-011`、Batch=`R-011.7`、Anchor=`f8627b0…`、Scope=`c7d3b7f882fd`、Gate=`gate=0;tests=170/170;receipts=114/114`。提交前170/114与提交后170/115相差新增回执，自洽；实际经 `receipt.mjs commit` 生成与否仍属人判。

## B. M5 与本轮锁协议核销

**M5：已关闭。** 实现已完全移除固定锁目录、`lockPathFor`、owner/candidate/dead/release 墓碑和对他人目录的 rename/delete；现为系统 Temp 的 `.queue` 目录内每参与者随机 token 的不可变 `choosing.<token>`、`ticket.<token>` 登记（`tools/lib/timing.mjs:219-220,233-347,353` 起）。读取他人登记只用于判断/对明确 ESRCH 的唯一文件名清理，不再把旧 owner 快照用于改走当前持有者。

独立 T1 采用第三轮 M5 同类交错（真实当前锁函数，仅暂停 W 的一次 `readFileSync`）：

1. H 实际拿到 ticket number=1；W 发布 `choosing.W` 后在读取 H 的 ticket（PID 仍活）后暂停，此时 W 还未发布 ticket。
2. H **正常** `release()` 返回 `{ok:true}`、exit0、PID 变 ESRCH，H 的唯一 ticket 文件已删；队列只剩 `choosing.W`。
3. N 到达：虽其 ticket number=1 已发布，但 W 的存活 choosing 仍存在，**N 在 W 恢复前不能进入**；队列为 `choosing.W` + `ticket.N`，没有 N 的成功句柄。
4. 放行 W：其扫描见旧 H PID 已死，忽略旧快照，重算后 W 也是 number=1；随机 token 平局排序 `W=00000000-…-a1` < `N=77fc8fc4-…`，故 **W 先取得锁**，N 仍等待。固定 owner 槽不存在，没有任何 N 的登记被移动/删除；`.dead-*` 不再产生。
5. W 释放自己的 ticket 返回 `{ok:true}`、exit0，随后 N 正常取得锁并释放，队列目录消失。

**结论**：旧 M5 的“旧代正常释放后无墓碑→迟到者搬走 N 新锁”不可再发生；T1 的旧 H/PID/W 快照只影响 W 自己的扫描结果，不用于写他人登记。T3 进一步说明同号时较小 token 先进入、另一个等待；T5 死 ticket `ESRCH` 被忽略清理后编号仍从1起。旧 M3/M4/S5/S6 保持关闭：无时间租约，回拨 mtime 不夺锁（T5、U5）；原路径删除/回收代码已删，只删自己登记（T2/T3/T4/T5）；四位年/空 cwd 等前轮测试 U1 仍绿且本轮未改相关逻辑。第一轮 M1/M2/S1-S3/N1/N2 也仍由 U1 回归通过。

## C. 独立竞态、负控与整体验收

1. **choosing 窗口（T2）**：P1 在发布唯一 `choosing.b1` 后、计算 ticket 的首次目录扫描处暂停；P2 在 P1 choosing 存活期间 timeout=220ms，实得 `LEDGER_LOCKED`，清理自己的 choosing/ticket 后队列只剩 P1 的 choosing。放行 P1 后取得 ticket number=1，释放后队列目录不存在。说明 choosing 真正阻塞他人、超时只撤自己。
2. **同号与后来者（T3）**：A/B 固定令牌 `…000a`、`…000b`，均在写完 `.tmp-ticket.<token>`（number 均已计算为1）后暂停；放行后两者最终 `ticket` 都是 number1，A（token 更小）取得锁，B 等待且两者 ticket 均保留。后来 C 发布前计算 number=2，因存在更小票据最终 `LEDGER_LOCKED` 并只清理自己，A/B 队列原样。释放 A 后 B 获得原 ticket1，最终两者释放队列消失。验证“最大编号+1”、token 平局和不可插队。
3. **死登记（T4/T5）**：在 choosing 窗口真实 `SIGKILL` 子进程，PID ESRCH 后队列留 `choosing.d1`（无 ticket）；下一正常 acquire 删除该死 choosing、取得 number=1 并正常释放，队列清空。另真实子进程取得 `ticket` 后不释放直接 exit，PID ESRCH；下一正常 acquire 删除死 ticket、自己的编号仍=1，最后清空。模拟 PID 被无关存活进程复用/外来存活 `ticket.foreign`：等待90ms得 `LEDGER_LOCKED`，不删不改该登记。
4. **默认超时与活跃慢持有者（T5/U5）**：父进程持真实 ticket，回拨队列 mtime 120s，90ms竞争者超时；只保留父 ticket，编号未变。真实默认35s CLI 等待35205ms后 exit1 JSON `LEDGER_LOCKED`、无账本，唯一文件是原 `ticket.<held.token>`；释放后无队列残留。没有按 mtime/等待时长夺锁。
5. **真实 CLI 并发（U3）**：40 个同 id log 全 exit0（1 `OK`+39 `NOOP`、账本1行、队列消失），耗时1752ms；40 个同卡 start 为 exit0 `OK` 1 个+exit1 `PHASE_ALREADY_OPEN` 39 个、账本2行、队列消失；30 个不同 id log 全 exit0，返回/账本 30 个新 id 互异，队列消失。最后 report exit0。
6. **紧循环 rmdir/发布压力（U4）**：8 个独立 Node 进程各80次 acquire/release，交错短持锁，全部 exit0、失败0、释放异常0；每次临界区写唯一 in-marker 并读目录，**总重叠计数0**、残留标记0，队列最终不存在。压力中编号增长到数百（本轮观察最高635）但最终清空可重置，无错误。
7. **红绿**：临时副本基线 U7 exit0、11/11；仅把 `if (!blocked)` 改为恒进入的变异 W1 被并发测试抓红：exit1、10 pass/1 fail，测试名“并发写互斥…”。现有测试对进入条件有鉴别力。覆盖仍主要测持有者等待、正常释放、真实已退出登记；未自动锁死 choosing 暂停/同号平局/迟到旧快照这些精确交错，但本审查 U2 的 T1–T3、U4 已独立实跑验证，暂未发现功能缺陷，不另列 finding。

**整体验收重新确认（HEAD `173b007`）**：

| # | 当前结论 | 证据 |
|---:|---|---|
| 1 | 通过 | U1 原阶段/未知/文本/墙钟回归全绿；最终完整性核验证实真实账本未动。 |
| 2 | 通过 | 核心并集/裁剪函数未改，U7 独立参考模型1500组×3卡零差异，回归绿。 |
| 3 | 通过 | exec/失败退出码/真测量回归 U1 全绿；队列只在子进程结束后的落账段持有，U3 真实写成功。 |
| 4 | 通过 | 多阶段隔离/排序/文本回归 U1 全绿，U7 参考模型无差异。 |
| 5 | 通过 | 前轮非法日期/截断/UTF8/参数/年份/空 cwd 回归 U1 全绿；新协议不触碰账本格式。 |
| 6 | 通过 | U2 T1 M5 同类交错、T2 choosing、T3 同号/插队、T4/T5 死登记、U4 640次临界区标记0重叠、U5 默认超时；只追加/旧前缀/只改账本与 git 头测试 U1 全绿。新发现仅 N3 可选临时残留。 |
| 7 | 通过（可核验范围不变） | 真实账本仍3行、blob 与 HEAD 相同，自用478146ms/471021ms、另两类 null/unknown，无改写/补造。 |
| 8 | 建设侧通过，待人工验收与发布后置步骤 | U1 11/11；任务提供 HEAD 全量 gate exit0、tests170/170、receipts115/115、277.8s；回执7绿；README/design/IDEAS/STATE 同步三轮待复审且裁决区未被 agent 擅改。当前无 must-fix/should；后续归档/tag/bundle/人放行/发布回滚项仍按流程，不等于审查者批准发布。 |

## D. 本轮新增 finding（仅可选 nit）

#### N3 nit. 进程硬终止在 `.tmp-*` 写出后、改名发布前会留隐藏临时文件；所有扫描都会忽略它，后续正常操作也不会清理，导致空队列目录无法 rmdir

- **位置**：`tools/lib/timing.mjs:273-281`（`publishRegister` 先写 `.tmp-${name}` 再 rename）、`:264-269`（`removeDirQuietly` 只 rmdir，不处理隐藏 tmp）、`:303-347`（只枚举 `ticket.`/`choosing.` 前缀，不枚举 `.tmp-*`）。
- **触发条件**：进程在完成 `fs.writeFileSync(tmp,...)` 之后、`fs.renameSync(tmp,finalPath)` 之前被硬杀/断电等，`choosing` 或 `ticket` 的临时文件均同型。正常异常捕获会 `unlink(tmp)`，本项只针对无法执行清理的硬终止。
- **实跑与影响（U6）**：临时子进程只写 `.tmp-choosing.<fixed token>` 完整 JSON 后被 `SIGKILL`；父正常 `acquireLedgerLock` 仍成功并正常 release，说明**不影响互斥/正确性**，但队列目录此后永久保留该唯一隐藏文件；再次普通 acquire 后最终 `queueDirExists=true`、`leftoverFiles=[".tmp-choosing.00000000-0000-4000-8000-0000000000e1"]`，正常 rmdir 因目录非空失败。影响仅为异常硬杀后的微量系统 Temp 垃圾（每次唯一 token，不阻塞新参与者）；仓库、账本、锁顺序无损。列为可选 nit，不阻断通过。
- **可验证检查**：`orphan-tmp.mjs` 夹具暂停/杀在 tmp 写完与 rename 间，随后正常 acquire/release 仍见队列目录与非空隐藏 tmp；本轮已清理该临时队列。若后续有空可清理超过安全时限的 `.tmp-*`（确认不删仍可能发布的临时名）或采用唯一子目录，将残留降到可回收；非本轮交付前置条件。

**正常残留边界**：若进程正常退出前未释放而留下最终 `ticket.<token>`/`choosing.<token>`，后续参与者看到 PID ESRCH 会忽略并仅按该唯一名清理，U2 T4/T5/U3 后队列最终0；若之后永不再使用该仓库，系统 Temp 的该登记会保留到下次操作/外部清理。这是无固定锁槽、按需回收的预期边界，不是死锁或永久阻断。正常 acquire/release 无残留。

## E. 第四轮结论与最终计数

| 严重度 | 当前剩余编号 | 计数 | 说明 |
|---|---|---:|---|
| **must-fix** | — | **0** | M5 已关闭；M3、M4 及首轮 M1/M2 全部保持关闭 |
| **should** | — | **0** | 首轮 S1–S3、第二轮 S5/S6 全部保持关闭；首轮 S4 的并发要求在正常、慢持有者、崩溃、choosing/同号/迟到旧快照与压力路径均实测成立 |
| **nit** | **N3** | **1** | 仅硬杀在 `.tmp-*` 发布前留下的隐藏临时文件/空队列目录残留，不影响互斥与账本；可选清理，不阻断 |

**当前总体结论：`62890d6..173b007` 第四轮独立复审通过（must-fix 0 / should 0 / nit 1 可选）。** R-011.7 用唯一不可变登记和 Lamport bakery 排序消除了固定锁槽跨代 ABA；M5 同类交错、choosing 窗口、同号平局、后来者取更大号、死登记回收、PID 复用保守等待、默认超时、真实 CLI 高并发、640 次带标记临界区和仓库只追加均通过。核心数学/既有功能/回执/范围未回归，账本和 HEAD 未被本审查改动。N3 可选；后续归档、发布由人按 R-010/5-1 流程裁决与放行。
