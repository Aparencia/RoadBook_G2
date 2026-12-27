# R-012 稳定可复用工具层与 DSH PTC 接入

状态：approved（2026-12-25；用户「批准 R-012，按单建设」批准需求草稿）
来源：`IDEAS.md`「稳定可复用工具层」；用户 2026-12-25 在下一圈意图澄清中的选择
档位：L

## 现象

v0.11.0 已有 12 个 `tools/*.mjs` 命令，部分同名子命令（如 `receipt stage/commit/verify/show`、`archive export/list/show/verify`、`timing start/stop/log/exec/report`），JSON 输出形状、错误表达、退出码与写安全各不相同；旧的 `stage.mjs`/`commit.mjs`/`verify.mjs` 仍作为兼容入口存在。每增加一种工作流就再记一组参数和输出，程序化调用（尤其 PTC 程序）需要逐个适配，无法把一个动作的结果稳定交给下一段代码。

写操作更不统一：`timing log --id` 已顺序幂等，`archive export` 同源同版本可 `NOOP`，但 `timing start/stop`、`receipt stage/commit` 没有调用级幂等键，也没有跨崩溃的对账账本。进程在真实副作用与返回结果之间崩溃时，重试可能重复落账、重复提交或留下半完成状态。现有 `roadbook-2g` 本机插件只注入指导与 skill，不注册模型工具；DSH 的 PTC 模式只向模型暴露 `run_code`，已注册工具通过生成的 `tools.<name>` 在程序中调用，因此仅提供旧 CLI 还不等于接入 DSH。

## 目标

新增一个有版本、机器可读、可重复验证的统一程序入口与契约，覆盖除任意命令执行 `timing.exec` 之外的全部现有 RoadBook 工具动作：读动作直接可用；写动作必须显式开启写模式、携带调用方 `requestId`，并在重试、并发与进程崩溃后仍保持**恰好一次逻辑效果**。幂等记录只放仓库本地 Git 隐藏状态，不污染工作树、提交历史或归档。

新增一个独立、自用、可单独启停的本地 DSH 工具包，把同一契约注册为宿主工具：默认只注册只读工具，显式允许写时才注册幂等写工具。在当前运行的 DSH `0.4.0-alpha.1` 真实 PTC 会话中验证 `run_code` 可以调用只读工具，并在隔离临时仓库验证显式写开关与写幂等。旧 CLI 的人用行为与既有 170 条测试保持兼容。

## 验收

以下为可执行契约；除 `describe` 外统一经 `call`。业务/幂等/恢复失败退出 1，用法/环境失败退出 2，成功（含重放）退出 0；PTC 侧成功返回规范 JSON 对象，失败走宿主工具错误并保留稳定错误码信息。

1. **单一版本契约与完整目录。** `node tools/roadbook.mjs describe` 输出可机器解析的契约（`contractVersion: 1`），列出稳定的动作名、读/写类别、输入/输出 JSON Schema、错误码；仓库中保存同一契约的版本化文件（如 `tools/contracts/roadbook.v1.json`），运行时、测试与 DSH 工具包以它为准。规范动作恰覆盖下表 19 项（13 读 + 6 写）；旧 `verify`/`stage`/`commit` 作为 `receipt.*` 的兼容别名，不复制业务实现。未知动作、未知字段、类型错误、错误契约版本返回 `{contractVersion:1,ok:false,error:{code,message,...}}`，不执行副作用。v1 内动作名、参数/结果字段与类型、错误码语义稳定；破坏性变化只能升主版本。

   | 类别 | 规范动作 | 旧入口映射 |
   | :-- | :-- | :-- |
   | 读 | `gate.check` | `gate.mjs`（含 `skipTests`/`testDir` 参数；不把跳过测试报成发布充分证据） |
   | 读 | `docs.doctor` | `docs.mjs doctor` |
   | 读 | `flow.get` | `flow.mjs` |
   | 读 | `trace.get` | `trace.mjs`（当前/指定圈/全部） |
   | 读 | `diagram.get` | `diagram.mjs` |
   | 读 | `release.check` | `release.mjs check` |
   | 读 | `receipt.verify` | `receipt.mjs verify`；旧 `verify.mjs` 同义 |
   | 读 | `receipt.show` | `receipt.mjs show` |
   | 读 | `receipt.stagePreview` | `receipt.mjs stage --dry-run`；旧 `stage.mjs --dry-run` 同义 |
   | 读 | `archive.list` | `archive.mjs list` |
   | 读 | `archive.show` | `archive.mjs show` |
   | 读 | `archive.verify` | `archive.mjs verify` |
   | 读 | `timing.report` | `timing.mjs report` |
   | 写 | `receipt.stage` | `receipt.mjs stage`（非 dry-run）；旧 `stage.mjs` 同义 |
   | 写 | `receipt.commit` | `receipt.mjs commit`；旧 `commit.mjs` 同义 |
   | 写 | `archive.export` | `archive.mjs export` |
   | 写 | `timing.start` | `timing.mjs start` |
   | 写 | `timing.stop` | `timing.mjs stop` |
   | 写 | `timing.log` | `timing.mjs log` |

   `timing.exec` 是唯一明确排除项：它可以执行任意外部命令，RoadBook 无法通用判定或回滚外部副作用；保留旧 `node tools/timing.mjs exec` 供人直接使用，不进入统一目录、不注册为 PTC 工具、不承诺调用级幂等。

2. **统一调用信封与 CLI。** `node tools/roadbook.mjs call --input <file|-> [--cwd <dir>] [--enable-writes]` 从 stdin 或文件读一个 JSON 请求，stdout 恰一行 JSON；请求为 `{contractVersion:1, action, params, requestId?}`，`requestId` 规则 `^[A-Za-z0-9._:-]{1,128}$`，写动作必填，读动作可省略（若给则原样回显）。成功信封固定含 `contractVersion, ok:true, action, requestId, replayed:boolean, data`；失败信封固定含 `contractVersion, ok:false, action?, requestId?, error:{code,message,details?}`。诊断只写 stderr。`data` 的每个字段类型由 v1 契约定义，保留旧工具 `--json` 的全部语义信息；读失败/业务失败用稳定错误码，未知动作/非法请求/写未开启不得变成成功空数据。

3. **读动作等价且真正只读。** 在临时仓库对每个读动作通过新入口实跑：`ok:true`、退出 0，`data` 与直接调用对应旧工具 `--json`（或等价核心函数）的信息一致，差异只能是新契约明文定义的归一化字段；文本模式旧 CLI 不要求改。`describe` 与所有读动作不创建/修改工作树、索引、refs、账本或 `.git/roadbook-2g` 隐藏状态（`gate.check`/`release.check --bundle` 仅允许既有系统临时目录内行为）。未知需求号、账本损坏、发布事实不齐等原有失败仍为失败，不被吞成 `ok:true`。

4. **默认只读、显式写开关。** CLI 未给 `--enable-writes` 时写动作返回 `WRITES_DISABLED`、退出 1，仓库所有文件、索引、refs、计时账本与隐藏状态零变化；`describe`/读动作不需要开关。`--enable-writes` 只解除写门禁，不替代 `requestId`：缺失/非法 id 返回 `REQUEST_ID_REQUIRED`/`INVALID_REQUEST_ID` 且无副作用。DSH 工具包配置 `allowWrites` 缺省 `false`，此时宿主工具目录只有 `roadbook_query`，不存在 `roadbook_write`；显式设 `true` 才注册写工具（验收 8 真机验证）。

5. **写动作顺序重放与冲突。** 对六个写动作分别在临时仓库通过新入口实跑（显式写开关 + 唯一 `requestId`）：首次 `ok:true, replayed:false` 并产生与等价旧操作相同的逻辑效果；同 `requestId`、同动作、同规范化参数重试返回稳定成功 `data`、`replayed:true`、不再次产生效果；同 `requestId` 换动作或任一参数（含换 cwd 仓库）返回 `IDEMPOTENCY_CONFLICT`、不产生效果。幂等记录放仓库 Git 隐藏目录 `.git/roadbook-2g/`（经实际 git-dir 解析；不进入工作树/索引/提交，不随发布或 tag 备份），成功记录长期保留、不自动过期；隐藏状态损坏或身份不符时 fail-closed 报稳定错误，不静默忘掉键再执行。

6. **所有写动作的严格恰好一次与崩溃恢复。** 六个写动作各自有可复现的崩溃注入点：至少覆盖持久化意图之后、真实副作用过程中/之后但完成记录之前、完成记录之后。用独立子进程在注入点硬终止后，新进程用同 `requestId` 重试必须自动对账并正好完成一次逻辑效果，返回与成功执行等价的 `data`（`replayed:true` 可标示重放），不要求人工介入；再次重试不再有效果。各动作的“一次效果”按以下事实核对，均不得用“可能已执行”糊过去：

   - `timing.start`/`timing.stop`/`timing.log`：`docs/timing/ledger.jsonl` 中该请求对应的记录恰好一条（start/stop 也须有稳定关联，不生成第二个窗口/第二次关闭）；崩在落账中途不能留半行或损坏账本，旧记录前缀逐字节不变，后续普通 `report`/旧 `timing` 仍能读，其他并发计时写入不被吞。`timing.log` 保留调用方显式业务 `id` 的既有幂等/冲突语义；调用级 `requestId` 与业务 `id` 的映射写入契约文档。
   - `receipt.stage`：真实索引最终等于该清单对应的目标树/条目各一次；崩后重试不依赖已变的暂存残留，不把无关路径暂存或丢失；与旧 `stage` 的正常成功结果相同。
   - `receipt.commit`：仓库历史中该请求的提交恰好一个，父提交/树/回执/Gate/正文与旧 `commit` 同义，分支 ref 不重复前移；崩在对象已写但 ref 未更新或 ref 已更新但结果未记账均可从 Git 对象/ref/隐藏账本对账恢复。不得靠放宽 gate/回执判据或手写假回执实现。
   - `archive.export`：`docs-archive` 中该卡/版本恰好一条记录且只追加一次，返回首次创建的同一 `docsCommit`；崩后重试不产生第二个归档提交或改动其他卡；manifest 字节与旧工具同义。

   外部进程篡改了恢复所依赖的事实（例如手工改了索引/分支后与未完成意图冲突）时可失败关闭为 `RECOVERY_CONFLICT`，不得第二次执行或破坏证据；正常只有本层调用发生崩溃的仓库必须自动恢复。旧 CLI 直接调用不带 `requestId`，不属于调用级恰好一次保证，只保留原有行为与兼容性。

7. **并发与真实隔离。** 多进程同时使用同一 `requestId`：最多一个执行真实副作用，其余等待后重放同一结果或收到有界 `IDEMPOTENCY_IN_PROGRESS`，永不重复；活着的慢持有者不得被时间判死抢走，死亡进程的未完成请求可自动接管恢复。不同 `requestId` 的写按各动作原有语义串行/冲突（例如不同 id 的同卡 `timing.start` 只能一个成功，另一个得 `PHASE_ALREADY_OPEN`；不同 id 的 `timing.log` 各落一条）。全部测试只在真实仓库外的临时仓库写入，不能为测试污染真实 `docs/timing/ledger.jsonl` 或 refs；临时锁/状态清理有断言。

8. **独立 DSH 工具包、默认只读与 PTC 真机验收。** 新增自用本地 bundle（如 `plugin/roadbook-2g-tools/`），不修改现有 `roadbook-2g` 三行指导包的边界/测试，纯 Node ESM、无第三方运行时依赖。它提供两个固定宿主工具：`roadbook_query`（只读动作）始终注册；`roadbook_write`（六个幂等写动作）仅在配置 `allowWrites:true` 时注册。工具名称、描述、参数/输出由 v1 契约驱动，与 CLI 共用同一实现/校验，不另写一套业务逻辑；宿主工具按会话当前工作目录定位 RoadBook 仓库，不在 RoadBook 仓库或契约版本不兼容时返回稳定错误且不写任何东西。离线测试覆盖注册/开关/契约漂移；真机在当前运行 DSH `0.4.0-alpha.1`（desktop profile）安装并启用该新增可选包，保留既有三行：真实 PTC 会话由 `run_code` 程序调用 `tools.roadbook_query` 得到与 CLI 同义的规范 JSON；默认 `allowWrites:false` 时 PTC 生成 SDK 中不存在 `roadbook_write`；显式开启后在一个仓库外临时 RoadBook 仓库经 `tools.roadbook_write` + `requestId` 至少完成一次幂等写，重试同 id 不增行/不重复效果，随后恢复默认只读配置。证据（宿主工具列表/调用结果/宿主事件或等价可核验记录）写入审查单与 STATE；不得把离线 mock 说成真机。

9. **兼容、边界与文档。** 既有 170 条测试零删改仍绿；为可恢复性可重写旧写工具内部，但旧 CLI 正常成功/失败/回执/Gate 行为保持兼容；若必须改 `gate`/回执 schema 判据，按 `AGENTS.md` 红线单独一笔、人已批准、改前红改后绿且不得削弱任何旧判据。`timing.exec` 旧行为与 R-011 测试保持。不改 `AGENTS.md`、`PROCESS.md`、`cards/`、归档格式、既有插件三行；无网络、常驻服务、数据库、第三方依赖或 DSH 版本兼容外推。新增 `design/tool-layer.md`（契约、动作表、状态机、六写恢复协议、存储/锁/错误码、DSH 安装/启停/配置/回退与真机边界）、工具包 README、README 用法与测试计数；契约文件、CLI、插件和文档一致。

10. **证据与交付。** 新增测试用真实临时 git 仓库、真实子进程崩溃与恢复、并发压力及宿主形状离线夹具，覆盖正反控与失败路径；`node tools/gate.mjs` 退出 0 并贴真实输出、耗时；所有提交经 `receipt.mjs stage/commit`；独立只读审查清零 must-fix；按 R-010 流程归档定稿、注解 tag 带 `Docs-Commit`、bundle、干净副本、回滚演练、人明确放行后发布 `v0.12.0`。真机 DSH 验证若因宿主限制只能部分完成，必须把未验部分与实际证据分开报告，不能用离线测试替代真机声明。

## 非目标

- **不把任意命令执行纳入严格层**：`timing.exec` 不进统一入口/PTC；不尝试自动重放、回滚或推断任意外部命令副作用。新的统一目录不提供任意 shell/Node 代码执行动作。
- **不重写旧 CLI 的文本契约**：旧 `tools/*.mjs` 供人使用继续可用；新版本化契约只约束新入口与 DSH 工具返回的规范 JSON。旧 CLI 直接调用不自动获得 `requestId` 账本保证。
- **不改变流程裁决与证据门槛**：不把新工具层变成新 gate，不自动审批需求/审查/发布，不削弱回执、归档或发布检查；`STATE` 裁决区仍只由人或人当场裁后落笔。
- **不做通用工作流引擎/远程服务**：不新增数据库、守护进程、网络服务、云同步、第三方依赖、插件市场分发，不承诺其他 DSH 版本或非本机多用户；隐藏幂等状态不进入 Git 历史、归档、bundle 或迁移。
- **不增加 DSH UI/技能自动审批/工具自动调用**：只在当前 profile 加独立可选工具包并做真机验证，不做新侧栏页面、不改变模型权限体系、不由工具自动改 RoadBook 规则或发布。
- **不把幂等保证扩大到真实仓库外的副作用**：仓库内 Git 索引/提交/ref、计时账本与隐藏请求账可对账；外部 API、邮件、网络、进程外文件等任意效果不在保证内（因此 `exec` 排除）。

## 方案口径（采用假设）

- **入口/契约位置**：拟定 `tools/roadbook.mjs` 为唯一新程序入口，`tools/contracts/roadbook.v1.json` 为机器可读 v1 契约，`design/tool-layer.md` 为设计。动作名按验收 1 表；参数名采用旧 CLI 语义的 camelCase 映射（如 `dryRun`、`skipTests`、`reviewedHead`），具体每个参数/字段在 v1 契约逐个列出并以 schema 为准。`describe` 的稳定输出为 `{contractVersion:1, actions:[...]}`；`call` 信封按验收 2。
- **错误码基线**：统一错误含 `INVALID_REQUEST`、`UNSUPPORTED_CONTRACT_VERSION`、`UNKNOWN_ACTION`、`WRITES_DISABLED`、`REQUEST_ID_REQUIRED`、`INVALID_REQUEST_ID`、`IDEMPOTENCY_CONFLICT`、`IDEMPOTENCY_IN_PROGRESS`、`RECOVERY_CONFLICT`、`STATE_CORRUPT`、`NOT_ROADBOOK_REPO`；各动作保留旧业务错误码（如 `LEDGER_CORRUPT`、`PHASE_ALREADY_OPEN`、`ID_CONFLICT`）放入 `error.code`，新旧映射表写进契约/设计。退出码仅按验收总则 0/1/2，不照搬 `exec` 原码。
- **幂等存储与锁**：隐藏状态按实际 git-dir 放 `roadbook-2g/`，每请求一件持久记录，写临时文件+fsync+原子改名；记录含动作、规范化参数指纹、状态、已确定响应/恢复所需事实、所有者存活信息。请求键在仓库范围全局唯一；同 id 不同动作/参数冲突。释放/回收不可用固定可复用锁槽，优先复用或泛化 R-011 的 PID 存活 + 唯一登记思路；不得按过期时长夺活进程的权。记录不自动过期，仓库删除/`git gc`不影响 `.git/roadbook-2g`；因不在 bundle 中，换机/重建仓库后旧 id 不再保证重放，属已知本地边界。
- **实现自由度**：允许改写旧写工具内部为可原子提交/可对账（例如 `receipt.commit` 以可预先确定的 Git 对象/条件 ref 更新完成恢复，`timing` 以稳定请求关联和原子发布防半行）；不要求某一种 Git 管道或文件格式，只要求验收行为与旧外部兼容成立。不得引入第三方件。
- **DSH 包形态**：拟定新包名/目录 `plugin/roadbook-2g-tools/`，独立 `package.json`、`cordis.patch.yml`、Host 入口、locale/图标与 README；`engines.dsh` 以本次实装验证的 `0.4.0-alpha.1` 为目标并如实标注；默认启用但 `allowWrites:false`。安装/配置只通过 `plugin_manager`/profile 正常入口，保留回退为 disabling/removing 新行；不动现有 `roadbook-2g` 三行与原测试。PTC 工具名固定为 `roadbook_query`、`roadbook_write`；原生模式同样可见（默认只有查询），不单做 PTC-only UI。
- **真机证据可重复性**：临时 RoadBook 仓库可由当前仓库临时副本提供工具脚本与初始状态，不得把测试写操作落到真实计时账本；真实 PTC 会话的工具列表/调用结果/宿主事件如可读取则保存关键原文，判不了或读不到的明确写边界，至少要有真实工具执行产生的可观察结果（如临时账本唯一一行）。验证结束把 profile 的 `allowWrites` 恢复 `false`。

## 澄清

- 类型：CLI/流程（主）；插件/集成（次）；数据/存储（次）。
- 澄清模式：标准。启用：通用包、CLI/流程、插件/集成与数据/存储决策；未启用：合法借鉴/竞品调研（内部工具契约与当前 DSH 文档足够）、可视化确认、头脑风暴、原型（无新 UI，JSON/CLI 与宿主工具可文字定义并由测试判定）。

### 已知事实

- v0.11.0 于 2026-12-25 发布，当前 `main` `24bbf17`，归档 11 条、全量门禁 tests 170/170、receipts 118/118；旧工具清单及 `--help` 已逐项核对：`gate/receipt/commit/stage/verify/archive/release/flow/trace/docs/diagram/timing` 共 12 个 `.mjs` 入口。
- 本机运行 DSH `0.4.0-alpha.1`（`Runtime.getVersion`），profile `desktop`；已安装文档说明 PTC 根只把 `run_code` 公开给模型，所有可见已注册工具由生成 SDK 作为 `tools.<name>` 调用；当前会话是原生工具列表，PTC 真机验证需新 PTC 会话/宿主组合，不能把本机原生会话的工具目录当 PTC 证据。
- 现有 `plugin/roadbook-2g` 是纯 Node ESM、三行指导/技能插件，明确不新增工具；本需求新增独立包，故无需改其“只注入指导”的契约。
- 现有写动作中 `timing.log --id`、`archive.export` 已具备部分顺序幂等；`timing.start/stop`、`receipt.stage/commit` 没有调用级幂等；`timing.exec` 可执行任意子进程，是严格幂等的明确例外。

### 已问已答

- Q：下一圈先推进哪一项？→ A：R-012 稳定工具层。
- Q：首版操作面？→ A：统一全部现有工具。
- Q：稳定契约以什么形态交付？→ A：新增独立程序入口。
- Q：PTC-ready 做到哪一步？→ A：同时接入 DSH PTC，不再暂缓。
- Q：非幂等/高影响写怎么处理？→ A：全部写都做幂等封装。
- Q：PTC 接入形态？→ A：新增独立可选工具包。
- Q：按哪个 DSH 目标验收、是否允许改本机 profile？→ A：按当前 `0.4.0-alpha.1` 真机验收，允许安装/启用新增自用工具包做真实 PTC 会话验证。
- Q：崩溃时“可能已生效但未记账”要什么保证？→ A：严格要求崩溃后也能自动恢复恰好一次。
- Q：默认只读怎么落地？→ A：写操作显式启用才可用。
- Q：幂等记录放哪？→ A：仓库本地隐藏状态（如 `.git/roadbook-2g/`）。
- Q：任意 `timing exec` 怎么办？→ A：严格层排除任意 exec；保留旧 CLI，不进新入口/PTC。
- Q：旧写工具可改范围？→ A：允许重写内部实现，以行为/旧测试与新验收约束。

### 采用假设（默认）

- 19 个规范动作、信封、错误码、`requestId` 规则与隐藏状态路径按“方案口径”默认；旧别名归并到 receipt 规范动作。
- 写记录保留到仓库隐藏状态被人工清理；`requestId` 由调用方（人/自动化/模型程序）为每个逻辑意图生成；重试必须原样复用。读动作与 describe 不产生幂等记录。
- 新工具包默认启用但只读，写开关 `allowWrites` 缺省 `false`；`roadbook_query`/`roadbook_write` 命名与包名/目录为拟定默认，可在批准前调整，批准后冻结为 v1。
- 只保证当前仓库/本机/当前 DSH 0.4.0-alpha.1；外部命令副作用不保证，`timing.exec` 明确排除。

### 待决

- 无影响范围、验收或投入的待决；需求是否批准由用户裁决。实现细节（文件内部格式、锁/恢复具体编码、插件加载写法）由建设者按验收决定并交独立审查。

## 取卡

- `2-1 需求澄清`：多轮把宽泛的“稳定工具层”收敛为全工具统一、严格幂等、默认只读与真实 PTC；显式记录 `exec` 不可实现的边界与用户选择排除。
- `2-2 需求范围`：以 19 个规范动作表、六类写动作的“恰好一次效果”清单、新独立插件与当前宿主真机证据挡住“顺手加 UI/远程服务/重做门禁”等扩张。
- `4-1 分批编码`：预计先定契约/只读适配与负控，再做隐藏请求账与各写恢复（按可独立审查的小步），再做独立 DSH 包离线接入与真实 PTC 验证，最后文档/全量回归；每笔回执+gate。
- `4-2 代码审查`：重点审崩溃恢复与并发（真实 kill、副作用次数、索引/ref/账本对账）、旧判据未削弱、纯只读承诺、契约/插件漂移与真机证据边界。
- `5-1 归档`：定稿需求/审查单入 `docs-archive` 的 R-012，发布 v0.12.0 时保留 Docs-Commit、bundle、回滚与真机证据回写。

## 图示

**数据流图（回答：程序和 PTC 如何进入统一契约，读写与严格幂等边界在哪？）**

```mermaid
flowchart LR
  CLI["人/自动化 CLI"] -->|JSON 请求 --input| API["tools/roadbook.mjs<br/>v1 契约校验 + 默认只读"]
  PTC["DSH PTC run_code<br/>tools.roadbook_query / roadbook_write"] --> PLG["plugin/roadbook-2g-tools<br/>allowWrites 控制注册"]
  PLG -->|同契约/同实现| API
  API -->|读动作| CORE["现有只读核心与命令"]
  API -->|写动作 + 显式开关 + requestId| IDEM["幂等执行/恢复器"]
  IDEM <-->|意图/结果/对账事实| STATE[".git/roadbook-2g<br/>隐藏请求账"]
  IDEM -->|恰好一次效果| REAL["真实仓库状态<br/>ledger / index / commits / docs-archive"]
  CORE -->|只读派生| REAL
  OLD["tools/timing.mjs exec 任意外部命令"] -.->|不进严格层/PTC，保持旧CLI| EXT["外部子进程副作用：不保证"]
```

**状态图（回答：带 requestId 的写请求崩溃后怎样仍恰好生效一次？）**

```mermaid
stateDiagram-v2
  [*] --> Fresh: call(action, params, requestId)
  Fresh --> Rejected: 写开关关/非法/冲突
  Fresh --> Applied: 持久化意图→真实效果→持久化结果
  Fresh --> Prepared: 崩在意图之后
  Prepared --> Reconcile: 新进程同 requestId 重试
  Reconcile --> Applied: 按动作事实确认/补齐唯一效果并记账
  Reconcile --> Conflict: 外部事实冲突，fail-closed 不再执行
  Applied --> Replay: 同 id 同规范化参数重试
  Applied --> Conflict: 同 id 异动作/参数
  Replay --> Applied: 返回原 data，replayed=true，零新效果
  Conflict --> [*]
  Rejected --> [*]
```

**ER 图**：不画。理由：不使用数据库；隐藏请求账是仓库本地文件记录，其状态/恢复事实已在 DFD、状态图与验收 5–7 说明。

**类图 / 对象图**：不画。理由：契约与六个写恢复协议是主要结构，不依赖继承/对象协作层次；实现可自由重构。

**部署图**：不画。理由：全部在本机 Node 进程与一个可选 DSH Host 包内，经本地文件系统/Git 协作；无远程服务或集群拓扑。
