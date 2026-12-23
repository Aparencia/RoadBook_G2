# R-003 独立审查（复检）

- 审查者：独立子代理（reviewer，新上下文，非作者，只读；未看作者解释，只按仓库证据判）
- 范围：`4b8b709..bb2c6c0`（R-003.1–R-003.5；HEAD `bb2c6c0`）。首轮审查 `4b8b709..932f17e`；R-003.5 `bb2c6c0` 为 M1/S2–S5/N7–N12 处置。
- 审查日期：2026-12-13（Asia/Shanghai）
- 需求单：`docs/specs/R-003.md`（8 条验收）
- 方法：读 R-003.5 逐文件 diff（6 文件，307+/26-）；跑 `gate`、`trace`、`node --test`；M1 负控在 `%TEMP%` 独立 `tools/` 副本注入「每次调用写 `.trace-mut-write`」，再还原；S6 待人裁，审查者不改 STATE。

## 上轮 findings 处置

| 原 # | 位置（修复后） | 处置 | 证据 |
| :-- | :-- | :-- | :-- |
| M1 | `tools/test/trace.test.mjs:445` | **清零** | 新夹具「只读：全新仓库 + 独立 cwd，双快照都不变」；基线 10/10；注入 `fs.writeFileSync(path.join(process.cwd(), '.trace-mut-write'), 'x')` 后 `pass 9 / fail 1`，失败项正是该夹具（actual `['.trace-mut-write']` vs expected `[]`）；还原后 10/10。 |
| S2 | `docs/specs/R-003.md:37`、`:42` | **清零** | 示例改为 `receipts 24/24`，并注明「gate 取本圈末笔提交的 Roadbook-Gate（提交前读数）；末笔自身回执不计入」；R-002 `--json.gate.receipts` 实测 24/24。 |
| S3 | `tools/lib/trace.mjs:242-269` | **清零** | 新增 `sectionLines`，`findLaunch` 只在「最近完成」段找「干净副本」；R-001/R-002 ⑤ 仍为 `declared`；夹具在「未决」放「干净副本待复核」旧行，`:334-335` 断言 ⑤ 引用「发布后证据」且不引用「待复核」。 |
| S4 | `tools/lib/trace.mjs:171-208` | **清零（标题）** | `readReview` 取最后一版；夹具在 add 后加 `R-001.4b` 修订，`:333` 断言 ④ 标题含「复检：修订标题」。观察：`:400-401` 的 `at` / `_time` 仍取 add 提交（真仓库无修订，不阻塞，见「观察」）。 |
| S5 | `tools/test/trace.test.mjs:356-366` | **清零** | 用 `git log` 的实际短哈希断言 `approved("继续") → draft → approved("批")` 的包含关系与先后位置。 |
| S6 | `STATE.md:14` | **待人裁，发布审批一并确认** | R-003.4 把裁决区「下一步」从「R-003 建设」改为「R-003（审查）」；R-003.5 的 STATE diff 仅记录区（未决/最近完成），未代改裁决区；审查者亦未改 STATE。 |
| N7 | `README.md:3` | **清零** | 改为「审查中」，测试数 56。 |
| N8 | `tools/lib/trace.mjs:360` | **清零** | ④ 标题不再 `trunc(...,90)`；R-002 标题完整输出。 |
| N9 | `tools/test/trace.test.mjs:385` | **清零** | R-004 夹具标题改为「无状态需求单」并断言；「未识别」由 ② artifact 断言（`:384`）。 |
| N10 | `tools/test/trace.test.mjs:388-411` | **清零** | `--all` 断言 R-002 `batches=6`、`durationMinutes>0`、`gateStart=40/40`、`gateEnd=46/46`、`skeleton.files=1`；R-001 `skeleton=null`；夹具造了非零骨架 diff。 |
| N11 | `tools/test/trace.test.mjs:422` | **清零** | 新增「STATE 当前需求取不到时取最新一圈」，断言 R-004。 |
| N12 | `tools/test/trace.test.mjs:333` | **清零** | ④ 标题有断言（「复检：修订标题」）。 |

## 复检命令与真实读数

### `node tools/gate.mjs`

```
gate · RoadBook_2G @ bb2c6c0
[绿] tests 56/56
[绿] receipts 30/30
gate = 0
[gate-exit] 0
```

### `node tools/trace.mjs --cycle R-002`

```
R-002 · docs doctor 只读面 · 2026-12-13 · 8 批 · 18 分钟 · v0.2.0
gate 40/40 → 46/46 · 产物 6 · 仅声明 1 · 缺失 0
────────────────────────────────────────────────────
● ① 想法  IDEAS.md「docs doctor 只读面：槽位覆盖 / 触发器命中 / 台账悬挂 / process 积压四行」@4079c7f  [产物]
● ② 需求  docs/specs/R-002.md @4079c7f · 4079c7f approved("继续") → ebf84f6 draft → 271e4dc approved("批")  [产物]
● ③ 建设  8304988 · gate 45/45  [产物]
● ④ 审查  docs/reviews/R-002.md @770c06b「首轮：不通过（must-fix 6） · 复检：机器侧清零，人裁点未清 · should / nit 处置（R-002.5） · 发布前置（人）」  [产物]
● ⑥ 版本  v0.2.0 @712dd07 · CHANGELOG §0.2.0  [产物]
◐ ⑤ 上线  STATE.md @b4e20d8「发布后证据（干净副本 gate 46/46、回滚演练、bundle verify）；版本/锚点按用户批准发布落笔。」  [仅声明]
● ⑦ 下一圈  STATE.md @b4e20d8「下一步：待意图（IDEAS 候选：gate 需求线对账 / 想法池到期）」  [产物]
注：⑥ 版本在 ⑤ 上线之前；PROCESS 第 5 段按定义依赖 tag。
[exit] 0
```

### `node tools/trace.mjs --cycle R-001`

```
R-001 · 流程骨架 · 2026-12-13 · 11 批 · 27 分钟 · v0.1.0
gate 33/33 → 40/40 · 产物 6 · 仅声明 1 · 缺失 0
────────────────────────────────────────────────────
● ① 想法  IDEAS.md「七段循环骨架：规则、状态、门禁、规约、想法池一次落盘」@1d6802d  [产物]
● ② 需求  docs/specs/R-001.md @1d6802d · 1d6802d approved → 6794515 review  [产物]
● ③ 建设  7c20c6c · gate 36/36  [产物]
● ④ 审查  docs/reviews/R-001.md @bedec48「首轮：不通过（must-fix 6 条） · 次轮：新增 1 条 must（M7） · 最终结论」  [产物]
● ⑥ 版本  v0.1.0 @b1ad74b · CHANGELOG §0.1.0  [产物]
◐ ⑤ 上线  STATE.md @11479bb「发布提交 `b1ad74b`；干净副本（tag v0.1.0）gate 40/40。」  [仅声明]
● ⑦ 下一圈  STATE.md @da00e85「下一步：R-002 需求单（`docs/specs/R-002.md`）」  [产物]
注：⑥ 版本在 ⑤ 上线之前；PROCESS 第 5 段按定义依赖 tag。
[exit] 0
```

### `node tools/trace.mjs --all`

```
圈      批次  时长      gate 起→止        骨架     tag
R-001   11   27 分钟    33/33 → 40/40    —       v0.1.0
R-002    8   18 分钟    40/40 → 46/46    0 文件    v0.2.0
R-003    5   52 分钟    46/46 → 56/56    —       —
[exit] 0
```

### `node tools/trace.mjs`（无参，R-003）

```
R-003 · 圈迹数据层 · 2026-12-13 · 5 批 · 52 分钟
gate 46/46 → 56/56 · 产物 5 · 仅声明 0 · 缺失 2
────────────────────────────────────────────────────
● ① 想法  IDEAS.md「圈迹：每圈七段证据、门禁读数、历史圈的只读派生（DSH 左栏页已装，缺数据层）」@4b8b709  [产物]
● ② 需求  docs/specs/R-003.md @4b8b709 · 4b8b709 draft("是") → f887ee5 approved("继续")  [产物]
● ③ 建设  b966292 · gate 54/54  [产物]
● ④ 审查  docs/reviews/R-003.md @bb2c6c0「命令与真实读数 · 六项清单 · findings · 结论」  [产物]
● ⑦ 下一圈  STATE.md @bb2c6c0「下一步：R-003（审查）」  [产物]
○ ⑤ 上线  —  [缺失]
○ ⑥ 版本  —  [缺失]
[exit] 0
```

无参 `--json` 的 `round.status` 为 `review`；`gate` 为 `56/56`、`receipts 29/29`（末笔提交前读数，与 spec `:42` 注一致）。

### `node tools/trace.mjs --cycle R-999 --json`（期望退出 1）

```
{"ok":false,"code":"CYCLE_NOT_FOUND","message":"没有找到圈 R-999"}
[exit] 1
```

### 只读检查

```
[status-before]            （空）
node tools/trace.mjs ...   → R-002 / R-001 / --all / 默认 / R-999，均退出 0/0/0/0/1
[status-after]             （空）
```

trace 运行前后 `git status --porcelain` 均为空。审查单本身是审查段产物，更新后工作树出现 `M docs/reviews/R-003.md`，这是本次唯一改动；不属于 trace 的只读读数。

### `node --test tools/test/`

```
ℹ tests 56
ℹ pass 56
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
[exit] 0
```

### M1 负控（%TEMP% 独立副本，不改仓库）

```
[baseline] exit=0 pass=10 fail=0
[mutation] exit=1 pass=9 fail=1
✖ 只读：全新仓库 + 独立 cwd，双快照都不变
  actual: [ '.trace-mut-write' ], expected: []
[restored] exit=0 pass=10 fail=0
```

突变：在副本 `tools/trace.mjs` 的 `main()` 首行注入 `fs.writeFileSync(path.join(process.cwd(), '.trace-mut-write'), 'x')`。基线/还原是同一份 `tools/` 副本；真实仓库未注入。

### 标签 / 锚点

```
v0.1.0 tag 44bd7fb (peeled b1ad74b)
v0.2.0 tag 261ed59 (peeled 712dd07)
```

STATE「版本 / 锚点：v0.2.0（tag 指向 712dd07）」与 git 一致。

### R-002 状态行关键内容

- `4079c7f`：`状态：approved（2026-12-13，用户回复"继续"放行第二圈；需求单由 agent 起草，发布前由人验收）`
- `ebf84f6`：`状态：draft（代码与审查已完成；7 条验收待用户确认，确认后转 approved 再发布）`
- `271e4dc`：`状态：approved（2026-12-13 用户确认 7 条验收；对话选择「批：7 条验收 + 下一步 R-002」）`

trace 输出逐字对上：`4079c7f approved("继续") → ebf84f6 draft → 271e4dc approved("批")`。

### DSH 页面契约核对

安装页 `@dsh-local/view-fd73c2d8-e357-4ed5-a565-347c2cf085fd` 的 host 半 `index.js` 读取 `round` / `segments` / `gate` / `history`；`normalizeSegments` 认 `artifact` / `declared` / `missing`，`normalizeGate` 认 `exitCode` / `tests{passed,failed,total}` / `receipts{ok,warn,red,total}`，`readHistory` 认 `{id,title,status,version,date}`。`--json` 字段全部具备；页面不读 `order`（STATE 未决 2 与需求单非目标一致：页面消费 `order` 是页面侧后续一小步）。页面宿主以 `ELECTRON_RUN_AS_NODE` 跑 `node tools/trace.mjs --json`；本机 Electron 44.11.5 / Node 24.22.3 支持 `import.meta.main`，CLI 可运行。

## 六项清单

1. **范围**：R-003.5 diff 为 6 个文件、307 insertions / 26 deletions：`README.md`、`STATE.md`、`docs/reviews/R-003.md`、`docs/specs/R-003.md`、`tools/lib/trace.mjs`、`tools/test/trace.test.mjs`。全部落在 R-003 审查修复（M1/S2–S5/N7–N12 + S6 记录）；`AGENTS.md` / `PROCESS.md` / `tools/gate.mjs` / `tools/lib/receipts.mjs` 无改动，骨架改动 0；STATE 只改记录区，裁决区未动。无越界项。
2. **8 条验收**：A1–A7 通过；A8 的 R-001/R-002 通过，R-003 发布报告待第 5/6 段。逐条见下。
3. **红绿**：M1 负控真红（9/1，失败项为只读双快照夹具），还原 10/10；其余 9 个 trace 夹具基线全绿；全仓库 56/56。
4. **证据**：R-003.5 五字段齐全；Card `R-003`、Batch `R-003.5`；`Roadbook-Anchor` / `Roadbook-Scope-Sha` 经 gate 校验通过（receipts 30/30）。HEAD 回执 `tests=56/56;receipts=29/29` 是「本笔提交前」读数；提交后 gate 复跑 30/30，自洽。
5. **STATE 与 git**：`工作树：干净` 与本轮运行前 `git status --porcelain` 空一致；`已发布版本：2` 与 v0.1.0/v0.2.0 两个 tag 一致；版本/锚点 = v0.2.0 → `712dd07` 一致；`下一步：R-003（审查）` 与本次复检阶段一致；S6 待人裁，未自行改 STATE。
6. **文档承诺 vs 代码**：S2 示例 24/24 与 `--json` 24/24 一致；S3「最近完成」限定与代码一致；S4 最后一版标题与代码一致；N8 不再截断；README 已写「审查中 / 56 条」。无新增 must 级承诺差异。

### 8 条验收逐条

| # | 验收 | 结论 | 证据 |
| :-: | :-- | :-- | :-- |
| 1 | R-002 退出 0；七段 state + 证据指针；终端实际顺序；`--json` order/at 一致 | 通过 | 终端 ⑥ 版本（order 5）在 ⑤ 上线（order 6）前；JSON `order` 5<6、`at` 712dd07/b4e20d8；`segments` 数组仍是 PROCESS 固定序（⑤ 在 ⑥ 前），实际顺序由 `order` 表达；R-001 同 |
| 2 | 无参取 STATE 当前需求；`--all` 列 R-001/R-002 及批次数/时长/gate 起止/tag/骨架 diff | 通过 | 无参出 R-003；`--all` 表见上（R-001 11/27 分/33→40 分/—/v0.1.0；R-002 8/18 分/40→46 分/0 文件/v0.2.0；R-003 5/52 分/46→56 分/—/—） |
| 3 | `--json` 给 round/segments/gate/history，字段与 DSH 页契约一致 | 通过 | 字段与页面 `index.js` 归一化字段对齐；R-002 `gate.receipts` 24/24 与 spec `:37` 示例一致；默认 R-003 `round.status=review` |
| 4 | 第 5 段只标 `declared`，证据只有 STATE 一句话 | 通过 | R-001/R-002 均 `declared`，artifact 为 `STATE.md @<sha>「最近完成」句`；`findLaunch` 只取「最近完成」；夹具「未决」旧「干净副本」行不被引用 |
| 5 | 第 2 段读 R-002 状态行历史；第 4 段原样引用审查单标题；未识别不猜 | 通过 | R-002 三段历史逐字对上；R-001 修订夹具 ④ 标题「复检：修订标题」；R-004 ② artifact 出「未识别」 |
| 6 | 只读：运行前后 `git status` 不变，不写仓库，不联网 | 通过 | 真实仓库 status 前后均空；新夹具 fresh repo + 独立 cwd 双快照不变；代码只读 git、无网络 |
| 7 | 夹具覆盖 8 类；`node --test tools/test/` 全绿 | 通过 | 56/56；M1 只读负控 9/1 真红、还原 10/10；其余夹具基线全绿 |
| 8 | 真仓库 R-001/R-002 都能出；R-003 发布报告贴本圈圈迹 | 部分通过 | R-001/R-002 命令 exit 0；R-003 发布报告待第 5/6 段（本复检单提供可贴的 R-003 trace 读数） |

## 本轮 findings

| file:line | 级别 | 一句话 |
| :-- | :-: | :-- |
| `STATE.md:14` | should | S6 待人裁，发布审批一并确认：R-003.4 改裁决区「下一步」缺人裁记录；R-003.5 未代改裁决区，审查者亦未改 STATE，需人在发布审批时确认。 |

### 观察（非 finding，不阻塞）

- `tools/lib/trace.mjs:400`：④ 的 `artifact` 用 `latestShort`，但 `at` / `_time` 仍取 add 提交。真仓库 R-001/R-002 审查单无 add 后修订，未触发；本复检单提交后 R-003 会 latest≠add，若契约要求 `at` = artifact 哈希需同笔对齐。当前 `order` 取 add 对「④ 在发布前」的顺序更合理，故不计 must。

## 结论

- **must-fix：0**。M1 已清零（负控真红、还原全绿）；S2–S5、N7–N12 清零；S6 **待人裁，发布审批一并确认**（不是 must-fix，需人确认后才可发布）。
- 8 条验收：A1–A7 通过；A8 的 R-001/R-002 通过，R-003 发布报告待第 5/6 段补齐。
- 本复检只更新 `docs/reviews/R-003.md`，未改代码、需求单、STATE。更新后工作树为 `M docs/reviews/R-003.md`；建议由下一笔（R-003.6）按回执规范提交，提交后 ④ 引用本版标题。
- 发布审批建议：确认 S6 的人裁记录；发布报告贴 `gate 56/56 + 30/30` 与本圈 trace 读数。
