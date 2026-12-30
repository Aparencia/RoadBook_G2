## R-018 独立审查（2026-12-30）

**结论：不通过。建议退回建设，暂不交付。**

| 严重度 | 数量 | 编号 |
|---|---:|---|
| must-fix | 4 | M1–M4 |
| should | 3 | S1–S3 |
| nit | 1 | N1 |

- 审查者：独立 Codex 会话，未参与需求撰写、建设或修复。
- 审查范围：`c6bd680..d955b506033ae1a9f94f3788b0fb4a5697ee77ba`，共 4 笔提交、19 个文件，新增 522 行、删除 50 行。
- 分支：`feature/R-018-flow-items`。
- 审查方式：只读检查源码、需求、提交对象、原始日志，独立执行定向测试并在 `%TEMP%` 创建隔离夹具。未修改受审仓库，未提交、合并、发布或打 tag。
- 审查时间：2026-12-30，Asia/Shanghai。

### 一、Findings

| 编号 | 严重度 | 文件及行号 | 问题与复现证据 | 期望修复 |
|---|---|---|---|---|
| M1 | must-fix | `plugin/roadbook-2g/review/review.js:74–80,102,111,131`；`tools/test/review-loop.test.mjs:15–17` | gate 新增 `cards` 行后，已交付 Review 的 `full()` 仍严格匹配旧四行。独立将临时夹具的模拟 gate 改成五行，首轮交接即抛 `GATE_FAILED`，审查无法派发。原测试使用旧格式，掩盖真实回归。 | 最小修改 Review 解析器，兼容历史四行和新五行，严格拒绝 cards 红灯、计数不一致及其他非法输出。增加五行成功、四行兼容、五行失败的真实调用链测试。插件兼容修复涉及非目标边界，应由人裁定修复范围。 |
| M2 | must-fix | `tools/lib/commit.mjs:76–90` | 带 `--evidence` 的成功提交原样重试被拒绝。新校验先把证据 parent 与当前 HEAD 比较，此时 HEAD 已推进到目标提交，尚未进入原有幂等分支便返回 `EVIDENCE_MISMATCH`。独立探针依次得到 `0 OK`、`1 EVIDENCE_MISMATCH`，去掉证据重试得到 `0 NOOP`。 | 对同 Card、Batch、目标树的既成提交，使用该提交的唯一父、树、实际 Gate 和请求参数核验证据，匹配返回 `NOOP`。其他提交继续按当前 HEAD 校验。补同证据重试、错误证据重试和冲突负控。 |
| M3 | must-fix | `tools/batch.mjs:29–35,94–111` | 同树 pre 重试在 `snapshot()` 阶段失败时，旧审计证据不会被清除。独立 linked worktree 中首次 pre 成功，增加未跟踪文件后再次 pre 退出 2 `DIRTY`，旧证据仍存在。移除脏文件后，使用旧证据提交并 post，实际退出 0。与同树重试清旧证据的设计承诺不符。 | 在能够确定候选树时，先使该树上一次成功证据失效，再执行可能失败的工作树及其他校验。补 `成功 pre → 同树 DIRTY → 恢复 → 未重新 pre` 的负控，确认不能沿用旧证据通过 post。 |
| M4 | must-fix | `tools/deletions.mjs:52–65` | 删除检查继承 Git 的 `diff.ignoreSubmodules` 配置，可漏判实际删除的非允许路径。临时仓库删除一个 mode `160000` 的 `module`，设 `diff.ignoreSubmodules=none` 时退出 1，`unregistered=["module"]`；设为 `all` 后同一区间退出 0，`all=[]`。 | diff 显式指定 `--ignore-submodules=none`，补相同提交区间在两种配置下的对照测试，确保所有 D 项均进入台账判定。 |
| S1 | should | `tools/lib/commit.mjs:78–82`；`tools/test/evidence.test.mjs:44–52` | 证据失败前执行的 `git write-tree` 会更新索引缓存。独立探针在新暂存内容上提供旧证据，得到 `1 EVIDENCE_MISMATCH`、`same head true`、`same index false`。现有测试只比较 `git status --porcelain`，无法发现索引字节变化。未观察到暂存内容丢失。 | 若承诺失败时索引完全不变，应通过隔离索引计算候选树，或采用等效只读方案。增加失败前后索引原始字节比较，并分别检查 HEAD 与暂存内容。 |
| S2 | should | `tools/gate.mjs:137–139`；`README.md:55` | 收集阶段直接丢弃所有不满足 `^R-\d{3}$` 的 Card。独立构造回执自洽的 `Roadbook-Card: R-9990`，无 STATE，`gate --skip-tests --json` 仍退出 0，`receipts=1/1`、`cards.total=0`。因此拼错位数的 R 系列卡号仍可静默跳过。历史 G 系列确需兼容，且 AGENTS 将格式留给人判，故此次列 should。 | 明确历史兼容值与异常 R 系列值的处理边界。至少在报告中暴露未参与对账的异常值；若将其判红，应按判据变更规则单独取证并由人裁。 |
| S3 | should | `tools/docs.mjs:155–172` | `ideaStats()` 对每行直接切列，不识别 Markdown 围栏或表格上下文。由 `~~~` 包围的示例行 `\| 2000-01-01 \| sample \| idea \| \|` 被计为真实到期项。独立探针返回 `line=2, ageDays=9860, oldestDays=9860`。 | 排除围栏示例和明确的非表格内容，保留合法表格、转义竖线及现有无外框输入兼容性。补围栏、表外示例、转义摘要负控。 |
| N1 | nit | `AGENTS.md:11–12`；`STATE.md:8`；`tools/gate.mjs:17–20` | 当前硬规则仍写 gate 只有两条判据，STATE 门禁摘要也只列 tests 和 receipts。实际 gate 已有第三条 cards 判据，README 已更新，事实源描述尚未统一。 | 在获准的独立规则维护批次同步 AGENTS 与有关说明。涉及判据文件时遵守独立提交和负控要求。 |

### 二、验收逐项核对

| 验收项 | 结论 | 独立核对结果 |
|---|---|---|
| 1. gate 需求线对账 | 部分通过 | 正常三位数 R 卡的全历史收集、STATE token、缺失定位、文本/JSON、`--skip-tests` 和索引负控均通过。存在 S2，且五行输出触发 M1。 |
| 2. 删除台账只读面 | 不通过 | 默认版本基线、显式区间、无 tag、允许集合、重命名、坏台账、只读快照和报告字段均有有效覆盖。M4 可导致未登记删除假绿。 |
| 3. 想法池到期 | 基本通过 | UTC 整数日、29/30 天、四种状态、坏日期、最旧天数、行号、摘要、无 IDEAS 和原四行兼容均符合主路径要求。S3 存在非表格内容误报。 |
| 4. 回执 Gate 对账接入 | 不通过 | full 与非 full 主路径可运行，证据校验、缺失及篡改拒绝有效。M2、M3 破坏重试和证据失效语义，S1 暴露索引只读边界。 |
| 5. 共同约束与交付 | 不通过 | 原始 gate 日志和四笔红绿证据可核对，测试净增 7，工作树干净。但 M1 破坏已交付 Review 功能，另有三项阻断缺陷，暂不满足交付条件。 |

#### 1. gate 需求线对账

- `runReceipts()` 实际遍历根提交及根之后的历史区间，从 verify 返回的逐提交 receipt 收集 Card，使用 Set 去重。
- `checkCards()` 读取当前工作树 `STATE.md`，按 ASCII 字母数字边界识别 `R-\d{3}`。`XR-999`、`R-9990` 均不能替代 STATE 中的 `R-999`，`R-999.1` 可以命中。
- 新增测试使用真实两提交仓库，先验证 receipts 正常而缺卡退出 1，再加入 token 验证退出 0，前后比较 `.git/index` 原始字节。
- `--skip-tests` 仍执行回执及卡号检查。原测试的空测试、失败、全跳过、回执红黄负控均保留。
- `1d41f19` 的历史三位数 R 卡去重后为 16 个，当前包含 `R-001` 至 `R-014`、`R-016`、`R-017`、`R-018`，共 17 个。R-015 未进入历史需求线，早期 `G0/G1/G1a` 未计入。16 与 17 的差异合理。
- `7937caa` 只包含 README、gate 和 gate 测试，符合独立判据提交的范围要求。提交正文包含带时间、命令、退出码的改前失败及改后通过原文，见下文证据表。
- 未修改五字段、verify 的回执合法性判断或退出码。异常 Card 值的静默排除见 S2。

#### 2. 删除台账

`tools/deletions.mjs` 的普通文件路径检查符合需求主体。

| 检查点 | 结果 |
|---|---|
| 默认基线 | `git tag --merged <target> --sort=-version:refname` 后筛选完整版本号，按目标可达性选择最高版本 |
| 无版本标签 | `NO_VERSION_TAG`，退出 2 |
| 删除识别 | `--name-status -z --no-renames`，只取 D，改名旧路径进入删除集合 |
| 允许集合 | specs、reviews、handoffs 的三位卡号路径及 reviews 合法附加稿均匹配；空附加稿和超长卡号不放行 |
| 台账字段 | 校验非空 reason、三位 card、相对 path、重复 path；覆盖绝对路径、反斜杠、空段、点段、上级目录及 NUL |
| 坏台账 | `BAD_JSON/BAD_FIELDS/BAD_PATH/DUPLICATE_PATH`，退出 1 |
| 空台账 | 缺失、空文件按空集合处理；空白行跳过，与 `design/docs.md` 的非空行说明一致 |
| 报告 | 文本和 JSON 均包含 all、allowed、registered、unregistered；允许与登记可重合 |
| 只读 | 定向测试递归比较真实临时仓库文件和 `.git` 内容，包含工作树、索引与 refs；有主动修改文件的快照负控 |
| 强制接入 | 未接 gate、release check |
| 配置隔离 | 不满足，见 M4 |

当前受审仓库独立运行 `node tools/deletions.mjs`，退出 0。

```text
v0.16.0..HEAD
all: []
allowed: []
registered: []
unregistered: []
```

#### 3. doctor 想法池到期

- 当前日期通过 `Math.floor(now / 86400000)` 取 UTC 日序。严格日期正则与 ISO 回读共同排除 `2026-02-30` 一类滚动日期。
- 固定 `2026-03-31T23:59:59Z` 的夹具中，3 月 2 日为 29 天，排除；3 月 1 日为 30 天，计入；2 月 28 日为 31 天，计入。`oldestDays=31`。
- 仅精确 `idea` 计入，`active/done/killed` 排除。JSON 顺序沿原行，包含 `line/date/ageDays/summary/status`。
- 缺失 IDEAS 返回空数组和 `oldestDays=null`。原四行文本及 slots、triggers、ledger、process 字段继续保留。
- 未自动修改想法池，退出规则未因存在过期项而改变。
- 日期主路径未发现时区或滚动假绿。行识别存在 S3。

当前受审仓库独立运行 `node tools/docs.mjs doctor`，退出 0。

```text
slots:    5/7 covered (missing: fact, lesson), unmatched 38
triggers: n/a（无计数）
ledger:   0 exceptions, 0 dangling
process:  3 unintegrated, oldest 0d
ideas: 0 stale, oldest -
```

#### 4. 回执 Gate 对账

**私有证据与原子发布**

`tools/batch.mjs:82–85,92–144` 使用 `absoluteGitDir()`，临时文件以 `wx` 创建并在同目录 rename 发布。独立 linked worktree 探针实际位置为：

```text
C:\Users\Administrator\AppData\Local\Temp\rb-Z802ZQ\.git\worktrees\rb-Z802ZQ-wt\roadbook-2g\audit\1417522ed39d8c2ea29d2eb479644be92ec11f69.json
```

对应 `git rev-parse --absolute-git-dir`：

```text
C:/Users/Administrator/AppData/Local/Temp/rb-Z802ZQ/.git/worktrees/rb-Z802ZQ-wt
```

位置正确，未落入工作树。正常检查失败不会发布本次成功证据。进入候选树校验之前失败时，旧记录失效不完整，见 M3。

**full 证据的计数来源**

- pre 的 `checks` 来自与 gate 共用的 `runTests()`。
- receipts 来自与 gate 共用的 `runReceipts()`，cards 来自同一批历史回执和 `checkCards()`。
- `gateText()` 使用上述读数、仓库名和父提交短哈希构造完整文本。
- 在独立 linked worktree 中，同一候选状态实际执行 `node tools/gate.mjs`，stdout 与 private evidence 的 `output` 逐字相等。

```text
gate · rb-Z802ZQ-wt @ 0e40348
[绿] tests 1/1
[绿] receipts 1/1
[绿] cards 1/1
gate = 0
```

```text
batch=full;tests=1/1;receipts=1/1
output equality = true
```

正常路径没有发现 tests 总数、passed、receipts 计数来源分歧。证据是可复算的一致性记录，本机能够重写数据和校验和，不能由此证明执行来源。

**非 full 与复用缓存**

- docs 按 `documents=N;tests=none` 对账，post 另外核对实际变更文件数量。
- doctor、diagram 按各自 tests 读数与 receipt 精确对账。
- post 从提交树差异重算计划 scope，调用 `differences()` 校验证据。
- 审计证据合格后，才判断可选缓存是否能够复用。缓存失效回退 full，diagram 保留重新执行组测试的行为。
- 原缓存损坏、缺失、环境绑定、历史回执异常及 diagram 失败负控保留。
- 审计证据缺失和不符分别返回 `EVIDENCE_MISSING`、`EVIDENCE_MISMATCH`，退出 1。检查到的正常 post 不写私有证据，既有测试比较了 HEAD、refs 与索引原始字节。

**receipt commit 与手工 audit**

- 文件或 stdin 证据均已接入，坏 JSON 返回 `EVIDENCE_INVALID`，缺文件返回 `EVIDENCE_MISSING`。
- parent、tree、exit、output、`--gate` 不一致在提交创建前拒绝。未提供证据时保留原默认提交入口。
- `tools/lib/audit.mjs:38–56` 同时识别旧四行、新五行完整 gate，以及带封装的 full 批次证据。非 full 批由 post 对账，手工入口仍限于完整门禁，与设计说明一致。
- 实际旧四行 audit 定向测试通过，当前 HEAD 的 full 私有证据经原始 UTF-8 字节送入 audit 也返回 match。
- Windows PowerShell 默认文本管道直接转送含中文的 JSON 时观察到一次 `unknown`。改用 Node 原始字节转送后匹配。此处属于输入编码边界，不能拿首次管道结果判定 audit 数据损坏。
- 新校验存在 M2 和 S1。现有预解析、提交后回读及 `POST_COMMIT_MISMATCH` 路径仍保留。本次未复现由合法证据校验本身引起的创建提交后报错。

#### 5. 非目标与兼容性

| 非目标 | 核对结果 |
|---|---|
| 不自动改 IDEAS、STATE、台账或删除工作树文件 | 符合 |
| 不自动 kill/promote、回滚或清理历史 | 符合 |
| 不新增回执字段，不改变 Scope-Sha 和提交对象格式 | 符合 |
| 不改变 verify / receipt verify 退出码 | 对应实现未改，定向历史回执验证通过 |
| 删除台账不接 gate/release | 符合 |
| 不改 R-011 计时、R-012 工具契约、R-013 知识配方、R-015 Sync | 未发现对应源码越界修改 |
| 保持 R-005–R-017 既有功能 | 不符合，见 M1、M2 |
| 不改插件 | 插件文件未改，但新输出已经造成插件调用链回归 |
| 不引入第三方依赖、后台服务、远程或发布动作 | 本 diff 未发现 |
| 图示与设计同步 | 需求单有明确不新增图的理由，batch 既有流程图同步了强制证据与可选缓存的分支；同树失败边界仍需按 M3 修正 |

仓库检索确认 `tools/lib/tool-layer.mjs:153–157` 的 `gate.check` 使用 JSON，`plugin/roadbook-2g/trace/index.js:185` 使用结构化数据，未发现同类四行强匹配。手工 audit 已兼容五行。已确认的生产文本消费者回归为 Review。

### 三、独立执行与复现证据

以下时间均为 2026-12-30，UTC+08:00。

#### 1. 开始与结束状态

11:01:12 开始核对，命令退出 0。

```powershell
git status --short --branch
git rev-parse HEAD
git log --oneline -8
```

```text
## feature/R-018-flow-items
d955b506033ae1a9f94f3788b0fb4a5697ee77ba
d955b50 R-018.6 feat(audit): 保存批次证据并在提交前和提交后核对门禁读数
db4d43b R-018.5 feat(docs): 按 UTC 日期提示满三十天的待评估想法
3cae38e R-018.4 feat(deletions): 只读核对版本区间删除与登记台账
7937caa R-018.3 feat(gate): 对账历史需求卡与 STATE 完整卡号
c6bd680 R-018.2 docs(loop): 批准 R-018 流程小项需求，进入 Codex 建设
ca2df0a R-018.1 docs(spec): 新增 R-018 流程小项需求单草稿
1d41f19 R-017.18 docs(state): 用户接受 S3/S4 并合入 main、暂不发布：记录裁决与遗留
603a237 R-017.17 docs(state): 回写 R-017 审查通过记录、最终门禁证据与 should 遗留待裁
```

11:04:43–11:04:51 复核 HEAD 和工作树，退出 0。

```text
d955b506033ae1a9f94f3788b0fb4a5697ee77ba
## feature/R-018-flow-items
```

其他状态核对：

```text
main       1d41f19c3df41690ac83b86da6cb10310a081608
v0.16.0^{} f5fd984301c69276666669912910fa68ed6dee48
```

`node tools/flow.mjs --card R-018` 显示建设阶段、已批准需求单、独立审查单缺失。STATE 当前需求和下一步均指向 R-018，版本与锚点为 v0.16.0，与 Git 一致。记录区尚停留在批准建设时点，待后续收口回写。

#### 2. 独立定向测试

11:02:18.308–11:03:28.746，退出 0。

```powershell
node --test tools/test/gate.test.mjs tools/test/deletions.test.mjs tools/test/docs.test.mjs tools/test/evidence.test.mjs tools/test/batch.test.mjs tools/test/review-loop.test.mjs
```

真实输出末段：

```text
ℹ tests 33
ℹ suites 0
ℹ pass 33
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 70298.3152
```

另于 11:04:32 前执行旧版手工对账测试，退出 0。

```powershell
node --test --test-name-pattern=只读对账 tools/test/residual.test.mjs
```

```text
✔ R-005 只读对账，逐个字段对照实测，缺原文判不了 (4338.6052ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4441.499
```

#### 3. Review 五行兼容负控

独立临时探针目录：

```text
%TEMP%\R018-review-acad4508-1fd6-4a2b-a89f-a34bd6412a04
```

从受审 `review-loop.test.mjs` 建立临时副本，调整 import 指向受审源码，在原成功模拟输出的 receipts 和 `gate = 0` 之间插入 `[绿] cards 1/1`。其余首个测试逻辑保持一致。

```powershell
node --test --test-name-pattern=显式 "$env:TEMP\R018-review-acad4508-1fd6-4a2b-a89f-a34bd6412a04\five.mjs"
```

11:03，退出 **1**，真实关键输出：

```text
✖ 显式交接、独立审查、人工裁决、限定修复、回执和新头复审 (2163.8804ms)
ℹ tests 1
ℹ suites 0
ℹ pass 0
ℹ fail 1
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2300.2415
```

```text
Error: GATE_FAILED
    at requireThat (file:///D:/Code/RoadBook_2G/plugin/roadbook-2g/review/review.js:10:58)
    at full (file:///D:/Code/RoadBook_2G/plugin/roadbook-2g/review/review.js:78:5)
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
    at async handoff (file:///D:/Code/RoadBook_2G/plugin/roadbook-2g/review/review.js:131:35)
```

原四行夹具通过，五行夹具失败，差异已隔离到 gate 输出契约。

#### 4. worktree、证据重试与索引探针

```powershell
node "$env:TEMP\R018-review-acad4508-1fd6-4a2b-a89f-a34bd6412a04\probe.mjs"
```

11:03，探针进程退出 0。探针逐条记录子命令实际退出码，包含预期及非预期拒绝。

```text
batch.mjs pre 0 batch=full;tests=1/1;receipts=1/1
gate.mjs undefined 0 gate · rb-Z802ZQ-wt @ 0e40348
[绿] tests 1/1
[绿] receipts 1/1
[绿] cards 1/1
gate = 0
```

```text
batch.mjs pre 2 DIRTY
stale exists true
receipt.mjs commit 1 EVIDENCE_INVALID
receipt.mjs commit 0 OK
receipt.mjs commit 1 EVIDENCE_MISMATCH
receipt.mjs commit 0 NOOP
```

```text
batch.mjs post 0
```

post 返回的关键字段：

```json
{
  "ok": true,
  "phase": "post",
  "scope": "full",
  "planned": "full",
  "executed": true,
  "reused": false,
  "receipt": null
}
```

随后新暂存内容投入旧证据：

```text
receipt.mjs commit 1 EVIDENCE_MISMATCH
same index false same head true
```

同一探针还验证了围栏中示例想法被误计，以及空白台账按空集合处理。

#### 5. 删除配置与异常 Card 探针

11:04，使用 `node --input-type=module`、受审 `tools/test/helpers.mjs`、`commitBatch()` 在 `%TEMP%` 建立真实 Git 夹具。

异常 Card 复现步骤：

1. 首笔提交使用 `card=R-9990`、`batch=R-9990.1`，其余五字段由 `commitBatch()` 生成。
2. 不写 STATE。
3. 执行 `node tools/gate.mjs --cwd <fixture> --skip-tests --json`。

退出 0，关键原始字段：

```json
{
  "ok": true,
  "code": 0,
  "receipts": {
    "ok": true,
    "fatal": null,
    "okCount": 1,
    "warn": 0,
    "red": 0,
    "total": 1,
    "problems": []
  },
  "cards": {
    "ok": true,
    "total": 0,
    "matched": 0,
    "missing": []
  }
}
```

删除配置复现步骤，仅在临时 Git 仓库执行：

```powershell
git update-index --add --cacheinfo "160000,$(git rev-parse HEAD),module"
git commit -qm module
git update-index --force-remove module
git commit -qm gone
git config diff.ignoreSubmodules none
node D:\Code\RoadBook_2G\tools\deletions.mjs --from HEAD^ --json
git config diff.ignoreSubmodules all
node D:\Code\RoadBook_2G\tools\deletions.mjs --from HEAD^ --json
```

第一次退出 1：

```json
{"ok":false,"from":"HEAD^","to":"HEAD","all":["module"],"allowed":[],"registered":[],"unregistered":["module"]}
```

第二次退出 0：

```json
{"ok":true,"from":"HEAD^","to":"HEAD","all":[],"allowed":[],"registered":[],"unregistered":[]}
```

两次提交区间完全相同，仅 Git 配置不同。

### 四、回执与范围核对

11:01 独立执行，退出 0。

```powershell
node tools/receipt.mjs verify --range c6bd680..HEAD --json
```

真实结果摘要：

```json
{"ok":4,"warn":0,"red":0,"total":4}
```

Git 版本 `2.56.0.windows.4`，四笔 `level=ok`，各笔 `problems=[]`。

| 提交 | Batch | Anchor 短写 | Scope-Sha | Roadbook-Gate | 文件数 |
|---|---|---|---|---|---:|
| `7937caa` | R-018.3 | `c6bd680` | `b8e063bffaa7` | `batch=full;tests=302/302;receipts=156/156` | 3 |
| `3cae38e` | R-018.4 | `7937caa` | `132eb31b0913` | `batch=full;tests=304/304;receipts=157/157` | 4 |
| `db4d43b` | R-018.5 | `3cae38e` | `f0f14957459f` | `batch=full;tests=305/305;receipts=158/158` | 4 |
| `d955b50` | R-018.6 | `db4d43b` | `0c9b64662a83` | `batch=full;tests=308/308;receipts=159/159` | 12 |

四笔 Card 均为 R-018，Batch 连续，并与此前 `.1`、`.2` 衔接。独立将每份 pre 日志中的 tree、head、receipt 分别与 Git 提交树、实际父提交、提交正文比较，全部一致。post 日志中的 head 均与对应提交一致。

当前 HEAD 的实际私有证据另行核验：

```powershell
node --input-type=module -e "import fs from 'node:fs';import {execFileSync as run} from 'node:child_process';const t=run('git',['rev-parse','HEAD^{tree}'],{encoding:'utf8'}).trim();const input=fs.readFileSync('.git/roadbook-2g/audit/'+t+'.json');console.log(run(process.execPath,['tools/audit.mjs','check','HEAD'],{input,encoding:'utf8'}))"
```

11:04，退出 0。

```json
{"state":"match","head":"d955b506033ae1a9f94f3788b0fb4a5697ee77ba","differences":[]}
```

R-018.6 的 commit 原件明确包含 `--evidence` 和对应私有证据路径。现有回执、命令日志和 Git 对象未发现手写提交的直接迹象。是否确实逐笔经过指定 stage/commit 入口属于人判，以上自洽性证据无法证明工具来源。

### 五、红绿证据与测试保留

逐笔读取 `git show -s --format=%B <sha>`，并将 `%TEMP%\R018-{3,4,5,6}-{red,green}.txt` 与对应提交正文归一化 CRLF 后比较，八份日志均完整包含在相应正文中。

| 批次 | 原始定向命令 | 改前时间及读数 | 改后时间及读数 |
|---|---|---|---|
| .3 | `node --test --test-name-pattern=R-018 tools/test/gate.test.mjs` | 09:49:19，退出 1，pass 0 / fail 1 | 09:49:55，退出 0，pass 1 / fail 0 |
| .4 | `node --test tools/test/deletions.test.mjs` | 10:04:32，退出 1，pass 0 / fail 2 | 10:05:20，退出 0，pass 2 / fail 0 |
| .5 | `node --test tools/test/docs.test.mjs` | 10:19:21，退出 1，pass 5 / fail 2 | 10:19:45，退出 0，pass 7 / fail 0 |
| .6 | `node --test tools/test/evidence.test.mjs` | 10:33:38，退出 1，pass 0 / fail 3 | 10:36:09，退出 0，pass 3 / fail 0 |

其中 .3 改前失败原文包含：

```text
AssertionError [ERR_ASSERTION]: gate · rb-ZMGsgg @ b1b6518
[跳过] tests（--skip-tests）
[绿] receipts 2/2
gate = 0

0 !== 1
```

说明负控实际命中了缺卡仍返回成功的旧行为。

四笔 batch 原始日志核对：

| 批次 | pre 退出码 | commit 退出码 | post 退出码 | post tests | post receipts |
|---|---:|---:|---:|---:|---:|
| .3 | 0 | 0 | 0 | 302 | 157 |
| .4 | 0 | 0 | 0 | 304 | 158 |
| .5 | 0 | 0 | 0 | 305 | 159 |
| .6 | 0 | 0 | 0 | 308 | 160 |

测试数增量：

| 文件 | 净增测试 |
|---|---:|
| `gate.test.mjs` | 1 |
| `deletions.test.mjs` | 2 |
| `docs.test.mjs` | 1 |
| `evidence.test.mjs` | 3 |
| `batch.test.mjs` | 0 |
| `review-loop.test.mjs` | 0 |
| 合计 | **7** |

原 301 项没有发现删除、跳过或降低失败断言的改动。doctor 原四行测试更新为五行，仍逐项检查原四行。batch 和 Review 的调整主要为新增依赖及 STATE 夹具。

现有覆盖的主要缺口为：

- Review 假 gate 固定旧四行，未跟随生产输出升级。
- evidence 测试没有成功提交后使用同证据重试。
- batch 在 pre 早期失败时只检查旧复用缓存，未检查按树保存的审计文件。
- 证据提交失败只比较 porcelain，未比较索引原始字节。
- 删除测试未覆盖被 Git 配置隐藏的 gitlink 删除。
- doctor 的坏行负控未覆盖 Markdown 围栏示例。

### 六、全量门禁原件

已读取 `%TEMP%\R018-d955b50-gate.log`，内容如下。此为**作者执行的原始日志**，本轮独立审查未重复启动全量 gate。

```text
node tools/gate.mjs
2026-12-30T10:52:13.7996451+08:00
gate · RoadBook_2G @ d955b50
[绿] tests 308/308
[绿] receipts 160/160
[绿] cards 17/17
gate = 0
exit=0
elapsedMs=438043
2026-12-30T10:59:31.8554374+08:00
```

日志头与受审 HEAD 一致，耗时 438.043 秒，低于 `tools/gate.mjs:59` 的测试子进程 600 秒超时。作者全量执行读数与独立检查到的测试增量、回执链和卡号集合相符。

现有全量测试未覆盖 M1–M4 的失败条件，因此该日志不足以支持本轮审查通过。

### 七、未验边界

- 未独立重复全量 gate，独立执行范围为上述 33 项定向测试、1 项旧 audit 测试及额外隔离探针。
- 未进行 DSH 真机安装、启停、Review 宿主派发、PTC 写入及复原验收。M1 已通过离线真实调用链复现。
- 未验证仓库外未知消费方、其他机器及所有历史版本的第三方 gate 文本解析器。
- 未验证断电、文件系统异常、并发 pre/commit/post、恶意 hooks 或本机人为重签证据等故障场景。
- 未验证 Linux/macOS 文件系统、非 UTF-8 Git 路径及特殊权限环境。
- 未进行发布、tag、归档、上线、远程操作或回滚演练。
- Git 对象无法证明提交生成工具和原始执行来源，仍需人判。
- 模型及推理强度采用任务提供的启动配置说明，本审查没有独立运行时配置取证。

### 八、建议与收尾

建议按以下顺序返回建设：

1. 优先处理 M1，恢复已交付 Review 的五行 gate 兼容，保留旧格式负控和成功路径。
2. 修复 M2、M3，并同步补齐 S1 的失败索引快照。分别验证成功重试、错误重试、失败 pre 清理和无证据默认路径。
3. 修复 M4，增加 Git 配置变异负控。
4. S2 的异常 Card 格式边界和 N1 的规则文件同步由人裁定。S3 可随 doctor 小批修复。
5. 修复后对新 HEAD 逐条复审 M1–M4，复跑定向测试及完整 gate，附修复后的真实命令、时间、退出码及原文。收口时再回写记录区。

**最终判断：不通过，must-fix 4 / should 3 / nit 1。** 四笔回执与作者原始门禁证据自洽，独立定向测试 34 项通过，但额外探针已复现 Review 交接中断、带证据重试失败、失败 pre 遗留可复用旧证据及删除台账漏判。当前 HEAD 暂不建议交付，must-fix 核销及是否放行由人裁决。

## R-018 复审 · 第二轮（2026-12-30）

**结论：不通过。首轮 M1–M4、S1、S3 的原始复现路径均已修复，但复审发现 1 项新的 must-fix 和 1 项新的 should。建议退回建设。**

| 严重度 | 首轮 | 本轮关闭 | 本轮新增 | 当前未关闭 |
|---|---:|---:|---:|---:|
| must-fix | 4 | 4 | 1 | **1** |
| should | 3 | 2 | 1 | **2** |
| nit | 1 | 0 | 0 | **1** |

- 审查者：原独立审查 Codex 会话，未参与需求撰写、实现或修复。
- 复审范围：`2723f37b69dbfe3ee8261be8823c42c338c96e37..07c620cffdb85e3edd7e8c5191633819d9b09cba`。
- 分支：`feature/R-018-flow-items`。
- 时间：2026-12-30 12:09–12:11，UTC+08:00。
- 审查方式：只读检查首轮审查单、三笔修复、测试、Git 对象、原始日志和私有证据，独立运行定向测试及 `%TEMP%` 隔离探针。未修改受审仓库，未提交、合并、发布或打 tag。

### 一、首轮 findings 核销

| 编号 | 原严重度 | 复审结论 | 核销证据 |
|---|---|---|---|
| M1 | must-fix | **关闭** | Review 同时接受历史四行和合法五行 gate。首轮失败的五行完整交接探针本轮通过，额外异常读数探针通过，原四行完整链路测试保留。 |
| M2 | must-fix | **关闭** | 已提交重试使用既成提交的唯一父、树、Gate 和完整请求消息核对。独立重试得到 `0 OK → 0 NOOP`；篡改、错误证据、消息变化和错树均有拒绝路径。 |
| M3 | must-fix | **关闭原问题** | linked worktree 独立复现 `pre 成功 → DIRTY → 检查旧证据`，得到 `stale exists false`。新增测试确认未重新 pre 时 post 拒绝，正常重新 pre 可以替换证据。清理时机另引入 R2-M1。 |
| M4 | must-fix | **关闭** | diff 显式使用 `--ignore-submodules=none`。真实 gitlink 删除测试在 `diff.ignoreSubmodules=none/all` 两种配置下均退出 1，未登记项均为 `module`，前后递归快照相等。 |
| S1 | should | **关闭** | 带证据的新提交使用临时索引副本计算候选树。新增测试比较真实索引字节、暂存内容和 HEAD；独立 linked worktree 与自定义索引探针也验证失败时保持不变，临时目录无残留。 |
| S3 | should | **关闭原问题** | 围栏、缩进代码、有正式表格时的表外示例均已排除，保留无外框行、转义竖线和原始行号。新增解析逻辑另有 R2-S1。 |
| S2 | should | 保留待人裁 | 本轮未修改 gate 的 Card 收集规则，异常 R 系列卡号仍不参与对账。 |
| N1 | nit | 保留待人裁 | 本轮未修改 AGENTS、STATE，原判据文案差异仍在。 |

### 二、新 findings

| 编号 | 严重度 | 文件及行号 | 问题与复现证据 | 期望修复 |
|---|---|---|---|---|
| R2-M1 | must-fix | `tools/batch.mjs:94–105` | M3 修复将证据删除提前到状态及空暂存判断之前。提交成功后，索引树等于已提交树，此时误运行一次空暂存 `pre` 会删除刚完成提交的审计证据，然后返回 `2 EMPTY_STAGE`。同一 HEAD 此前 `post` 退出 0，此后再次 `post` 退出 1 `EVIDENCE_MISSING`。已在真实 linked worktree 独立复现。 | 区分当前 HEAD 已提交的审计记录与尚未提交候选树的旧记录。空暂存或候选树等于 HEAD 树时不得清除既成提交的证据；仍须保留同一待提交候选树 DIRTY 重试清旧证据的规则。补 `成功 pre → commit → post → 空暂存 pre → post` 和提交后未首次 post 即误跑 pre 的负控，逐字检查原证据仍在。 |
| R2-S1 | should | `tools/docs.mjs:168–181` | `ideaRows()` 将不足三列的行统一转换为 `null`，并将其视为表格结束。正式表格中一行缺少状态列，会导致后续连续的合法到期行全部漏报。独立固定输入在合法行前插入 `\|bad\|row\|`，结果从识别一条变成空数组。 | 区分表内缺列的坏行与真正结束表格的空行、代码块或正文。坏行自身跳过，保留后续合法行的识别和原始行号。补夹在两条合法记录之间的短行负控。 |

#### R2-M1 影响说明

当前顺序为：

```text
确定索引候选树
删除 audit/<candidate>.json
检查工作树状态
计算变更
空暂存时退出 EMPTY_STAGE
```

提交成功后，索引中的候选树通常就是 HEAD 树。此时 `audit/<candidate>.json` 是上一笔提交已经使用的真实原始证据。

一条返回用法或状态错误的 `pre` 命令即可使原本能够复核的提交失去私有证据。直接在当前 HEAD 重新运行 pre 也无法补出具有原父提交的同一份记录。这影响审计证据留存以及 post 的可复跑性，因此列为阻断项。

首轮 M3 要求删除的是同一待提交候选树的过期记录。修复 R2-M1 时仍需保留该负控，避免恢复原有漏洞。

### 三、重点复审结果

#### 1. M1 · Review 兼容性

`plugin/roadbook-2g/review/review.js:77` 的改动仅涉及原 gate 成功输出的正则解析，新增可选 cards 行，并用反向引用校验两侧计数相同。

| 输入 | 结果 |
|---|---|
| 历史四行完整 gate | 接受，原完整交接测试通过 |
| 五行 `cards 1/1` | 接受，首轮失败的完整交接探针通过 |
| 五行 `cards 17/17` | 接受，新增 handoff 测试通过 |
| CRLF、`cards 0/0` | 接受，独立探针通过 |
| `[红] cards 2/2` | 拒绝 |
| `[绿] cards 2/20` | 拒绝 |
| `[绿] cards 01/01` | 拒绝 |
| 非数字、缺分母 | 拒绝 |
| 重复 cards、插入多余行、空占位行 | 拒绝 |

保留原有 SHA、tests、receipts、工作树及交接守卫。原有完整修复、提交、复审及等待人工裁决路径的测试仍在。

**插件例外判断：可接受。** 本轮唯一插件变更为 Review 解析器的一行替换，直接恢复 R-018 新 gate 输出引入的兼容性回归，没有扩展插件能力、修改安装配置或改变交接授权逻辑，符合本轮明确授权。

#### 2. M2/S1 · 幂等重试与索引隔离

`tools/lib/commit.mjs:67–84,96–127` 区分两条路径。

- 既成同卡同批同树提交，读取唯一父提交、已提交树、实际 Gate 和构造后的请求完整消息，核验原证据，匹配返回 `NOOP`。
- 新提交使用 `git rev-parse --git-path index` 定位真实索引，将副本放入实际 Git 目录的临时目录，通过 `GIT_INDEX_FILE` 计算候选树。
- 无证据时保留原有提交和幂等入口。
- 错树仍返回 `CONFLICT`。
- 临时目录由 `finally` 清理。

独立检查结果：

| 场景 | 结果 |
|---|---|
| 首次带证据提交 | `0 OK` |
| 原样带证据重试 | `0 NOOP` |
| 无证据重试 | `0 NOOP` |
| 请求 summary 改变 | `1 EVIDENCE_MISMATCH` |
| 原正文含 CRLF，原样重试 | `0 NOOP` |
| 正文改变或省略已提交正文 | `1 EVIDENCE_MISMATCH` |
| 自定义 `GIT_INDEX_FILE` 指向不存在文件 | `1 EVIDENCE_MISMATCH` |
| 自定义索引存在但证据 exit 被改 | `1 EVIDENCE_MISMATCH` |
| 自定义索引失败后的真实索引、自定义索引及 HEAD | 均保持不变 |
| linked worktree 临时索引目录残留 | `[]` |

新增测试另覆盖错 parent、错 tree、请求与既成 Gate 不符以及新暂存树配旧证据等路径。

源码检查确认带证据的既成提交重试要求唯一父提交，根提交和多父提交不能进入成功证据重试分支。`candidateTree()` 对缺失索引和 Git 计算失败返回空结果，后续不能通过候选树匹配。未实跑所有异常文件系统故障，见未验边界。

#### 3. M3 · pre 证据失效

`tools/batch.mjs` 现在先取得候选树，再清理对应记录，之后将该候选树传入第一次 `snapshot()`。结束时仍重新读取快照进行比对。

独立 linked worktree 观察：

```text
batch.mjs pre 0 batch=full;tests=1/1;receipts=1/1
batch.mjs pre 2 DIRTY
stale exists false
```

恢复后重新运行：

```text
batch.mjs pre 0 batch=full;tests=1/1;receipts=1/1
receipt.mjs commit 0 OK
receipt.mjs commit 0 NOOP
receipt.mjs commit 0 NOOP
batch.mjs post 0
```

同一候选树的 DIRTY 旧证据失效已修复，正常路径的 full 文本与实际 gate 输出仍逐字相等。

随后未修改任何暂存内容，再执行：

```text
batch.mjs pre 2 EMPTY_STAGE
batch.mjs post 1 EVIDENCE_MISSING
```

此为新增 R2-M1。当前实现尚未区分尚待提交的候选树与已提交树的证据生命周期。

#### 4. M4 · gitlink 删除

`tools/deletions.mjs:52` 已明确使用：

```text
git diff --name-status -z --no-renames --ignore-submodules=none <from>..<to> --
```

新增测试实际建立 mode `160000` 的 gitlink 并删除，两次切换 Git 配置，分别执行 CLI、比较完整快照及未登记项。

独立定向测试输出：

```text
✔ R018fix M4 gitlink 删除不受 diff.ignoreSubmodules 影响 (2101.2602ms)
```

原有默认基线、允许集合、重命名、坏台账、无 tag 和只读断言均保留。未发现删除检查接入 gate 或 release 的越界变更。

#### 5. S3 · 想法行解析

新增 `ideaRows()` 保留原行位置，通过围栏状态、缩进判定和表头分隔行识别想法记录。

| 场景 | 核对结果 |
|---|---|
| 反引号和波浪号围栏 | 排除 |
| 四字符围栏内出现三个同类字符 | 不提前结束 |
| 未闭合长围栏 | 后续示例排除 |
| 四空格缩进代码 | 排除 |
| 无外框三列表格 | 正常识别 |
| 无表头独立三列片段 | 保持兼容 |
| 两个正式表格 | 正常识别，原始行号保留 |
| 正式表格结束后的普通正文及示例 | 排除 |
| 转义竖线摘要 | 保留原文 |
| 年月日滚动、29/30 天、四种状态 | 原测试保留并通过 |
| 正式表格中间缺列行 | 后续合法数据漏报，见 R2-S1 |

无表头模式仍兼容独立三列片段，因而纯示例与真实片段在完全相同的文本形式下无法机械区分。当前设计已说明该兼容策略，本轮没有将这种歧义单独提升为阻断项。

### 四、独立命令与证据

#### 1. 开始状态

2026-12-30 12:09:07，以下命令退出 0。

```powershell
git status --short --branch
git rev-parse HEAD
git log --oneline -10
```

```text
## feature/R-018-flow-items
07c620cffdb85e3edd7e8c5191633819d9b09cba
07c620c R-018.10 fix(tools): 强制检查 gitlink 删除并排除想法表外示例
07cb8fa R-018.9 fix(audit/batch): 按既成提交核对重试证据，隔离索引并提前清除旧证据
5f23451 R-018.8 fix(review): 兼容四行与五行门禁并拒绝异常卡号读数
2723f37 R-018.7 docs(review): 独立审查 R-018：must-fix 4 / should 3 / nit 1，退回修复
d955b50 R-018.6 feat(audit): 保存批次证据并在提交前和提交后核对门禁读数
db4d43b R-018.5 feat(docs): 按 UTC 日期提示满三十天的待评估想法
3cae38e R-018.4 feat(deletions): 只读核对版本区间删除与登记台账
7937caa R-018.3 feat(gate): 对账历史需求卡与 STATE 完整卡号
c6bd680 R-018.2 docs(loop): 批准 R-018 流程小项需求，进入 Codex 建设
ca2df0a R-018.1 docs(spec): 新增 R-018 流程小项需求单草稿
```

#### 2. 独立定向测试

2026-12-30 12:09:13.288 至 12:10:24.902，退出 **0**。

```powershell
node --test tools/test/review-loop.test.mjs tools/test/evidence.test.mjs tools/test/batch.test.mjs tools/test/deletions.test.mjs tools/test/docs.test.mjs
```

真实输出末段：

```text
ℹ tests 31
ℹ suites 0
ℹ pass 31
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 71484.1096
```

包含新增六项修复测试，原成功及失败路径均没有观察到跳过或删除。

#### 3. 独立探针

探针仅保存在临时目录。以下命令使用相同目录变量。

```powershell
$d = "$env:TEMP\R018-review-acad4508-1fd6-4a2b-a89f-a34bd6412a04"
```

**首轮五行失败探针复跑**

```powershell
node --test --test-name-pattern=显式 "$d\five.mjs"
```

2026-12-30 12:10:35，退出 0。

```text
✔ 显式交接、独立审查、人工裁决、限定修复、回执和新头复审 (12329.7484ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 12415.725
```

同一探针首轮在 `review.js:78` 报 `GATE_FAILED`，本轮完成全链路。

**五行异常读数和 CRLF 探针**

```powershell
node --test "$d\negative.mjs"
```

2026-12-30 12:11:25，退出 0。

```text
✔ reject (6900.3716ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 6989.5249
```

**linked worktree、幂等及证据生命周期探针**

```powershell
node "$d\second.mjs"
```

2026-12-30 12:10，探针进程退出 0。以下为实际子命令读数，包含本轮新发现的错误路径。

```text
batch.mjs pre 0 batch=full;tests=1/1;receipts=1/1
batch.mjs pre 2 DIRTY
stale exists false
receipt.mjs commit 1 EVIDENCE_INVALID
batch.mjs pre 0 batch=full;tests=1/1;receipts=1/1
receipt.mjs commit 0 OK
receipt.mjs commit 0 NOOP
receipt.mjs commit 0 NOOP
batch.mjs post 0
receipt.mjs commit 1 EVIDENCE_MISMATCH
batch.mjs pre 2 EMPTY_STAGE
batch.mjs post 1 EVIDENCE_MISSING
```

实际证据路径为：

```text
C:\Users\Administrator\AppData\Local\Temp\rb-7hIo4l\.git\worktrees\rb-7hIo4l-wt\roadbook-2g\audit\4a31201f05239477df524d9c874d630f423ea0de.json
```

对应实际 Git 目录：

```text
C:/Users/Administrator/AppData/Local/Temp/rb-7hIo4l/.git/worktrees/rb-7hIo4l-wt
```

**自定义索引和正文重试探针**

```powershell
node "$d\alt.mjs"
```

2026-12-30 12:11:44，探针进程退出 0。

```text
batch.mjs pre 2 DIRTY
stale exists false
receipt.mjs commit 1 EVIDENCE_MISMATCH
receipt.mjs commit 1 EVIDENCE_MISMATCH
same true true true
receipt.mjs commit 0 OK
receipt.mjs commit 0 NOOP
receipt.mjs commit 1 EVIDENCE_MISMATCH
receipt.mjs commit 1 EVIDENCE_MISMATCH
left []
```

`same` 三项依次为自定义索引原始字节、默认索引原始字节、HEAD 的相等比较。`left []` 表示实际 Git 目录没有遗留 `receipt-index-*` 临时目录。

**想法表格边界探针**

```powershell
node "$d\rows.mjs"
```

2026-12-30 12:11:25，退出 0。关键输出：

```text
"date | summary | status\n--- | --- | ---\n2000-01-01 | real | idea" [ [ 3, 'real' ] ]
"date | summary | status\n--- | --- | ---\n|bad|row|\n2000-01-01 | real | idea" []
"~~~~\n~~~\n2000-01-01 | real | idea" []
"    2000-01-01 | real | idea" []
"date | summary | status\n--- | --- | ---\n2000-01-01 | real | idea\n\ndate | summary | status\n--- | --- | ---\n2000-01-01 | real | idea" [ [ 3, 'real' ], [ 7, 'real' ] ]
"date | summary | status\n--- | --- | ---\n2000-01-01 | a\\|b | idea" [ [ 3, 'a\\|b' ] ]
```

第二条固定输入复现 R2-S1。期望为 `[[4, 'real']]`。

### 五、回执、范围及红绿证据核对

#### 1. 回执核验

2026-12-30 12:09，独立执行，退出 0。

```powershell
node tools/receipt.mjs verify --range 2723f37..HEAD --json
```

真实摘要：

```json
{"ok":3,"warn":0,"red":0,"total":3}
```

三笔均为 `level=ok`、`problems=[]`。

| 提交 | Batch | Anchor 短写 | Scope-Sha | Roadbook-Gate |
|---|---|---|---|---|
| `5f23451` | R-018.8 | `2723f37` | `0eb65daf03d8` | `batch=full;tests=309/309;receipts=161/161` |
| `07cb8fa` | R-018.9 | `5f23451` | `ed451baf9f7c` | `batch=full;tests=312/312;receipts=162/162` |
| `07c620c` | R-018.10 | `07cb8fa` | `e0d18b352dc8` | `batch=full;tests=314/314;receipts=163/163` |

Card 均为 R-018，批次与首轮审查单 `.7` 连续，Anchor 与实际父提交相符。

#### 2. 原始日志与私有证据

独立执行：

```powershell
node "$d\logs.mjs"
```

2026-12-30 12:11:09，退出 0。

逐笔检查实际提交正文、原始 red/green、pre、commit、post 文件。归一化换行后，六份红绿日志均完整包含在对应提交正文中。pre 的候选树、父提交、receipt 与 Git 对象匹配，post 的 head 与目标提交匹配，commit 命令均包含相应的 `--evidence` 路径。

| 批次 | 改前读数 | 改后读数 | pre / commit / post 退出码 | post tests / receipts |
|---|---|---|---|---|
| .8 | 11:12:06，退出 1，pass 0 | 11:12:16，退出 0，pass 1 | 0 / 0 / 0 | 309 / 162 |
| .9 | 11:28:34，退出 1，pass 0 | 11:29:10，退出 0，pass 3 | 0 / 0 / 0 | 312 / 163 |
| .10 | 11:45:04，退出 1，pass 0 | 11:45:25，退出 0，pass 2 | 0 / 0 / 0 | 314 / 164 |

另将三份真实私有证据按原始字节分别送入 `node tools/audit.mjs check <sha>`，三个实际退出码均为 0。

```json
{"state":"match","head":"5f23451fac54b5bb5eb4d42e283b606216413535","differences":[]}
{"state":"match","head":"07cb8faf3bf77138b305abaf570a962f81d4226e","differences":[]}
{"state":"match","head":"07c620cffdb85e3edd7e8c5191633819d9b09cba","differences":[]}
```

未发现手写提交的直接迹象。实际 stage 使用情况及日志来源真实性仍属人判，Git 对象与本地证据自洽无法独立证明执行工具来源。

#### 3. 范围与测试保留

```powershell
git diff --stat 2723f37..HEAD
```

共 13 个文件，新增 196 行、删除 24 行。

| 修复范围 | 文件 | 测试净增 |
|---|---|---:|
| M1 | Review 解析器、review-loop 测试 | 1 |
| M2/S1 | commit 库、evidence 测试、相关设计 | 2 |
| M3 | batch、batch 测试、相关设计 | 1 |
| M4 | deletions、deletions 测试、相关设计 | 1 |
| S3 | docs、docs 测试、相关设计 | 1 |
| 合计 | | **6** |

`308 + 6 = 314` 与原始 gate 日志相符。原测试整体保留，evidence 测试辅助函数增加可选目标树参数，用于构造冲突负控。未发现通过删除断言、跳过测试或降低既有判据使修复通过。

本轮未修改以下内容：

- 回执五字段、schema、Scope-Sha、verify 退出码。
- gate 实现及异常 Card 收集规则。
- AGENTS、PROCESS、STATE、IDEAS。
- 已批准需求单及首轮审查单。
- 发布、归档、计时、知识配方及其他插件功能。

### 六、作者全量门禁原件

已读取 `%TEMP%\R018-07c620c-gate.log`。以下为**作者执行的原始日志**，本轮复审未独立重复执行全量 gate。

```text
node tools/gate.mjs
2026-12-30T11:59:58.5769797+08:00
gate · RoadBook_2G @ 07c620c
[绿] tests 314/314
[绿] receipts 164/164
[绿] cards 17/17
gate = 0
exit=0
elapsedMs=452343
2026-12-30T12:07:30.9331253+08:00
```

原始日志与待审 HEAD、三笔测试增量、回执数量相符，耗时 452.343 秒。

当前全量测试尚未覆盖 R2-M1 的提交后空暂存 pre 场景，故本次全量执行成功不能排除该新增回归。

### 七、收尾与未验边界

2026-12-30 12:11:44，独立复核，退出 0。

```powershell
git status --short --branch
git rev-parse HEAD
```

```text
## feature/R-018-flow-items
07c620cffdb85e3edd7e8c5191633819d9b09cba
```

工作树干净，HEAD 未改变。

未验边界：

- 本轮独立运行五个定向测试文件共 31 项，以及两项独立 Review 测试和多个真实 Git 隔离探针。没有独立重跑全量 gate。
- 未进行 DSH 真机装载、插件启停、真实宿主审查派发及 PTC 写入或复原验收。
- 根提交、多父提交的证据重试已检查源码守卫，未为所有组合独立构造实际提交。
- 未验证所有索引权限错误、磁盘耗尽、进程被强制终止、并发 pre/commit/post、特殊 Git 索引扩展及恶意 hooks 场景。
- Markdown 探针覆盖了要求中的主要边界，未进行完整 CommonMark/GFM 解析器一致性验证。
- 未进行远程、合并、发布、归档、tag 或上线验收。
- 模型与推理强度沿用任务提供的启动配置说明，没有独立运行时配置取证。

### 八、最终建议

1. 优先修复 R2-M1，确保错误执行空暂存 pre 不会破坏既成提交的审计记录，同时维持首轮 M3 的失效负控。
2. 建议同步修复 R2-S1，避免想法表格中的单个缺列行隐藏后续正常到期条目。
3. S2、N1 维持首轮处理意见，继续留人裁。本轮未扩大异常 Card 判据，也未擅自修改宪法或 STATE。
4. M1 插件最小兼容例外可接受，无需扩大插件改动范围。
5. 修复后在新 HEAD 逐项复核 R2-M1、M3 及有关回归测试，重新执行完整 gate 并留存真实输出。

**第二轮最终计数：must-fix 1 / should 2 / nit 1。** 首轮四项阻断问题的原始失败路径均已关闭，三笔修复回执及原始日志自洽，独立定向测试全部通过。但本轮独立复现了空暂存 pre 删除既成提交审计证据的新回归，当前 HEAD 暂不建议交付。must-fix 最终核销与放行仍由人裁。## R-018 复审 · 第三轮（2026-12-30）

**结论：通过。第二轮 R2-M1、R2-S1 均已关闭，首轮 M3、S3 回归检查通过。本轮未发现新增阻断项。**

| 严重度 | 第二轮遗留 | 本轮关闭 | 本轮新增 | 当前未关闭 |
|---|---:|---:|---:|---:|
| must-fix | 1 | 1 | 0 | **0** |
| should | 2 | 1 | 0 | **1** |
| nit | 1 | 0 | 0 | **1** |

- 审查者：原独立审查 Codex 会话，未参与需求撰写、实现或修复。
- 复审范围：`665f98c430b82266eee52887bbea08a92266aebd..fb8d34ff701646b870679e50d0dcb832005d3fd1`。
- 分支：`feature/R-018-flow-items`。
- 审查时间：2026-12-30 12:53–12:55，UTC+08:00。
- 审查方式：只读检查第二轮审查单、两笔修复、对应测试、设计文档、Git 对象、私有证据与原始日志。独立执行定向测试及 `%TEMP%` 隔离探针，未修改受审仓库，未提交、合并、发布或打 tag。

### 一、Findings 核销

| 编号 | 原严重度 | 复审结论 | 核销证据 |
|---|---|---|---|
| R2-M1 | must-fix | **关闭** | 普通临时仓库和 linked worktree 均独立验证首次 post 之前及之后误跑空暂存 pre，均返回 `2 EMPTY_STAGE`，后续 post 返回 0。审计证据、复用缓存、HEAD、refs、暂存内容、工作树状态及目标文档内容保持一致。 |
| R2-S1 | should | **关闭** | 第二轮原始短行夹具复跑，后续合法记录由遗漏恢复为第 4 行。新增测试的 `[3,5,12,18,25]` 断言通过。独立扩展探针覆盖短行、表格边界、围栏及日期状态共 14 组输入。 |
| M3 | must-fix | 保持关闭 | 候选树不同于 HEAD 时，DIRTY 重试仍清除待提交树的旧证据。原负控确认未重新 pre 时 post 报 `EVIDENCE_MISSING`，正常重新 pre 可以替换证据并通过 post。 |
| S3 | should | 保持关闭 | 围栏、缩进代码、正式表格外示例排除行为保留。无外框、无表头独立片段、转义竖线及多表格行号兼容性通过。 |
| S2 | should | 保留待人裁 | 本轮没有修改 gate 的 Card 收集规则，原异常 R 系列卡号边界仍在。 |
| N1 | nit | 保留待人裁 | 本轮没有修改 AGENTS、STATE，原判据文案差异仍在。 |

**新增 findings：无。**

### 二、R2-M1 · 空暂存与证据生命周期

#### 1. 实现核对

`tools/batch.mjs:94–106` 现在先计算索引候选树，再与 `HEAD^{tree}` 比较。

| 条件 | 行为 | 结论 |
|---|---|---|
| 候选树等于 HEAD 树，工作树干净 | 保留现有审计证据及复用缓存，返回 `EMPTY_STAGE` | 符合 |
| 候选树等于 HEAD 树，工作树存在未暂存变化 | 保留既成提交记录，状态校验拒绝 | 符合 |
| 候选树不同于 HEAD 树 | 状态校验前清除该候选树的旧证据和旧缓存 | 符合首轮 M3 |
| 不同候选树重试遇到 DIRTY | 不发布新证据，旧候选证据失效 | 符合 |
| 正常重新 pre | 按实际最新父提交、树和读数重新出证 | 符合 |
| 无 HEAD | `GIT_ERROR`，退出 2，未产生成功读数 | 未发现假绿 |

第一次 `snapshot(candidate)` 使用已经确定的候选树，检查结束仍由新的 `snapshot()` 复核。未发现本轮引入重复计算同一初始快照、取消结束快照检查或降低 post 对账要求的改动。

post 仍要求审计证据存在并匹配实际父提交、树、scope 与 Gate。可选缓存继续经过 binding、receipt、有效期和检查内容校验。空暂存 pre 保留缓存不会直接绕过这些条件。

#### 2. 首次 post 前后误跑 pre

在普通临时仓库及其 linked worktree 分别执行以下流程：

```text
暂存 README.md
→ batch pre
→ 提交
→ 空暂存 batch pre
→ 首次 batch post
→ 再次空暂存 batch pre
→ 再次 batch post
```

两个工作树均得到：

```text
pre 0 docs false
pre 2 EMPTY_STAGE
post 0 docs true
pre 2 EMPTY_STAGE
post 0 docs true
same evidence/cache/head/refs/stage/status/readme
```

独立探针在每次误跑前后比较：

- 私有审计 JSON 原始字节。
- `roadbook-batch-v1.json` 原始字节。
- HEAD 与 `git show-ref`。
- `git ls-files --stage`。
- `git status --porcelain`。
- README 原始字节。

比较均相等。两次 post 均返回 `reused=true`，确认 docs 复用缓存也实际保留下来。

受审仓库新增测试另覆盖 full 路径在首次 post 后误跑 pre，复跑通过。

#### 3. 首轮 M3 与历史重复树

独立构造 A → B → 再次暂存 A 的历史。A 与当前 HEAD 的 B 不同，但候选树哈希与早期 A 完全相同。随后制造未跟踪文件并运行 pre。

普通仓库及 linked worktree 均得到：

```text
pre 2 DIRTY
historical A exists false current B exists true
pre 0 docs false
post 0 docs true
```

确认以下行为：

- 待提交 A 的旧记录按候选树失效。
- 当前 HEAD 的 B 审计记录未被删除。
- 恢复工作树并重新 pre 后，新记录的 tree 等于历史 A，parent 已变为当前 B。
- 新提交 post 成功，未沿用旧父提交的记录。

当前私有证据仍按 `<tree>.json` 单键保存，重复使用历史树会替换或清除该树先前的记录。此行为符合本轮明确规定的候选树失效策略。它也意味着该私有目录没有提供永久保存每笔历史提交证据的保证。本轮没有据此新增 finding。

### 三、R2-S1 · 想法表格短行与边界

#### 1. 实现核对

`tools/docs.mjs:155–185` 已区分以下输入：

- 围栏、缩进代码、空行及没有未转义分隔竖线的正文，结束当前表格。
- 含分隔竖线但不足三列的行，跳过该行并保留当前表格状态。
- 表头及分隔行至少需要三列，避免短行误充正式表头。
- 合法条目沿用原始数组位置生成行号，保留日期、摘要、状态和年龄计算。

第二轮原始复现输入：

```text
date | summary | status
--- | --- | ---
|bad|row|
2000-01-01 | real | idea
```

第二轮结果为空数组，本轮独立复跑结果：

```text
[ [ 4, 'real' ] ]
```

后续记录恢复，原始行号正确。

#### 2. 固定输入与边界对照

| 检查项 | 结果 |
|---|---|
| 表内 `\|bad\|row\|` | 本行跳过，保留后续记录 |
| 单列 `\|tail\|` | 本行跳过，保留后续记录 |
| 无外框 `bad \| row` | 本行跳过，保留后续记录 |
| 不足三列的分隔符样式行 | 未错误重置表头状态 |
| 首条合法记录前出现短行 | 合法行原行号保留 |
| 表尾短行后空行 | 表格正常结束 |
| 普通正文、仅含转义竖线的正文 | 表格正常结束 |
| 四空格及 Tab 缩进代码 | 排除并结束当前表格 |
| 反引号、波浪号围栏 | 排除 |
| 四字符围栏内出现三个同类字符 | 不提前闭合 |
| 未闭合围栏 | 后续示例未计入 |
| 两个正式表格 | 分别识别，行号保持 |
| 无表头、无外框独立片段 | 保持兼容 |
| 摘要含转义竖线 | 保留原文 |
| UTC 29/30 天、坏日期、四状态 | 原行为保留 |
| 缺失 IDEAS、原四行及 JSON 字段、只读 | 原测试保留并通过 |

新增测试明确断言：

```text
stale 行号 = [3, 5, 12, 18, 25]
oldestDays = 30
```

独立扩展探针采用 CRLF 输入及固定 UTC 时间，14 组检查均通过。

无表头模式继续接受独立三列片段，形式完全相同的示例行仍可能与真实记录无法区分。该边界沿用第二轮已说明的兼容策略，本轮没有扩大承诺。

### 四、独立执行证据

#### 1. 开始状态

2026-12-30 12:53:45，执行以下命令，退出 0。

```powershell
git status --short --branch
git rev-parse HEAD
git log --oneline -10
```

```text
## feature/R-018-flow-items
fb8d34ff701646b870679e50d0dcb832005d3fd1
fb8d34f R-018.13 fix(docs): 跳过表内缺列行并保留后续到期想法的原行号
0a2de2c R-018.12 fix(batch): 空暂存 pre 保留当前提交的审计证据与复用缓存
665f98c R-018.11 docs(review): R-018 第二轮复审：首轮 6 项关闭，新增 must-fix R2-M1 与 should R2-S1
07c620c R-018.10 fix(tools): 强制检查 gitlink 删除并排除想法表外示例
07cb8fa R-018.9 fix(audit/batch): 按既成提交核对重试证据，隔离索引并提前清除旧证据
5f23451 R-018.8 fix(review): 兼容四行与五行门禁并拒绝异常卡号读数
2723f37 R-018.7 docs(review): 独立审查 R-018：must-fix 4 / should 3 / nit 1，退回修复
d955b50 R-018.6 feat(audit): 保存批次证据并在提交前和提交后核对门禁读数
db4d43b R-018.5 feat(docs): 按 UTC 日期提示满三十天的待评估想法
3cae38e R-018.4 feat(deletions): 只读核对版本区间删除与登记台账
```

#### 2. 独立定向测试

2026-12-30 12:53:50.336 至 12:55:05.176，退出 **0**。

```powershell
node --test tools/test/batch.test.mjs tools/test/docs.test.mjs tools/test/evidence.test.mjs
```

真实关键输出：

```text
✔ R018fix M3 同树 DIRTY 后不可凭旧回执通过 post，重新 pre 可替换证据 (13966.8889ms)
✔ R018R2 M1 空暂存 pre 保留既成证据，首次 post 之前 (7118.8833ms)
✔ R018R2 M1 空暂存 pre 保留既成证据，首次 post 之后 (10419.2031ms)
✔ R-018 doctor 只提示 UTC 满 30 天的 idea，忽略坏行 (782.0319ms)
✔ R018fix S3 识别有无外框的表格，跳过代码与表外示例 (0.5658ms)
✔ R018R2 S1 表内缺列跳过本行，保留后续原始行号和表尾边界 (0.3026ms)
✔ R018fix M2 已提交的证据按原父提交重试，冲突与篡改仍拒绝 (6560.2972ms)
✔ R018fix S1 拒绝过期证据不刷新真实索引 (3816.1757ms)
```

真实输出末段：

```text
ℹ tests 21
ℹ suites 0
ℹ pass 21
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 74723.6225
```

#### 3. 独立临时仓库探针

临时目录：

```powershell
$d = "$env:TEMP\R018-review-acad4508-1fd6-4a2b-a89f-a34bd6412a04"
```

执行：

```powershell
node "$d\third.mjs"
```

2026-12-30 12:54:09.089 至 12:54:58.567，探针进程退出 **0**。

真实输出：

```text
pre 2 GIT_ERROR
C:/Users/Administrator/AppData/Local/Temp/rb-0Ydgnx/.git
pre 0 docs false
pre 2 EMPTY_STAGE
post 0 docs true
pre 2 EMPTY_STAGE
post 0 docs true
same evidence/cache/head/refs/stage/status/readme
pre 0 docs false
post 0 docs true
pre 2 DIRTY
historical A exists false current B exists true
pre 0 docs false
post 0 docs true
C:/Users/Administrator/AppData/Local/Temp/rb-0Ydgnx/.git/worktrees/rb-0Ydgnx-linked
pre 0 docs false
pre 2 EMPTY_STAGE
post 0 docs true
pre 2 EMPTY_STAGE
post 0 docs true
same evidence/cache/head/refs/stage/status/readme
pre 0 docs false
post 0 docs true
pre 2 DIRTY
historical A exists false current B exists true
pre 0 docs false
post 0 docs true
```

首行 `GIT_ERROR` 为无 HEAD 临时仓库的预期拒绝。两个实际 Git 目录分别属于普通仓库及 linked worktree，未发现证据位置混用。

#### 4. 独立想法行探针

```powershell
node "$d\rows.mjs"
node "$d\rows3.mjs"
```

第二轮原探针于 12:54:27 复跑退出 0，关键输出：

```text
"date | summary | status\n--- | --- | ---\n|bad|row|\n2000-01-01 | real | idea" [ [ 4, 'real' ] ]
"~~~~\n~~~\n2000-01-01 | real | idea" []
"    2000-01-01 | real | idea" []
"date | summary | status\n--- | --- | ---\n2000-01-01 | real | idea\n\ndate | summary | status\n--- | --- | ---\n2000-01-01 | real | idea" [ [ 3, 'real' ], [ 7, 'real' ] ]
"date | summary | status\n--- | --- | ---\n2000-01-01 | a\\|b | idea" [ [ 3, 'a\\|b' ] ]
```

新增扩展探针首次运行退出 1，原因是审查探针将第二个表格的合法数据行误写成第 10 行。逐行核对后确认第 10 行为分隔行，第 11 行才是数据行。仅修正 `%TEMP%` 中探针的期望行号，未改受审实现或仓库测试。

12:55:05 复跑退出 0：

```text
14 cases passed
```

### 五、回执、范围与证据核对

#### 1. 回执核验

2026-12-30 12:53，独立执行，退出 0。

```powershell
node tools/receipt.mjs verify --range 665f98c..HEAD --json
```

真实摘要：

```json
{"ok":2,"warn":0,"red":0,"total":2}
```

两笔均为 `level=ok`、`problems=[]`。

| 提交 | Batch | Anchor 短写 | Scope-Sha | Roadbook-Gate |
|---|---|---|---|---|
| `0a2de2c` | R-018.12 | `665f98c` | `8c25aadb4a74` | `batch=full;tests=316/316;receipts=165/165` |
| `fb8d34f` | R-018.13 | `0a2de2c` | `e998f370ada5` | `batch=full;tests=317/317;receipts=166/166` |

Card 均为 R-018，批次与第二轮复审记录 `.11` 连续。范围起点为 `.11`，本次区间实际包含两笔修复。

#### 2. 红绿、pre/post 及私有证据

独立执行：

```powershell
node "$d\logs3.mjs"
```

2026-12-30 12:54:27，退出 0。

逐笔核对提交正文、对应 red/green、pre、commit、post 文件及 Git 对象。归一化换行后，四份红绿日志均完整包含在对应提交正文中。

| 批次 | 定向命令 | 改前 | 改后 |
|---|---|---|---|
| .12 | `node --test --test-name-pattern=R018R2 tools/test/batch.test.mjs` | 12:17:19，退出 1，pass 0 / fail 2 | 12:17:42，退出 0，pass 2 / fail 0 |
| .13 | `node --test --test-name-pattern=R018R2 tools/test/docs.test.mjs` | 12:32:04，退出 1，pass 0 / fail 1 | 12:32:17，退出 0，pass 1 / fail 0 |

`.12` 改前两条失败原文均包含读取 `roadbook-2g/audit/<tree>.json` 的 `ENOENT`，命中第二轮确认的误删证据问题。`.13` 改前新增行号断言失败，改后通过。

| 批次 | pre 退出码 | commit 退出码 | post 退出码 | post tests | post receipts |
|---|---:|---:|---:|---:|---:|
| .12 | 0 | 0 | 0 | 316 | 166 |
| .13 | 0 | 0 | 0 | 317 | 167 |

两份 pre 的候选树、父提交、receipt 与提交对象相符，两份 post 的 head 均与目标提交相符。commit 原始命令均包含对应 `--evidence` 路径。

将两份私有证据按原始字节分别送入 `node tools/audit.mjs check <sha>`，实际退出码均为 0。

```json
{"state":"match","head":"0a2de2c46b07c52f213f1fae6ec6727484556ad0","differences":[]}
{"state":"match","head":"fb8d34ff701646b870679e50d0dcb832005d3fd1","differences":[]}
```

未发现回执字段、实际范围及上述执行记录之间的矛盾。是否逐笔经指定 stage/commit 工具执行仍属人判，本地日志和 Git 对象无法独立证明工具来源。

#### 3. 修改范围与测试保留

```powershell
git diff --stat 665f98c..HEAD
```

```text
 design/batch.md           |  4 ++--
 design/docs.md            |  2 +-
 tools/batch.mjs           |  8 +++++---
 tools/docs.mjs            | 12 +++++++-----
 tools/test/batch.test.mjs | 16 ++++++++++++++++
 tools/test/docs.test.mjs  | 15 +++++++++++++++
 6 files changed, 46 insertions(+), 11 deletions(-)
```

| 提交 | 实际范围 | 测试净增 |
|---|---|---:|
| R-018.12 | batch 实现、batch 测试、batch 设计 | 2 |
| R-018.13 | doctor 实现、docs 测试、docs 设计 | 1 |
| 合计 | 6 个文件 | **3** |

原两个测试文件均为追加测试，未删除或修改既有断言。`314 + 3 = 317` 与原始全量门禁日志相符。

本轮未修改回执 schema、Scope-Sha、gate 判据、verify 退出码、AGENTS、PROCESS、STATE、IDEAS、需求单、审查单及插件代码，未发现超范围改动。

第二轮接受的 M1 插件最小兼容例外保持原状，本轮没有进一步扩大插件修改范围。

### 六、作者全量门禁原件

已读取 `%TEMP%\R018-fb8d34f-gate.log`。以下为**作者执行的原始日志**。第三轮独立复审没有重新执行全量 gate。

```text
node tools/gate.mjs
2026-12-30T12:46:08.1483641+08:00
gate · RoadBook_2G @ fb8d34f
[绿] tests 317/317
[绿] receipts 167/167
[绿] cards 17/17
gate = 0
exit=0
elapsedMs=405773
2026-12-30T12:52:53.9285909+08:00
```

原件对应待审 HEAD，耗时 405.773 秒，测试数量、回执数量及需求卡读数与本轮范围和历史进展相符。未发现超时或计数异常。

### 七、剩余非阻断项

| 编号 | 严重度 | 文件及行号 | 当前状态与建议 |
|---|---|---|---|
| S2 | should | `tools/gate.mjs:137–139`；`README.md:55` | 非三位数的异常 R 系列 Card 仍会在收集阶段被排除。历史 G 系列兼容与异常卡号处理边界留人裁。若提升为失败判据，须另按判据变更规则取证。 |
| N1 | nit | `AGENTS.md:11–12`；`STATE.md:8` | 门禁摘要仍使用原两项判据说明，实际 gate 已有 cards 检查。建议在获准的独立规则维护批次同步相关文案。 |

本轮没有将两项遗留擅自关闭，也没有新增非阻断 finding。

### 八、收尾及未验边界

2026-12-30 12:55:05，再次执行，退出 0。

```powershell
git status --short --branch
git rev-parse HEAD
```

```text
## feature/R-018-flow-items
fb8d34ff701646b870679e50d0dcb832005d3fd1
```

工作树干净，HEAD 与复审开始时一致。

未验边界：

- 本轮独立执行 21 项定向测试、普通仓库与 linked worktree 探针、固定输入行解析探针及私有证据对账。未独立重新执行全量 gate。
- 已验证 linked worktree 的实际独立 Git 目录，未穷举任意 `--separate-git-dir`、自定义 Git 环境组合或所有特殊索引扩展。
- 未验证断电、磁盘故障、并发 pre/commit/post、恶意 hooks、外部进程同时切换 HEAD 等异常场景。
- 私有证据按树键保存的重复历史树行为已实测，未验证独立永久历史证据归档能力。
- 想法表格检查覆盖约定的轻量解析规则，未进行完整 CommonMark/GFM 一致性认证。
- 未进行 DSH 真机安装、启停、Review 真机派发、PTC 写入及复原验收。
- 未进行合并、远程操作、发布、归档、上线、tag 或回滚演练。
- 模型及推理强度沿用任务提供的启动配置说明，没有独立运行时配置取证。

### 九、最终建议

第三轮审查确认 R2-M1、R2-S1 原始失败路径已修复，且首轮 M3、S3 的负控保持有效。现有修复范围与批准目标一致，两笔修复的回执、红绿证据及私有审计记录可相互核对。

建议将本轮复审结果追加到审查单，保留 S2、N1 供人裁。审查材料入库后，应按新 HEAD 重新执行完整门禁并留存真实输出，再进入交付裁决。

**第三轮最终计数：must-fix 0 / should 1 / nit 1。独立复审通过，建议进入交付裁决。** 本结论限于代码与证据审查，must-fix 正式清零、遗留接受、合并及发布仍由人裁定。## R-018 复审 · 第四轮（2026-12-30）

**结论：通过。原 S2、N1 均已关闭，本轮未发现新增 must-fix。另有 1 项 should、1 项 nit，建议作为非阻断遗留交人裁。**

| 严重度 | 第三轮遗留 | 本轮关闭 | 本轮新增 | 当前未关闭 |
|---|---:|---:|---:|---:|
| must-fix | 0 | 0 | 0 | **0** |
| should | 1 | 1 | 1 | **1** |
| nit | 1 | 1 | 1 | **1** |

- 审查者：原独立审查 Codex 会话，未参与需求撰写、实现或修复。
- 复审范围：`946528f2be304aee1d5d46f47bf5c4f0d27acd53..f78c1e043b09ec84d8bdfbff0a4020cde119d749`。
- 分支：`feature/R-018-flow-items`。
- 审查时间：2026-12-30 14:15–14:17，UTC+08:00。
- 审查方式：只读核对第三轮审查结论、两笔提交、代码及测试差异、原始日志、私有证据和实际历史回执。独立执行定向测试、新旧版本对照及证据变异探针。临时夹具仅位于 `%TEMP%`，未修改受审仓库，未提交、合并、发布或打 tag。

### 一、S2 / N1 核销

| 编号 | 原严重度 | 复审结论 | 核销证据 |
|---|---|---|---|
| S2 | should | **关闭** | 全历史回执中的非空 Card 均进入分类。独立使用同一真实临时仓库对照 `946528f` 与当前 gate，`R-9990` 从错误退出 0 变为正确退出 1。即使写入 STATE 仍拒绝。历史 `G1a` 正控、范围内八种异常值、STATE 完整 token、full pre 拒绝出证均通过。 |
| N1 | nit | **关闭** | AGENTS 规则版本更新为 `2026-12-30.1`，§1 明确三条门禁判据、历史 G 系列兼容及异常卡拒绝。STATE 差异严格限于第 8 行项目身份摘要。README 已同步，PROCESS 未发现旧两条判据声明。两笔提交正文均记录用户裁决。 |

首轮 S2 的实际假绿路径已消除，N1 原指向的 AGENTS §1 和 STATE 项目摘要已同步。新增的证据字段一致性及 AGENTS §2 文案问题另行编号。

### 二、新 findings

| 编号 | 严重度 | 文件及行号 | 问题与复现证据 | 期望修复 |
|---|---|---|---|---|
| R4-S1 | should | `tools/lib/audit.mjs:31–35` | full 证据只校验 `invalid` 缺失或为空数组，没有核对 `legacy` 的类型和元素是否符合历史 G 系列。独立以当前真实私有证据为基础，在内存中将 `legacy` 改为 `["R-9990"]` 并重算校验和，`differences()` 返回空数组，`audit check HEAD` 仍退出 0、`match`。仅保留 `legacy:["foo"]` 且缺失 `invalid` 的混合形状同样被接受。 | 分开识别旧形状和新形状。旧记录允许同时缺失新增字段；新记录校验 `invalid` 为零长度数组，`legacy` 为数组且每项符合 `^G\d+[a-z]?$`。补混合形状和错误 legacy 元素的重签负控。保留对账不能证明来源的边界说明。 |
| R4-N1 | nit | `AGENTS.md:24` | §1 已明确机器检查 Card 格式，但 §2 仍笼统写 Card、Batch「格式人判（gate 不解析取值）」。与当前 gate 确实解析 Card 并拒绝异常取值的行为存在歧义。 | 后续获准维护规则时，将人判边界限定为 Batch 格式及 Card 与实际需求归属，注明 Card 的机械格式和对账规则见 §1。 |

#### R4-S1 严重度判断

存在可复现的证据内部一致性缺口，但本轮没有发现由此绕过真实 gate 的路径。

- full pre 仍会读取真实历史回执，遇到异常卡号不会发布成功证据。
- full post 对账后继续实际检查历史回执及当前 Card。
- 真实 gate 独立运行 `checkCards()`，不从私有记录取得卡号分类结果。
- 私有记录的校验和可由本机重算，既有设计明确只检查一致性，不能证明执行来源。
- 旧证据缺少新增字段的兼容本身合理；本次复现的问题是明确携带非法 legacy 元素的记录也会被接受。

因此列 should，建议补强证据自洽校验，不据此否定 S2 的真实门禁修复。

### 三、S2 逐项复审

#### 1. 全历史收集与分类

`tools/gate.mjs:105–166` 保留原有根提交及历史区间验证流程，收集条件从只接受三位数 R 卡改为接受全部非空字符串。随后由 `checkCards()` 分类、去重和排序。

| 输入 | 实际行为 | 结论 |
|---|---|---|
| `R-018`，STATE 有完整 token | 计入 total 和 matched | 符合 |
| `R-018`，STATE 只有 `XR-018`、`R-0180` | 列入 missing，退出 1 | 符合 |
| STATE 中有 `R-018.1` | 识别完整卡号 token | 符合 |
| `R-9990`、`R-15`、`R-018a`、`foo` | 即使 STATE 有原值仍列入 invalid | 符合 |
| `r-018`、`g0`、`G1A`、`G1aa` | 拒绝 | 符合 |
| `R- 018` | 内部空格不会被放行 | 符合 |
| `G0`、`G1`、`G1a` | 列入 legacy，不要求 STATE，不计入需求卡总数 | 符合 |
| trailer 值前后空格 | 沿用 Git trailer 解析及 trim 结果 | 与既有 verify 口径一致 |
| 缺失、空值、重复 trailer | 仍由原 verify 报红 | 符合 |
| merge 仅报黄 | gate 仍拒绝 | 原负控通过 |

独立探针同时覆盖根提交和后续范围内的异常值。未发现只检查最近提交、漏掉根提交或通过 STATE 登记非法值消除错误的路径。

`total` 只统计去重后的合法 R 卡，`matched` 为合法 R 卡中 STATE 命中的数量。因此 `cards 0/0` 仍可能伴随非法卡号判红，这与新增的 `invalid` 独立报告口径一致。

#### 2. 文本、JSON 与只读行为

- 正常文本仍输出 `[绿] cards N/N`，没有改变 Review 已兼容的五行结构。
- 缺少合法卡号与存在非法卡号可分别输出错误详情。
- JSON 原有 `ok/total/matched/missing` 保留，新增 `invalid/legacy`。
- `--skip-tests` 继续检查回执和卡号，未放宽历史回执黄红判定。
- 独立新旧版本对照探针在每次 gate 调用前后比较临时仓库 `.git/index` 原始字节，全部相等。
- 未修改 gate 测试超时、verify 实现或回执五字段。

#### 3. full 批次证据

`tools/batch.mjs:129–137` 仍从 `runReceipts()` 收集 Card，并在 full 范围重新调用 `checkCards()`。本轮改名使变量能够表达全部原始 Card 值，未改变原有范围分类和缓存复用规则。

新增定向测试确认：

```text
✔ R018S2 full pre 遇异常卡不得出证
✔ R018S2 full 证据拒绝重签的异常卡，兼容旧记录
```

异常卡 `foo` 的临时仓库可以具有自洽回执，但 full pre 退出 1，`receipt=null`，没有生成对应成功审计文件。

独立证据变异结果如下：

| 变异条件 | `differences()` | `audit check HEAD` | 判断 |
|---|---|---|---|
| 当前真实记录 | `[]` | 0，match | 正常 |
| 重签后 `invalid:["foo"]` | `["batch"]` | 1，mismatch | 正确拒绝 |
| 同时缺失 invalid、legacy 的完整旧形状 | `[]` | 0，match | 兼容旧记录 |
| 缺失 invalid，保留 `legacy:["foo"]` | `[]` | 0，match | R4-S1 |
| `invalid:[]`，`legacy:["R-9990"]` | `[]` | 0，match | R4-S1 |
| `invalid:null` | `["batch"]` | 1，mismatch | 正确拒绝 |

### 四、N1 与授权范围

`f78c1e0` 的实际变更只有两个文件。

```text
AGENTS.md | 7 +++++--
STATE.md  | 2 +-
```

AGENTS 的修改限于规则版本和 §1 三项判据。STATE 通过零上下文 diff 核实：

```powershell
git diff 946528f..HEAD -U0 -- STATE.md
```

```diff
@@ -8 +8 @@
-- 门禁：`node tools/gate.mjs`（tests + 全历史回执；黄也判红）
+- 门禁：`node tools/gate.mjs`（tests + 全历史回执 + 需求卡对账；黄也判红）
```

裁决区四项及记录区均未修改。

S2 与 N1 两笔提交正文均包含用户 2026-12-30「先修复 S2/N1 再交付」的裁决记录。`.16` 为机器判据改动并附红绿证据，`.17` 为独立规则文案同步，没有新增机器行为或改变测试断言。

README 已说明异常卡号判红以及 `cards.missing/invalid/legacy`。PROCESS、README 未发现仍宣称只有两条门禁判据的文本。AGENTS §2 的另一个表述歧义见 R4-N1。

### 五、独立命令与证据

#### 1. 开始状态

2026-12-30 14:15:57，执行以下命令，退出 0。

```powershell
git status --short --branch
git rev-parse HEAD
git log --oneline -8
```

```text
## feature/R-018-flow-items
f78c1e043b09ec84d8bdfbff0a4020cde119d749
f78c1e0 R-018.17 docs(rules): 同步三项门禁判据与项目身份摘要
c48f54f R-018.16 fix(gate): 异常卡号判红并保留历史 G 系列兼容
946528f R-018.15 docs(state): 回写 R-018 三轮审查通过、must-fix 清零、S2/N1 待裁与门禁证据
86588df R-018.14 docs(review): R-018 第三轮复审：通过，must-fix 0 / should 1（S2 待人裁）/ nit 1（N1 待人裁）
fb8d34f R-018.13 fix(docs): 跳过表内缺列行并保留后续到期想法的原行号
0a2de2c R-018.12 fix(batch): 空暂存 pre 保留当前提交的审计证据与复用缓存
665f98c R-018.11 docs(review): R-018 第二轮复审：首轮 6 项关闭，新增 must-fix R2-M1 与 should R2-S1
07c620c R-018.10 fix(tools): 强制检查 gitlink 删除并排除想法表外示例
```

#### 2. 独立真实仓库卡号对账

2026-12-30 14:16:08.834 至 14:17:20.130，退出 **0**。

```powershell
node tools/gate.mjs --skip-tests --json
```

真实输出：

```json
{"ok":true,"code":0,"cwd":"D:/Code/RoadBook_2G","head":"f78c1e043b09ec84d8bdfbff0a4020cde119d749","tests":{"ok":true,"skipped":true,"code":null,"exit":null,"passed":null,"failed":null,"skippedCount":null,"total":null,"tail":""},"receipts":{"ok":true,"fatal":null,"okCount":171,"warn":0,"red":0,"total":171,"problems":[]},"cards":{"ok":true,"total":17,"matched":17,"missing":[],"invalid":[],"legacy":["G0","G1","G1a"]}}
```

独立确认全历史 171 笔回执、17 个需求卡及三个历史兼容值。此命令跳过测试，仅作为回执和需求线定向证据。

#### 3. 独立定向测试

2026-12-30 14:16:04.408 至 14:17:37.223，退出 **0**。

```powershell
node --test tools/test/gate.test.mjs tools/test/evidence.test.mjs tools/test/batch.test.mjs tools/test/docs.test.mjs tools/test/review-loop.test.mjs tools/test/deletions.test.mjs
```

真实新增测试输出：

```text
✔ R018S2 full pre 遇异常卡不得出证 (4040.4337ms)
✔ R018S2 full 证据拒绝重签的异常卡，兼容旧记录 (3999.5991ms)
✔ R018S2 自洽回执中的异常卡号不能由 STATE 放行 (2875.6013ms)
✔ R018S2 历史 G1a 不要求 STATE 登记且不计入需求卡数 (1856.4033ms)
```

真实输出末段：

```text
ℹ tests 46
ℹ suites 0
ℹ pass 46
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 92683.4836
```

#### 4. 独立新旧 gate 对照探针

临时目录：

```powershell
$d = "$env:TEMP\R018-review-acad4508-1fd6-4a2b-a89f-a34bd6412a04"
```

执行：

```powershell
node "$d\fourth.mjs"
```

2026-12-30 14:16:35.552 至 14:16:59.362，探针进程退出 0。

探针从 `946528f` 读取旧 gate、verify 及必要依赖，放入临时目录，在相同的临时 Git 历史上执行新旧对照。以下每行依次记录场景、gate 子进程退出码、通过的回执数量及 cards JSON：

```text
before 0 1 {"ok":true,"total":0,"matched":0,"missing":[]}
after 1 1 {"ok":false,"total":0,"matched":0,"missing":[],"invalid":["R-9990"],"legacy":[]}
G1a 0 1 {"ok":true,"total":0,"matched":0,"missing":[],"invalid":[],"legacy":["G1a"]}
boundary 1 4 {"ok":false,"total":1,"matched":0,"missing":["R-018"],"invalid":[],"legacy":["G0","G1","G1a"]}
trimmed 0 4 {"ok":true,"total":1,"matched":1,"missing":[],"invalid":[],"legacy":["G0","G1","G1a"]}
range 1 12 {"ok":false,"total":1,"matched":1,"missing":[],"invalid":["G1A","G1aa","R- 018","R-018a","R-15","foo","g0","r-018"],"legacy":["G0","G1","G1a"]}
```

旧实现对 `R-9990` 错误放行，新实现正确拒绝。范围探针中的 12 笔回执均自洽，8 个异常值全部被报告，其余合法需求及历史 G 系列分类正确。

#### 5. 独立 full 证据变异探针

```powershell
node "$d\compat4.mjs"
```

2026-12-30 14:17:13，探针进程退出 0。

真实输出：

```text
original [] 0 match
explicit [ 'batch' ] 1 mismatch
old [] 0 match
partial [] 0 match
wrongLegacy [] 0 match
badType [ 'batch' ] 1 mismatch
```

探针仅读取 `.17` 私有证据，在内存中构造变异记录并重新计算校验和，通过 stdin 交给 `audit.mjs`。没有修改受审仓库的原始证据。

### 六、回执、范围与红绿核对

#### 1. 回执核验

2026-12-30 14:16，独立执行，退出 0。

```powershell
node tools/receipt.mjs verify --range 946528f..HEAD --json
```

真实摘要：

```json
{"ok":2,"warn":0,"red":0,"total":2}
```

两笔均为 `level=ok`、`problems=[]`。

| 提交 | Batch | Anchor 短写 | Scope-Sha | Roadbook-Gate |
|---|---|---|---|---|
| `c48f54f` | R-018.16 | `946528f` | `5718dd142026` | `batch=full;tests=321/321;receipts=169/169` |
| `f78c1e0` | R-018.17 | `c48f54f` | `72d19a71a1e4` | `batch=full;tests=321/321;receipts=170/170` |

两笔 Card 均为 R-018，批号与 `.15` 连续，Anchor 与实际父提交相符。

#### 2. 红绿及批次原件

独立执行：

```powershell
node "$d\logs4.mjs"
```

2026-12-30 14:16:52，退出 0。

S2 判据的原始测试命令：

```powershell
node --test --test-name-pattern=R018S2 tools/test/gate.test.mjs tools/test/evidence.test.mjs
```

| 阶段 | 时间 | 退出码 | 实际读数 |
|---|---|---:|---|
| 改前 | 13:36:58.560 | 1 | pass 0 / fail 4 |
| 改后 | 13:37:29.879 | 0 | pass 4 / fail 0 |

归一化换行后，`R018-16-red.txt` 和 `R018-16-green.txt` 均完整包含在 `c48f54f` 提交正文中。`.17` 没有修改机器判据实现，未另造红绿测试。

逐笔对照 pre、commit、post 日志及 Git 对象：

| 批次 | pre 退出码 | commit 退出码 | post 退出码 | post tests | post receipts |
|---|---:|---:|---:|---:|---:|
| .16 | 0 | 0 | 0 | 321 | 170 |
| .17 | 0 | 0 | 0 | 321 | 171 |

两份 pre 均记录：

```json
{"ok":true,"total":17,"matched":17,"missing":[],"invalid":[],"legacy":["G0","G1","G1a"]}
```

pre 候选树、父提交、receipt 与相应 Git 对象一致，post 的 head 均与目标提交一致。两份 commit 日志均包含相应 `--evidence` 路径。

将实际私有证据分别送入 `node tools/audit.mjs check <sha>`，退出码均为 0。

```json
{"state":"match","head":"c48f54fd6f751c5bdce3805c899614579b1b803e","differences":[]}
{"state":"match","head":"f78c1e043b09ec84d8bdfbff0a4020cde119d749","differences":[]}
```

未发现现存回执、范围与原始执行记录之间的矛盾。是否逐笔经过指定 stage/commit 工具仍属人判。

#### 3. 范围及原测试保留

```powershell
git diff --stat 946528f..HEAD
```

```text
 AGENTS.md                    |  7 +++++--
 README.md                    |  4 +++-
 STATE.md                     |  2 +-
 tools/batch.mjs              |  6 +++---
 tools/gate.mjs               | 26 +++++++++++++++++++-------
 tools/lib/audit.mjs          |  1 +
 tools/test/evidence.test.mjs | 25 +++++++++++++++++++++++--
 tools/test/gate.test.mjs     | 31 +++++++++++++++++++++++++++++++
 8 files changed, 86 insertions(+), 16 deletions(-)
```

| 文件 | 测试净增 | 旧覆盖情况 |
|---|---:|---|
| `tools/test/gate.test.mjs` | 2 | 原有 token、索引、测试数及历史回执负控保留 |
| `tools/test/evidence.test.mjs` | 2 | 原夹具新增可选 card 参数，默认值仍为 `R-018`，原断言保留 |
| 合计 | **4** | 未发现删除、跳过或降低原断言 |

`317 + 4 = 321`，与全量 gate 原件一致。

`.16` 仅包含需求线判据及直接关联的 full 证据、README 和测试。`.17` 仅包含 AGENTS、STATE 文案。没有修改回执 schema、Scope-Sha、verify 退出码、gate 超时、插件、需求单、审查单、STATE 裁决区或记录区。未发现无关功能混入。

### 七、此前关闭项回归

本轮独立定向测试再次覆盖以下路径：

| 历史编号 | 回归检查 | 结论 |
|---|---|---|
| M1 | Review 四行兼容、合法五行交接、异常 cards 拒绝 | 保持关闭 |
| M2 | 成功提交后原证据重试、篡改及冲突拒绝 | 保持关闭 |
| M3 | DIRTY 重试清除待提交树证据，缺证据 post 拒绝 | 保持关闭 |
| M4 | gitlink 删除不受本地 ignoreSubmodules 配置影响 | 保持关闭 |
| S1 | 拒绝过期证据时真实索引字节不变 | 保持关闭 |
| S3 | 围栏、表外示例、无外框及转义摘要处理 | 保持关闭 |
| R2-M1 | 空暂存 pre 保留首次与再次 post 所需证据 | 保持关闭 |
| R2-S1 | 表内缺列短行跳过后保留后续合法行号 | 保持关闭 |

### 八、作者全量门禁原件

已读取 `%TEMP%\R018-f78c1e0-gate.log`。以下为**作者执行的原始日志**。本轮独立审查没有重复执行完整 gate。

```text
node tools/gate.mjs
2026-12-30T14:07:40.4584139+08:00
gate · RoadBook_2G @ f78c1e0
[绿] tests 321/321
[绿] receipts 171/171
[绿] cards 17/17
gate = 0
exit=0
elapsedMs=422948
2026-12-30T14:14:43.4161366+08:00
```

原件对应待审 HEAD，耗时 422.948 秒。测试增量与 diff 一致，回执及 cards 读数与本轮独立 `--skip-tests --json` 结果一致。

### 九、收尾及未验边界

2026-12-30 14:17:41，再次执行，退出 0。

```powershell
git status --short --branch
git rev-parse HEAD
```

```text
## feature/R-018-flow-items
f78c1e043b09ec84d8bdfbff0a4020cde119d749
```

工作树干净，HEAD 未变。

未验边界：

- 独立执行了 46 项定向测试、真实仓库全历史回执及卡号检查、新旧 gate 临时仓库对照、私有证据变异与实际审计对账。没有独立重复作者的完整 gate。
- 未穷举所有 Git trailer 配置、特殊编码、多根合并历史和文件系统异常。
- 已验证显式非法 invalid、旧形状及错误 legacy 等变异。未将本机可重算校验和视作原始执行来源证明。
- 未执行 DSH 真机安装、启停、Review 宿主操作或 PTC 写入及复原。
- 未进行发布、tag、归档、合并、远程操作或上线验收。
- 模型和推理强度沿用任务提供的 `gpt-6.3-astra`、medium 配置说明，没有独立运行时配置取证。

### 十、最终建议

原 S2、N1 的目标均已实现。异常 Card 不再被真实 gate 静默忽略，历史 G 系列兼容正常，三项门禁摘要已同步，既有阻断问题未出现回归。

建议保留 R4-S1 和 R4-N1 供人裁。R4-S1 可通过补充新旧证据形状及 legacy 元素验证处理，R4-N1 可在下一次获准的规则文案维护中消除歧义。

**第四轮最终计数：must-fix 0 / should 1 / nit 1。独立定向复审通过，可以进入交付裁决。** 审查单及后续状态记录入库后，仍应在最新干净 HEAD 执行完整门禁并保留真实输出。非阻断遗留是否接受、正式放行、合并及发布由人裁决。