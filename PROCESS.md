# PROCESS.md · 七段循环规约

> 一页纸。每圈一个需求（`R-xxx`），七段串行，段段有产物、有出口。
> 硬规则在 [AGENTS.md](<AGENTS.md>)；本文件只写"这一圈怎么走"。

## 一句话

想法进池 → 需求可判 → 小步建设 → 独立审查 → 干净副本上线 → 版本可回滚 → 状态指向下一圈。

**入口（只指路，不是新判据）**：每段开工前先跑 `node tools/flow.mjs --card R-xxx`，看当前阶段、缺失证据、下一步与适用卡；按卡号到 `cards/` 读原文。完成判据仍是 `AGENTS.md` §1 与下方发布清点。

## 七段

| # | 段 | 动作 | 产物 | 出口 |
| :-: | :-- | :-- | :-- | :-- |
| 1 | 想法 | 摩擦 / 参考 / 意图写成一行 | `IDEAS.md` | 状态四选一；killed 有理由 |
| 2 | 需求 | 现象 → 目标 → 验收 → 非目标 | `docs/specs/R-xxx.md` | 验收可执行；人裁 approved |
| 3 | 建设 | 小步提交，每步验证，交付跑全量 gate | 代码 + 测试 + 回执 | `node tools/gate.mjs` 退出 0 |
| 4 | 审查 | 非作者会话只看需求 + diff + gate 输出 | `docs/reviews/R-xxx.md` | must-fix = 0 |
| 5 | 上线 | tag 的干净副本跑 gate + 新会话开机 | worktree 输出 | 退出 0；开机报告与 STATE 一致 |
| 6 | 版本 | 整合 → CHANGELOG → tag | `CHANGELOG.md` + tag | tag 树 process 为空；回滚命令在案 |
| 7 | 下一圈 | STATE 回写 + 想法池重排 | `STATE.md` | 下一步 = R 号或"待意图" |

## 每段怎么做

1. **想法**：工作中一有摩擦就写一行，不攒。每圈开始按顺序取前 3 条，其余留池。
2. **需求**：一页，模板见下。写不出可执行验收的，退回想法。
3. **建设**：一步一笔提交，提交前后均验证。中间批可按 [分级验证](design/batch.md) 跑 `node tools/batch.mjs pre`、`post`，也可两次跑完整 gate。`Roadbook-Gate` 写本笔提交前的实际读数。红黄都停。建设交付前在干净 HEAD 运行 `node tools/gate.mjs`，贴原文、时间和退出码。
4. **审查**：换一个新上下文（子代理或新会话），只给需求单、`git diff <起点>..<当前>`、gate 输出。审查者不看作者的解释。findings 必须带 `file:line` 与严重度；must-fix 清零才进上线。首圈（R-001）bootstrap：由 agent 代行 must-fix 裁决，审查单记录，发布由人验收；R-002 起恢复人裁。
5. **上线**：`git worktree add <临时目录> v<版本>`，在副本里跑 gate；再开一个新会话只读 AGENTS / STATE / PROCESS，报当前版本、下一步、门禁命令。两件都过才算上线。
6. **版本**：先把过程文档的结论上移；发布提交前用 `node tools/archive.mjs export` 把定稿需求单、审查单写入孤儿分支 `docs-archive`，记下返回的 `Docs-Commit`；写 CHANGELOG 一节（含回滚命令与本版提交哈希）；删除 `docs/specs/R-xxx.md`、`docs/reviews/R-xxx.md` 与打 tag 在同一笔，tag 打在发布提交上，注解另含 `Docs-Commit: <完整归档提交>`。v0.10.0 起由 `release check` 核对归档；旧 tag 不改写，按回填记录对应。发布后另做一份包含 `docs-archive` 的 `git bundle` 全量备份并 `git bundle verify`。
7. **下一圈**：回写 STATE 记录区（圈状态、工作树、已发布版本、骨架改动数、未决、最近完成），想法池重排，结束。

## 需求单模板

```markdown
# R-xxx <标题>
状态：draft / approved / building / review / released
来源：IDEAS 第几行
档位：S / M / L

## 现象
现在发生什么，可观察。

## 目标
改完发生什么，可观察。

## 验收
1. 一条可执行命令或可观察行为。
2. ...

## 非目标
这一圈明确不做的事。
```

## 审查清单

1. **范围**：diff 是否只做需求单里的事？越界项逐条列出。
2. **验收**：每条验收是否真被覆盖？命令、退出码、谁跑的。
3. **红绿**：新增或修改的判据有没有负控（改前红、改后绿）？
4. **证据**：回执五字段是否齐全自洽？Card / Batch 是否符合 `R-xxx` / `R-xxx.n`？手写不可区分，只列可疑项。
5. **状态**：STATE 的下一步、锚点、工作树是否与 git 一致？
6. **承诺**：文档说 A、代码做 B 的地方，逐条列出。

findings 写法：`file:line | must|should|nit | 一句话`。must-fix 必须为 0 才发布。

## 发布清点（七条全过才打 tag）

1. **先归档**：发布提交前用 `node tools/archive.mjs export --card R-xxx --version vX.Y.Z --source <定稿提交>` 把定稿需求单、审查单写入 `docs-archive`（一文件多源时重复 `--source`；本次先归档后删主分支文档），保留 `Docs-Commit`；归档冲突或写入失败不进发布提交。旧版本补档不改写旧 tag。
2. 干净副本 gate 退出 0。
3. gate 在发布提交前复跑为绿（不得用 `--skip-tests`），读数贴进发布报告。
4. CHANGELOG 有本节，逐条带 R 号，含回滚命令与本版提交哈希。
5. 决策与教训已上移；`docs/specs`、`docs/reviews` 为空；删除与打 tag 同一笔。
6. 注解 tag 指向发布提交并含 `Docs-Commit: <完整归档提交>`（v0.10.0 起）；发布后 `archive verify --tag` 与 `release check` 通过，`git bundle` 全量备份（`--all`，含 `docs-archive`）并 `git bundle verify`。
7. STATE 的下一步指向下一圈需求或"待意图"。

## 首圈 bootstrap（只对 R-001 有效）

- 无既有流程可依：需求批准、must-fix 裁决、裁决区回写由 agent 代行。
- 证据记在 `docs/reviews/R-001.md`；发布由人验收。
- R-002 起不再适用；若首圈后仍需代行，必须另立一条规则。

## 两圈验收

- 第一圈（R-001）造骨架，验收是"七段产物齐 + gate 0 + 干净副本能跑"。
- 第二圈从 `v0.1.0` 出发，七段走完且骨架文件零改动，闭环才算成立。
- 第二圈改了骨架，记一笔"骨架缺口"，第三圈再来。连续两圈零改动才叫稳定。
