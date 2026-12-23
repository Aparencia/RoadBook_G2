# R-010 代码审查单

- 审查者：`reviewer-r010`（独立只读审查；未参与 R-010 实现）
- 日期：首轮 2026-12-23；二轮复检、三轮聚焦复检 2026-12-24（Asia/Shanghai）
- 审查对象：首轮 `58b2ed1..1450061`；二轮增量 `1450061..5451381`（R-010.6）；三轮聚焦增量 `a114b9a..24167ea`（R-010.8，HEAD `24167ea8798ed0640ebba027f3e41fab1e9b14ea`，父 `a114b9ae396d8ad82743a22b58337f90c9f69774`，二轮复检对象仍为 `5451381`），以及独立归档 ref `refs/heads/docs-archive` 的实际回填数据
- 归档 ref：`612d7448d4198ed16fff54df6affc911ace9c523`（三轮复核时均未变）
- **当前结论（三轮定稿）：复检通过，must-fix 0 / should 0 / nit 0。** 首轮 5 must-fix、3 should、1 nit 与二轮 1 条非阻断 should（R2-S1）均已核销关闭；本轮未发现新 must-fix/should/nit。审查通过不等于发布获批；审查者不代行放行，发布仍由用户裁决。
- 历史结论（二轮当时，保留）：must-fix 0 / should 1（R2-S1，非阻断）/ nit 0；首轮当时的 5/3/1 见下方历史记录。三轮处置与最终证据见 §0，二轮完整记录见 §0A。
- 历史结论（首轮，保留）：**退回建设。must-fix 5 / should 3 / nit 1。** 首轮完整证据与发现保留在下方 §1–§7。

## 0. 三轮聚焦复检（最终定稿）

### 0.1 增量范围、提交与回执

- 三轮 HEAD `24167ea8798ed0640ebba027f3e41fab1e9b14ea`（R-010.8），父 `a114b9ae396d8ad82743a22b58337f90c9f69774`（R-010.7），祖父 `545138100…`（二轮对象 R-010.6）。R-010.7 仅将二轮审查单 `docs/reviews/R-010.md` 267 行入库，无产品/判据变更；R-010.8 的 `a114b9a..24167ea` 恰好 5 文件 +41/-6：`README.md`、`design/archive.md`、`tools/release.mjs`、`tools/lib/release.mjs`、`tools/test/archive-integration.test.mjs`。未改 archive 核心、git buffer、gate、回执 schema、旧 tags、refs 或归档数据；仅复审该聚焦增量并核对二轮结论仍成立，不重复宣称重跑了未变的全部长探针。
- 复检开始工作树干净，`docs/reviews/R-010.md` 是已入库二轮文本；HEAD 为 `24167ea`，docs-archive 仍 `612d7448d4198ed16fff54df6affc911ace9c523`。审查者只更新本审查单，不提交、不暂存、不改代码/refs/tags。
- `receipt show --rev 24167ea --json` exit0：Card `R-010`、Batch `R-010.8`、Anchor `a114b9ae…`（实际父）、Scope-Sha `20872626f03e`、提交前 Gate `gate=0;tests=159/159;receipts=104/104`。`receipt show --rev a114b9a --json` exit0：Card R-010、Batch R-010.7、Anchor `545138100…`、Scope-Sha `8d4221df7735`、pre Gate 158/158、receipts103/103；纳入最终 HEAD 后 receipts 105/105 与 102→105 的连续三笔（.6/.7/.8）一致。是否工具生成仍留人判。

### 0.2 三轮实跑命令证据

1. **全量 gate @ `24167ea`（2026-12-24）**：`node tools/gate.mjs`

```text
gate · RoadBook_2G @ 24167ea
[绿] tests 159/159
[绿] receipts 105/105
gate = 0
GATE_EXIT=0
ELAPSED_SECONDS=531.5
```

   与作者提供摘要 159/159、105/105、exit0 一致；较二轮 158/158、534.4s（receipts 当时 103）增加 1 条 R2-S1 集成回归，且新增 .7/.8 两笔回执，最终 105。`README.md:33` 自检 159 实跑相符。

2. **定向集成套件**：`node --test tools/test/archive-integration.test.mjs` → **tests 7、pass 7、fail 0、exit0**，duration 201595.8ms。7 项含原六项（v0.10 七项全绿正控、缺 Docs-Commit、归档篡改、bundle 缺 ref/旧头、旧 tag 六项、M5 thin bundle）及新增 `审查回归 R2-S1：系统临时目录不可用时 bundle 校验受控失败，不抛 ENOENT/退出 2`；新测试实际以 `spawnSync(node, … --json)`、env `TEMP/TMP` 同指不存在目录断言结构化结果。`design/archive.md:116` 的 20+7、159 与实跑一致。

3. **原始 TEMP 反例（真实旧 tag v0.9.0，只读）**：复跑二轮发现 R2-S1 的同一命令 `node tools/release.mjs check --tag v0.9.0 --reviewed-head cbd92be --bundle <绝对旧 bundle> --json`，子进程把 `TEMP/TMP` 指向不存在的目录。结果：**exit 1、stderr 为空、stdout 可 JSON.parse**：`ok:false`、`code:"CHECKS_FAILED"`、`message:"1 项红"`；checks 为 `tag/process/changelog/review-head/state` 五项 pass、`bundle` fail，detail 精确为“无法创建临时隔离目录：ENOENT”。不再出现二轮的裸 `ENOENT`/exit2/顶层错误对象。相同命令在正常 TEMP 下复跑：**exit0、ok:true、六项全 pass**，bundle detail `verify ok；refs/tags/v0.9.0`；检查后 `os.tmpdir()` 无 `rb-bundle-check-*` 残留。

4. **承诺口径核对**：`node tools/release.mjs --help` exit0，实际输出“只读：不写真实仓库、不建 worktree、不联网；--bundle 校验仅在系统临时目录建隔离 bare 库并于结束时清理。” `README.md:123` 已改为“不写真实仓库…只在系统临时目录创建隔离 bare 库做 verify/unbundle 并清理；临时目录不可用时该项给受控失败，不伪造通过。” `tools/release.mjs:18`、`tools/lib/release.mjs:2` 同步；`design/archive.md:65` 与新增说明一致。`git grep` HEAD 未再命中旧的 release “只读：不写盘”/lib “所有判定只读 git 对象；不写盘”。README 其余“不写盘”仅指 trace/flow 的只读派生（`:65`、`:71`），语义正确，不是遗留矛盾。

### 0.3 R2-S1 核销与三轮新检查

| 二轮 should | 三轮实际 | 裁定 |
|---|---|---|
| R2-S1：`release check --bundle` 临时写盘但文档仍称“不写盘”，无 TEMP 时 ENOENT exit2 | 文档三处及 help 已如实描述“只写系统临时隔离 bare、清理、不写真实仓库”；`tools/lib/release.mjs:153-158` 将 `mkdtempSync` 单独 try/catch，失败返回 `fail('bundle', '无法创建临时隔离目录：…')`，不进入后续 unbundle/祖先判断。旧 tag 真实 TEMP 反例现 exit1 结构化六 checks（bundle fail）；新版本回归套件 7/7 覆盖 `archive:pass` + `bundle:fail` exit1。正常 TEMP 旧 tag exit0、正常 full 路径由集成绿例继续通过。 | **关闭** |

- **新回归审视**：diff 只在 `mkdtempSync` 外包受控 catch，并改写注释/用法/README 与测试计数/新增一条测试；成功路径的隔离 verify/unbundle、unbundle 后的 `finally` 清理、受控错误返回形态均保持。mkdtemp 失败时尚无目录，直接 return 不会错误清理；创建成功后的现有 try/finally 未变。没有吞掉真实 bundle 损坏、未降低 M5 隔离断言；新测试断言 exit1、JSON可解析、`ok:false`、bundle fail含指定 detail、archive pass，负控有杀伤力。未发现新 must-fix、should 或 nit。
- **首轮/二轮核销保持**：R-010.8 相对二轮 HEAD 未改 `tools/lib/archive.mjs`、`tools/archive.mjs`、`tools/lib/git.mjs`、`tools/lib/flow.mjs`、`tools/flow.mjs`，二轮对 M1–M5、S1–S3、N1 的实际反例关闭结果继续有效；R-010.7 只入库审查单。真实归档 ref/tags/HEAD 三轮间仅正常前进 main .7/.8，archive 未写。

### 0.4 三轮最终结论

**三轮通过：must-fix 0 / should 0 / nit 0。** 首轮 5 must-fix、3 should、1 nit 全部关闭；二轮唯一 should R2-S1 本轮关闭；未发现新问题。审查结论到此为独立只读复检通过，**不替代人的 must-fix 裁定/发布放行，不自行发布、不打 tag、不归档 R-010、不提交。** 下方 §0A 与 §1–§7 保留二轮和首轮当时记录。

## 0A. 二轮复检记录（历史；所留 R2-S1 已由三轮关闭）

### 0.1 增量范围与回执

复检对象为 `1450061..5451381`：唯一新增提交 `5451381`（父 `1450061`，R-010.6），9 个文件 +430/-68。改动限于 `tools/lib/archive.mjs`、`tools/lib/git.mjs`、`tools/lib/release.mjs`、`tools/archive.mjs`、夹具/契约测试、README 与 `design/archive.md`；没有改 gate、回执 schema、AGENTS、宪法规则、插件或发布 tag。`git status --porcelain` 复检开始只见审查者首轮报告未跟踪；真实 HEAD 已到 `5451381`，docs-archive 仍 `612d744…`，9 个 tags 的对象 ID/目标与首轮相同。本人未改代码、refs、tags、索引，未提交；仅更新本审查单。

`node tools/receipt.mjs show --rev 5451381 --json` exit 0：Card `R-010`、Batch `R-010.6`、Anchor `14500619c2becc285e8f3635972f921c785a8995`（实际父）、Scope-Sha `473fc85d047e`、提交前 Gate `gate=0;tests=158/158;receipts=102/102`；修复合入后全量实际为 receipts 103/103，数量衔接自洽。是否由工具生成仍按 PROCESS 留人判。

### 0.2 二轮实跑命令证据

1. **全量 gate（HEAD 5451381，2026-12-24）**：`node tools/gate.mjs`

```text
gate · RoadBook_2G @ 5451381
[绿] tests 158/158
[绿] receipts 103/103
gate = 0
GATE_EXIT=0
ELAPSED_SECONDS=534.4
```

   与作者所报 158/158、103/103、exit 0 一致；较首轮 150/150、515.3s 增加 8 条真实执行与 1 笔提交回执。新回归测试为 `archive.test.mjs` +7（13→20）、`archive-integration.test.mjs` +1（5→6），与 README/design 的 158、20/6 数字一致。

2. **真实归档只读复核**：`node tools/archive.mjs verify --all` → `archive verify · 全部 9 条 · 绿 · docs-archive@612d7448d419`，exit 0，耗时 101661.4ms；`list --json` 仍 `ok:true exists:true records:9 tip:612d744…`。新全量算法较首轮更慢（首轮 28.2s → 约 101.7s），但正确返回 9 条全绿，未修改真实归档；性能不在本轮批准验收阈值内，不作 finding。

3. **旧行为九组实跑**：对真实 v0.1.0–v0.9.0 九 tag 与 `.git/backups/roadbook-2g-<tag>.bundle` 逐个执行 `release.mjs check --tag --reviewed-head --bundle --json`（历史审查头同 §2.3），九组 exit 0，均仍为 `tag/process/changelog/review-head/state/bundle` 六项全 pass、无 `archive`。此外按 README 原样以相对路径 `--bundle .git/backups/roadbook-2g-v0.9.0.bundle` 执行 v0.9.0，exit 0；CLI 在 `tools/release.mjs:102` 先相对 `cwd` 解析成绝对路径，再交给隔离检查，未出现相对路径回归。九组新跑后 `os.tmpdir()` 无残留 `rb-bundle-check-*`。

4. **flow/回退未回归**：`flow --card R-009 --json` exit 0，仍 `stage:"已交付"`、`missing:[]`、archive `{ref:"docs-archive",path:"R-009",docsCommit:"612d7448…",version:"v0.9.0"}`；文本仍有归档定位行。首轮临时克隆回退证据仍成立，本轮修复未触碰发布历史/旧 tag；未再对真实任何 ref 做写探针。

### 0.3 首轮逐项核销表

以下反例全部在 `os.tmpdir()` 新建真实 git 仓库、以修复后 HEAD 工具复跑；首轮编号、级别和原计数保留不改写。

| 首轮项 | 首轮级别/问题 | 二轮复现与真实结果 | 二轮裁定 |
|---|---|---|---|
| M1 | must-fix：`verify --all` 空/被回退缺件仍 OK | 两卡合法归档先 `verify --all` exit0；CAS 回退到只含 R-001 的旧 tip 后 exit1 `ARCHIVE_RECORD_MISSING`（`归档缺 R-002/manifest.json`）。另建有效空 index 的归档 root：exit1 `ARCHIVE_EMPTY`，不再以 records:0 冒充成功。 | **关闭**。根因处新增非空及所有版本 tag 完备性核对。 |
| M2 | must-fix：重复版本/错误 card 被漏核 | 同样将 R-002 manifest.version 改 v0.1.0 并重建两条同版本 index：`verify --all` exit1 `ARCHIVE_VERSION_DUPLICATE`（提示 v0.1.0 同时属于 R-001/R-002）；`verify --tag v0.2.0` 仍 exit1 `ARCHIVE_VERSION_MISMATCH`。修复还显式核对 tag 派生 card 与记录归属、每条记录都有真实 tag。 | **关闭**。不再以别卡 tag 作为本记录通过依据。 |
| M3 | must-fix：非 UTF-8 源被有损规范化且双端验绿 | 同首轮源字节 `…20 ff fe 41 0a`：export exit0 CREATED，归档 blob 原样 `…ff fe…`，源/归档 sha256 同为 `c8b426dc…`；manifest sha256 相同、bytes=12（原字节长度，不再变 16/U+FFFD），tag 后 `verify --all` exit0；默认 `show --file spec.md` stdout 原始字节与源 `Buffer.equals=true`。 | **关闭**。`gitBuffer` 贯通源读取、blob 写入、sha/bytes、归档读取/校验及非 JSON 字节输出；JSON 模式才转 UTF-8 文本且 design 已注明。 |
| M4 | must-fix：可复用他卡已有 tag 版本写入不可自洽记录 | 已有 R-009 注解 tag v0.9.0、无 docs-archive 时，R-010 `export --version v0.9.0` exit1 `ARCHIVE_VERSION_CONFLICT`，提示 tag 归属 R-009；归档 ref 仍不存在，未写坏记录。相同卡 R-010 已有旧 tag v0.9.0 的回填正控 export exit0 CREATED、verify --tag exit0。 | **关闭**。他卡 tag 拒绝且不动 ref，同卡回填保留；归档已有版本冲突旧逻辑未动。 |
| M5 | must-fix：thin bundle 缺 Docs-Commit 对象仍七项绿 | 同首轮夹具：R-010@v0.10.0 为 C1，追加另一记录得 tip C2，tag 的 Docs-Commit=C1；`git bundle create thin refs/tags/v0.10.0 refs/heads/docs-archive ^C1`。`release check --bundle thin --json` 现 exit1，`archive:pass`、`bundle:fail`，详情“隔离 verify 失败（不完整、非自包含或损坏）… Repository lacks these prerequisite commits: C1”。把正常 `git bundle create --all` 的 full bundle 传入：exit0，七项全 pass，bundle 详情 `verify ok（隔离对象库）…`。 | **关闭**。空临时 bare 中 verify 拒绝 prerequisite，unbundle 后按 Docs-Commit 对象真实存在及隔离库祖先核对，不再借用源仓库对象；正常全量备份正控仍绿。 |
| S1 | should：mode/对象类型/根层杂项漏检 | 归档文件 `--chmod=+x` 提交后 tree SHA 改变，`verify --all` exit1 `ARCHIVE_MODE_INVALID`（指出 100755 blob 非普通 100644）；恢复原 tip 后加根层 `stray.txt` 提交，verify exit1 `ARCHIVE_UNEXPECTED_ROOT_ENTRY`。代码另核 index.json/记录目录类型模式、无子目录/symlink/gitlink、完整预期文件集。 | **关闭**。原两反例均红，真实 9 条归档树符合严格检查（verify exit0）。 |
| S2 | should：export 可写自己随后判非法的 `..` 后缀 manifest | 同 `docs/reviews/R-001-v1..2.md`：export exit1 `ARCHIVE_SOURCE_NAME_INVALID`，明确报额外审查材料归档后缀不合法，归档 ref 仍不存在，未提交任何对象树到 ref。两处映射共用 `safeReviewSuffix`，写前调用 `validateManifest`；design/错误码已同步。 | **关闭**。不再产生自判非法的 tip。 |
| S3 | should：新测试依赖宿主全局 Git 配置 | 以合法 `GIT_CONFIG_GLOBAL`（commit.gpgsign=true、tag.gpgsign=true）运行 `node --test --test-name-pattern='审查回归 S3' tools/test/archive.test.mjs`：exit0，1/1 pass；无 gpg 调用或用户目录副作用。夹具 `sh` 统一隔离 global/system config 并局部关闭 commit/tag signing；本次复测未触发 gpg。 | **关闭首轮反例**。常规测试红绿不再随签名设置变化。 |
| N1 | nit：show --file manifest.json 返回规范化文本 | 在临时归档把 manifest 改成合法但紧凑的一行 JSON 并提交为新 tip，默认 `archive show --card R-010 --file manifest.json` exit0，stdout 与存储的紧凑 blob `Buffer.equals=true`，不再是 pretty canonical；正常归档原文亦直接返回。 | **关闭**。 |

### 0.4 新发现（非阻断）

#### R2-S1 · `tools/lib/release.mjs:153-178`；承诺处 `README.md:123`、`tools/release.mjs:18`、`tools/lib/release.mjs:2` · should · `release check --bundle` 已实际写临时盘，文档仍承诺“不写盘”

- **触发/实际**：任何带 `--bundle` 的检查（含旧 tag）都会 `fs.mkdtempSync(os.tmpdir()/rb-bundle-check-*)`、`git init --bare`、new-version 时 `git bundle unbundle`，即创建临时仓库/对象/文件，再在 finally 删除。用 Node 子进程把 `TEMP/TMP` 指到不存在的目录运行真实旧 tag v0.9.0（bundle 为绝对路径）观察：exit 2，JSON `{"ok":false,"code":"ENOENT","message":"ENOENT: no such file or directory, mkdtemp '…\\rb-bundle-check-XXXXXX'"}`。首轮旧实现只在源仓库读，不会因无可用 TEMP 失败。
- **影响/定性**：未改真实仓库、status/refs/index，也没有残留；正常环境功能与安全隔离均正确。因此不列 must-fix。但 `README.md:123` 仍写“不写盘”，CLI usage 仍写“只读：不写盘、不建 worktree”，lib 头仍写“不写盘”；这与新增的 `design/archive.md:65`、README 新第 48 行所述“空隔离对象库 verify/unbundle”及实际临时写盘直接矛盾，并使只读检查新增可写 TEMP 环境依赖。建议把承诺准确改为“不写仓库/不建 worktree，仅使用并在结束时清理系统临时 bare 仓库”或在不可用环境中另给无落盘实现；属应修的非阻断口径/健壮性问题。

### 0.5 新回归检查与总评

- 对照修复 diff 逐段看：`verifyAllArchives` 现在先非空、版本唯一，再列全部 `refs/tags` 的 `vX.Y.Z`，每个 tag 必须验证成功且有匹配 card 的记录，每条记录版本也必须有 tag；既修复误绿也没有把任意 tag 名当版本。空/部分/重复三类首轮反例均实测红。
- `verifyRootTree`/`verifyRecordTree` 解析完整 `ls-tree -z` mode/type/OID，只允许根 `index.json`(100644 blob)+登记卡目录(040000 tree)，记录仅预期 100644 blob；没有吞掉 git 失败。原始字节路径使用 Buffer，不把二进制写进 JSON 结构化 manifest；修复未改归档格式/旧回执字段。
- bundle 隔离目录在成功、negative、init 失败等路径由 finally 清理；首轮真实/临时探针后无残留目录。正常 full、thin 负控、九旧 bundle、相对路径均实测符合。未发现修复引入新的数据损坏、误绿、越界、仓库只读破坏或旧 tag 回归。
- **二轮最终计数：must-fix 0 / should 1（新增 R2-S1，非阻断）/ nit 0。首轮 must-fix 5、should 3、nit 1 均关闭。结论：复检通过，可由人裁接受 R2-S1 并放行后续发布；本审查者不批准发布、不打 tag、不归档 R-010、不提交。**

> 以下 §1–§7 为首轮（HEAD `1450061`）审查记录，保留原文、首轮证据与首轮 5/3/1 计数；其中“当前/结论”等措辞均指首轮当时，不代替 §0 的二轮定稿。

## 1. 范围与输入

审查只依据批准的 `docs/specs/R-010.md`、`58b2ed1..1450061` diff、仓库内代码/文档/归档对象和本人复跑结果；未使用作者自评作为通过依据。作者提供的 HEAD gate 摘要只用于对账，已在本地完整重跑。

`git diff --stat 58b2ed1..1450061`：14 个文件，+1791/-22。改动为：

| 类别 | 文件 | 范围判断 |
|---|---|---|
| 过程记录 | `IDEAS.md`、`STATE.md`、`docs/specs/R-010.md` | R-010 入池、获批、记录区更新，属本需求；未见越界 |
| 核心实现 | `tools/archive.mjs`、`tools/lib/archive.mjs` | 四子命令、manifest/index、校验与写入，属本需求 |
| 发布/流程接入 | `tools/lib/release.mjs`、`tools/lib/flow.mjs`、`tools/flow.mjs` | archive 检查/提示，属验收 4、6 |
| 契约测试 | `tools/test/archive.test.mjs`、`tools/test/archive-integration.test.mjs` | 13+5 条新增真实临时 git 仓库测试；既有测试文件未改 |
| 规则/说明 | `PROCESS.md`、`README.md`、`cards/5-1-归档.md`、`design/archive.md` | 发布清点、用法、卡与设计；属本需求 |

未改 `AGENTS.md`、`tools/gate.mjs`、回执 schema、插件、计时或其他无关功能。规则修改集中在单独一笔 `1450061`（R-010.5），该笔仅改 PROCESS/README/5-1 卡；已核对父提交 `17d8df6` 的 PROCESS 与 5-1 卡不含新归档命令/Docs-Commit 要求，HEAD 已包含，改前红/改后绿的方向成立。提交正文中的转义瑕疵见 §5 备注，不影响范围结论。

## 2. 实跑命令与证据

所有会写 git 对象的探针只在 `os.tmpdir()` 下新建的临时 git 仓库中执行；对真实仓库仅作只读 git/CLI 读取及最终写本审查单。真实仓库下 `export` 从未执行。

### 2.1 全量 gate（HEAD）

命令：`node tools/gate.mjs`（cwd `D:\Code\RoadBook_2G`，2026-12-23）

```text
gate · RoadBook_2G @ 1450061
[绿] tests 150/150
[绿] receipts 102/102
gate = 0
GATE_EXIT=0
ELAPSED_SECONDS=515.3
```

与作者提供摘要一致；既有 132 条加新增 18 条 = 150，全部实际执行通过。该结论只证明现有测试/回执，不覆盖 §7 的未测反例。

### 2.2 真实归档回填（只读）

命令：`node tools/archive.mjs verify --all`

```text
archive verify · 全部 9 条 · 绿 · docs-archive@612d7448d419
EXIT=0 ELAPSED_MS=28176.3
```

`node tools/archive.mjs list --json`：`exists:true`，`records.length=9`，R-001..R-009 各恰一条，版本 v0.1.0..v0.9.0，每条有 `files[]` 的 `path/sourceCommit/sourcePath/sha256/bytes`，以及 `format/card/version/sourceCommits`。另用独立 Node 脚本直接以 Buffer 读 `git show`，不经归档工具的 hash/verify 函数，逐文件对比 `docs-archive:R-xxx/...` 与 manifest 指定的 `sourceCommit:sourcePath`：9 条、19 个归档文件（含 R-008 的 3 个文件）全部字节相等，`index.json` 9 条/9 个不同版本；归档 9 个提交首条无父、后续均只以前一提交为唯一父。

R-008 多源核对：`review-addendum.md` ← `14f64fd:docs/reviews/R-008-addendum.md`（7115 bytes，sha256 `1e757c68…`）；`review.md` ← `e34fd7e:docs/reviews/R-008.md`（26925 bytes，sha256 `93a4fe58…`）；`spec.md` ← `e34fd7e:docs/specs/R-008.md`（24868 bytes，sha256 `a219a1c2…`）。`sourceCommits` 去重排序为 `14f64fd…`、`e34fd7e…`。

`show --file` 与 git blob 逐字节（Node `Buffer.equals`）：

| 文件 | `archive show` 退出 | show = archive blob | archive = 指定源 blob | 字节数 |
|---|---:|---|---|---:|
| R-009/spec.md | 0 | 是 | 是（`cbd92be:docs/specs/R-009.md`） | 28155 |
| R-008/spec.md | 0 | 是 | 是（`e34fd7e`） | 24868 |
| R-008/review.md | 0 | 是 | 是（`e34fd7e`） | 26925 |
| R-008/review-addendum.md | 0 | 是 | 是（`14f64fd`） | 7115 |

### 2.3 旧 tag、bundle、flow

真实仓库对 v0.1.0..v0.9.0 逐个执行 `node tools/release.mjs check --tag <t> --reviewed-head <历史审查头> --bundle .git/backups/roadbook-2g-<t>.bundle --json`，审查头依次取 `bedec48`、`770c06b`、`061af8a`、`c4335c7`、`82a8dbf`、`0ab0446`、`f237889`、`e34fd7e`、`cbd92be`。九个退出码均为 0，均只有六项 `tag/process/changelog/review-head/state/bundle` 且六项全 pass，`archive` 项均不存在；旧 bundle 仍可验。现 tags 仍为原 9 个注解 tag，目标分别仍是原发布提交（v0.9.0 tag对象 `4b32a9a…` → `06b41f6…`），无 v0.10.0 tag。

真实 `node tools/flow.mjs --card R-009 --json` 退出 0，`stage:"已交付"`、`missing:[]`、`have` 仍含原六项，新增：

```json
"archive":{"ref":"docs-archive","path":"R-009","docsCommit":"612d7448d4198ed16fff54df6affc911ace9c523","version":"v0.9.0"}
```

文本退出 0，多出 `归档：docs-archive@612d7448d419 · R-009 · v0.9.0 → node tools/archive.mjs show --card R-009`；阶段/缺失/下一步未变。

### 2.4 正常写入、只读与回退演练（均在临时仓库）

独立夹具（两个需求的提交，再导出 R-001、重复导出、追加 R-002）：

- 首次 `export --json`：exit 0，`CREATED`，docsCommit `0b7766b6…`；主 HEAD、HEAD^{tree}、symbolic HEAD、`status --porcelain`、工作树文件哈希清单、`.git/index` 原始字节 sha256 前后全部相等；归档提交 `parents=[]`。
- 重复同输入：exit 0，`NOOP`，同一 docsCommit，提交数仍 1。
- 追加 R-002：exit 0，`CREATED`，`parent` 为首次归档提交；`rev-list --parents` 首条 0 父、第二条恰 1 父且等于首条；R-001/spec.md blob id 未变；index 为 R-001:v0.1.0、R-002:v0.2.0。
- 脏树探针：提交源后把需求单改成未提交草稿并暂存、另留未跟踪文件，再以该源提交 export；exit 0 `CREATED`，归档内容仍是已提交文本而非草稿，前后 `status --porcelain` 相同、`.git/index` 原始字节 sha256 相同、草稿原样保留。
- 分支被检出拒绝：由完整 gate 运行新增的真实临时仓库测试（主 worktree 与 linked worktree 两例均 exit 1 `ARCHIVE_CHECKED_OUT`）；实现位于 `tools/lib/archive.mjs:329-345`，我会读代码确认先于对象/ref 写入。未对真实仓库做检出/export。
- 回退演练：把真实仓库只读 `git clone --mirror` 到临时目录，再普通 clone 到临时 worktree；在临时 worktree `git revert --no-commit 58b2ed1..1450061` exit 0，暂存 14 文件，`git write-tree` 等于 `58b2ed1^{tree}`；临时 fetch 的 docs-archive 仍 `612d744…` 未被 revert 带走；`git reset --hard` 后回到 `1450061` 且 status 空。真实 main 历史、归档 ref、tag 均未动。

### 2.5 回执对账

`node tools/receipt.mjs show --rev <rev> --json` 对六笔均 exit 0：

| 提交 | Batch | Card | Anchor（均等于实际父提交） | 提交前读数 |
|---|---|---|---|---|
| `31528e2` | R-010.1 | R-010 | `58b2ed1…` | gate=0;tests=132/132;receipts=97/97 |
| `4422e22` | R-010.2 | R-010 | `31528e2…` | gate=0;tests=132/132;receipts=98/98 |
| `bad3ebe` | R-010.3 | R-010 | `4422e22…` | gate=0;tests=145/145;receipts=99/99 |
| `17d8df6` | R-010.4 | R-010 | `bad3ebe…` | gate=0;tests=150/150;receipts=100/100 |
| `1450061` | R-010.5 | R-010 | `17d8df6…` | gate=0;tests=150/150;receipts=101/101 |

五字段齐全，Card/Batch 属本需求且连续；Scope-Sha/gate 自洽，最终读数由本人 gate 对账为 150/150、102/102。是否实际由 receipt 工具生成在 git 对象里不可区分，按 PROCESS 保留为**人判**；未见可疑项。

## 3. 验收逐条表

| # | 结论 | 核对证据 |
|---:|---|---|
| 1 历史回填完整 | **通过** | §2.2：真实 `list --json` 9 条、`verify --all` exit 0；独立 Buffer 对照 19 文件全等；R-009/R-008 三路来源正确。注：这是当前真实数据的正结果，不抵消 §7 M1/M2 对损坏归档的误绿。 |
| 2 主树/索引/工作树无副作用 | **通过（正常输入）** | §2.4：首次/脏树 export 前后 HEAD、HEAD 分支、树、status、文件清单、index 原始 sha256 全同；孤儿/NOOP/追加 lineage 均实测正确；真实归档 9 条 lineage 同一结论。非 UTF-8 数据会丢失原字节，见 M3。 |
| 3 冲突与篡改可判 | **不通过** | 已测的冲突、分支检出、同输入 NOOP、显式改坏归档 blob/index/manifest 的现有负控能红；但全量核对可被缺失/回退记录、重复版本骗绿（M1/M2），字节篡改可被有损 UTF-8 验绿（M3），版本可复用已有他卡 tag 并写入不可自洽记录（M4）。 |
| 4 新发布证据闭合 | **不通过（release 机制缺陷；实际 v0.10.0 发布动作尚未到点）** | `archive` 正控、tag 缺 Docs-Commit 双红、旧头 bundle 红由新增测试与代码核对；但 thin bundle 能令真实 `release check` 七项全绿而备份独立不可用，见 M5。实际 R-010 的 `export`/tag/清点是审查后的发布动作，当前没有也不应伪造 v0.10.0 tag；不能用机制测试替代最终发布证据。 |
| 5 旧行为不回归 | **主体通过，测试隔离有 should** | 既有测试文件未改且 gate 150/150（新增18）；真实 v0.1–v0.9 九 tag/九旧 bundle 均 exit 0、仍六项无 archive；v0.10 的 archive/bundle/flow 新测试工作。测试仍依赖进程继承的全局 Git 配置（S3），未完全达到“不依赖全局配置”；不影响旧行为结论，列 should。 |
| 6 可发现 | **通过（真实正常归档）** | §2.3：真实 R-009 JSON/文本归档定位正确，只读不改阶段，missing 不含归档项；集成正控断言文档版本匹配、缺档时 null、文本仅提示。真实 docsCommit 对 R-009 恰为首次加入该记录的 tip（也是唯一加入提交）。 |
| 7 总门禁真实通过 | **当前 HEAD 通过；最终发布报告待发布阶段** | 本人重跑 gate exit 0、150/150、102/102、515.3s；六笔回执对账一致。发布后在干净 worktree 复跑并把新增测试/回执数记入发布报告是审查后动作，当前未发生，不能提前记绿；非实现缺陷。 |
| 8 回退与留痕 | **回退机制演练通过；发布后实物 bundle 待办，校验器有 M5** | §2.4：只在临时克隆 revert 本需求主分支提交即恢复到基线树，归档 ref/既有历史未删除、未重写；未碰真实 refs。实际归档后的发布 bundle 要等正式发布生成；当前 release bundle 检查能接受缺 Docs-Commit 对象的 thin bundle，须先修 M5。 |

## 4. 红绿检查

- **红→绿体量**：基线 132；R-010.3 增 13 条 archive 核心测试 → 145；R-010.4 增 5 条发布/bundle/flow 集成测试 → 150。全量 gate 的实际执行数与此一致，非只统计文件名。
- **有效正控**：真实 `makeRepo()` 临时仓库中创建 commit/tag/tree，断言对象父子、树/索引、JSON 字段、退出码与 ref 不变。孤儿、冲突、NOOP、多源、篡改、bundle 缺 ref/旧头、旧 tag 兼容等均为真实 git 行为，不是 mock 返回值。
- **有效负控**：archive 测试把归档文件改成 `# tampered` 并提交后验红；manifest hash 改零、index 版本改错分别触发归档类错误；Docs-Commit 缺失/假 SHA/主分支 SHA/只含另一卡的旧归档提交分别红；源 commit 在 tag 加另一条非祖先分支上触发 `SOURCE_NOT_ANCESTOR`；集成测试断言 v0.10 tag 缺 Docs-Commit 时 archive+bundle 同时 fail，bundle 仅带 tag 或 archive 头早于 Docs-Commit 时 bundle fail，旧版 v0.9 仅六项。
- **漏控直接对应 §7**：没有 `verify --all` 对空/部分历史、重复版本的反例（M1/M2 逃逸）；没有非 UTF-8 源字节锁（M3）；没有“无归档时复用已有他卡 tag 版本”的反例（M4）；bundle 负控只测缺 ref 和旧头，没测带 prerequisite 的 thin bundle（M5）；验树只测内容字节，不测 mode/根层杂项（S1）；review 后缀只测 `addendum`，没覆盖被同一正则接受但被 manifest 校验拒绝的 `..`（S2）。因此“现有测试绿”不能推出这些判据成立。
- **测试环境**：新增测试都落 `os.tmpdir()`，无网络命令、无第三方依赖；但 `helpers.mjs` 继承宿主全局配置，遇到合法全局 `commit.gpgsign=true` 会在夹具第一次提交即失败并实际尝试 gpg（S3），与“不依赖全局配置”的承诺有差距。

## 5. 六项审查清单

1. **范围**：通过。14 文件均服务 R-010；判据改动单笔，未改宪法/gate/schema；无计时、PTC、插件或无关重构。归档数据是唯一库外 ref 变更对象，纳入审查。
2. **验收**：见 §3；1/2/6 正常路径成立，当前 gate 成立；3/4 因 M1–M5 不成立；5/8 的实现主体成立但有非阻断缺口/发布后实物待验证。
3. **红绿**：新增测试真实且大多数负控有杀伤力；遗漏见 §4 与 §7，不能以 150/150 清零 must-fix。
4. **证据**：六笔 Card/Batch/Anchor/Scope-Sha/Gate 自洽且属 R-010；最终 gate 实跑一致。是否工具生成不可机判，留人判，无额外可疑项。备注（不计 finding）：`git cat-file commit 17d8df6` 的正文把部分换行写成字面 `\n`，并把首个 `node` 变成换行后的 `ode`；`1450061` 正文也有字面 `\n`。尾部回执字段仍是真换行、gate 可读，只影响证据文字可读性。
5. **状态**：HEAD 为 main@1450061，工作树审查前干净；归档 tip 独立为 `612d744…`，9 个提交线性单亲、首条无父，与主分支无共同历史。旧 tags 仍指向原发布提交，无假新版本 tag。STATE 裁决区 R-010 由获批记录落笔且记录区留行，版本/锚点仍 v0.9.0 符合未发布；未见未授权裁决或状态宣称已发布。写本单后仅本文件未跟踪，未暂存/提交。
6. **承诺**：多数 README/PROCESS/5-1 卡/design 数字和用法与真实工具一致（150 tests、13+5、七项新 check、旧 tag 六项）。不一致处集中在：`design/archive.md:65` 宣称“bundle 以头为可达根，因此证明其包含归档提交”，thin bundle 反例证明该推理不成立（M5）；`design/archive.md:60`/CLI help 对 `show --file manifest.json` 的“原样”措辞过强（N1）；R-010 的“逐字节/只追加不可变/篡改必红”承诺被 M3、M1/M2、S1、S2 的边界击穿。文档命令并未宣称已完成 v0.10.0 发布，不把待发布项当已交付。

### 图示核对（卡 4-2 第 7 项）

- 需求单 `## 图示` 有实际 Mermaid DFD 与文字时序，题目明确（文档从哪来、写哪里、发布/查询如何用；如何先归档后 tag、失败不污染主树），不是装饰或空壳。ER/UML/部署图不画的理由与实现相符：没有数据库、类层次、服务或网络拓扑。
- 需求单 DFD：主分支已提交材料 → `export` 读 git → sha256/manifest → hash-object/临时索引/commit-tree → 孤儿 docs-archive；旧 tag 虚线仅按 version 对应回填。与正常路径代码一致（`ls-tree`/`git show` 读提交，写入仅 update-ref docs-archive）。
- `design/archive.md:68-80` 留存 DFD：主树 blob/manifest → 临时索引 → 归档 ref → verify 的 archive/release/flow；tag 绑定核对。角色、命令、分支名与真实代码相符；但“已提交源字节 → blob”在非 UTF-8 输入下并非原字节（M3），是图成立而实现不成立的例外。
- `design/archive.md:82-100` 留存时序：定稿提交 → export → 返回 Docs-Commit → 主分支发布提交/删过程单 → 注解 tag → bundle → release check；顺序与正常发布流程及 release 实际检查相符。图上“bundle verify/头包含 Docs-Commit”的保障被 thin bundle 反例破坏（M5），因此图的保证强于实现。
- 未发现拿装饰图凑数、图上角色/分支名错误、或需求/设计声称不画却应画的问题。图本身为源码留存，未声称作视觉渲染验证；本审查只对照角色/顺序/保证与代码，不评价配色风格。

## 6. findings 列表

### Must-fix

#### M1 · `tools/lib/archive.mjs:273-283` · must-fix · `verify --all` 对缺失记录的空/部分归档误绿

- **触发**：(a) 在临时两卡归档（R-001@v0.1.0、R-002@v0.2.0，先完整 verify exit 0）执行 `git update-ref refs/heads/docs-archive <仅含R-001的首个归档提交> <原tip>`，模拟归档 ref 被意外回退一个合法提交；(b) 另建唯含 `index.json`（`{"format":1,"records":[]}`）的 root commit 并令 `docs-archive` 指向它。
- **实际**：(a) `archive.mjs verify --all --json` exit 0：`{"ok":true,"code":"OK","records":1,...}`，而同一仓库 `verify --tag v0.2.0 --json` exit 1 `ARCHIVE_RECORD_MISSING：归档缺 R-002/manifest.json`；(b) `verify --all --json` exit 0：`{"ok":true,"code":"OK","records":0,...}`。
- **断言/影响**：`verifyAllArchives` 只核对当前 tip 自己携带的 manifest/index，然后遍历 `state.manifests` 全绿即返回；没有“非空”或与现存版本 tag/应有交付集合完备性核对。验收 3 明确“缺记录……返回明确错误，不以空结果冒充成功”，验收 1 要求全部回填通过。现实后果是归档 ref 被回退掉 R-009 后 `verify --all` 仍报全绿，运维无法发现归档已缺件。

#### M2 · `tools/lib/archive.mjs:279-281` · must-fix · `verify --all` 忽略期望 card/版本唯一性，重复版本记录被跳过核对

- **触发**：临时仓库有两卡合法旧归档记录 R-001@v0.1.0、R-002@v0.2.0，`verify --all` exit0 records2。用测试同样的篡改方式在归档分支把 `R-002/manifest.json` 的 `version` 改为 `v0.1.0`，同步把 `index.json` 重建为两条记录都写 `v0.1.0`（其余字段不变），提交为新归档 tip。
- **实际**：篡改 tip 上 `archive.mjs verify --all --json` 仍 exit 0：`{"ok":true,"code":"OK","records":2,...}`；但 `verify --tag v0.2.0 --json` exit 1：`ARCHIVE_VERSION_MISMATCH：manifest.version=v0.1.0 与 tag v0.2.0 不符`。
- **断言/影响**：`validateManifest` 只逐条校验，不拒绝跨记录重复 version；`verifyAllArchives` 调 `verifyArchiveTag(root, manifest.version)` 时只传版本，函数从 tag 首行派生 card，于是 R-002 那轮实际再次核对了 R-001 并返回成功，返回值也未断言 `checked.card === manifest.card`。损坏记录及未对应的 v0.2.0 tag 被全量验绿；验收 3、方案口径“版本号全局唯一”未满足。

#### M3 · `tools/lib/archive.mjs:361,432`（经 `tools/lib/git.mjs:43`）· must-fix · 非 UTF-8 源被静默改写仍验绿，违反逐字节

- **触发**：临时仓库源 `docs/specs/R-010.md` 原始字节为 `23 20 52 2d 30 31 30 20 ff fe 41 0a`（前段为 `# R-010 `，含非法 UTF-8 字节 `ff fe`），review 为普通文本；提交后 `export --card R-010 --version v0.10.0 --source <sha> --json`，并写完整注解 tag 后 `verify --all --json`。
- **实际**：export exit 0 `CREATED`；归档 blob 字节变为 `23 20 52 2d 30 31 30 20 ef bf bd ef bf bd 41 0a`（每个非法字节被替换成 U+FFFD），源 sha256 `c8b426dc…`，归档及 manifest 记录 sha256 `114d3118…`、bytes 从源13变16；`verify --all` 仍 exit 0 `{"ok":true,"code":"OK","records":1,...}`。
- **断言/影响**：新归档路径用文本 `git()` 读取、`toString('utf8')` 已做替换，再 `Buffer.from(string,'utf8')` 写 blob、以字符串重编码计 bytes/sha；verify 对归档和源都走同一有损解码，两边都变成 U+FFFD，所以互相相等而误绿。实际归档不是源 git blob 的逐字节副本且原字节不可恢复；验收 1/4、方案口径“逐字节”与设计承诺均受破坏。应在边界使用 Buffer（并原样输出）或在写入前明确拒收非 UTF-8，绝不能静默规范化后宣称校验通过。

#### M4 · `tools/lib/archive.mjs:390-414`（尤其 `:413`）· must-fix · `export` 只查归档内版本，不查已有 tag，可写入永不自洽的重复版本

- **触发**：临时仓库先有注解 tag `v0.9.0`（首行属 R-009，指向旧提交）；`docs-archive` 尚不存在（例如首次补档或新环境）。随后以包含 R-010 材料的提交执行 `export --card R-010 --version v0.9.0 --source <sha> --json`。
- **实际**：export exit 0 `CREATED`，新建 root 归档提交写入 `R-010/manifest.json version:"v0.9.0"` 及 index；紧接着 `verify --all --json` exit 1 `ARCHIVE_RECORD_MISSING：归档缺 R-009/manifest.json`，且记录已占唯一 card R-010，按只追加/ARCHIVE_CONFLICT 规则工具自身无法修正。
- **断言/影响**：版本冲突只在 `oldTip` 存在且 `existingRecords.find(version)` 命中时检查（413-414），未和仓库已存在版本 tag/其归属 card 对账。方案口径明确 `vX.Y.Z` **全局唯一**；错参或脚本复用旧版本应 exit 1 `ARCHIVE_VERSION_CONFLICT` 且 ref 不动，而不是成功污染只能追加的归档。

#### M5 · `tools/lib/release.mjs:152-175`（关键 `:152`,`:171`）· must-fix · bundle 只在外层仓库查祖先，缺 Docs-Commit 对象的 thin bundle 七项全绿

- **触发**：临时发布夹具按真实流程 archive R-010@v0.10.0（记为 C1）→ 再追加另一记录得到归档 tip C2 → 主分支发布提交删过程单 → 注解 tag v0.10.0 含 `Docs-Commit: C1`。执行 `git bundle create thin.bundle refs/tags/v0.10.0 refs/heads/docs-archive ^C1`（备份显式把 C1 及其历史列为 prerequisite；第二轮实测 C1=`860d5274…`，C2=`b8373ad6…`）。
- **实际**：在原仓库 `git bundle verify thin.bundle` exit0，但明示 `The bundle requires this ref: C1`；`bundle list-heads` 仅列 v0.10.0 tag对象与 `C2 refs/heads/docs-archive`。`node tools/release.mjs check --tag v0.10.0 --reviewed-head <sha> --bundle thin.bundle --json` **exit 0，tag/process/changelog/review-head/archive/state/bundle 七项全 pass**，bundle detail `verify ok；refs/tags/v0.10.0；docs-archive b8373ad`。把同一 2486-byte bundle 放到新建 bare 仓库执行 `git bundle verify`，exit1：`Repository lacks these prerequisite commits: 860d5274…`。
- **断言/影响**：`git bundle verify` 默认允许 bundle 依赖当前仓库已有对象，并不证明带内自包含；随后 `merge-base --is-ancestor docsCommit archiveHead` 又用外层 `root` 对象库和 C2 的 SHA 求祖先，当然为真，未检查 C1 是否在 bundle 的数据闭包内。故不含 Docs-Commit 归档提交对象、独立无法恢复/验真的备份被判成全绿，与验收 4“该分支头不包含 Docs-Commit 时红”、验收 8 备份目的及 `design/archive.md:65` 的明确安全论证相反。应在隔离对象库中验证 bundle 可独立通过并实际 `cat-file -e C1^{commit}`/记录树可达，或拒绝任何含 prerequisite 的非自包含 bundle。

### Should

#### S1 · `tools/lib/archive.mjs:162-180` · should · 验树只看文件名与 blob 文本，不核 mode/对象类型，也忽略根层杂项

- **触发/实际**：临时归档并打 tag 后，在 docs-archive 上执行 `git update-index --chmod=+x R-001/spec.md` 并提交：tree SHA 改变、`ls-tree` 由 `100644` 变 `100755`，但 `verify --all` exit0 OK。再在根目录加不在 manifest/index 的 `stray.txt` 提交：归档根 entries 为 `index.json,stray.txt,R-001`，`verify --all` 仍 exit0 OK。
- **断言/影响**：`verifyRecordTree` 用 `ls-tree -r --name-only` 丢掉 mode/type，只对 card 子树做额外文件检查；`cardDirsAt` 只挑 R-xxx 目录，未限制根树为记录目录加 index.json。文件内容未在 mode 例中改变，仍能验出字节篡改，但“只追加、不可改、归档树恰好”不可完整证明。仍应列非阻断加固，检查 exact tree（根条目+每条 mode/type/blob）。

#### S2 · `tools/lib/archive.mjs:45-49,382-389` · should · `export` 能成功提交自己随后判非法的 manifest（边缘 review 文件名含 `..`）

- **触发**：临时仓库提交合法源文件名 `docs/reviews/R-001-v1..2.md`（全由实现允许的 `[A-Za-z0-9._-]+` 组成，正则匹配为额外审查材料），执行 `export --card R-001 --version v0.10.0 --source <sha> --json`。
- **实际**：export exit0 `CREATED`，docsCommit `aee19856…`，manifest 写 `path:"review-v1..2.md"`。随后 `list --json`、`show --card R-001 --json` 均 exit1 `ARCHIVE_MANIFEST_INVALID：文件来源映射不合法：review-v1..2.md → …`，原因是 `sourcePathForArchive`（`:40`）又拒绝 archivePath 含 `..`；新 tip 对工具只读入口已不可读。
- **断言/影响**：写入前未用同一 `validateManifest` 验产物，两个映射函数对合法字符集不一致。虽属少见后缀，这是 export 成功制造自判非法归档状态的真实路径；应写入前验证并收紧两处规则/显式给业务错误。

#### S3 · `tools/test/helpers.mjs:8-18`（新测试如 `tools/test/archive.test.mjs:63-75`）· should · 新契约测试依赖宿主全局 Git 配置

- **触发**：在 `os.tmpdir()` 写一份合法 global config：`[commit]\n\tgpgsign = true`，仅对该子进程设 `GIT_CONFIG_GLOBAL=<临时config>`，运行 `node --test --test-name-pattern=幂等 tools/test/archive.test.mjs`。
- **实际**：exit1，测试在夹具 `git commit -qm source` 处因 `gpg failed to sign the data ... No secret key` 失败，产品 `archive.mjs` 尚未被调用；`helpers.mjs` 的 `sh()` 直接继承 process.env/global config，只设了局部 user.name/email/autocrlf，没有隔离 gpgSign/全局 hooks 等。
- **断言/影响**：测试会因用户环境的签名/模板配置红绿变化，甚至触发 gpg 副作用，不符合验收 5“不依赖全局配置”的可重复性。产品代码不受此影响，故非阻断；应在测试子进程设置隔离的 global config/env 并局部关闭 sign。

### Nit

#### N1 · `tools/lib/archive.mjs:308`（对比 `tools/archive.mjs:22`）· nit · `show --file manifest.json` 不是帮助所称的原样 blob

- **触发/断言**：帮助说 `show --file` 原样输出单文件；对任何格式合法但非 canonical 排版的归档 manifest（如紧凑 JSON），该分支返回 `canonicalJson(record.manifest)`，而非 `git show tip:card/manifest.json` 的原始字节。正常 export 自己写入的 manifest 就是 canonical，所以正常数据无差异；但“原样”仅对导出器生成的版本成立。可直接返回存档原文或帮助注明 manifest 规范化输出。

## 7. 结论

- **must-fix：5**（M1 `verify --all` 接受空/被回退缺件的归档；M2 `verify --all` 漏核重复版本/错误 card；M3 非 UTF-8 源静默改写且双端有损验绿；M4 export 可复用已有他卡 tag 版本写入不可自洽记录；M5 thin bundle 缺归档对象仍七项全绿）。
- **should：3**（S1 归档树 mode/根层杂项未核；S2 导出可写自己拒绝的 `..` 后缀 manifest；S3 新测试未隔离全局 Git 配置）。
- **nit：1**（N1 `show --file manifest.json` 规范化而非原样）。
- 依据卡 4-2 出口：**有 must-fix，退回 R-010 建设修复；不通过，不进入发布放行。** 修复后请提供新 diff/新 HEAD 和真实全量 gate，原审查问题逐条核销；本审查者不修代码、不提交、不打 tag、不发布。
