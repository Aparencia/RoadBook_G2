# R-011 分段计时账本

状态：approved（2026-12-24；用户「批准 R-011，按单建设」批准需求草稿）
来源：`IDEAS.md`「分段计时账本」
档位：M

## 现象

v0.10.0 的 `trace` 只能用提交首尾时间给出整圈时长；没有记录每个阶段实际花了多久，也没有把墙钟、代理活跃、人等待、工具/门禁四类时间分开。这样“六分钟门禁”只能靠体感，长等待与真正的工作被混算，后续复盘也无法区分是验证慢、返工多还是人没空。

现有工具没有中立的计时协议：`gate` 与命令执行没有时长记录，DSH 事件、人工等待和代理轮次尚未接入；直接把某一种宿主的日志格式写进主流程，会让计时依赖特定 DSH 版本。R-010 的 `docs-archive` 只接受已定义的 manifest 与定稿文档，尚未为计时文件改格式。

## 目标

新增一个与宿主无关的只追加计时账本 `docs/timing/ledger.jsonl` 和入口 `tools/timing.mjs`。使用者或当前 agent 可显式开关阶段、记录活动区间、用包装器执行真实命令并自动记下工具/门禁时长；`report` 按需求与阶段派生四类时间：墙钟、代理活跃、人等待、工具/门禁。

四类时间都来自带时区的真实时间戳或真实命令测量；没有来源时报告 `null` 并列入 `unknown`，绝不补零、不猜、不把失败/未知说成完成。账本只追加，不写 git 索引/分支，不改现有 `gate`、回执、`flow`、`archive`、`release`、`AGENTS.md`、`PROCESS.md` 或流程卡。

## 验收

以下是可执行契约；业务/账本不符退出 1，用法/环境错误退出 2，成功（含幂等 `NOOP`）退出 0。所有写操作只追加账本文件，支持 `--cwd <dir>`，报告与只读命令不改文件。`--at` / `--start` / `--end` 接受带时区偏移或 `Z` 的 ISO 8601 时间，规范化为 UTC 毫秒 ISO 字符串。

1. **阶段墙钟与未知。** 在临时仓库执行
   `node tools/timing.mjs start --card R-011 --phase build --at 2026-12-24T01:00:00Z` 与
   `node tools/timing.mjs stop --card R-011 --phase build --at 2026-12-24T01:10:00Z` 均退出 0，账本恰有两行追加记录（`phase_start`/`phase_end`，后者带 `closes` 指向前者 id）。`node tools/timing.mjs report --card R-011 --json` 退出 0，`phases` 中 `phase:"build"` 的 `wallMs` 为 `600000`，`agentActiveMs`、`humanWaitMs`、`toolGateMs` 均为 `null`，`unknown` 恰含这三个字段；文本报告对未知显示“未知”而不是 `0`。没有账本文件时 `report` 退出 0 且 `phases: []`。
2. **三类区间、并集与窗口裁剪。** 在同一已闭合的 `build` 窗口中，`log` 写入重叠的 `agent_active` 区间 01:01–01:04 与 01:03–01:05、`human_wait` 01:05–01:06、`tool_gate` 01:06–01:07，再写入一条只落在窗口外的 `tool_gate` 01:20–01:21；`report --json` 的 `wallMs=600000`、`agentActiveMs=240000`（重叠只算一次，不是 300000）、`humanWaitMs=60000`、`toolGateMs=60000`（窗外不稀释也不累加），`unknown=[]`。同阶段再次 `start`/`stop` 形成第二个墙钟窗口时，`wallMs` 为各窗口时长之和；未闭合阶段在报告中标 `open:true` 与 `openSince`，不把进行中的窗口算作已闭合墙钟。
3. **四类时间均来自真来源。** `node tools/timing.mjs exec --card R-011 --phase build --label gate -- node -e "setTimeout(() => process.exit(7), 30)"` 保留子进程退出码 7（账本仍追加一条 `type:"interval"`、`kind:"tool_gate"`、`label:"gate"`、`exitCode:7`、`start < end` 的真实区间；即使子进程失败也要先落账）。在已开/关的阶段内执行成功子命令后，`report` 的 `toolGateMs` 大于 0；`agent_active`/`human_wait` 只接受显式 `log` 区间（或后续宿主适配器写入同格式），本版不自动推断或伪造。
4. **多阶段隔离与稳定报告。** 同卡多个阶段分别计算；不同卡的记录互不进入对方报告。报告 `phases` 按 `phase` 字典序稳定输出，每条字段固定为 `phase/wallMs/agentActiveMs/humanWaitMs/toolGateMs/unknown/open/openSince`；`report` 文本与 JSON 表达同一数值。`wallMs` 是已闭合阶段窗口的并集；三类区间先各自取并集再与 `wallMs` 窗口求交，窗外部分不计。
5. **非法输入不污染账本。** 对同一卡已有打开阶段时再 `start` 返回 `PHASE_ALREADY_OPEN`；无打开阶段 `stop` 返回 `NO_OPEN_PHASE`；`stop --at` 早于打开时间、`log` 的 `end < start` 返回 `TIME_ORDER_INVALID`；非法卡号、阶段 slug（允许 `^[a-z][a-z0-9-]{0,31}$`）、未知 `kind`、缺必填参数退出 2；缺时区或不可解析时间退出 2；畸形/截断的既有账本行使 `report`/写命令退出 1 且报 `LEDGER_CORRUPT`（含行号），不静默跳过或覆盖。所有失败不追加新行、不改既有账本；`exec` 缺少 `--` 或命令退出 2。
6. **追加式与幂等。** `log --id <id>`（id 允许 `^[A-Za-z0-9._-]{1,80}$`）写入成功后再次提交完全相同记录返回 `NOOP`、账本仍只有一行；同 id 内容不同退出 1 报 `ID_CONFLICT`；不提供 id 时由工具生成唯一 id。账本 UTF-8 LF、每行一个 JSON 对象；报告/查询不改账本、不改 git 索引/分支/HEAD；写入除 `docs/timing/ledger.jsonl` 外不改任何文件，不提交、不暂存。
7. **真实自用证据。** 本版建设完成后，用 `timing.mjs` 为 R-011 自身实际执行至少一个阶段（`start`/`stop`）与一次真实 `gate` 时长（`exec --label gate -- node tools/gate.mjs` 或等价），将真实账本随实现提交入库；`report --card R-011` 必须展示真实墙钟/工具时长，缺失的代理活跃、人等待保持 `null`/`unknown`，不为了凑满四类而人工编造时间。该自用数据不得阻塞或替代全量 `gate`。
8. **契约、证据与交付。** 新增 `tools/test/timing.test.mjs` 真实临时仓库正反控覆盖验收 1–6（含重叠并集、裁剪、开/关/重开、未知、退出码保留、幂等/冲突、非法输入与账本损坏）；原有 159 条测试零改动仍绿。新工具文档写清命令、schema、计算口径、退出码/错误码与 DSH 适配边界（本版不接 DSH）。全书 `node tools/gate.mjs` 退出 0 并贴真实输出；所有提交经 `receipt.mjs`；独立只读审查 must-fix 清零；按 R-010 流程归档定稿、生成带 `Docs-Commit` 的 tag 与 bundle，由人明确放行后发布 v0.11.0；发布回滚命令在案。

## 非目标

- 不接 DSH：不改 `plugin/roadbook-2g/`、不读宿主会话日志、不挂钩 `agent/pre-step` / goal / 自动化任务 / 新会话；不做 DSH 适配器，后续可另立需求写同格式账本。
- 不改 `AGENTS.md`、`PROCESS.md`、`cards/`、`gate.mjs`、回执 schema、`flow`、`trace`、`archive.mjs`、`release.mjs`；计时不是新门禁，不因缺时间阻断提交或发布。
- 不把 `docs/timing/ledger.jsonl` 写入 `docs-archive` 的 R 目录，不改 R-010 的归档格式（归档计时另议）；不把时间写进 git notes、提交 trailer 或版本 tag。
- 不补算/不猜 R-001–R-011 已过去阶段的耗时，不修改/删除已有账本行；不做时间预算、超时强制、绩效排名或自动调参。
- 不做 Web/DSH 页面、图形报表、数据库、常驻服务、远程同步或第三方依赖；不自动 push。

## 方案口径（采用假设）

- 账本路径固定为仓库根相对 `docs/timing/ledger.jsonl`（主分支持久证据；一个文件，不新增目录层级以外的结构）。`design/timing.md` 记录设计；README 增用法与边界。
- 记录类型：`phase_start {id,card,phase,at}`、`phase_end {id,card,phase,at,closes}`、`interval {id,card,phase,kind,start,end,source?,label?,exitCode?}`。字段与时间规范化见设计文档；`source` 默认 `cli`，`exec` 标记 `timing:exec`。
- `exec` 以 `spawnSync` 直接传参数数组（不拼 shell），继承标准流，子进程退出码 0–255 原样作为工具退出码，信号/启动失败映射为 2（仍记录已发生的区间）；账本写入失败时报告错误而非伪造成功。
- 四类字段与 JSON 报告的 `unknown` 规则以验收 1–4 为准；缺来源为 `null`，有来源但全在窗口外按 0（记录存在而窗口内无贡献）处理，并在 `design/timing.md` 说明。
- 阶段 slug 由使用者/agent 取短名（如 `idea`、`clarify`、`requirement`、`build`、`review`、`release`、`archive`），工具不强制固定枚举；报告按 slug 精确分组。
- `timing.mjs` 只用 Node 内置模块，不引入第三方件、不联网；所有测试用 `helpers.mjs` 临时仓库与 `GIT_CONFIG_GLOBAL` 隔离。

## 澄清

- 类型：CLI/流程（主）；数据/存储（次）。
- 澄清模式：标准（基于 2026-12-23 已达成“分段计时必须做，记四类时间”的方向与 v0.10.0 落地后的路线，收敛为可执行单）。
- 启用：通用包、CLI/流程包。未启用：竞品调研、可视化确认、头脑风暴、原型；理由：数据格式与 CLI 行为可由本单验收和临时仓库测试判定，无需界面原型。

### 已知事实

- v0.10.0 已发布；当前 HEAD 为 `62890d6`（R-010.11），工作树干净；`trace` 仅从 git 提交时间派生整圈时长，不含分段四类时间。
- 现有 `gate.mjs` 的 `spawnSync` 已有前后耗时潜力，但没有持久记录；`tools/lib/git.mjs` 提供只读 git 定位，Node 26 内置 `crypto.randomUUID`、`fs`、`child_process` 足够实现。
- R-010 归档分支 `docs-archive` 的校验只接受既有 manifest/文件集；本单不修改它，避免把计时新格式与归档可靠性混在一起。

### 已问已答

- Q：四类时间是什么？→ A：墙钟、代理活跃、人等待、工具/门禁；缺来源标未知，不补零。
- Q：是否现在做 DSH 原生接入/自动读取宿主事件？→ A：先不急；本版先做宿主中立的账本与显式/可包装采集。
- Q：是否把计时并入 `gate` 或作为新门禁？→ A：不；先报告，不阻断现有流程。
- Q：是否修改 R-010 归档分支以保存计时？→ A：本版不改；计时账本先留主分支持久文件。

### 采用假设（默认）

- 默认账本路径 `docs/timing/ledger.jsonl` 与 CLI 名称 `tools/timing.mjs`；命令面 `start/stop/log/exec/report`，错误码与退出码如验收；拒绝覆盖/删除记录。
- 默认不自动采集 agent 活跃/人等待；只在 `log` 提供显式区间或未来适配器写入同格式后计算。`exec` 自动采集工具/门禁真实耗时。
- 默认报告不做总额或排名；需要汇总由人/后续工具读 JSON 自行计算；没有 UI、数据库、外部依赖。
- 版本目标 v0.11.0；进入建设前需用户明确批准本需求单（当前仅为草稿）。

### 待决

- 无影响范围、验收或投入的待决；是否批准及是否调整命令面/存储路径由用户裁决。

## 取卡

- `2-1 需求澄清`：复用已确认的四类时间与暂缓 DSH 接入边界，记录为宿主中立账本规格；本轮不重新发散方向。
- `2-2 需求范围`：把用户抱怨的“耗时说不清”收成 `start/stop/log/exec/report` 五命令与四类字段；非目标挡住 DSH 适配、门禁化和归档格式扩张。
- `4-1 分批编码`：先写读层/校验与并集裁剪测试，再写追加写入、`exec` 与报告；真实临时仓库正反控；自用 gate 时长入账；不碰旧工具契约。
- `4-2 代码审查`：独立只读审查需求、diff、gate 输出；重点检查时间计算、区间并集/裁剪、未知语义、账本只追加、退出码与只读承诺。
- `5-1 归档`：发布前按 R-010 清点先归档需求单/审查单，生成带 `Docs-Commit` 的 tag 与含 `docs-archive` 的 bundle；最终由人放行 v0.11.0。

## 图示

**数据流图（回答：时间从哪里进入、账本如何派生四类时间、哪些来源暂不接入？）**

```mermaid
flowchart LR
  A["explorer/人/agent"] -->|start / stop + ISO at| C["tools/timing.mjs"]
  B["显式区间 log<br/>agent_active / human_wait / tool_gate"] --> C
  E["exec -- <command><br/>真实 wall 测量 + 子进程 exitCode"] --> C
  C -->|只追加一行 JSON| L["docs/timing/ledger.jsonl"]
  L -->|report: 按 card/phase 校验、并集、裁剪| R["报告 JSON/文本<br/>wallMs / agentActiveMs / humanWaitMs / toolGateMs / unknown"]
  X["DSH 会话事件（本版不接）"] -.->|未来适配器写同格式| L
  G["gate.mjs / 任意命令"] -->|exec 包装| E
```

**状态图（回答：一个阶段的墙钟何时算数？）**

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Open: phase_start --at
  Open --> Closed: phase_end --at (>= start) / 关闭窗口，wall 计入
  Open --> Open: --at
  Closed --> Open: 再次 phase_start（追加新窗口）
  Open --> [*]: report: open=true / openSince，未闭合不计墙钟
```

**ER 图**：不画。理由：没有数据库或表；一行 JSON 记录与报告派生关系已由 DFD 和验收字段说明。

**类图 / 对象图**：不画。理由：工具是一个无类层次的 Node CLI 与纯函数，没有独立对象生命周期。

**部署图**：不画。理由：全部在本机 Node 进程内与仓库文件上完成，无服务、网络或节点拓扑。
