# R-012 稳定可复用工具层与 DSH PTC 接入 · 独立审查

- **审查者**：lead（本会话，未参与 R-012 建设；用户 2026-12-26「r-012由codex接手建设好了 你来做审核」）
- **日期**：2026-12-26
- **审查范围**：`git diff 24bbf17..e7ad90d`（HEAD `e7ad90d07204416ce24018e8c5edd8281dbff7c9`，6 笔提交 R-012.1–R-012.6）
- **需求依据**：[R-012 需求单](../specs/R-012.md)（approved）、`cards/4-2-代码审查.md`、实际 diff、自跑命令与独立探针；不采信作者自评
- **审查结论**：**不通过，退回建设修复**。`must-fix` 2 项（M1、M2），`should` 3 项（S1–S3），`nit` 1 项（N1）。M1、M2 清零并复审前不进入交付。
- **焦点回答**：**当前代码下 R-011 与 R-012 的计时账本接口双向兼容**（新入口写、旧 CLI 读；旧 CLI 写、新入口读；同业务 id 幂等均通过我的独立探针），**但**新入口在计时落账崩溃点会把临时文件留进工作树（M1），且新增测试没有覆盖新旧互操作与若干崩溃/并发路径（S3）。所以“接口已对上、测试未到位”。

## 1. 范围、方法与隔离

起点 `24bbf17`（R-011 发布后），终点 `e7ad90d`；`git diff --stat 24bbf17..HEAD` 为 24 文件、+2518/−15。主要新增：`tools/roadbook.mjs`、`tools/lib/tool-layer.mjs`、`tools/contracts/roadbook.v1.json`、`plugin/roadbook-2g-tools/*`、4 个新测试文件与 `design/tool-layer.md`；`docs/specs/R-012.md` 与 `docs/reviews/` 属过程文档；README/IDEAS/STATE 为记录同步。

- R-012.3 由用户 2026-12-25 单独指令适配 DSH `0.4.0-alpha.1`，改 `plugin/roadbook-2g/package.json`（0.1.1、`engines.dsh`）、其 README 与 `tools/test/plugin-package.test.mjs` 的 1 行断言；这是用户单独授权，不计越界，但记作验收 9「既有 170 条测试零删改」的一个例外（原 170 项仍全部在册且绿）。
- `git diff --name-only 24bbf17..HEAD -- AGENTS.md PROCESS.md cards tools/gate.mjs tools/receipt.mjs tools/lib/receipts.mjs tools/lib/release.mjs tools/timing.mjs tools/lib/timing.mjs tools/test/timing.test.mjs plugin/roadbook-2g/index.js plugin/roadbook-2g/lib` 为空：规则、流程卡、门禁、回执 schema、release 检查、R-011 旧文件与既有插件运行代码均未改。
- 所有写入、变异与探针只在本机 `%TEMP%` 下由 `makeRepo()`/`mkdtemp` 新建的临时 git 仓库与 `%TEMP%\rb-r012-mutant` 副本里执行；未向真实仓库的计时账本、refs 或工作树写入测试数据。真实仓库只跑只读 git、测试、gate、receipt verify 与本审查单提交。
- 独立探针脚本位于 `%TEMP%\rb-r012-probe*.mjs`（未入库）；关键步骤、命令与结果见下，修复方应把 M1/M2/S1 的可复跑回归补进正式测试。

## 2. 验收逐条结论

| # | 结论 | 我实际运行/核对到的证据 |
|---:|---|---|
| 1 | **基本通过，契约错误码有缺口（S2）** | `describe` 输出与 `tools/contracts/roadbook.v1.json` 深度相等（`tool-reads` 实测）；19 动作 = 13 读 + 6 写；参数/结果 schema 只用 `type/properties/required/items/enum/pattern/minLength/maxLength/minItems/additionalProperties` 子集，运行时校验器全部支持（脚本扫描无未知关键字）；未知动作/未知字段/类型错/错版本在 `tool-layer.test` 有覆盖且无状态残留。但 `errors` 只列 19 个，运行时直接抛出的 13 个错误码不在其中，且没有新旧映射表（见 S2）。 |
| 2 | **部分通过（S1）** | 成功/业务/幂等/恢复错误为单行 JSON 信封，退出 0/1，`replayed/requestId/data/error` 形状由测试断言；读可省略 requestId（代码返回 null）。**但**旧 CLI 的用法/环境错误（旧退出 2）经读适配器后一律变成新退出 1，违反总则「用法/环境失败退出 2」；已有测试没有覆盖读动作的用法错误路径（S1）。 |
| 3 | **通过（所测路径）** | `node --test ...tool-reads.test.mjs` 对全部 13 读在临时仓库逐项实跑：新信封 `data` 与旧 CLI `--json` 完整深度相等（含 `ok:true` 等旧字段），且每个读前后整树快照（除 `.git/objects`）不变；旧业务失败 `flow R-999`、`release` 不齐与 `LEDGER_CORRUPT` 仍失败。我另核对 13 读的多种参数变体只做了单一样本（trace all、diagram phase/stage、archive verify all、archive show file、release bundle 等未在正式测试出现），且用法错误退出码不一致见 S1。 |
| 4 | **通过** | 默认禁写：`tool-layer.test` 实测写动作缺 `--enable-writes` → `WRITES_DISABLED` 退出 1，请求、非法 id、缺 id 均无 `docs/`、无 `.git/roadbook-2g`；插件 `apply` 在 `allowWrites` 缺省/false/字符串 `'true'` 时只注册 `roadbook_query`，仅布尔 true 注册 `roadbook_write`；`query` 不能派发写动作。真机安装/可见性不在本轮（验收 8）。 |
| 5 | **基本通过，但崩溃后会污染工作树（M1）** | 正常/重放/冲突：六个写动作首次 `replayed:false`、同 id 同参重放 `replayed:true` 且 `data` 相同；同 id 换动作/换参数/同调用方 `--cwd` 换目标仓库 → `IDEMPOTENCY_CONFLICT` 且目标仓库无状态；请求账位于 `.git/roadbook-2g/requests`，校验和/仓库身份篡改 → `STATE_CORRUPT`；旧 `timing.log` 业务 id 的 NOOP/`ID_CONFLICT` 保留。**M1**：`timing-before-ledger-rename` 注入点硬杀会在 `docs/timing/.roadbook-<hash>.tmp` 留下工作树文件，换一个请求后再也不清理。 |
| 6 | **不通过（M1、M2）** | 正式测试对六写 × `after-prepare/after-effect/after-done` 三注入点全部实跑，另加 `commit-before-ref` 临时 hook 场景；我实跑 `tool-writes` 10/10 通过。独立探针确认：`stage`/`commit`/`archive` 在 `after-prepare`、`after-effect` 恢复结果与全新正常执行语义相等（commit 仅 JSON 键序不同；receipt/commit/tree/changes 相同），计时 `atomicAppendLedger` 保留旧前缀且旧 `timing report` 仍可读。**但** M1（崩在 rename 前留工作树临时文件、换请求不清理）与 M2（`archive.export` 意图已持久化但尚未执行时崩溃，期间有另一笔正常归档成功，原请求重试永久 `RECOVERY_CONFLICT`、不自动补做）违反严格恢复承诺。 |
| 7 | **部分通过，并发路径覆盖不全** | 正式测试：4 进程同 id `timing.start` 全部 `replayed:true` 且账本只 1 行；3 进程不同 id `timing.log` 各落 1 行；2 进程不同 id 同卡 `timing.start` 恰 1 成功、1 个 `PHASE_ALREADY_OPEN`；崩溃后重试可接管死进程，结束后系统 Temp 锁目录不存在。写互斥复用 R-011 `acquireLedgerLock`（R-011 套件 11/11 绿）。**未测**新入口层的活慢持有者/35s 超时 `IDEMPOTENCY_IN_PROGRESS`、死持有者接管单独用例、同 id 异参并发、旧 CLI 与新入口并发（见 S3）；本轮未观察到该类当前缺陷。 |
| 8 | **仅离线部分通过；真机未验（按用户暂缓）** | 离线 `plugin-tool-layer.test` 2/2：注册与 disposer、默认只读、`allowWrites:true` 注册写、投影 cwd、CLI 同义、不可跨工具派发、缺项目/非法 id/契约漂移/远端 host 拒绝、显式写重放同 id 不增行。`cordis_inspect` 读到运行 DSH 0.4.0-alpha.1 的 `ctx.tools.register(tool)` 与 `ctx.workingDirectory.get(session)` 存在，工具定义 `host:'bound'`/`execute(args, exec)`/`output.schema/render` 形状相符。**未安装新包、无真实 PTC 会话、无 SDK 可见性、无写开关/复原证据**——STATE 记录用户 2026-12-25 裁定「暂不安装，交付离线结果和 DSH 验收提示词」「先停在建设交付」。验收 8 不能记为通过，也不把离线夹具冒称真机；`plugin/roadbook-2g-tools/ACCEPTANCE.md` 给了后续步骤，但尚无执行结果。 |
| 9 | **基本通过，文档缺口 S2/N1** | 旧 170 测试全部保留，`node --test tools/test/timing.test.mjs` 11/11 绿；`node tools/gate.mjs` 在 `e7ad90d` 退出 0：tests **185/185**、receipts **124/124**（与 README「原 170 + 新增 15」一致）。未改 AGENTS/PROCESS/cards/gate/回执 schema/归档格式/既有插件三行；新增 `design/tool-layer.md`、插件 README 与根 README。`design/tool-layer.md:63` 说「其余见契约 errors」，但契约未列全（S2）；IDEAS/STATE 记录滞后（N1）。 |
| 10 | **部分完成（审查后置项未到）** | 门禁真实输出见 §4；`node tools/receipt.mjs verify --range 24bbf17..HEAD` 6 绿 / 0 黄 / 0 红，`git diff --check` 退出 0，审查开始时工作树干净、HEAD `e7ad90d`。M1/M2 未清零，不能称独立审查通过；定稿归档、`Docs-Commit` tag、bundle、干净副本、回滚演练、v0.12.0 发布与真机 PTC 属后置，未到/未验。 |

## 3. 与 R-011 的接口核对（重点）

R-011 源码与测试在本次 diff 中零改动；`node --test tools/test/timing.test.mjs` 在我这里复跑 **11/11 pass，exit 0，duration_ms=32803.6405**。R-012 通过 `import { ID_RE, LEDGER_PATH, acquireLedgerLock, normalizeKind, normalizeTimestamp, openPhaseFor, readLedger } from './timing.mjs'` 复用 R-011 的账本读取、时间规范化、kind 归一、开窗判定与写锁，并按同一规范化字段顺序写记录。

**独立探针（临时仓库，实际命令均为 `node tools/roadbook.mjs call --input - --enable-writes` / `node tools/timing.mjs ... --json`；以下为原始结果摘要）**

1. **R-012 写 → R-011 读**：新入口 `timing.start`（`R-012/build/2026-12-25T10:00:00Z`）、`timing.log`（`kind:"agent-active"` 归一为 `agent_active`，`10:01–10:04Z`，显式 `id:"biz-1"`）、`timing.stop`（`10:10Z`）均 exit 0；旧 `timing.mjs report --card R-012 --json` exit 0：`phase:"build"`，`wallMs:600000, agentActiveMs:180000, humanWaitMs:null, toolGateMs:null, unknown:["humanWaitMs","toolGateMs"], open:false`。旧 CLI 用同一 `--id biz-1` 与同内容再 `log` → exit 0、`code:"NOOP"`（说明新写入记录与旧 CLI 的规范化记录**逐字段相等**，含 `source:"cli"` 与字段顺序）。`timing.start` 的新记录 `id` 为 `api-<32hex>`，满足 R-011 `ID_RE`；`phase_end.closes` 指回该 id，旧 `report` 正确配对窗口。
2. **R-011 写 → R-012 读**：旧 CLI 写 `R-013` 的 start/log（`tool_gate`，`id:"old-1"`，`source:"cli"`）/stop；新入口 `timing.report {card:"R-013"}` 的 `data` 与旧 `timing.mjs report --json` **深度相等**：`wallMs:600000, toolGateMs:60000, agentActiveMs:null, humanWaitMs:null, unknown:["agentActiveMs","humanWaitMs"]`。新入口拒绝 `timing.exec`（`UNKNOWN_ACTION`，exit 2），旧 `timing exec` 未被改动，仍不在统一目录/PTC 中。
3. **崩溃后新旧并发**：对新入口 `timing.log` 在 `after-prepare` 硬杀（意图已落、账本未变），期间旧 `timing.mjs log` 正常写一条 `human_wait`，再以原 requestId 重试新入口 → exit 0、`replayed:true`，账本 2 行（各一条），无半行、无丢行；原记录前缀保留，旧 `report` 可读（`open:true` 等语义正常）。
4. **兼容的错误语义**：非法 card/phase 在 v1 契约层先被 `INVALID_REQUEST`（exit 2）拒绝，不写账本；旧业务错误 `PHASE_ALREADY_OPEN`、`ID_CONFLICT`、`LEDGER_CORRUPT` 等保留原码；`timing.start/stop` 时间用同一 `normalizeTimestamp`（含不存在日期拒绝），`label/source` 校验与旧 CLI 同口径（trim 后非空、长度上限）。`timing.exec` 仍保留旧行为与旧测试。

**接口结论**：记录格式、时间规范化、业务 id 幂等/冲突、开窗/关窗语义、`report` 语义与旧 CLI 互操作均**一致**。不一致处只有两处外围问题：

- **M1** 把新入口落账时重建账本的临时文件放在 `docs/timing/` 而非 Git 隐藏状态；崩溃后工作树被污染，与 R-011「写命令除账本外不改仓库内任何文件」及 R-012「幂等记录只放仓库本地 Git 隐藏状态，不污染工作树」冲突；旧 `timing.mjs` 自身没有这个问题。
- **S2** v1 契约的错误码表没有收录新入口会原样抛出的 R-011 错误码（`TIMESTAMP_INVALID`、`KIND_INVALID`、`NO_OPEN_PHASE`、`PHASE_NOT_OPEN`、`TIME_ORDER_INVALID` 等），也没有新旧映射表。

## 4. 复跑命令、退出码、红绿与负控

| 记号 | 实际命令（cwd=真实仓库） | 真实结果 |
|---|---|---|
| T0 | `node tools/gate.mjs`（2026-12-26，审查开始时 `e7ad90d`） | **exit 0**；原文：`gate · RoadBook_2G @ e7ad90d` / `[绿] tests 185/185` / `[绿] receipts 124/124` / `gate = 0` |
| T1 | `node --test tools/test/tool-layer.test.mjs tools/test/tool-reads.test.mjs tools/test/tool-writes.test.mjs tools/test/plugin-tool-layer.test.mjs` | **exit 0**；`tests 15 / pass 15 / fail 0`，`duration_ms=92650.6173` |
| T2 | `node --test tools/test/timing.test.mjs` | **exit 0**；`tests 11 / pass 11 / fail 0`，`duration_ms=32803.6405` |
| T3 | `node tools/receipt.mjs verify --range 24bbf17..HEAD` | **exit 0**；6 提交逐笔绿（`4d2abc9, cb285e6, 1e91922, dae7030, fc43dda, e7ad90d`），`合计 6 绿 / 0 黄 / 0 红` |
| T4 | `git diff --check 24bbf17..HEAD` | exit 0，无输出 |
| P1 | `node %TEMP%\rb-r012-probe.mjs`（R-011 互操作、崩溃点、数据等价、归档恢复；多临时仓库） | exit 0；摘要见 §3 与 M1/M2 条目；同时确认 stage/commit/archive 三处崩溃恢复 `data` 与正常执行语义等价（commit 仅键序差异，`differences: []`） |
| P2 | `node %TEMP%\rb-r012-probe2.mjs`（archive after-prepare + 中间另一笔正常归档 + 重试） | exit 0；复现 **M2**：重试 `exit 1 / RECOVERY_CONFLICT / 归档分支发生了无关变化`，`docs-archive` 只有 R-014、R-013 两笔，R-012 缺失；同场景不插入中间归档时重试 `exit 0, replayed:true, CREATED` |
| P3 | `node %TEMP%\rb-r012-probe3.mjs`（已跟踪账本的临时仓库，crash-before-rename 后先换请求再重试） | exit 0；复现 **M1**：崩溃后 `docs/timing/.roadbook-936defaf0cd10c52fa07602f.tmp` 留在工作树；再跑不同 requestId 的 `timing.log`（exit 0）后该文件仍在，`git status --porcelain --untracked-files=all` 同时出现 `M docs/timing/ledger.jsonl` 与该未跟踪文件；只有同 requestId 重试才顺带删除它。旧前缀保留，旧 `timing report` exit 0。 |
| M0 | 把 `tools/` 复制到 `%TEMP%\rb-r012-mutant\tools` 后，基线 `node --test ...\tool-layer.test.mjs`；再删掉 `tool-layer.mjs` 的 `WRITES_DISABLED` 抛出语句复跑 | 基线 exit 0，3/3 pass；变异体 **exit 1，2 pass / 1 fail**（`v1 rejects missing or null params and fails closed on invalid ids and write switch`）。说明写门禁测试有真实鉴别力，不是自说自话。 |

**红绿判断**：新增 15 条测试对主路径与三类通用崩溃点有鉴别力，写门禁变异会转红；读 13 动作与旧 CLI 全量对照、四写并发、账本篡改、坏索引恢复均实际执行。但正式测试**没有**鉴别出 M1、M2、S1 与 S2：原因见 S3 的具体缺口（例如崩溃测试只在自己重试前观察最终状态；从不插入另一笔正常请求；没有读用法错误断言；没有对新入口写出的账本跑旧 `timing.mjs`）。

## 5. 六项清单、状态与承诺

1. **范围**：基本通过（R-012 实现 + 文档 + 测试；R-012.3 旧插件版本/`engines.dsh` 适配为用户单独指令，已在 STATE 记录，改旧断言 1 行属该指令的同步；不改 AGENTS/PROCESS/cards/gate/回执 schema/旧工具/归档格式）。未发现无关功能或第三方依赖。
2. **验收**：见 §2；1/4/9 基本通过，3/5/7 在已测路径通过或部分通过，**6 不通过（M1、M2）**，2 有 S1，8 仅离线、真机按用户暂缓未验，10 后置项未到。
3. **红绿/负控**：见 §4；有真实鉴别力，但覆盖缺口见 S3。
4. **证据/回执**：T3 六笔全绿；`receipt.mjs show` 的收据字段由工具校验（按 AGENTS §2，工具生成与否人判，不冒称机器可辨）；`Roadbook-Gate` 为本笔提交前读数并由 verify 校验链一致；我在 `e7ad90d` 实跑 T0 得到 185/185、124/124，证明当前 HEAD 的读数可复现。未发现可疑 Card/Batch/Anchor/Scope/Gate。
5. **状态**：审查开始时工作树干净（`git status --porcelain` 空）、HEAD `e7ad90d`；裁决区当前需求 R-012、下一步仍为「R-012 建设」、版本/锚点 v0.11.0 与 tag 一致（未到 v0.12.0）。记录区有滞后（N1）：`STATE.md:21` 仍写 R-012.5 后干净/R-012.6 待复核，`:40` 只记 R-012.5 后 gate 183/183、123/123，未记 R-012.6 后 185/185、124/124；`IDEAS.md:38` 仍写「需求草稿待批」。
6. **承诺**：一致处——默认只读、写门禁+requestId、六写顺序幂等/冲突、隐藏状态在 `.git/roadbook-2g`（除 M1 的工作树临时文件）、旧 170 测试保留且绿、`timing.exec` 排除、旧插件三行运行代码未改、README/design 的 19 动作与测试计数（170+15=185）与实跑一致。不一致处——S1（设计称退出 2 的用法/环境失败在读适配器变 1）、S2（design:63「其余见契约 errors」但契约未列全且无新旧映射表）、N1（IDEAS/STATE 记录滞后）。
7. **图示**：需求单的 DFD 与状态图有实际内容，入口、`--enable-writes`/requestId、`.git/roadbook-2g`、读走旧 CLI、写走请求账、`timing.exec` 排除均与实现对应；`design/tool-layer.md` 流程图与代码主路径一致。状态图 Prepared → Reconcile 的分支与 M2 的冲突过严并不矛盾（是恢复分支对「仅本层对端正常前进」处理不当，不是图与代码相反）；ER/类/部署「不画」的理由成立。

## 6. Findings

### must-fix（不改不能交付）

#### M1. `timing.*` 在 rename 前硬杀会把账本临时文件留进工作树，换请求后永久残留

- **位置**：`tools/lib/tool-layer.mjs:336-351`（临时文件建于 `:340` 的 `docs/timing/.roadbook-<hash前24位>.tmp`；`atomicAppendLedger` 的 `fs.rmSync(tmp)` 只清本 requestId 的固定名字）。
- **触发条件**：验收 6 要求的「真实副作用过程中」注入点 `ROADBOOK_TEST_CRASH_AT=timing-before-ledger-rename` 命中 `timing.start|stop|log` 的新入口写（真实子进程被 SIGKILL）；之后若先执行另一笔不同 requestId 的正常写（含旧 CLI 写或新入口写），再重试原 requestId。
- **实跑证据（P3）**：已跟踪账本的临时仓库中先成功写一条 `human_wait` 并提交账本；新入口 `timing.start` 命中 `timing-before-ledger-rename` → 子进程被杀；`docs/timing` 出现 `.roadbook-936defaf0cd10c52fa07602f.tmp`，`git status --porcelain --untracked-files=all` 为 `?? docs/timing/.roadbook-936defaf0cd10c52fa07602f.tmp`；另一 requestId 的 `timing.log` exit 0 后，该文件仍在（`M docs/timing/ledger.jsonl` + `?? docs/timing/.roadbook-...tmp`）；只有重试原 requestId 时 `atomicAppendLedger` 的 `fs.rmSync(tmp)` 才清掉它。若调用方不再重试、重试前进程再次崩溃或用新 id 重做，这个工作树垃圾会永久留下。
- **影响**：违反目标「幂等记录只放仓库本地 Git 隐藏状态，不污染工作树」、验收 5 的隐藏状态边界与 R-011「写命令除账本外不改仓库内任何文件」；崩溃恢复把工作树变脏（AGENTS §2「脏树不许留给下一圈」），`git add -A`/打包会带入临时文件。账本本身未损坏（前缀保留、旧 `report` exit 0），但「只有这一笔效果」不能掩盖副作用残留。
- **修复方向**：把发布前临时文件放到 `.git/roadbook-2g/`（同仓同卷，`rename` 到 `docs/timing/ledger.jsonl`），或每次 timing 写取锁后按受控前缀清掉所有过期 `.roadbook-*.tmp`；无论选哪种，都要补：命中 `timing-before-ledger-rename` 硬杀后**先换一个 requestId 正常写**，断言 `docs/timing` 只有 `ledger.jsonl`、`git status` 不留临时文件、旧前缀不变，再重试原 id 得 `replayed:true` 且记录恰一条。

#### M2. `archive.export` 已持久化意图但未执行时崩溃，期间另一笔归档成功后原请求永久 `RECOVERY_CONFLICT`

- **位置**：`tools/lib/tool-layer.mjs:603-615`（`archiveRecover`：`:604-606` 只在 `current === oldTip` 时放行重试；`:607-608` 当前 tip 变且按 target card/version 找不到 locator 时直接冲突）。
- **触发条件**：仓库已有一笔 `docs-archive` 归档（例如 R-014）；对新请求 `archive.export`（R-012）在 `after-prepare` 硬杀（intent 已存、无任何归档副作用）；在重试前另一笔不同 requestId、不同卡的正常 `archive.export`（R-013）成功追加；随后用**原 requestId、原参数**重试 R-012。
- **实跑证据（P2）**：`archiveBefore` 为 `7a5cf2e... archive(R-014): v0.14.0`；R-012 `after-prepare` 崩溃；R-013 正常请求 exit 0 `code:"CREATED"`；R-012 重试 **exit 1，`RECOVERY_CONFLICT`：「归档分支发生了无关变化」**；`git log docs-archive` 只有 R-013、R-014，R-012 没有落档。对照同场景不插入 R-013 时，重试 exit 0、`replayed:true`、`CREATED`。R-012 已准备了 `oldTip=7a5cf2e`、`sources=[HEAD sha]`；R-013 只是在其上正常追加，没有篡改任何事实，R-012 原本可在新 tip 上安全追加。
- **影响**：违反验收 6「用独立子进程在注入点硬终止后，新进程用同 requestId 重试必须自动对账并正好完成一次逻辑效果，不要求人工介入」「正常只有本层调用发生崩溃的仓库必须自动恢复」与验收 7「不同 requestId 的写按各动作原有语义串行/冲突」（归档的原有语义是只追加、不因其他卡归档而冲突）。当前仓库只有本层两次正常调用与一次本层崩溃，仍无法自动恢复；调用方只能人工清理 `.git/roadbook-2g/requests/...` 或换 requestId 重做，且原请求永久卡在 prepared。
- **修复方向**：在 `archiveRecover` 区分「本意图已生效（找到含该卡 manifest 的归档提交且与意图一致）」与「本意图未生效」：当前 tip ≠ oldTip 且该卡尚无归档提交时，说明只是对端正常前进，应把 intent 的 `oldTip` 更新为当前 tip 后走 `exportArchive`（仍需对同卡/同版本已有不同内容保持 `ARCHIVE_CONFLICT` 冲突关闭）。补回归：种一笔 R-014 → R-012 `after-prepare` 崩溃 → R-013 成功 → R-012 重试应 exit 0、`replayed:true`、`docs-archive` 历史含三笔且每卡恰一笔，再重试不增行。

### should（应改，写清影响）

#### S1. 读适配器把旧 CLI 的用法/环境失败（exit 2）压成新信封 exit 1，违反退出码总则

- **位置**：`tools/lib/tool-layer.mjs:216-223`（`executeRead` 对旧 `parsed.ok:false` 只返回 `{code,message,details}`，无退出码；旧进程 exit 2 的非 JSON 输出归为 `TOOL_USAGE_ERROR` 但同样走默认）与 `:719-720`（`new ToolError(result.code, result.message, …)` 未传 `exitCode`，默认 1）。
- **实跑证据（cwd=真实仓库，只读）**：
  - 旧 `node tools/diagram.mjs --phase 不存在 --json` → exit **2**（stderr `未知图类…`）；新 `call` `diagram.get {phase:"不存在"}` → exit **1**、`error.code:"TOOL_USAGE_ERROR"`。
  - 旧 `node tools/receipt.mjs verify --range nope --json` → exit **2**、stdout `{"ok":false,"code":"RANGE_INVALID",…}`；新 `receipt.verify {range:"nope"}` → exit **1**、`error.code:"RANGE_INVALID"`。
  - 旧 `node tools/receipt.mjs show --rev nope --json` → exit **2**；新 `receipt.show {rev:"nope"}` → exit **1**、`error.code:"TOOL_USAGE_ERROR"`。
- **影响**：验收总则「业务/幂等/恢复失败退出 1，用法/环境失败退出 2」对新入口的读动作不成立；依赖退出码区分「调用写错/环境不对」与「业务否定」的 PTC/自动化会把可修正的用法错误当业务失败。旧 CLI 与新入口对同一失败分类相反，也是接口不一致。
- **修复方向**：把旧进程的退出码纳入映射（旧 2 → 新 2 并保留稳定错误码；旧 1 → 1；无法解析时看进程退出码），并在 `tool-layer.test`/`tool-reads.test` 补读用法错误断言（上述三类）。若决定某些错误归 1，必须在契约/设计中列出覆盖规则并同步测试，不能默默压平。

#### S2. v1 契约 `errors` 未列全入口自己会抛的错误码，也没有需求单要求的新旧映射表

- **位置**：`tools/contracts/roadbook.v1.json:745-767`（`errors` 19 项 + `legacyErrors` 一句说明）；`design/tool-layer.md:63` 称「其余见契约 errors」。
- **证据**：扫描 `tools/lib/tool-layer.mjs` 直接 `new ToolError('<CODE>'…)`/`fail('<CODE>'…)` 得到的 28 个码中，有 **13 个不在 `contract.errors`**：`ARCHIVE_SOURCE_UNRESOLVED`、`ID_INVALID`、`INDEX_DIRTY`、`KIND_INVALID`、`LABEL_INVALID`、`MESSAGE_INVALID`、`NOT_A_REPO`、`NO_OPEN_PHASE`、`PHASE_NOT_OPEN`、`SOURCE_INVALID`、`STAGED_CHANGED`、`TIMESTAMP_INVALID`、`TIME_ORDER_INVALID`。还不含旧 `stage/commit/archive/timing` 业务错误码（如 `ARCHIVE_CONFLICT`、`ARCHIVE_SOURCE_INCOMPLETE`、`COMMIT_REJECTED`、`STAGE_MISMATCH`、`PHASE_ALREADY_OPEN` 已在列但其余未列）及新旧码映射；`legacyErrors` 只是一句「保留字符串错误码」的说明，客户端无法枚举。
- **影响**：验收 1「契约……列出……错误码」与方案口径「新旧映射表写进契约/设计」未兑现；PTC 调用方生成 SDK/错误处理时只能把未知错误当兜底；`design:63` 的「其余见契约 errors」指向不存在的内容，属文档承诺与实现不一致。
- **修复方向**：在契约里补全 v1 入口可能返回的所有错误码（含旧业务码或 per-action `errors` 列表），并在设计中放新旧映射表；加测试断言 `tool-layer.mjs` 内所有字面错误码都属于 `errors`（或显式 legacy 清单）。至少把 R-011 的 `TIMESTAMP_INVALID/KIND_INVALID/NO_OPEN_PHASE/PHASE_NOT_OPEN/TIME_ORDER_INVALID/…` 纳入。

#### S3. 测试覆盖有具体空洞，恰好漏掉 M1、M2、S1、S2 与本次重点的 R-011 互操作

- **位置**：`tools/test/tool-writes.test.mjs:49-87`（六写崩溃循环，崩溃→立即同 id 重试→只查最终状态）、`:89-106`（并发/账本替换，只测 4 同 id start、3 不同 id log、2 不同 id start）、`tools/test/tool-reads.test.mjs:51-91`（13 读各一组成功样本 + 2 个业务失败 + ledger corrupt）、`tools/test/tool-layer.test.mjs:46-64`、`tools/test/plugin-tool-layer.test.mjs:32-70`。
- **具体缺口**：
  1. **无 R-011 ↔ R-012 互操作测试**：正式测试只用 `readLedger`（lib）核对新写记录，从不拿旧 `timing.mjs report/start/stop/log/exec` 读新入口写的账本，也不让新入口读旧 CLI 写的账本；`tool-reads` 只测空账本的 `timing.report`；`kind` 连字符别名、旧 CLI 对同一显式 id 返回 NOOP 都没有测试。我的 P1 探针证明当前实现互操作通过，但这是探针而非持久回归，日后任一侧改动格式/字段序都可能静默破坏。
  2. **崩溃残留只查「自己重试后」**：`tool-writes.test.mjs:93-101` 在 `timing-before-ledger-rename` 崩溃后只断言账本未变，随后同 id 重试清掉了自己的 temp；没有在崩溃后立刻检查 `docs/timing` 只含 `ledger.jsonl`、`git status` 无未跟踪文件，也没有「先换不同 requestId 再重试」——因此漏掉 M1。
  3. **没有任何「崩溃 → 对端正常写 → 原请求重试」的交错**：循环里总是 crash → 同 id 立即重试；因此漏掉 M2。建议至少覆盖 archive（M2），并顺带核对 `stage`/`commit` 在基线变化时是否按文档只对真正冲突失败。
  4. **恢复 `data` 未与正常执行对照**：只断言 `replayed:true` 与最终效果；`first` 是恢复结果，后续重试只是与 `first` 相同。没有新建仓库正常执行一次、把 `data` 全字段与恢复结果比较（我的 P1 做了，当前实现通过；但缺的是回归）。
  5. **读用法/环境失败路径没有测试**：只测成功 13 读 + `flow R-999`/`release` 不齐 + 损坏账本；没有测旧 exit 2 的读用法错误在新入口的退出码/错误码（漏 S1），也没有测 `trace.get {all:true}`、`diagram.get {phase|stage}`、`receipt.verify {range}`、`archive.verify {all:true}`、`archive.show {file}`、`release.check {bundle}`、`gate.check {testDir}` 等参数变体。
  6. **并发只测了很窄的一类**：没有活着的慢持有者、35s 超时 `IDEMPOTENCY_IN_PROGRESS`、死持有者接管（新入口层）单独用例；没有同 id 异参同时到达、没有旧 R-011 CLI 与新入口并发；正式测试也未直接断言 `IDEMPOTENCY_IN_PROGRESS`/`WRITES_DISABLED` 之外的门禁状态在更多路径的零变化。
  7. **损坏状态仅 1 个样本**：仅测「合法 JSON 改 response 不改 checksum」→ `STATE_CORRUPT`；未测坏 JSON、缺 `response`/身份字段、仓库路径身份变化、校验和正确但 `intent` 不合法等 fail-closed 分支；也未测业务失败后 prepared 记录清理与同 id 重试。
  8. **插件只有离线夹具**：契约 JSON 损坏、`roadbookRoot` 缺失/相对路径、真实 DSH 组合/安装/PTC 均无测试（后者属用户暂缓的真机验收，不应伪造离线替代）。
- **影响**：现有测试绿不能证明验收 6/7/2/1 的关键边界；两个 must-fix 与 S1/S2 都可以在 15/15 情况下逃逸。修复方应先为 M1/M2/S1 写会红的回归，再改实现，并至少补上 R-011 双向互操作 + 别名 + 旧 CLI NOOP 的持久回归。

### nit（可选）

#### N1. 记录区滞后与实际 git/门禁状态不一致

- **位置**：`STATE.md:21`（仍写「R-012.5 提交 fc43dda 后干净。R-012.6 纳入……提交后按 git status 复核」）、`STATE.md:40`（只记 R-012.5 提交后 gate `183/183`、`123/123`；未记 R-012.6 后读数）、`IDEAS.md:38`（仍写 R-012「需求草稿待批」）。
- **实际**：HEAD 已是 `e7ad90d`（R-012.6），审查开始时工作树干净；我在该 HEAD 实跑 gate 得 tests 185/185、receipts 124/124（R-012.6 提交后回执多 1 属正常）。这不阻塞代码，但应在审查单入库/后续回写 STATE 记录区时一并校正（裁决区仍由人改）。不要求改裁决区「下一步：R-012 建设」。

## 7. 结论与下一步

- **must-fix：2（M1、M2）→ 按卡 4-2，退回建设修复并复审**。两条都属「严格恰好一次与崩溃恢复」核心验收：一条是崩溃后工作树残留，一条是未生效意图在对端正常前进后永久冲突。修复需带可复跑回归（先红后绿），并在修复后的 diff 上重审。
- **should：3（S1 读用法退出码、S2 契约错误码/映射、S3 测试覆盖）**；**nit：1（N1 记录滞后）**。
- **未验/未到（不是通过，也不冒充失败）**：验收 8 的真机 DSH 0.4.0-alpha.1 安装、默认只读 SDK 可见性、显式写一次与恢复只读（用户 2026-12-25 裁定暂不安装、先停在建设交付）；验收 10 的归档、带 `Docs-Commit` 的 v0.12.0 tag、bundle、干净副本、回滚演练与发布。上述要在 must-fix 清零后按用户放行推进。
- 审查者没有修改任何实现或测试；本审查单是本轮唯一新增文件（以 R-012.7 `docs(review)` 经 `receipt.mjs stage/commit` 入库）。M1/M2 清零前，结论保持「不通过」。

## 8. 修复与复审（2026-12-26，R-012.8，最终有效结论）

用户 2026-12-26 裁定「M1 和 M2 都按 must-fix 修掉，修完补上对应的崩溃残留和归档恢复测试再跑门禁」。修复起点 `bb28542`（R-012.7），在修复工作树上由独立只读子代理 `r012-fix-review`（未参与实现）做了两轮复审与一次末次快查；下面§8 取代 §7 的「不通过」结论，原文保留。**第一版修复在复审中曾拦截两处问题：按文件名清理工作树同名用户文件、仅以祖先关系放行后代改写；两者都在入库前修掉，最终代码不做任何工作树按名清理，真实仓库没有删除任何用户文件（R-012.8 结束核对：只有 5 个改动文件，`git ls-files --deleted` 为空，`docs/timing/ledger.jsonl` 仍 471 字节且未改）。**

### 8.1 must-fix 核销

- **M1：关闭。** 最终实现（`tools/lib/tool-layer.mjs:344-383`、`:435-449`）把账本整本替换的临时文件写在目标实际 git-dir 的 `roadbook-2g/tmp/`；每次计时写在仓库写锁内只清理这个私有目录里的 `ledger-*.tmp`，不扫描或删除工作树任何文件；rename 失败（含跨卷 EXDEV）删除隐藏临时文件并由 `timingExecute` 转成 `LEDGER_WRITE_FAILED`，账本不写、工作树不落临时文件、prepared 记录被删。
  - 独立复审探针（临时仓库）：`timing-before-ledger-rename` 硬杀后 `docs/timing` 只有 `ledger.jsonl`，工作树干净，残留仅在 `.git/roadbook-2g/tmp/ledger-<hash>.tmp`；预置的同名已跟踪与未跟踪用户 `.roadbook-*.tmp` 文件字节均原样保留。换 requestId 先写后隐藏残留清空、旧前缀保留；原请求重试 `replayed:true`、对应记录恰一条；旧 `timing.mjs report` 仍 `exit 0, ok:true`。用 preload 模拟 rename `EXDEV`：`exit 1, LEDGER_WRITE_FAILED`，账本逐字节未变、`docs/timing` 仅 ledger、隐藏临时目录空、worktree 干净、journal 与锁均不存在；撤掉故障后同 id 重试成功恰一条。
  - 回归：`tools/test/tool-writes.test.mjs:169`（崩溃后无工作树残留、同名用户文件保留、换请求清理隐藏残留、原 id 重试恰一条、旧前缀保留）。该测试在 `bb28542` 旧实现上会红在 `docs/timing` 多出 `.roadbook-*.tmp`。
- **M2：关闭。** 最终实现（`tools/lib/tool-layer.mjs:656-699`、`:701-740`、`:775-779`）在归档头前移时逐提交验证「只追加」：单父链、subject `archive(R-xxx): vX.Y.Z`、唯一新卡目录且新增 manifest 存在、旧 tip 的所有非 `index.json` 文件逐字节保留、每步用 `verifyIndex` 核对根树与规范索引、对新增卡用 `verifyRecordTree` 核对 100644 blob/文件集合/字节数/SHA-256（`tools/lib/archive.mjs:176,238` 仅加 `export`，逻辑零改），最后 `listArchive` 校验 tip manifest。prepared 未生效、归档只有正常对端追加且当前无该卡时，才把 `oldTip` 推进到当前头并**先持久化**再重试；已生效（locator 父提交等于旧头）返回原 `docsCommit`/`CREATED`；同卡已有不同版本/内容、后代改写、坏索引、伪造新卡均 `RECOVERY_CONFLICT` 且保留 `prepared`。
  - 独立复审探针（临时仓库，均 `exit 0` 的恢复用例或 `exit 1 RECOVERY_CONFLICT` 的拒绝用例）：prepared + 对端追加 → `replayed:true, code:CREATED, parent===peerTip`，历史三笔各卡一次；已生效 + 对端追加 → 仍返回原 `docsCommit`、原 `parent`、`CREATED`；推进基线后 `after-effect` 二次硬杀 → journal `state:prepared, intent.oldTip===peerTip, checksumValid:true`，重试 `CREATED` 且不重复；非祖先改写、后代提交删除 R-014（即使伪造正常 subject）、同卡不同版本冲突、伪造新卡（100755、999 字节/ffff 哈希与未登记 `unlisted.bin`）→ 均 `RECOVERY_CONFLICT`、tip 未动、journal `prepared` 保留。删除 `decision.intent` 持久化块的临时副本变异体使归档恢复测试 `2 pass / 1 fail`，失败点正是二次硬杀后的 `intent.oldTip` 断言——持久化已被回归锁定。
  - 回归：`tools/test/tool-writes.test.mjs:209`（prepared 对端追加、已生效对端追加、二次崩溃持久化三场景）、`:270`（后代改写删除既有记录）、`:299`（同卡不同版本冲突保留 prepared）、`:315`（伪造新增卡文件树/manifest 不符）。原两条 M2/M1 回归在 `bb28542` 旧实现上 `0 pass / 2 fail`（分别红在 `RECOVERY_CONFLICT` 与工作树残留）；后续三条防回归锁定复审中发现的中间版本缺陷。

### 8.2 复跑与遗留

| 记号 | 命令（cwd=真实仓库） | 结果 |
|---|---|---|
| F1 | `node --test --test-name-pattern "timing crash before ledger rename|archive recovery" tools/test/tool-writes.test.mjs` | **exit 0**；`tests 5 / pass 5 / fail 0`，`duration_ms=54786.3314` |
| F2 | 复审子代理：`node --test --test-name-pattern "archive recovery rejects a forged new card|archive recovery rebases a prepared intent" tools/test/tool-writes.test.mjs` | **exit 0**；`tests 2 / pass 2 / fail 0`，`duration_ms=40634.5923`；其结论：S-新关闭、未发现本次改动引入的新 must-fix |
| F3 | 复审子代理（第二轮）：同 F1 的 4 条回归 + `tool-layer.test.mjs` 3/3 + 并发用例 1/1 | 均 exit 0；`4/4`（53161.813ms）、`3/3`、`1/1`；MF-1/MF-2 关闭、S-1 已处理 |
| F0 | 红控：临时副本恢复 `bb28542` 的旧 `tool-layer.mjs` 后运行最初的 M1/M2 两条新测试 | **exit 1**；`0 pass / 2 fail`（工作树残留 `.roadbook-*.tmp`；`RECOVERY_CONFLICT`） |

- 文档同步：`design/tool-layer.md` 写明隐藏暂存/只清私有目录/跨卷失败关闭、逐提交追加校验与内容树核对；README 测试计数更新为 170+20=190。全量门禁读数见本笔 `Roadbook-Gate` 回执与修复报告（提交前 `tests 190/190, receipts 125/125`，提交后复跑 `tests 190/190, receipts 126/126`）。
- **当前结论：must-fix 0（M1、M2 关闭，复审期间的两处回归亦关闭）**。第一轮非阻断项 S1（读用法退出码）、S2（契约错误码表/映射）、S3（更广测试覆盖缺口）仍为 should 未处理；另有既有残留 S-4：对端先归档同一目标时原请求把自己报成 `CREATED`（逻辑效果仍恰一次，非本轮引入）。这些不阻塞本笔 must-fix 清零，留待用户/后续处理。真机 DSH 安装/PTC 与 v0.12.0 归档、tag、发布仍未到，不代表已验或已发布；must-fix 是否接受由人裁决。
