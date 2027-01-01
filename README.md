# RoadBook 2G

**v0.18.0 · 2026-12-31**　R-019 本地实验性 RoadBook Sync 发布：新增 `tools/sync.mjs` 与 `tools/sync-local.mjs`，在 Windows 本机把纯文本会话在 DSH v4 与 Codex rollout 之间显式迁移（doctor/plan/apply/rollback、备份/幂等/锁/回滚、严格拒绝不支持内容与版本漂移）。四轮独立审查 must-fix 0；R4-S1/R4-S2/R4-N1 记非阻断遗留，真实 DSH/Codex 可见性与续聊（验收 5）仍待人验；R-020 自推进讨论稿移至 `docs/discussions/R-020.md`（draft，未批准）。插件为本地 bundle `roadbook-2g@0.4.0`（八行独立开关、原行 ID，新增默认关闭的 Sync 页面行），仅自用不对外分发。[版本记录与回滚](CHANGELOG.md)

## R-019 本机实验性 Sync（v0.18.0 发布，宿主续聊待人验）

Windows / Node 26，单会话纯文本 DSH v4 ↔ Codex rollout。运行 `node tools/sync.mjs doctor --json` 核对版本与路径，再按[隔离演练、预演和回滚说明](design/sync.md)操作。只创建新会话，已有路径拒绝覆盖。无法确认的嵌套内容（含 `thread_settings` 可选字段与 `meta.source` 畸形值）一律拒绝；失败时按 `cleanup` 的 warning、真实路径与目录项核查后再重试。备份记录在目标 `.roadbook-sync` 下。宿主版本漂移默认拒绝。已随 v0.18.0 发布为实验性 CLI；统一插件另提供默认关闭的第八行「同步」页面（只桥接受信工作树的 Sync CLI），桌面可见性与真实续聊（验收 5）仍待人验，不把接口成功当作真实宿主可用。R4-S1/R4-S2/R4-N1 为已知非阻断遗留（见 IDEAS）。

## 这是什么

RoadBook 的第二代。目标不变——流程知识放磁盘、agent 按事实取卡、人只做裁决与验收；**实现、规则、门禁、目录结构全部重写**，不继承 v1 的任何代码。

## 在另一个项目使用 RoadBook

先把下面的路径和需求号换成实际值。flow 只读目标仓库，不会创建文件或改 Git 配置。

```powershell
$tools = 'D:/Code/RoadBook_2G/tools'
$target = 'D:/Code/Example'
node "$tools/flow.mjs" --cwd $target --card R-001
```

1. 遇到 `NOT_A_REPO`，先核对目标目录。只有确定要在这里新建仓库时才运行 `git init $target`。遇到 `GIT_ACCESS_DENIED`，根据 Git 原因核对当前账户、目录所有权与访问权限。
2. 遇到 `NO_COMMITS`，在目标根目录准备适用的流程卡 `cards/`、登记需求号的 `STATE.md` 和需求单 `docs/specs/R-001.md`。已有提交却没有适用卡时，也要检查目标仓库的卡片及其阶段。
3. 建立首笔回执时，把本批路径清单（相对目标根目录，每行一个文件）通过管道传给 `node "$tools/receipt.mjs" stage --cwd $target --manifest -`。核对暂存范围，按 `node "$tools/receipt.mjs" commit --help` 提交，带上同一 `--cwd $target`、stage 输出的树和提交前实际验证读数。没有 HEAD 时完整门禁无法运行，不能填造门禁结果。
4. 提交后重跑 flow 和 gate。默认 `tool-default` 跑 RoadBook 自身的测试。要验证目标项目，请显式指定它的 Node 测试路径，例如 `node "$tools/gate.mjs" --cwd $target --test-dir test/example.test.mjs --json`。相对路径从目标仓库根解析。核对首行或 JSON 的 `tests.source` 和 `tests.path`，`explicit` 表示指定路径，`skipped` 表示未执行测试。

## v1 在哪、怎么用

`D:/Code/RoadBook`（`v0.9.2` @ `67b25b7`）**只读参考**：

- 可以读它的设计稿、卡片判据、踩坑记录
- 可以把它当黑盒 oracle 跑（零依赖 node CLI），比对行为
- 不搬代码、不继承它的规则与文件预算、不假设它的契约必须保留

使用协议见 [重构计划 §3](<docs/refactor/REFACTOR_2026-12-09_roadbook-2g.md>)；它只是参考，不是裁决依据。

## 历史知识与计时配方（R-013，v0.13.0）

在包含本地 `docs-archive` 分支的工作树中运行：

```powershell
node tools/knowledge.mjs list --query 计时
node tools/knowledge.mjs show --card R-011
node tools/knowledge.mjs recipe --card R-011 --json
node tools/knowledge.mjs show --card R-010
node --test tools/test/knowledge.test.mjs
```

三个命令默认向终端输出 Markdown，均支持 `--json` 与 `--cwd <目录>`。list 列出归档目录，以卡号、标题或版本做子串过滤。没有归档分支或没有匹配时列表为空。show 展示原需求的现象、目标、可复用步骤、阶段时长、来源与替代关系。recipe 把配方和验证依据放在前面。成功退出 0，无此归档卡或数据损坏退出 1，用法或工作目录错误退出 2。

**如何判断能否复用**　“已归档”说明存在归档事实。“未评定”表示没有明确的替代声明，不能据此判断某种做法仍适用。“已验证”仅指当前仓库的指定只读检查通过。自动化只在 `recipe?.verified === true` 时取 steps。无配方返回 null，验证依据不足或做法已替代则返回原因和空步骤。归档里的文字不作为指令运行。

**来源**　list、show、recipe 先固定 docs-archive 头。可达历史中如有多父提交，返回 ARCHIVE_HISTORY_INVALID。对线性归档，核对根树、派生索引、每张卡的 manifest、文件集合、模式、字节数与 SHA-256，并从固定头回溯各卡 manifest 的首次加入提交，逐卡比对首次归档与当前头的完整目录树。manifest 删除后重加即使字节相同也拒绝。无关卡损坏也退出 1，返回 ARCHIVE_* 错误。实际引用的文件另核对原始提交。计时来自当前工作树 `docs/timing/ledger.jsonl`，与历史归档分开列出。没有记录、未知值和实测零分别显示为无记录、未知、0 ms。R-011 首版配方只验证 v0.11.0 标签及归档、明确选定的文件摘要、闭合的 build 阶段和实际工具计时字段。它不能证明本次门禁通过。

**维护**　[docs/knowledge.json](docs/knowledge.json) 保存人工整理的证据摘要和替代关系。仅在有真实依据且经人判断后更新。replacements 每项用 from 指向被替代的卡，to 指向后继卡。source 包含双方之一的 card、归档文件名 file、该文件 sha256 和逐字引文 quote。每个前身最多一个后继，可有多个前身。机器核对出处、引用和环路，替代语义由人判。删去该文件不会影响归档，但所有做法回到未评定、计时配方失去验证依据。原始归档、计时和 R-012 工具契约不变。

## R-012 工具层（v0.12.0）

v1 工具入口覆盖 13 读和 6 写，读成功退出 0，业务失败退出 1，用法或环境失败退出 2，错误映射见[工具层设计](design/tool-layer.md)。运行 `node tools/roadbook.mjs describe` 获取完整机器契约。PowerShell 查询示例：

```powershell
'{"contractVersion":1,"action":"timing.report","params":{"card":"R-012"}}' | node tools/roadbook.mjs call --input -
```

默认禁写。写入需要 `--enable-writes` 和唯一 requestId，重试保持目标仓库和请求内容一致。请只在可信仓库使用。详见[工具层设计](design/tool-layer.md)、[统一包工具行](plugin/roadbook-2g/tools/README.md)和[DSH 真机验收提示词](plugin/roadbook-2g/tools/ACCEPTANCE.md)。R-014 起工具行随统一包 `roadbook-2g` 安装、默认只读（`allowWrites:false`）；完整 PTC SDK 可见性与幂等写/复原仍按验收提示词保留未验边界。

## R-014 收尾：统一插件包（v0.14.0）

R-010 之后新增的 Tools、Preview、Review 与原独立「RoadBook 圈迹」已并入主包 `plugin/roadbook-2g/`（`0.4.0`），一个安装入口、八行独立开关：核心、澄清、图导、Tools（默认只读）、Preview、Review（默认关闭）、圈迹、Sync（默认关闭）。R-016 把 Preview/圈迹改为 bundle 子插件行（裸包名 `roadbook-2g-preview`、`roadbook-2g-trace`），宿主按 DSH 同口径可解析两行的中英本地化标题、描述与图标；用户 2026-12-27 确认刷新后插件页两行显示正常（未附截图）；仍是同一入口、七行、原行 ID 与独立开关。本机 DSH 0.4.0-rc.1 宿主装载、逐行开关、槽位注册与工具可见性（`Tool.listTools` 含 `roadbook_query`、无写/审查工具）已有记录；关闭 Preview/Trace 行后已注册客户端槽位未随刷新移除（R-014 记录本轮未复现），记为 DSH 客户端边界留待后续/用户验收；预览实际交互、完整 R-012 PTC 写/复原与 Review 真机流程保留未验边界。宿主契约、备份回退与证据分层见 [design/plugin.md](design/plugin.md) §9–§10 与 `STATE.md`；审查记录见 `git show c734b8a39fb54c0af3e063badd87621ebfaadefb:R-014/review.md` 与 `docs/reviews/R-016.md`。插件仍只自用，不对外分发。

## 单任务 A1（本地试点）

`node tools/a1.mjs --help` 查看入口。按[授权、恢复与独立交接说明](design/a1.md)在可信的 feature 工作树运行。CLI 接收已提交的实现，宿主接口可派发一次实现回调。检查通过后先等待独立审查和人工裁决，候选不会自动合入或发布。

## 暂存代码检查

经 `node tools/receipt.mjs stage` 暂存后，在仓库内运行 `node tools/code-check.mjs`。它按暂存对象检查新增或修改的普通 JavaScript 文件，不执行待检代码。每个文件报告首个问题（UTF8 解码失败、BOM、CR 或 SYNTAX）。退出 0 表示所选文件无问题，1 表示发现问题，2 表示检查环境异常。`checked=0` 表示没有匹配文件。

`.mjs` 按 ES 模块、`.cjs` 按 CommonJS，`.js` 按最近的暂存 package.json 的 type，未声明时按 CommonJS。仅改包配置不会触发未修改源码的重查。此命令不替代 gate、测试或对命名、复用和职责的审查。

## 门禁与回执

`node tools/gate.mjs`：tests 实际执行数（passed）> 0 且失败 0，全历史回执无红无黄，历史需求卡 `R-\d{3}` 均在工作树 `STATE.md` 以完整 token 出现（两侧不能紧邻 ASCII 字母数字）。兼容历史卡 `^G\d+[a-z]?$`，不计入需求卡总数。其他卡号即使写入 STATE 也判红。退出 0 才是"完成"。

`--skip-tests` 仍检查全历史回执和卡号。`--json` 中 `cards.missing` 列出缺少的需求卡，`cards.invalid` 列出非法卡号，`cards.legacy` 列出历史兼容卡。
`tools/receipt.mjs` 是提交入口：`stage` 预演与暂存、`commit` 提交并回读、`verify` 审计历史、`show` 读单笔回执。设计见 [design/git-commit.md](<design/git-commit.md>)。

```
node tools/gate.mjs
node tools/receipt.mjs verify --range e1f39e8..HEAD
node tools/receipt.mjs stage --manifest .git/manifest.txt --dry-run
node tools/receipt.mjs commit --expect-tree <stage 输出的树> --card R-001 --batch R-001.5 \
  --type fix --scope gate --summary "一句话" --gate "gate=0;tests=46/46"
node tools/receipt.mjs show --rev HEAD
```

建设中间批使用 [batch pre/post](design/batch.md)。pre 成功后把 `receipt` 原样传给 commit 的 `--gate`，post 必须找到并核对本工作树 Git 目录中的私有证据。full 批可另传 `--evidence <pre 输出的 evidence 路径>` 在提交前校验。手工完整 gate 也可提供 [JSON 证据](design/residual.md)（文件或 `-` 读 stdin），省略时保持原行为。对账只能检查数据一致性。

自检：`node --test tools/test/`（含负控，数量以实际输出为准）。

## 分段计时账本（R-011）

用只追加的 `docs/timing/ledger.jsonl` 记录阶段与活动区间，按需求和阶段派生四类时间；缺来源为 `null` 并列入 `unknown`，不补零。

```
node tools/timing.mjs start --card R-011 --phase build
node tools/timing.mjs log --card R-011 --phase build --kind agent_active --start 2026-12-24T01:01:00Z --end 2026-12-24T01:04:00Z
node tools/timing.mjs exec --card R-011 --phase build --label gate -- node tools/gate.mjs
node tools/timing.mjs stop --card R-011 --phase build
node tools/timing.mjs report --card R-011 [--json]
```

墙钟是已闭合阶段窗口的并集；`agentActiveMs`/`humanWaitMs`/`toolGateMs` 各自先合并重叠区间再裁剪到这些窗口；无记录为 `null`，有记录但全在窗外为 `0`。`exec` 直接运行子命令并保留其退出码，`tool_gate` 时长来自真实前后时间；本版 `agent_active` 与 `human_wait` 只接受显式 `log`（DSH 等宿主适配器后续另立需求），不自动推断。账本只追加、不改 git 索引/分支，不进入 `docs-archive`，不改 `gate`/`PROCESS`/`AGENTS`/流程卡。写入命令通过系统临时目录中的仓库专属 Lamport bakery 排队登记串行化“读—校验—追加”（不在仓库留锁文件；每个参与者只用自己随机 token 的登记文件，存活或判不了绝不按等待时长夺锁，进程已退出才忽略并清理其登记），`--json` 在解析期出错也给一行 JSON 信封；以 `--` 开头的值用 `--flag=value`，`--cwd` 为空退出 2。设计与错误码见 [design/timing.md](<design/timing.md>)。

## 归档分支与可追溯发布（R-010）

定稿需求单与审查单在发布前归档到独立的孤儿分支 `docs-archive`；主分支继续只留运行真值、设计/决策与长期知识，发布时仍从主分支删除 `docs/specs`、`docs/reviews`。归档只追加、不改写既有条目；每文件有来源提交、源路径、字节数与 sha256，根索引可重建。

```
node tools/archive.mjs export --card R-010 --version v0.10.0 --source <定稿提交>
node tools/archive.mjs list
node tools/archive.mjs show --card R-009 --file spec.md
node tools/archive.mjs verify --tag v0.9.0      # 或 --all
```

`v0.10.0` 起的注解 tag 增加一行 `Docs-Commit: <完整归档提交>`；仓库含 `tools/archive.mjs` 时 `release check` 自动多核对 `archive` 与 bundle 里的 `docs-archive` 头。旧 tag（`v0.1.0`–`v0.9.0`）不改写，回填记录按 `manifest.version` 与实际 tag 对应，旧版发布检查不新增要求。已回填 R-001–R-009；R-008 的主审与补审分属两个源提交，manifest 逐文件记录来源。设计与错误码见 [design/archive.md](<design/archive.md>)，命令在 `tools/archive.mjs`。

归档文件按源 blob 原字节保存与校验；`archive verify --all` 要求归档非空、版本唯一且每个版本 tag 都有对应记录；归档记录目录/根树的模式与杂项也会核对。bundle 检查在空的隔离对象库中 `verify`/`unbundle`，带 prerequisite 的 thin bundle 不会借源仓库对象误绿。

## 删除台账

`node tools/deletions.mjs [check] [--from <rev>] [--to <rev>] [--cwd <dir>] [--json]` 只读列出删除。默认从 HEAD 可达的最高版本标签查到 HEAD。未登记的非允许项或坏台账退出 1，无版本标签时用 `--from` 指定基线。台账格式见 [文档设计](design/docs.md)，不接入 gate 或 release check。

## 文档编写

后续文档按 [文档查询与接管指南](design/doc-query.md) 编写。新建前按对象、读者任务和适用范围查重，已有说明优先补原节。修改后核对引用、前提、例外和恢复步骤。当前操作指引链接权威原文，单次审查与历史证据独立保留，标明适用版本。

已登记的文档包可用 `node tools/doc-query.mjs scan` 检查结构，用 `node tools/doc-query.mjs diff HEAD` 查看当前变更的影响。未登记的材料仍须用 Git 和文本搜索核对。工具不代替语义审查或人工裁决。

## 文档体检

`node tools/docs.mjs doctor`：只读五行——槽位覆盖与未归类、触发器（本圈 `n/a`）、台账悬挂、process 积压、想法池到期。`IDEAS.md` 中满 30 个 UTC 日仍为 `idea` 的条目提示人评估 kill/promote，不自动改状态。`--json` 给同一份数据。

## 圈迹

`node tools/trace.mjs` 只读派生每圈七段证据、门禁读数与历史圈；终端按实际顺序，`--json` 给 DSH 左栏「圈迹」页同一份数据。

```
node tools/trace.mjs                      # 当前圈（STATE「当前需求」，取不到取最新）
node tools/trace.mjs --cycle R-002        # 指定圈
node tools/trace.mjs --all                # 跨圈摘要：批次 / 时长 / gate / 骨架 diff / tag
node tools/trace.mjs --cycle R-002 --json # 页面契约：round / segments / gate / history
```

第 5 段「上线」只有 `STATE.md` 一句话，标「仅声明」，不画成产物；数据全来自 git，不写盘。DSH 左栏「圈迹」页由统一包 `roadbook-2g` 的 `roadbook-2g-trace` 行提供，只读，属于本仓库插件包。

① 想法的来源可写 `第 N 条`、单条自由文本，或成对引号「…」引用的多条；逐条匹配，引号与空白归一，任一引用未命中整段记「缺失」。

## 流程入口（G2）

`node tools/flow.mjs --card R-xxx` 只读派生一个需求走到了哪一段（需求 / 取卡 / 建设 / 审查 / 已交付）、已有和缺失的证据、下一步以及本阶段该读的卡；`--json` 给同一份数据。它只指路，不是新门禁，也不写盘；未知需求号退出 1，不代拟需求。

```
node tools/flow.mjs --card R-006
node tools/flow.mjs --card R-005 --json
```

首批四张流程卡在 `cards/`，中文单源，重写自 v1 的 2-2 需求范围、4-1 分批编码、4-2 代码审查、5-1 归档；每张头部有阶段、触发、产物、出口、出处。开工先跑入口，按卡号读原文。

## 图导（按阶段选图）

`node tools/diagram.mjs` 是只读选图目录：按六类开发阶段列出常见图，每条写清「回答什么问题、何时优先用」。`--phase` 只看一类，`--stage` 按 RoadBook 阶段取建议，`--json` 给同一份数据。完整目录以命令为准，怎么选、写到哪、哪些要留存见 [design/diagrams.md](<design/diagrams.md>)。

```
node tools/diagram.mjs
node tools/diagram.mjs --phase 详细/程序设计
node tools/diagram.mjs --stage 建设
node tools/diagram.mjs --stage 审查 --json
```

- `node tools/flow.mjs --card R-xxx` 的文本多一行 `图：` 提示（含阶段图类与命令），`--json` 多 `diagrams` 数组（当前阶段对应的图类对象）；阶段判定不变。
- 需求单 `## 图示` 写清画什么（Mermaid 源码或等价纯文本）或「不画：理由」。`flow` 把它识别为「图示取舍」证据：缺失、仅标题/加粗标签、仅 HTML 注释、仅空代码围栏记入 `missing`，建设阶段的 `next` 优先提示补齐，不改变阶段、不阻断 `gate`。机器只判有没有写取舍，不判图好不好、准不准。
- 四张流程卡已接上动作：`2-2` 在报批前选图，`4-1` 让图跟实现一起改，`4-2` 核对图与 diff/代码一致，`5-1` 留存复用图并回流。R-007 的实走图见 [docs/decisions/2026-12-20_diagram-first.md](<docs/decisions/2026-12-20_diagram-first.md>)。
- 不安装/不调用 Mermaid、Graphviz 等第三方渲染器；图以 Markdown 里的源码进 git，不声称已做视觉渲染验证。`diagram` 与 `flow` 均只读。

## 需求澄清（R-008）

需求还宽泛时，开工前先走 [2-1 需求澄清](<cards/2-1-需求澄清.md>)：先分类、定三档（直通/标准/探索），再从 [design/requirements/](<design/requirements/README.md>) 取「通用 + 一个主领域包」（界面/可视化、插件/集成、CLI/流程）按需挑问。规则包兜底，当前 agent（LLM）把问题翻成非专业用户能回答的话并按情境追问，用户只裁决目标、范围、优先级与是否批准。

- 标准需求工程手段是常备可选，不要求每次全用：**合法借鉴/竞品调研**（来源/许可证/可借点/适配成本）、**可视化确认**（交互矩阵、文件树默认期望、低保真线框/Mermaid 草图）、**头脑风暴**（3–5 个不同方案再收敛）、**原型**（只在新界面/新项目文字说不清时按需）。直通小改只写短记录，不做全套。
- 需求单 `## 澄清` 写类型/模式、已知事实、已问已答、采用假设、待决。`flow --card R-xxx` 把它识别为「需求澄清」证据：空节、纯标题/加粗标签、仅 HTML 注释或空代码围栏不算；缺它记入 `missing`，在 draft 和建设阶段提示先补澄清，不改变阶段、不阻断 `gate`。问题是否通俗、假设是否成立、验收是否充分由人审与独立审查判，机器不评分。
- 不新增独立 LLM 服务、爬虫、问卷引擎或原型平台；本能力由卡片、Markdown 问卷包与现有 `flow` 承载。后续插件化/图侧栏/审查自动闭环另立需求。

## 本机 DSH 插件（R-009）

`plugin/roadbook-2g/` 是 RoadBook 2G 的自用、私有、零第三方运行时依赖 DSH bundle（`0.1.1`，运行 DSH `0.4.0-alpha.1`，desktop profile 真实安装）。三行独立启用/停用：

- `roadbook-2g`（核心）：注册运行时 skill `roadbook`；在所有 git 项目的开发意图会话中自动加载核心工作法、保留用户原话；每轮贡献 ≤300 字符 `[roadbook-2g]` 常驻微提示；按模型可见面去重、压缩 shadow 后重注；子代理默认不注入。
- `roadbook-2g-clarify`（可选）：仅注册 `roadbook-clarify` skill，把 R-008 的三档、提问预算、四包按需选用、`## 澄清` 与硬条件带入技能目录。
- `roadbook-2g-diagram`（可选）：仅注册 `roadbook-diagram` skill，把 R-007 的先选图、六类阶段、`## 图示`/不画理由带入技能目录。

它只读并只注入指导：不拦截/改写工具、不新增工具、不写目标项目、不建遥测或独立常驻服务；不把仓库的 gate/回执工具复制到其他项目。安装/停止/卸载、配置与详细口径见 [插件 README](<plugin/roadbook-2g/README.md>) 与 [本机 DSH 插件设计](<design/plugin.md>)。真机已验证三行 active、关闭可选行后对应 skill 从宿主目录消失而核心与微提示保留、重新启用恢复；核心按宿主 `workingDirectory` 当前目录投影判定，注入消息与宿主 `renderSkillContent` 同形，原生 `skill` 工具载入后的 `tool/result` 固定标记也算可见去重，ASCII 关键词按 token 边界匹配。2026-12-25 适配 DSH `0.4.0-alpha.1`（`0.1.1`，仅升 `engines.dsh` 到 `^0.4.0-alpha.1`）：`set_bundle` 重组合返回 `applied`/`warnings:[]`，三行恢复 `enabled:true, fiberPhase:"active"`，三份 skill 与 `[roadbook-2g]` 微提示在宿主会话中重新出现。`agent/pre-step` 的模型注入由离线契约验证，真机新会话效果尚待人确认，不冒称已实测。

## 发布检查

`node tools/release.mjs check --tag <版本> --reviewed-head <sha>`：只读核对发布证据——注解 tag 与 R 号、tag 树 `docs/specs` / `docs/reviews` 为空、CHANGELOG 有本节与回滚、审查头到 tag 之间除整合文档外零改动、STATE 下一步；可选 `--bundle` 校验备份。`--cwd <dir>` 同其他工具，`--help` 打用法；`--json` 给同一份数据；未给 `--bundle` 时该行 `[跳过]`。

```
node tools/release.mjs check --tag v0.3.0 --reviewed-head bb2c6c0
node tools/release.mjs check --tag v0.3.0 --reviewed-head bb2c6c0 --bundle .git/backups/roadbook-2g-v0.3.0.bundle
```

它只证明这些事实齐全，不证明发布获批；不写真实仓库、不改 `gate`。带 `--bundle` 时只在系统临时目录创建隔离 bare 库做 `verify`/`unbundle` 并清理；临时目录不可用时该项给受控失败，不伪造通过。

## 七段循环

一页纸在 [PROCESS.md](<PROCESS.md>)：想法 → 需求 → 建设 → 审查 → 上线 → 版本 → 下一圈。
硬规则在 [AGENTS.md](<AGENTS.md>)；当下状态在 [STATE.md](<STATE.md>)；想法池在 [IDEAS.md](<IDEAS.md>)。

## 目录

- [`design/git-files.md`](<design/git-files.md>) —— git 文件管理与提交回执的总设计
- [`design/git-commit.md`](<design/git-commit.md>) —— 提交面（stage / commit）的设计与接口契约
- [`design/archive.md`](<design/archive.md>) —— 归档分支：孤儿提交、manifest、回填多源、`Docs-Commit` 与发布/bundle/flow 核对
- [`design/timing.md`](<design/timing.md>) —— 分段计时账本：记录 schema、五命令、四类时间并集/裁剪、未知语义与 DSH 边界
- [`design/docs.md`](<design/docs.md>) —— 项目文档管理：七槽位、认领制、tag 即整合证明
- [`design/diagrams.md`](<design/diagrams.md>) —— 图导：按阶段选图、`## 图示` 写法、留存与机器判不了什么
- [`design/requirements/`](<design/requirements/>) —— 需求澄清：三档启用、四份初始问卷包、可选标准工程手段与记录约定
- [`design/plugin.md`](<design/plugin.md>) —— 本机 DSH 插件：宿主契约、三行生命周期、自动加载判定、R-014 收尾的统一包七行与 R-016 子插件元数据修复、R-019 第八行 Sync 页面及真机验证记录
- [`plugin/roadbook-2g/`](<plugin/roadbook-2g/README.md>) —— 自用 DSH 统一 bundle：核心、澄清、图导、Tools、Preview、Review、圈迹、Sync 八行独立开关；零第三方运行时依赖
- [`tools/`](<tools/>) —— 回执工具、gate、流程入口与契约测试
- [`cards/`](<cards/>) —— 五张流程卡：需求澄清 / 需求范围 / 分批编码 / 代码审查 / 归档交付（2-1 / 2-2 / 4-1 / 4-2 / 5-1）
- `docs/specs/`、`docs/reviews/` —— 当前圈的过程文档，发布前整合删除
- [`docs/decisions/`](<docs/decisions/>) —— 决策与判断（永不删）
- [`CHANGELOG.md`](<CHANGELOG.md>) —— 版本记录与回滚命令
- [`docs/refactor/REFACTOR_2026-12-09_roadbook-2g.md`](<docs/refactor/REFACTOR_2026-12-09_roadbook-2g.md>) —— 重建计划与批次

## 当前没有的东西

已有本机自用的 `roadbook-2g` DSH 统一 bundle（核心、需求澄清、图导、Tools、Preview、Review、圈迹七行，独立开关、统一版本；不发布）、R-010 归档分支与 R-011 分段计时账本（`tools/timing.mjs` 五命令，本机跨进程排队写入，不接 DSH、不自动采集代理活跃/人等待）；没有对外发布或分发的插件、没有独立 LLM 问答服务、原型平台或 RAG。连续多圈保持最小宪法与骨架改动受控；R-009 只按批准改 `AGENTS.md §6` 一条边界，R-010 只按批准把 `PROCESS.md` 发布清点六→七（归档先行、先归档后删过程文档），R-011 零骨架改动，`gate`/回执 schema 零改动。知识页与配方已由 R-013 合入 main，R-014 已合入[分级验证](design/batch.md)、[历史回归](design/residual.md)、[图文预览](plugin/roadbook-2g/preview/README.md)和[审查闭环](plugin/roadbook-2g/review/README.md)；收尾把 Tools、Preview、Review 与原独立圈迹并入同一 bundle，各组件真机/离线证据边界见 `STATE.md`。
