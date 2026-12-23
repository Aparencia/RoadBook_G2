# R-010 归档分支与可追溯发布

状态：approved（2026-12-23；用户「可以 按照推荐」批准推荐方案：只做归档分支与可追溯发布，回填 R-001–R-009，只收定稿需求单、审查单与清单/索引）
来源：`IDEAS.md`「归档分支与可追溯发布」
档位：L

## 现象

截至 v0.9.0（tag 指向 `06b41f6`），每个需求发布时都把定稿需求单和审查单从主分支删除。文件靠 git 历史仍可追回，但没有稳定入口：每查一次都要先知道该找哪个提交，主分支若保留它们又会让过程文档越积越多。R-008 的最终证据还分布在两个提交：需求单与主审单在 `e34fd7e`，补审单在 `14f64fd`，先删后补的发布过程使单一“发布前一个提交”取不齐最终材料。当前也没有任何记录把归档材料与发布提交、软件版本绑定起来。

## 目标

在独立归档分支 `docs-archive` 为每个需求保留一份不可变归档：定稿需求单、全部定稿审查材料、带校验和的清单，以及可重建的根索引。主分支继续只留运行真值和长期知识，发布时仍从主分支删除 `docs/specs`、`docs/reviews`。新版本的注解 tag 通过 `Docs-Commit` 指向归档提交，只读校验能核对 tag、归档提交、源文件与发布证据；旧 tag 不改写、仍按旧规则通过。

## 验收

以下命令在仓库根执行；业务不符退出 1，用法或环境错误退出 2，成功退出 0。

1. **历史回填完整。** `node tools/archive.mjs list --json` 列出 R-001 至 R-009 共 9 条记录；每条有版本、文件清单、逐文件 `sourceCommit` / `sourcePath` / `sha256` / `bytes`。`node tools/archive.mjs verify --all` 退出 0；`node tools/archive.mjs show --card R-009 --file spec.md` 与 `git show docs-archive:R-009/spec.md` 均逐字节等于 `git show cbd92be:docs/specs/R-009.md`。R-008 的归档含主审单与补审单，分别与 `e34fd7e:docs/reviews/R-008.md`、`14f64fd:docs/reviews/R-008-addendum.md` 一致；需求单与 `e34fd7e:docs/specs/R-008.md` 一致。确实没有源文件的条目录为“缺失”并退出 1，不伪造内容；本仓库现有 9 圈均有材料，应全部通过。
2. **主分支和工作树无副作用。** 在一个临时仓库执行 `export` 前后 `git status --porcelain` 均为空，主分支 HEAD、主分支树、HEAD 所指分支和仓库内文件清单不变；仅新增或前移 `refs/heads/docs-archive`，归档分支首个提交无父提交，后续提交只以归档前一个提交为父。同一输入重复 `export` 返回 `NOOP` 且归档 ref 与提交数不变。
3. **冲突与篡改可判。** 同需求已归档但版本、源或文件内容不同时，`export` 退出 1 并给 `ARCHIVE_CONFLICT`，不改归档 ref、不覆盖已有条目；归档文件、manifest、索引被改动或校验和不符时 `verify` 退出 1；缺归档 ref、记录、索引或 `Docs-Commit` 时返回明确错误，不以空结果冒充成功。`export` 不要求主工作树干净，但只要归档分支正被任一工作树检出就拒绝并保持现场。
4. **新发布证据闭合。** `export --card R-010 --version v0.10.0 --source <定稿提交>` 生成 R-010 归档提交；发布提交的注解 tag 含一行 `Docs-Commit: <40 位归档提交>`，且 `v0.10.0` 的 tag 树中 `docs/specs`、`docs/reviews` 仍为空。`node tools/release.mjs check --tag v0.10.0 --reviewed-head <审查头> --bundle <备份>` 除既有六项外新增并全绿 `archive` 项；`archive` 核对归档提交属于 `docs-archive` 历史、记录版本等于 tag、每个归档文件与它记录的源提交和源路径逐字节一致、清单与根索引一致。bundle 不含 `refs/heads/docs-archive` 或该分支头不包含 `Docs-Commit` 时红。
5. **旧行为不回归。** `v0.1.0`–`v0.9.0` 的 `release.mjs check` 不加新检查、不要求改写旧 tag，历史检查仍通过；原有 132 条测试不修改仍绿。新增契约测试至少覆盖：读取/列表/显示、回填多源、孤儿与追加、幂等、冲突、归档分支已检出拒绝、主树/索引只读、来源缺失、无源文件、校验和篡改、manifest/索引篡改、`Docs-Commit` 缺失/不可达/指向旧提交、源提交不是 tag 祖先、记录版本不符、bundle 缺 ref/旧头，以及旧 tag 兼容；正反控都走真实临时 git 仓库，测试不联网、不依赖全局配置。
6. **可发现。** `node tools/flow.mjs --card R-009 --json` 的 `archive` 给出 `{ref:"docs-archive", path:"R-009", docsCommit, version:"v0.9.0"}` 或等价字段并指向可读归档；`flow` 文本多一行归档提示，只读、不改阶段、不把缺失或版本不符放进 `missing`；未交付或归档版本不符时 `archive` 为 `null`。README 与 5-1 卡给出 `archive list/show/verify` 用法。
7. **总门禁真实通过。** 所有提交经 `node tools/receipt.mjs` 生成；最终全量 `node tools/gate.mjs` 退出 0，贴出真实输出、退出码和耗时；发布在干净 worktree 复跑并记录；新增测试总数与回执数写进发布报告。
8. **回退与留痕。** 回退代码只需 revert 主分支相关提交；归档 ref 与既有提交保留、不自动删除、不重写主分支历史；回滚演练核对主分支树恢复而 `docs-archive` 仍在。发布后生成包含 `docs-archive` 的 `git bundle` 并通过 `bundle verify`；旧 `.git/backups` bundle 不受影响。

## 非目标

- 不实现分段计时、阶段计时账本或耗时报表（排 v0.11.0）。
- 不新增 PTC/DSH 工具、不改插件行为、不接 goal/自动化任务/新会话/新预设。
- 不做 LLM Wiki、编译知识页、向量索引、RAG、嵌入、图数据库。
- 不做远程托管、服务器、数据库或可视化界面。
- 不改写既有主分支历史、不强制移动既有 tag、不自动 push。
- 不取消发布时从主分支删除过程文档的规则；不改 `AGENTS.md`、`gate`、回执 schema 或隐藏放宽断言。
- 不把 `design/`、`docs/decisions/`、`CHANGELOG.md`、`cards/`、运行中的需求单/审查单搬入归档分支。

## 方案口径（实现约束）

- 归档分支默认 `refs/heads/docs-archive`，独立孤儿历史；只由 `tools/archive.mjs export` 写 ref，不切分支、不碰主索引与工作树。提交通过临时索引、`hash-object`、`write-tree`、`commit-tree`、`update-ref` 完成；失败不移动 ref。
- 目录：`R-xxx/manifest.json`、`spec.md`、`review.md`；额外审查材料按 `review-<后缀>.md` 保存（如 R-008 的 `review-addendum.md`）。`index.json` 是从所有 manifest 派生的根索引，随归档提交写入，verify 复算核对。
- manifest 每文件记录 `sourceCommit`、`sourcePath`、`bytes`、`sha256`，并记录 `sourceCommits` 去重排序列表；`format:1`、`card`、`version`。同一归档版本可来自多个源提交；`export --source` 可重复，按并集取文件，同一归档路径出现不同内容即 `ARCHIVE_SOURCE_CONFLICT`。普通圈传一个源提交；R-008 回填传 `e34fd7e` 与 `14f64fd`。
- 归档写入不要求主工作树干净；已存在同目录同 manifest 即 `NOOP`；不同即 `ARCHIVE_CONFLICT`。版本号形如 `vX.Y.Z` 且全局唯一；文件只从提交读取，不读未提交草稿。
- 新版本 tag 注解含 `Docs-Commit: <完整提交>`；`v0.10.0` 起在仓库含 `tools/archive.mjs` 时，`release check` 自动要求并核对归档。旧 tag（低于 v0.10.0）不触发新检查；回填记录按 manifest 的 `version` 与实际 tag 对应，不修改旧 tag。bundle 校验对带 `Docs-Commit` 的版本要求 bundle 的 `docs-archive` 头包含该提交。
- 不改判据与实现同批：`PROCESS.md` 发布清点增加归档一步的修改单独一笔；改动前用只读检查/测试证明旧流程未要求归档，改动后证明新要求生效，并在提交正文记录改前红、改后绿真实输出。

## 澄清

- 类型：CLI/流程（主）；数据/存储（次）。
- 澄清模式：标准（2026-12-23 经多轮方案讨论，用户「可以 按照推荐」批准推荐口径）。
- 启用：通用包、CLI/流程包。未启用：竞品调研、可视化确认、头脑风暴、原型；理由：归档范围、命令面、发布绑定和回填范围已在 R-010 规划讨论中确定，用小规模 git 夹具即可验证。

### 已知事实

- 基线 `v0.9.0` 的 tag 指向 `06b41f6`，本轮开工前 HEAD 为 `58b2ed1`，工作树干净；现有 132 条测试与 96 条回执是 v0.9.0 的历史读数，不能当作本轮完成证据。
- R-001 至 R-009 的定稿过程文档都可在发布前的 git 历史中取到；R-008 的需求单/主审单最后存在于 `e34fd7e`，补审单最后存在于 `14f64fd`。
- 现有 `tools/lib/git.mjs`、`receipt.mjs`、`release.mjs`、`flow.mjs` 已提供临时索引、回执、发布校验和只读阶段派生；本轮复用 Node 内置模块与 git 2.25+，不引入第三方件。
- `AGENTS.md` §3 要求改判据单独一笔，发布/打 tag 与删除不可恢复数据由人裁决；用户已批准需求推荐方案，但发布 tag 仍需在审查通过后另行明确放行。

### 已问已答

- Q：归档分支是否搬迁运行规则和长期设计文档？→ A：不是；归档只面向定稿过程文档，运行真值和长期知识留主分支。
- Q：R-010 是否同时实现计时与 PTC 工具层？→ A：不；v0.10.0 只做归档与可追溯发布，计时排 v0.11.0，可复用工具层 v0.12.0。
- Q：是否回填历史？→ A：回填 R-001–R-009，再加 R-010 发布归档；只收定稿需求单、审查单和清单/索引。

### 采用假设（默认）

- 归档分支名 `docs-archive`，目录与 manifest 字段如“方案口径”；命令名 `tools/archive.mjs`，参数以本单验收展示的 `export/show/list/verify` 为准。
- 旧 tag 保持原样；v0.10.0 起才要求 `Docs-Commit`。bundle 校验只在给出 `--bundle` 时执行，与现有 release check 一致。
- 归档源只接受 git 提交中的定稿文件；工作树中的未提交改动不归档。`index.json` 由工具派生，人不手改。

### 待决

- 无影响范围、验收或投入的待决。实现细节（临时索引格式、错误详情、JSON 字段顺序等）由建设与审查阶段决定，验收以本单为准。

## 取卡

- `2-1 需求澄清`：复用已批准方案的三项裁决，记录分类、模式、已知事实、Q/A、假设与无待决；本轮不重新发散。
- `2-2 需求范围`：把归档、回填、发布绑定和旧版兼容写成可执行验收与非目标；图示给出归档数据流并明确不画的类型。
- `4-1 分批编码`：先写失败测试再实现纯读层、写层、回填、发布/flow 接入和文档；每批走 `receipt.mjs` 与真实 gate；改 PROCESS 单独一笔。
- `4-2 代码审查`：独立只读审查需求、diff、gate 输出与归档读取结果；重点检查只读承诺、孤儿/追加语义、冲突处理、R-008 多源、旧 tag 不回归和 bundle 证据。
- `5-1 归档`: 发布前将结论上移 README/design/CHANGELOG，用 archive 工具先归档 R-010 再生成带 `Docs-Commit` 的 tag 并复跑发布检查。

## 图示

**数据流图（回答：定稿文档从哪里来、写到哪里、如何被发布校验和只读查询使用？）**

```mermaid
flowchart LR
  A["主分支定稿提交<br/>docs/specs/R-xxx.md + docs/reviews/R-xxx*.md"] -->|只读 git show| B["tools/archive.mjs export<br/>sha256 + manifest"]
  B -->|hash-object / 临时索引 / commit-tree| C["docs-archive 孤儿分支<br/>R-xxx/ + index.json"]
  A -->|发布清点后删除过程文档| D["发布提交 + 注解 tag<br/>Docs-Commit 指向 C"]
  C -->|verify 读取并核对| E["release.mjs check / flow.mjs<br/>只读校验与定位"]
  D -->|tag 与 bundle 核对| E
  F["旧 tag v0.1.0–v0.9.0<br/>不改写"] -.->|回填记录按 version 对应| C
```

**时序图（回答：一次新版本发布如何保证先有归档、后有 tag，且失败不污染主分支？）**

- 顺序：定稿提交 → 暂存归档源 → `export` 写 `docs-archive` → 生成主分支发布提交（删除过程文档 + 更新 CHANGELOG/STATE）→ 注解 tag 写入 `Docs-Commit` → `release check` 与 bundle 验证。归档冲突或写 ref 失败时停止，不进入发布提交。
- 具体命令时序以 `design/archive.md` 留存图为准，实现后对照代码核对。

**ER 图**：不画。理由：没有数据库或表结构；归档是 git 对象树中的文件与 manifest JSON，数据关系由上面的 DFD 和 manifest 字段说明。

**UML 类图 / 对象图**：不画。理由：工具由函数与普通 JSON 结果组成，没有类层次或需要独立表达的对象生命周期。

**部署图**：不画。理由：全部在本机 Node + git 进程内完成，无服务、网络或节点拓扑。
