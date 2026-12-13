# R-004 独立审查（复检）

- 审查者：独立子代理（reviewer，新上下文、非作者、只读；只按仓库证据判）
- 范围：`7930ff6..HEAD`（R-004.1–R-004.5；HEAD `a2d3037`；上轮审查头 `832b6d4`）
- 审查日期：2026-12-14（Asia/Shanghai）
- 需求单：`docs/specs/R-004.md`（10 条验收）
- 方法：读 `AGENTS.md`、`PROCESS.md`「审查清单」、需求单、`git diff 7930ff6..HEAD --stat` 与 R-004.5 逐文件 diff；跑 gate、全量测试、release check（含 `--bundle` / `--json`）、release 测试；在 `%TEMP%` 独立 `tools/` 副本做变异，验证测试不是假绿，不改仓库。审查者唯一写入是本审查单。

## 上轮 findings 处置

| 原 # | 位置（本轮） | 处置 | 本轮证据 |
| :-- | :-- | :-- | :-- |
| M1 | `tools/test/release.test.mjs:331-367` | **清零** | 新测试先取变异 CLI 运行前后的 `git status` 快照，断言 `notEqual` 且含 `.release-mut`，再跑原工具断言前后相等。独立变异：真实 CLI 写仓库根时，该负控与「只读」夹具均 0/1 红；把注入改成 no-op 时该负控 0/1 红，说明断言非空转。 |
| M2 | `tools/test/release.test.mjs:206-215` | **清零** | 新增 `section:false`（只有 `## [0.9.0]`、无 `1.0.0` 节）夹具，断言 `changelog` fail、detail `缺 ## [1.0.0] 节`、顶层 `code`/`message`。把 `tools/lib/release.mjs:76` 的 `start < 0` 判红变异为 pass 后，该夹具 0/1 红。 |
| S1 | `STATE.md:14` | **仍为 should，待人裁** | 裁决区「下一步」仍 `R-004 建设（工具 + 测试）`，记录区已 `R-004 审查`；按红线未由 agent 代改，留待发布审批人裁。 |
| S2 | `tools/test/release.test.mjs:217-233`、`:244-259`、`:270-286` | **大体清零；锚点单独分支残余 should** | 新增缺 Card、缺全哈希、审查头非祖先/不可解析、STATE 版本不符/版本后缀夹具；把对应判红变异为 pass 后均 0/1 红。但「版本/锚点不符」夹具把版本和锚点同时改成 `v0.9.0`，只命中版本分支；单独禁用锚点分支后该夹具仍 1/1 绿（见 findings S2）。 |
| S3 | `tools/lib/release.mjs:134-138`、`tools/test/release.test.mjs:309-320` | **清零** | `list-heads` 改为按行解析精确 ref，不再 `includes` 子串；新增只含 `refs/tags/v1.0.0-rc1` 的 bundle 夹具，期望 fail。把精确匹配临时改回旧 `includes` 后，该夹具 0/1 红。 |
| S4 | `tools/test/release.test.mjs:288-307` | **夹具已加；verify 分支未隔离（nit）** | 新增 corrupt bundle 夹具（`not a bundle`），断言 bundle fail。但 corrupt 文件同时会让 `list-heads` 失败；单独禁用 `verify` 判红后该夹具仍 1/1 绿，说明它覆盖了「corrupt 会红」，没有隔离 `verify` 判据。 |
| N1 | `README.md:54` | **清零** | 发布检查段补了 `--cwd <dir>` 与 `--help`，两条示例仍可复跑。 |
| N2 | `tools/test/release.test.mjs:206-215` | **清零** | 新的缺节负例断言顶层 `code:"CHECKS_FAILED"` 与 `message:"1 项红"`；该分支由 `main()` 的 `--json` 失败路径共享。 |
| N3 | `tools/lib/release.mjs:21-32`、`tools/test/release.test.mjs:279-286` | **清零** | 新增 `containsVersion` 完整 token 命中，`v1.0.0-rc1` 不再命中 `v1.0.0`；新增后缀夹具。把 `containsVersion` 临时改回 `includes` 后，该夹具 0/1 红。 |

## 复检命令与真实读数

### `node tools/gate.mjs`（2026-12-14T03:56:27+08:00）

```
gate · RoadBook_2G @ a2d3037
[绿] tests 73/73
[绿] receipts 38/38
gate = 0
[gate-exit] 0
```

本审查单修改后（2026-12-14T04:03:49+08:00）复跑同一命令，仍为 `[绿] tests 73/73`、`[绿] receipts 38/38`、`gate = 0`。

### `node --test tools/test/`（同一时段，duration 111672.1722ms）

```
ℹ tests 73
ℹ suites 0
ℹ pass 73
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
[tests-exit] 0
```

### 发布检查（真仓库，2026-12-14T04:00:35+08:00）

```
$ node tools/release.mjs check --tag v0.3.0 --reviewed-head bb2c6c0
release check · v0.3.0 @ 1cd6511 · R-003
[绿] tag：annotated; R-003; 1cd6511
[绿] process：docs/specs、docs/reviews 为空
[绿] changelog：## [0.3.0] + 回滚
[绿] review-head：bb2c6c0..v0.3.0：0 code paths
[绿] state：下一步 待意图（IDEAS 候选：发布检查 / 审查头守卫 / 删除台账）；版本/锚点 v0.3.0
[跳过] bundle：未给 --bundle
release check = 0
[exit] 0
```

```
$ node tools/release.mjs check --tag v0.3.0 --reviewed-head bb2c6c0 --bundle .git/backups/roadbook-2g-v0.3.0.bundle
release check · v0.3.0 @ 1cd6511 · R-003
[绿] tag：annotated; R-003; 1cd6511
[绿] process：docs/specs、docs/reviews 为空
[绿] changelog：## [0.3.0] + 回滚
[绿] review-head：bb2c6c0..v0.3.0：0 code paths
[绿] state：下一步 待意图（IDEAS 候选：发布检查 / 审查头守卫 / 删除台账）；版本/锚点 v0.3.0
[绿] bundle：verify ok；refs/tags/v0.3.0
release check = 0
[exit] 0
```

`--json` 为单行，`ok:true`，六项 check 与终端一致；`--bundle` 时 `bundle` 为 `pass`。真仓库命令退出 0。

### `node --test tools/test/release.test.mjs`（2026-12-14T04:00:40+08:00）

```
✔ 绿：注解 tag、process 空、CHANGELOG 回滚、审查头、STATE；bundle 跳过
✔ 红：轻量 tag
✔ 红：tag 树 process 非空
✔ 红：CHANGELOG 缺回滚节
✔ 红：CHANGELOG 缺本节
✔ 红：tag 注解缺 Card
✔ 红：tag 注解缺全哈希
✔ 红：审查头后改代码
✔ 红：审查头非祖先或不可解析
✔ 红：STATE 下一步非法
✔ 红：STATE 版本/锚点不符
✔ 红：STATE 版本后缀不算命中
✔ bundle：verify 通过则绿，缺文件则红
✔ bundle：只含后缀 tag 不算命中
✔ 只读：运行前后 git status 不变
✔ 负控：注入一次写盘，只读前后快照会红
✔ 用法：缺 --reviewed-head 退出 2；--help 退出 0
ℹ tests 17
ℹ pass 17
ℹ fail 0
[exit] 0
```

### 变异复检（`%TEMP%` 独立 `tools/` 副本，不改仓库）

| 变异 | 目标夹具 | 结果 | 结论 |
| :-- | :-- | :-- | :-- |
| 缺节分支 `start < 0` 改为 pass | `CHANGELOG 缺本节` | 1 test / 0 pass / 1 fail | M2 真红 |
| 缺 Card 分支改为不判红 | `tag 注解缺 Card` | 1 / 0 / 1 | S2 真红 |
| 缺全哈希分支改为不判红 | `tag 注解缺全哈希` | 1 / 0 / 1 | S2 真红 |
| 非祖先分支改为不判红 | `审查头非祖先` | 1 / 0 / 1 | S2 真红 |
| `containsVersion` 改回 `includes` | `STATE 版本后缀` | 1 / 0 / 1 | N3 真红 |
| bundle 精确 ref 改回 `includes` | `bundle 只含后缀 tag` | 1 / 0 / 1 | S3 真红 |
| 真实 CLI 写仓库根 | `负控：注入一次写盘` | 1 / 0 / 1 | M1 真红 |
| 真实 CLI 写仓库根 | `只读：运行前后` | 1 / 0 / 1 | 只读夹具真红 |
| 注入写盘改 no-op | `负控：注入一次写盘` | 1 / 0 / 1 | M1 非空转 |
| 禁用 `verify` 判红 | `bundle：verify` | 1 / 1 / 0 | S4 未隔离（nit） |
| 禁用锚点判红 | `STATE 版本/锚点不符` | 1 / 1 / 0 | 锚点分支未覆盖（should） |

### 只读 / 骨架 / tag / 回执

```
$ git status --porcelain -uall
（审查开始前为空）
$ node tools/release.mjs ... --bundle ...
[status-before] （空）  [status-after] （空）

$ git diff --name-status v0.3.0..HEAD -- AGENTS.md PROCESS.md tools/gate.mjs tools/lib/receipts.mjs
（空；exit 0）
$ git diff --name-status v0.1.0..HEAD -- AGENTS.md PROCESS.md tools/gate.mjs tools/lib/receipts.mjs
（空；exit 0）
```

```
v0.1.0 tag 44bd7fb (peeled b1ad74b)
v0.2.0 tag 261ed59 (peeled 712dd07)
v0.3.0 tag 47f5514 (peeled 1cd6511)
```

`git rev-list --count` 在 `7930ff6` / `2c66865` / `cf567c2` / `5b4c4b0` / `832b6d4` / `a2d3037` 分别为 33 / 34 / 35 / 36 / 37 / 38；与五笔回执的提交前读数对应：

| rev | 文件 | Card / Batch | Anchor | Scope-Sha（声明=实际） | Gate（提交前） |
| :-- | :-: | :-- | :-- | :-- | :-- |
| `2c66865` | 2 | R-004 / R-004.1 | `7930ff68…` | `bc1f0a4f3dbf` ✓ | `gate=0;tests=56/56;receipts=33/33` |
| `cf567c2` | 2 | R-004 / R-004.2 | `2c66865d…` | `cef5a352a197` ✓ | `gate=0;tests=56/56;receipts=34/34` |
| `5b4c4b0` | 3 | R-004 / R-004.3 | `cf567c24…` | `d89f8c0f4735` ✓ | `gate=0;tests=66/66;receipts=35/35` |
| `832b6d4` | 2 | R-004 / R-004.4 | `5b4c4b09…` | `7662c4b65c2b` ✓ | `gate=0;tests=66/66;receipts=36/36` |
| `a2d3037` | 5 | R-004 / R-004.5 | `832b6d42…` | `e9625b7428b0` ✓ | `gate=0;tests=73/73;receipts=37/37` |

`node tools/verify.mjs --rev a2d3037` 为 `1 绿 / 0 黄 / 0 红`、退出 0；当前 HEAD 复跑 gate 为 38/38，R-004.5 的 37/37 是提交前读数，自洽。R-004.3 的 `tests=66/66` 与 R-004.5 的 `tests=73/73` 是在工作树已含新测试、但该笔提交尚未计入 receipts 时取的读数，与「本笔提交前」口径不矛盾。

本审查单落盘后，`git status --porcelain -uall` 只列 `M docs/reviews/R-004.md`（该文件已随 `a2d3037` 入库，本轮为修改）；无代码、需求单、`STATE.md`、`README.md`、`IDEAS.md`、`CHANGELOG.md` 改动，未提交、未打 tag。

## 六项清单

1. **范围**：`git diff --stat 7930ff6..HEAD` 为 8 文件、958 insertions / 10 deletions：`IDEAS.md`、`README.md`、`STATE.md`、`docs/reviews/R-004.md`、`docs/specs/R-004.md`、`tools/lib/release.mjs`、`tools/release.mjs`、`tools/test/release.test.mjs`。R-004.5 单笔 5 文件；全部落在 R-004（工具 + 测试 + 审查修复 + 本圈文档/STATE）；`AGENTS.md` / `PROCESS.md` / `tools/gate.mjs` / `tools/lib/receipts.mjs` 零改动，无越界项。
2. **验收**：A1–A10 机器侧通过；A10 的发布报告待第 5/6 段。A7 的锚点单独分支和 A8 的 verify 分支仍有测试隔离残余（should / nit），不影响行为验收。
3. **红绿**：全库 73/73、release 17/17；上轮 M1/M2 与 S2/S3/N1–N3 的主要判据均经独立变异验证为真红；残留两处非阻塞测试隔离问题（锚点 should、S4 nit）。
4. **证据**：五笔回执五字段齐全；Card 均为 `R-004`，Batch `R-004.1`–`.5`；Anchor 指父提交；Scope-Sha 与实际改动一致；Gate 序列与提交/回执计数自洽；五笔 verify 绿；当前 gate 38/38。
5. **状态**：`STATE.md` 版本/锚点 = v0.3.0 → peeled `1cd6511`，与 tag 一致；已发布版本 3；审查开始前工作树干净；骨架改动 0；记录区写 `R-004 review`，未决 1 写「待 reviewer 复检」。裁决区「下一步」仍 `R-004 建设（工具 + 测试）`（S1，有意未代改，需人裁）。
6. **承诺**：README 已补 `--cwd` / `--help`，测试数 73；发布检查两条示例可复跑；spec 的 10 条与实现一致；`--json` 字段符合数据契约；只读实测前后不变。无新增 must 级承诺差异。

### 10 条验收逐条

| # | 验收 | 结论 | 证据 |
| :-: | :-- | :-- | :-- |
| 1 | `check --tag v0.3.0 --reviewed-head bb2c6c0` 退出 0；终端五绿 + bundle 跳过；支持 `--cwd`/`--json`/`--help`；用法错误退出 2 | 通过 | 真仓库 exit 0；`--cwd` 子目录 exit 0；`--help` exit 0；无子命令/未知参数 exit 2 |
| 2 | `--json` 一行，`{ok,tag,releaseCommit,card,checks:[{key,state,detail}]}`；`state ∈ pass/fail/skip`；`ok` 与退出码一致；`ok:false` 给 `code`/`message` | 通过 | 真仓库 JSON 单行；缺节负例断言 `CHECKS_FAILED` / `1 项红`；坏 tag / 非仓库错误路径退出 1/2 |
| 3 | 注解 tag peeled = 发布提交；注解首行含 R-xxx、全哈希、`git revert`；轻量 tag / 缺 Card / 缺哈希判红 | 通过 | v0.3.0 annotated、peeled `1cd6511`；`show` 五字段齐；缺 Card、缺全哈希、轻量 tag 夹具均红 |
| 4 | tag 树 `docs/specs`、`docs/reviews` 为空；非空判红并列文件 | 通过 | 真仓库 `process:pass`；`keepSpec` 夹具 `process:fail` 且列出 `docs/specs/R-001.md` |
| 5 | tag 树 `CHANGELOG.md` 有 `## [<version>]` 节，节内有 `### 回滚` 与 `git revert`；缺一判红 | 通过 | 真仓库 `changelog:pass`；缺回滚、缺本节夹具均红；缺节 detail 为 `缺 ## [1.0.0] 节` |
| 6 | `reviewed-head` 可解析且是 tag 祖先；`reviewed-head..tag` 去掉允许路径后为空；越界路径逐条列出；不可解析/非祖先红 | 通过 | 真仓库 `832b6d4` / `deadbeef` 均 `review-head:fail`、exit 1；late code、非祖先、不可解析夹具均红 |
| 7 | tag 树 STATE 的「下一步」为 R-xxx 或「待意图」；「版本」「锚点」含 `<version>`；不满足红 | 通过（锚点单独夹具为 should） | 真仓库 `state:pass`；`继续优化`、版本不符、`v1.0.0-rc1` 后缀夹具均红；锚点单独分支未命中（见 findings S2） |
| 8 | `--bundle` 时 `git bundle verify` 0 且 `list-heads` 含 `refs/tags/<tag>`；缺文件/验不过/不含 tag 红；未给跳过 | 通过（S4 隔离为 nit） | 真仓库 bundle pass；缺文件、corrupt、仅含 rc1 后缀 tag 夹具均红；禁用 verify 判红后 corrupt 夹具仍绿（见 findings S4） |
| 9 | 只读：前后 `git status --porcelain` 不变；不写仓库、不建 worktree、不联网；注入一次写盘证明会红 | 通过 | 真仓库前后均空；新负控断言变异 CLI 前后 `notEqual`，真实 CLI 写仓库根时负控/只读夹具均 0/1 红；注入 no-op 时负控 0/1 红 |
| 10 | 夹具覆盖绿/轻量/process/缺节/回滚/review-head/state/bundle/只读；`node --test` 全绿（56 → ≥64）；真仓库绿，发布报告贴输出 | 通过（机器侧）；发布报告待第 5/6 段 | 73/73、release 17/17；17 条 release 夹具覆盖所列类别；真仓库 exit 0；发布报告属发布段 |

## findings

| file:line | 级别 | 一句话 |
| :-- | :-: | :-- |
| `STATE.md:14` | should | S1：裁决区「下一步」仍写 `R-004 建设（工具 + 测试）`，记录区已 `R-004 审查`；按红线未代改，合法 R 号不阻塞，但发布审批时需人裁更新。 |
| `tools/test/release.test.mjs:270-286` | should | S2 残余：`STATE 版本/锚点不符` 夹具把版本和锚点同时改成 `v0.9.0`，只命中版本分支；单独禁用 `containsVersion(anchorMatch[1], ...)` 后该夹具仍 1/1 绿，锚点单独不符/后缀仍无负控。 |
| `tools/test/release.test.mjs:288-307` | nit | S4：corrupt bundle 同时让 `list-heads` 失败；单独禁用 `verify` 判红后该夹具仍 1/1 绿，未隔离 verify 判据。建议用缺 prerequisite、`list-heads` 可出的合法 bundle，或断言 detail `verify 失败`。 |

## 结论

- **must-fix：0**。上轮 M1（只读前后快照负控）与 M2（缺节夹具）经新夹具和独立变异验证已真红；S2/S3/N1–N3 的主要缺口已清零。
- **should：2**（S1 `STATE.md:14` 裁决区下一步，需人裁；S2 锚点单独分支的夹具残余）。
- **nit：1**（S4 corrupt 夹具未隔离 `verify` 分支）。
- 10 条验收：A1–A10 机器侧通过；A10 的发布报告待第 5/6 段；A7 锚点单独分支与 A8 verify 隔离为上述非阻塞残余。
- **建议发布**：must-fix 已为 0；S1 由人在发布审批时更新裁决区，S2/S4 可在发布前或下一圈补，不阻塞本轮发布。
- 只读属实：审查期间真仓库 `git status --porcelain` 前后均为空；本轮唯一写入是本审查单 `docs/reviews/R-004.md`（`a2d3037` 已入库，本次为修改），未改代码、需求单、STATE、README、IDEAS、CHANGELOG，未提交、未打 tag。
