# 提交面（stage / commit）· 设计

> 2026-12-10 · 2G 设计稿 · 待确认（§12 契约随 G1a.1 落地）｜ 关联：[git-files.md](<git-files.md>) §5.2、§6、§8；[2G 重构计划](../docs/refactor/REFACTOR_2026-12-09_roadbook-2g.md)
> 范围：**self 档**（2G 自己的仓库）。target 档的四项（锚点、批次账本、工作树干净、回滚点）另议。

## 0 一句话

在 node 里直接调 git：清单走 stdin、预演用临时索引、消息由字段拼、提交靠树哈希绑定、判定靠回读而不是退出码。

## 1 边界

做三件事：`stage`（预演 + 写索引 + 核对清单）、`commit`（组消息 + 提交 + 回读）、`show`（单提交回执回读）。`verify --range` 属 G1a，与 `show` 共用读函数。

不做：push、amend、rebase、force、hook 安装、索引表、文件预算、target 项目、交互提示、网络。

依赖：node ≥ 22（ESM，零 npm 依赖）、git ≥ 2.25（`--pathspec-from-file`）。本机实测环境：git 2.56.0.windows.4、node 26.13.0。

一条纪律：本设计落地后，2G 的提交消息**不得手写**。G0 那笔是手写并核对过的（2026-12-10 复算 Scope-Sha 相符），但手写能对是运气，不是机制。

## 2 命令面

```
node tools/receipt.mjs stage  --manifest <file|-> [--dry-run] [--json]
node tools/receipt.mjs commit --expect-tree <tree-oid> \
                              --card <c> --batch <b> --type <t> --scope <s> \
                              --summary <s> --gate <k=code;k=code> [--json]
node tools/receipt.mjs show   [--rev HEAD] [--json]
```

分两段而不是一段：`stage` 的产物（索引树哈希）就是 `commit` 的凭据。两个进程之间索引被任何东西改过，`commit` 立刻拒绝。

清单格式：一行一个路径，UTF-8 无 BOM，空行忽略，`#` 开头当注释；路径为仓库根相对、`/` 分隔；**只收文件，不收目录与 glob**。代价是调用方要从 `git status -z` 自己展开；换来的是「声明的东西」与「回执里的东西」是同一个对象。

## 3 四段流程

1. **校验（不写盘）**：规范化、去重；拒绝绝对路径、`..`、NUL、换行；逐条用 `git ls-files --error-unmatch -z -- ':(literal)<p>'` 或 `ls-files --others --exclude-standard -z` 确认存在；空清单拒绝。
2. **预演**（`--dry-run`，或 stage 的第一步）：`GIT_INDEX_FILE=$GIT_DIR/index.receipt.dry` → `read-tree HEAD` → `add --pathspec-from-file=- --pathspec-file-nul` → `write-tree`；输出树与 `diff --cached --name-status -z --no-renames HEAD`。真实索引零改动（实测）。
3. **暂存**：先断言整个索引是干净的（`diff --cached --quiet HEAD`），否则 `INDEX_DIRTY` 并回显回滚命令；再 `git add` 同第 2 步；读回 `diff --cached --name-status -z --no-renames HEAD` 与清单做**集合相等**，不等 → `git reset -q -- <paths>` 复原 + 退出 1；再读 `ls-files -s -z -- <paths>` 记下 blob。
4. **提交**：`write-tree` ≠ `--expect-tree` → `STAGED_CHANGED`；按 §4 组消息并本地校验；`git commit -F <msg> --cleanup=verbatim`；回读 `log -1 --format=%B`、`interpret-trailers --parse`、`diff-tree --root -r --no-commit-id --name-status -z --no-renames HEAD` 复算 Scope-Sha。回读不符 → `POST_COMMIT_MISMATCH`，退出 1，**不回滚**（提交已发生，回滚只能 revert，把决定留给人）。
5. **幂等**：`commit` 前查 HEAD 上的 Card+Batch。已有同批且树相同 → `NOOP`（退出 0，返回原提交）；树不同 → `CONFLICT`（退出 1）。

清单项写进 stdin 时统一加 `:(literal)` 前缀。原因实测：`git add 'a[1].txt'` 会把 `a1.txt` 一起加进去（pathspec 默认 glob）；集合相等能拦住，但拦住之前已经暂存了别的东西。

## 4 消息与 trailer

标题：`<batch> <type>(<scope>): <summary>`，`type ∈ feat|fix|docs|chore|style|refactor|test`（与 v1 4-1 卡同集合）。

正文：可选 `--body-file`，逐字进，不拼 trailer。

五行 trailer，顺序固定；值 ≤160 字符、不含换行与 NUL、首尾空白剥掉。

**Scope-Sha 规范化（写死，不再靠反推）**

- 对象 = 清单里的文件路径（不含状态字母）
- 写法 = 仓库根相对、`/` 分隔、不转义
- 排序 = UTF-8 字节序（`Buffer.compare`），不是 locale 序
- 连接 = `\n`，末尾不加换行
- 哈希 = sha256 hex 前 12 位小写

复算样例：G0 `e1f39e8` 的 6 个路径 → `7d765b53f8ec`，与提交里写的一致（2026-12-10 实测）。这条规范此前只以那一笔提交的形式存在。

`Anchor` = `rev-parse HEAD`；根提交写 `root`。合并提交不由本工具产生。`Gate` 只放 `key=code` 与摘要，长证据留在会话或 `_qc` 记录（git-files.md §6）。

`verify` 只校验 `Gate` 的值存在且 ≤160，不解析它的格式——G0 种子批写的是 `n/a（种子批，门禁随 G1 建立）`，一解析就得给历史开特例。格式由生成端保证，判定端只收不认。

## 5 退出码与码表

0 = 成功或幂等；1 = 判据不符；2 = 环境或用法。

| code | 退出 | 阶段 | 现场处理 |
| :-- | :-: | :-- | :-- |
| `OK` / `NOOP` | 0 | 提交后 | 无 |
| `MANIFEST_INVALID` | 1 | 校验 | 无写盘 |
| `PATH_NOT_FOUND` | 1 | 校验 | 无写盘 |
| `INDEX_DIRTY` | 1 | 暂存前 | 不动索引，回显 reset 命令 |
| `STAGE_MISMATCH` | 1 | 暂存后 | reset 清单内路径 |
| `STAGED_CHANGED` | 1 | 提交前 | 不动索引 |
| `MESSAGE_INVALID` | 1 | 提交前 | 不动索引 |
| `ANCHOR_MISMATCH` / `SCOPE_MISMATCH` | 1 | 提交前 | 不动索引 |
| `COMMIT_REJECTED` | 1 | 提交 | **保留现场**（hook 拒绝、锁冲突都留着给人看） |
| `CONFLICT` | 1 | 提交前 | 不动索引 |
| `POST_COMMIT_MISMATCH` | 1 | 提交后 | 不回滚，报差异 |
| `NOT_A_REPO` / `GIT_TOO_OLD` / `INDEX_LOCKED` | 2 | 任意 | 无写盘 |

## 6 并发与安全

- 索引锁：重试 3 次、100ms 退避；仍失败 `INDEX_LOCKED`。
- 临时索引与消息文件放 `$GIT_DIR` 内，`try/finally` 清理。放工作树会自己变成未跟踪文件（2026-12-10 实测踩过）。
- 只写索引与 ref；工作树只读——不顺手改文件、不跑格式化。

## 7 Windows 与环境

- `spawnSync(git, argv, { shell: false })`；中文与空格不过 shell，也不需要引号。
- 读取统一 `-c core.quotepath=false`；带 `-z` 的读取不受 quotepath 影响。
- `GIT_TERMINAL_PROMPT=0`、`GIT_PAGER=cat`、`GIT_EDITOR=true`。
- 消息文件 UTF-8 无 BOM（git-files.md §6）。
- 路径一律 `/`；绝对路径用 `path.resolve` 拼，不手拼。

## 8 测试与负控

夹具：`fs.mkdtemp` 临时仓库；G0 `e1f39e8` 只读当真实历史样例。

绿：`verify` 过 G0；`stage → commit` 一笔新提交后 `show` 与预期逐字一致。

负控（每条必须红在指定 code）：清单多一个、少一个、空清单、绝对路径、预先暂存、stage 后改索引、hook 拒绝、手改 Anchor、删一行 trailer、cherry-pick 出重复批次。

断言：退出码 + code + 事后 `git status --porcelain` 为空 + `git log -1 --format=%B` 逐字。

## 9 明确不做

- 自由文本提交消息（消息由字段拼）；`--no-verify`；amend；force；自动 push；自动判断"该不该提交"。
- 不建账本：清单只留哈希、不落盘。回执证明"范围 = 实际"，**不证明**"范围事先被人批准"——后者是人的裁决，git-files.md §6 已划界。

## 10 待裁决（不确认按默认走）

1. 工具名与目录：`tools/receipt.mjs` + `tools/lib/`（默认）｜并入 git-files.md §8 的 `files` CLI。
2. 清单只收文件（默认）｜收目录、stage 时展开（代价：声明物与回执物不是同一个）。
3. 提交失败保留现场（默认）｜自动 reset。
4. 索引有任何暂存即拒绝（默认）｜提供 `--adopt` 接管已有暂存。
5. `commit` 末尾自动跑单提交回读（默认跑）｜只留 CI。
6. `verify` 遇合并提交 warn（默认）｜判红。
7. 标题沿用 v1 的 `<卡号> <type>(<scope>): <摘要>` 还是换成 `<batch> ...`（默认后者：2G 里批次号取代卡号）。

## 11 落地顺序

1. 读层与回执语法：`tools/lib/git.mjs`（spawn、`-z`、错误码）、`tools/lib/receipts.mjs`（Scope-Sha、trailer 判定）+ 契约测试。
2. `verify`（G1a 只读面）+ 负控，跑在真实历史（G0）上出绿。
3. `stage`（含 `--dry-run`）+ 3 条负控。
4. `commit`（组消息 + 回读）+ 4 条负控。
5. 合并 `show`，在真实历史跑一次完整红→绿。

每步一次提交、一条可复跑验证、一个回退点。第 1–5 步已落地（2026-12-10，见 §12）。

## 12 模块与接口契约

本节签名以 `tools/` 下的实现为准；四个入口都由 `tools/receipt.mjs` 分发。

| 文件 | 职责 | 对外 |
| :-- | :-- | :-- |
| `tools/lib/git.mjs` | 唯一的 git 调用面 | `git()` `gitZ()` `version()` `assertGit()` `repoRoot()` `absoluteGitDir()` `resolveCommit()` `shortSha()` `parentsOf()` `messageOf()` `changedPaths()` `revList()` `readCommits()`（固定 OID 分组读元数据和路径，异常回退逐笔） `parseTrailers()` `GitError` `MIN_GIT` |
| `tools/lib/receipts.mjs` | 回执语法 | `RECEIPT_KEYS` `MAX_VALUE` `canonicalPaths()` `scopeSha()` `inspectCommit()` |
| `tools/lib/stage.mjs` | 清单校验、预演、暂存、回滚 | `parseManifest()` `validatePaths()` `indexIsClean()` `planStage()` `applyStage()` `rollbackStage()` `stagedBlobs()` `stagedChanges()` |
| `tools/lib/commit.mjs` | 组消息、提交、回读 | `TYPES` `buildMessage()` `validateFields()` `commitBatch()` `readbackCommit()` |
| `tools/receipt.mjs` | 唯一入口（分发四个子命令） | `verify` `stage` `commit` `show` |
| `tools/verify.mjs` | 子命令：审计历史回执 | `--range <a..b>` `--rev <sha>` `--history <sha>`（含根提交，共用批号去重表） `--json` `--cwd <dir>` |
| `tools/stage.mjs` | 子命令：预演与暂存 | `--manifest <file\|->` `--dry-run` `--json` `--cwd <dir>` |
| `tools/commit.mjs` | 子命令：提交与回读 | `--expect-tree` `--card` `--batch` `--type` `--scope` `--summary` `--gate` `--body-file` `--json` `--cwd` |
| `tools/test/helpers.mjs` | 测试夹具 | `makeRepo()` `writeFile()` `headSha()` `writeManifest()` `runCli()` `baseRepo()` |

不变量：

- 参数一律数组、不经 shell；读取一律 `-z`（`rev-list` 除外，它输出换行分隔）。
- 路径出入都是仓库根相对的 `/` 分隔串；比较前经 `canonicalPaths` 归一（`\`→`/`、去 `./`、去重、UTF-8 字节序）。
- 清单项写进 stdin 时统一加 `:(literal)` 前缀；清单只收文件路径。
- 预演用 `$GIT_DIR/index.receipt.dry`，`finally` 删除；真实索引只在 apply 阶段写。
- 暂存的前提是索引整体干净；回滚只还原清单内路径，脏索引下回滚无法证明正确，所以直接拒绝。
- 集合比对不看状态字母，只看路径集合；声明了但没有可暂存的改动同样判 `STAGE_MISMATCH`。
- 提交前 `write-tree` 必须等于 `--expect-tree`，不等即 `STAGED_CHANGED`；索引树与 HEAD 树相同即 `NO_CHANGES`。
- 消息由字段拼：`<batch> <type>(<scope>): <summary>` + 可选正文 + 五行 trailer，`--cleanup=verbatim` 写入。
- 提交后回读五项（父提交、五个 trailer、Scope-Sha、标题）；不符 `POST_COMMIT_MISMATCH`，**不回滚**——提交已发生，回滚只能 revert。
- 同 Card+Batch 已在 HEAD：树相同 `NOOP`，树不同 `CONFLICT`。
- 提交失败保留现场：hook 拒绝不 reset 索引，`COMMIT_REJECTED` 由调用方处理。
- `GitError` 只用于 spawn 失败与 git 缺失；业务判定一律返回 `problems[]`，由 CLI 映射退出码。
- 人类文本进 stdout，诊断与补救命令进 stderr；`--json` 时 stdout 只有一行 JSON。
- 信封：失败 `{ok:false, code, message}` 或 `{ok:false, code, detail, problems[], remedy}`；成功 `{ok, code, phase, ...}`。
- `inspectCommit` 只认五个 key；`Gate` 的值不解析（§4）。

契约测试：`node --test tools/test/`，2026-12-10 全绿 33/33。

- `verify`（9 条）：绿（合规提交、中文与空格路径）、负控（手改 Anchor、缺 trailer、Scope-Sha 不符、无 trailer、重复批次）、环境（非仓库退出 2）、语法（排序口径）。
- `stage`（9 条）：绿（索引就绪、树可复算、临时索引不残留）、预演（真实索引零改动、树与正式一致）、负控（空清单、路径不存在、目录项、绝对路径、被忽略文件、脏索引、声明无改动后整体回滚）。
- `commit`（9 条）：绿（HEAD 前进且消息逐字、正文与 trailer 分隔、verify 判绿）、幂等（同批同树 NOOP）、负控（同批不同树 CONFLICT、暂存后改索引 STAGED_CHANGED、无改动 NO_CHANGES、hook 拒绝 COMMIT_REJECTED、字段换行、非法 type）。
- `receipt`（6 条）：一条链（stage → commit → verify 走同一入口）、`show` 读回五字段、帮助与用法、未知子命令退出 2、子命令退出码透传、跨进程共享索引。

负控本身也被负控过（三次变异检查，均已还原）：把 `applyStage` 的比对条件改成 `if (false)`，只有「声明无改动」变红；把 `commitBatch` 的树守卫改成 `if (false)`，只有 `STAGED_CHANGED` 那条变红；把 hook 退出码判断改成 `if (false)`，只有 `COMMIT_REJECTED` 那条变红。

真实历史：`node tools/verify.mjs` 在 G0 `e1f39e8` 上出绿（1 绿 / 0 黄 / 0 红，退出 0），`Roadbook-Scope-Sha: 7d765b53f8ec` 复算相符。
