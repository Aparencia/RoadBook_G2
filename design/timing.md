# 分段计时账本 · 设计

> 2026-12-24 · R-011 设计留存。实现位于 `tools/timing.mjs` 与 `tools/lib/timing.mjs`；契约在 `tools/test/timing.test.mjs`。方向来自「墙钟、代理活跃、人等待、工具/门禁四类时间分别记录，缺来源标未知」。

## 0. 一句话与边界

用一个宿主中立的只追加账本 `docs/timing/ledger.jsonl` 记录阶段开关、活动区间与真实命令耗时；`report` 按需求和阶段派生四类时间。没有来源的时间保持未知（`null`），不补零、不猜测。

本版 **不** 接 DSH：不改插件、不读宿主会话日志、不接 goal/自动化/新会话；不做门禁、不改 `gate`/回执/`PROCESS.md`/`AGENTS.md`/流程卡/`flow`/`trace`/`archive`/`release`；不把计时写进 `docs-archive`（归档格式本轮零改动）；不做 UI、数据库、远程服务、时间预算或绩效排名；不补算历史 R-001–R-010 的耗时。

## 1. 账本与记录

账本路径固定 `docs/timing/ledger.jsonl`（仓库根相对，主分支持久证据），严格 UTF-8（无 BOM、非法字节不替换）、只接受单独 LF 行尾、每行一个 JSON 对象，只追加。写前先校验全账本；任何畸形/截断（含末尾缺 LF）、CRLF、非法 UTF-8、不连续、重复 id 行都会使读/写失败并报 `LEDGER_CORRUPT`（带行号），不跳过、不重写。读命令不写文件；写命令除账本外不改仓库内任何文件、不碰 git 索引/分支/HEAD。

三种记录（字段顺序即规范化输出；时间为 UTC ISO 毫秒字符串）：

```json
{"type":"phase_start","id":"t-...","card":"R-011","phase":"build","at":"2026-12-24T01:00:00.000Z"}
{"type":"phase_end","id":"t-...","card":"R-011","phase":"build","at":"2026-12-24T01:10:00.000Z","closes":"<phase_start id>"}
{"type":"interval","id":"t-...","card":"R-011","phase":"build","kind":"agent_active","start":"2026-12-24T01:01:00.000Z","end":"2026-12-24T01:04:00.000Z","source":"cli"}
```

- `card` 形如 `^R-\d{3}$`；`phase` 为小写 slug `^[a-z][a-z0-9-]{0,31}$`（如 `idea`、`clarify`、`requirement`、`build`、`review`、`release`、`archive`，工具不强制枚举）；`id` 为 `^[A-Za-z0-9._-]{1,80}$`，由工具生成或 `log --id` 指定。
- 输入时间必须是带 `Z` 或 `±HH:MM` 时区的 ISO 8601；规范化成 UTC `toISOString()` 后比较。年、月、日、时、分、秒与偏移逐项校验（含闰年、小月与 24:00），缺时区、不可解析或不存在的日期都是用法错误（退出 2），不依赖 `Date.parse` 自动归一化。
- 每张卡同时最多一个未闭合阶段。`phase_start` 仅在该卡无打开阶段时可追加；`phase_end` 必须用 `closes` 指回当前打开的 `phase_start` 且 `at >= start.at`；`at == start.at` 是合法的零时长窗口。同一卡可多次开/关同一阶段（续做），各成独立窗口。
- `interval.kind` 只收 `agent_active`、`human_wait`、`tool_gate`（CLI 同时接受连字符别名并写入下划线规范名）。`interval` 的 `end >= start`（相等为零时长）；允许重复/重叠，汇总时去重。可选 `label`（≤120 字符非空）与 `exitCode`（整数或 `null`）；`source` 缺省为 `cli`，`exec` 固定写 `timing:exec`。

## 2. 命令面

```text
node tools/timing.mjs start --card R-011 --phase build [--at <ISO8601>] [--json]
node tools/timing.mjs stop  --card R-011 --phase build [--at <ISO8601>] [--json]
node tools/timing.mjs log   --card R-011 --phase build --kind agent_active|human_wait|tool_gate \
                            --start <ISO8601> --end <ISO8601> [--id <id>] [--label <text>] [--source <text>] [--json]
node tools/timing.mjs exec  --card R-011 --phase build [--label <text>] [--json] -- <command> [args...]
node tools/timing.mjs report --card R-011 [--json]
```

所有命令支持 `--cwd <dir>`；时间缺省 `--at` 取当前系统 UTC 时间（`log` 的 `--start/--end` 必填，不做默认）。`exec` 的 `--cwd` 必须放在 `--` 之前；`--` 后所有参数原样归子进程。选项后的独立值不得以 `--` 开头或为 `-h`（视为缺值退出 2）；合法值本身含 `--`（如 `build--qa`、`evt--1`、`gate--v2`）照常可用；确需以 `--` 开头的值（如 `--label=--json`）用 `--flag=value` 写法。

- `start`：追加 `phase_start`。若该卡已有未闭合阶段，退出 1 `PHASE_ALREADY_OPEN`，不追加。
- `stop`：关闭当前打开阶段并追加 `phase_end`；无打开阶段 `NO_OPEN_PHASE`；阶段不对 `PHASE_NOT_OPEN`；`--at` 早于打开时刻 `TIME_ORDER_INVALID`；均不追加。
- `log`：追加 `interval`。同 `--id` 已存在且规范化记录完全相同 → 退出 0、`code:"NOOP"`、不追加；同 id 内容不同 → 退出 1 `ID_CONFLICT`；缺 id 自动生成。
- `exec`：先读并校验账本，再以 `spawnSync` 直接传参数数组（不经 shell、继承标准流）运行子命令；用运行前后真实系统时间记录 `tool_gate` 区间（`source:"timing:exec"`、可选 label、`exitCode`=子进程整数退出码或 `null`），再落账。子进程退出码 0–255 原样作为本命令退出码；信号终止或启动失败在落账后退出 2；落账失败退出 1。即使子进程失败，已发生的区间也要先记账。
- `report`：只读。账本不存在返回 `{ok:true,phases:[]}` 退出 0；损坏退出 1 `LEDGER_CORRUPT`；文本与 JSON 表达同一数值；未知显示“未知”。

**跨进程互斥（仅本机）**：`start`/`stop`/`log` 与 `exec` 的落账阶段先取得仓库专属写锁，再在锁内重新读取并全量校验账本、做业务判断并追加一行；锁覆盖整个“读—校验—追加”临界区。锁位于系统临时目录，名由仓库规范绝对路径的 SHA-256 派生，不在仓库里创建文件；`exec` 只在子进程结束后的落账临界区持锁，不把真实命令时长算进互斥区。`report` 不取锁、不写文件。

锁协议（`acquireLedgerLock`，Lamport bakery 的本地文件实现）：

1. **没有固定锁槽可复用**：队列目录是系统临时目录中的 `roadbook-2g-timing-<仓库路径哈希>.queue`。每个参与者只用本次调用随机 UUID `<token>` 命名的登记文件；不存在“先检查旧 owner 再按固定路径改名/删除”的操作，后续参与者使用全新 token，不会复用前一代的文件名。
2. **原子登记**：先发布 `choosing.<token>`（内容 `{token,pid}`），完整写入唯一 `.tmp-choosing.<token>` 后原子改名为最终名；扫描所有存活 `ticket.*` 取最大编号 `N`，再以同样方式发布 `ticket.<token>`（内容 `{token,pid,number:N+1}`），最后只删除自己的 `choosing.<token>`。每个最终登记文件不可变，读方只会看到完整 JSON；目录被其他进程顺手清空（`ENOENT`）时在时限内重建重试。
3. **进入条件**：只有不存在其他存活的 `choosing.*`，且不存在 `(number, token)` 字典序更小的存活 `ticket.*` 时，本进程才进入临界区；等待时每轮重新扫描整个登记目录，不保留其他持有者的旧快照用于后续删除或改名。同号由随机 token 字典序打破平局；持有者直到释放都保留自己的 ticket，因此后来者必须取更大编号（或等待更小者清票）。正常释放和等待超时都只删除自己的 ticket（以及尚未撤下的自己的 choosing），再尝试用 `rmdir` 清理空队列目录；清理失败或目录不空不影响互斥。
4. **存活判据，不用时间租约**：只用 `process.kill(pid, 0)` 判断登记进程；`ESRCH` 是唯一死亡判据，成功/`EPERM`/判不了都当作仍存活。死亡进程的登记被忽略，并可按其唯一 token 文件名安全清理；存活或判不了的进程永远被尊重，所以挂起超过 35 秒的慢持有者不会被夺锁，恢复后不会与新持有者同时进入临界区。若 PID 被系统复用而把已死登记误判为存活，只会在等待上限后报 `LEDGER_LOCKED`，不会破坏互斥。

等待默认最多 35 秒，仍拿不到锁退出 1 `LEDGER_LOCKED`；本地无法创建/发布锁等其他取锁错误退出 1 `LEDGER_LOCK_FAILED`。正常并发下后到者看到先到者的结果：同 id 重试得到 `NOOP`，同卡第二次 `start` 得到 `PHASE_ALREADY_OPEN`。

退出码：0 成功/幂等 NOOP；1 业务或账本语义错误；2 用法/环境。任何 JSON 模式失败（包括未知参数/子命令、缺值等解析期错误）都输出 `{ok:false,code,message}` 到 stdout 一行；非 JSON 模式用法错误写 stderr 并附用法。

## 3. 四类时间的计算

对每个 `(card, phase)` 分别计算；阶段集合来自该卡出现过的 `phase_start`/`phase_end`/`interval`，`phases` 按 slug 字典序排序。每条报告项固定字段：`phase`、`wallMs`、`agentActiveMs`、`humanWaitMs`、`toolGateMs`、`unknown`、`open`、`openSince`。

1. **闭合窗口**：每条合法 `phase_end` 与它 `closes` 的 `phase_start` 构成一个 `[startMs, endMs]` 窗口。`wallMs` = 所有已闭合窗口的并集长度（同一卡同时最多一个打开阶段，多次续做自然相加）。
2. **区间并集**：同一阶段同一 `kind` 的所有 `interval` 先按 `[startMs,endMs]` 排序并合并重叠/首尾相接的区间，避免重复计时。
3. **窗口裁剪**：每个 `kind` 的并集区间再与 `wallMs` 的闭合窗口并集求交，只有落在已闭合阶段窗口内的部分计入 `agentActiveMs`/`humanWaitMs`/`toolGateMs`；窗外记录不计、不报错、也不“放大”为超出墙钟的值。
4. **未知与零**：没有任何该 `kind` 的 `interval` 记录 → 对应字段 `null` 并进入 `unknown`；有记录但全部落在窗口外 → 字段为 `0` 且不算 unknown（记录存在、窗口内贡献为零）；没有任何已闭合窗口 → 四类全为 `null`、`unknown` 为全部四类，即使存在打开的 `phase_start` 也不把进行中的时间冒充已闭合墙钟。
5. **打开状态**：该卡当前打开阶段等于本阶段时 `open:true`、`openSince` 为该 `phase_start.at`，否则 `open:false`/`null`。

报告 JSON 形状：

```json
{
  "ok": true,
  "card": "R-011",
  "ledger": "docs/timing/ledger.jsonl",
  "phases": [
    {
      "phase": "build",
      "wallMs": 600000,
      "agentActiveMs": 240000,
      "humanWaitMs": 60000,
      "toolGateMs": 60000,
      "unknown": [],
      "open": false,
      "openSince": null
    }
  ]
}
```

不自动推断代理活跃或人等待。当前由人或 agent 显式 `log`；未来 DSH 或其他宿主适配器可把其事件转换成同样的 `interval` 行写入/导入本账本，不改 `report` 与账本格式。本版不含适配器。

## 4. 图 1 · 数据流

```mermaid
flowchart LR
  A["人 / agent"] -->|start / stop| T["tools/timing.mjs"]
  B["显式区间 log<br/>agent_active · human_wait · tool_gate"] --> T
  C["exec -- <command><br/>spawnSync + 真实起止时间"] --> T
  T -->|校验后只追加一行| L["docs/timing/ledger.jsonl"]
  L --> P["lib/timing.mjs report<br/>按 card/phase 分组 · 并集 · 裁剪"]
  P --> R["JSON / 文本<br/>四类时间 + unknown + open"]
  X["DSH 会话事件 / 其他宿主（本版不接）"] -.->|未来适配器写同格式| L
```

## 5. 图 2 · 阶段开关

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> Open: phase_start --at
  Open --> Open: --at 不允许重复 start
  Open --> Closed: phase_end --at >= start.at / 闭合窗口计入 wallMs
  Closed --> Open: 同卡同阶段再次 start（追加新窗口）
  Open --> [*]: 报告 open=true / openSince，墙钟为 null
```

## 6. 错误码与证据边界

| 场景 | 退出码 | 错误码 |
|---|---:|---|
| 缺必填参数、未知子命令/参数、非法 card/phase/kind/id/时间格式、缺时区、exec 缺 `--`/命令 | 2 | `USAGE_INVALID` / `CARD_INVALID` / `PHASE_INVALID` / `KIND_INVALID` / `ID_INVALID` / `TIMESTAMP_INVALID` / `LABEL_INVALID` / `SOURCE_INVALID` / `EXEC_COMMAND_REQUIRED` |
| 账本不存在（仅 report 允许） | 0 | 返回 `phases:[]` |
| 账本畸形、截断、重复 id、时间倒序、无匹配 phase_end、未知 kind | 1 | `LEDGER_CORRUPT`（带行号） |
| 阶段已打开 / 未打开 / 阶段不匹配 / 时间早于打开 | 1 | `PHASE_ALREADY_OPEN` / `NO_OPEN_PHASE` / `PHASE_NOT_OPEN` / `TIME_ORDER_INVALID` |
| log id 重复且内容不同 | 1 | `ID_CONFLICT` |
| 写账本失败 / 读失败 | 1 | `LEDGER_WRITE_FAILED` / `LEDGER_READ_FAILED` |
| 账本写锁取不到 / 等待超时 | 1 | `LEDGER_LOCK_FAILED` / `LEDGER_LOCKED` |
| exec：落账失败 / 启动失败或信号 / 子进程非零 | 1 / 2 / 原码 | 落账失败优先，其次 2；否则保留子进程退出码 |

测试：`tools/test/timing.test.mjs` 11 条真实临时仓库测试（阶段开/关与未知、区间并集/窗口裁剪/多阶段、log 幂等/冲突、exec 退出码与真测量、非法输入与损坏账本、只追加与只读、用法；严格日历含 UTC 四位年归一化边界/截断行号/CRLF/非法 UTF-8、参数边界与空 `--cwd`/JSON 错误信封、存活持有者回拨 mtime 不被夺锁/超时竞争者只清自己的登记/子进程退出后 dead ticket 被忽略并清理/正常并发互斥）；既有 159 条不改，总 170 条。内部计时只在 `docs/timing/ledger.jsonl` 一行内追加；`report`/帮助不改文件，临时写锁在系统临时目录且正常释放，全部参与者退出后队列目录不残留。

## 7. 自用与后续

R-011 实现后用 `timing.mjs` 记录本版自身的真实 `build` 阶段与一次真实 `gate` 时长（`exec --label gate -- node tools/gate.mjs`），把生成的账本随实现提交入库；`agent_active`/`human_wait` 无来源保持未知。历史 R-001–R-010 不补算。

后续可选（未批准）：DSH 事件适配器、把计时快照归档、`trace` 展示、流程卡要求等，另立需求；不改变本账本只追加与未知语义。
