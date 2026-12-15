# CHANGELOG

## [0.6.0] - 2026-12-16

第六圈：G2 竖切——从需求提出到交付。新增四张重写流程卡与只读入口 `tools/flow.mjs`。骨架文件在 `v0.5.0..v0.6.0` 改了 `PROCESS.md` 一处入口指引（不是判据）；`AGENTS.md`、`tools/gate.mjs`、`tools/lib/receipts.mjs` 零改动。

### 新增

- `cards/2-2-需求范围.md`、`cards/4-1-分批编码.md`、`cards/4-2-代码审查.md`、`cards/5-1-归档.md`：重写自 v1 同名卡，中文单源，头部五字段（阶段 / 触发 / 产物 / 出口 / 出处）（R-006）
- `tools/flow.mjs` + `tools/lib/flow.mjs`：按需求号只读派生阶段（需求 / 取卡 / 建设 / 审查 / 已交付）、已有与缺失证据、下一步与适用卡；`--json` 给同一份数据，未知 R 号退出 1（R-006）
- `tools/test/flow.test.mjs`：13 条夹具——draft / 取卡 / 建设 / 审查 / 已交付、空取卡、缺 CHANGELOG 节、未知 R、只读、用法、四卡字段、真仓库 R-005；契约测试 75 → 88（R-006）
- `README.md` 增流程入口（G2）用法；`PROCESS.md` 增入口指引（只指路，不是新判据）（R-006）

### 变更

- `tools/lib/trace.mjs` 仅导出 `findVersion` 供 flow 复用；既有 trace 输出未变（R-006）
- `IDEAS.md` G2 竖切行 active → done，审查残余入池；`STATE.md` 收尾回写；过程文档随发布整合删除（R-006）
- 用卡记录：`2-2 需求范围`、`4-1 分批编码`、`4-2 代码审查`、`5-1 归档（交付）`。卡改变了什么决定：`4-1` 的「判据宁少勿假、判不了写人判」让本轮只做只读派生，没有新增门禁判据（R-006）

### 审查

- 独立子代理一轮（新上下文、非作者、只读）：must-fix 0，should 3、nit 1，结论通过。审查头 `dc50854` 复跑 gate 88/88、receipts 56/56、exit 0；另做五项临时变异均真红。
- 残余：S1 flow 只认精确 `approved`，状态推进到 building / review / released 会被报回「需求」；S2 轻量 tag 也算已交付；S3 tag 打在本卡之外的后续整合提交会漏判已交付；N1 空代码围栏算非空取卡记录。四条已入 IDEAS，下一圈处理。
- 审查单随发布整合删除：`git show 0ab0446:docs/reviews/R-006.md`。

### 回滚

- 从 v0.6.0 回到 v0.5.0：`git revert --no-commit v0.5.0..v0.6.0`，检查后提交。
- 只读回看：`git checkout v0.5.0`。
- 发布提交见 tag `v0.6.0` 的注解（含提交哈希）。

## [0.5.0] - 2026-12-14

第五圈：圈迹想法识别（来源多行）。骨架文件（`AGENTS.md` / `PROCESS.md` / `tools/gate.mjs` / 回执 schema）在 `v0.4.0..v0.5.0` 之间零改动；连续四圈零改动。

### 修复

- `tools/lib/trace.mjs`：`findIdea` 把来源里成对引号引用的每条想法逐条匹配，引号/空白归一；任一引用未命中整段记缺失，不做部分命中（R-005）
- R-004 圈迹 ① 由「缺失」修正为产物：`IDEAS.md「发布检查：…」「审查头守卫：…」@2c66865`（R-005）
- 2 条 trace 夹具：来源引两行、两行中一行未命中的负控；全库契约测试 73 → 75（R-005）

### 变更

- `IDEAS.md` R-005 行 active → done；审查 S1/S2/S3 残余入池（R-005）
- `STATE.md` 收尾回写；过程文档随发布整合删除（R-005）

### 审查

- 独立子代理一轮（新上下文、非作者、只读）：must-fix 0，should 4、nit 2，结论通过。
- 残余：S1 R-005.5 回执 Gate 计数误记（44/44，应为 45/45）、S2 验收 #5 缺入库夹具、S3 未闭合引号静默部分命中；已记入 STATE 与 IDEAS。
- 审查单随发布整合删除：`git show 82a8dbf:docs/reviews/R-005.md`。

### 回滚

- 从 v0.5.0 回到 v0.4.0：`git revert --no-commit v0.4.0..v0.5.0`，检查后提交。
- 只读回看：`git checkout v0.4.0`。
- 发布提交见 tag `v0.5.0` 的注解（含提交哈希）。

## [0.4.0] - 2026-12-14

第四圈：发布证据链。骨架文件（`AGENTS.md` / `PROCESS.md` / `tools/gate.mjs` / 回执 schema）在 `v0.3.0..v0.4.0` 之间零改动；与 v0.2.0、v0.3.0 连续三圈零改动。

### 新增

- `tools/release.mjs` + `tools/lib/release.mjs`：只读核对发布证据——注解 tag 与 R 号、tag 树 `docs/specs` / `docs/reviews` 为空、CHANGELOG 本节与回滚、审查头到 tag 之间除整合文档外零改动、STATE 下一步、可选 bundle 精确 ref（R-004）
- 17 条 release 夹具：绿、轻量 tag、process 非空、CHANGELOG 缺节/回滚、缺 Card/全哈希、审查头后改代码/非祖先/不可解析、STATE 下一步/版本/后缀、bundle 缺文件/verify 失败/后缀 tag、只读前后快照与变异负控；全库契约测试 56 → 73（R-004）

### 变更

- `README.md` 增发布检查用法与边界；`--cwd` / `--help` / `--json` / `--bundle` 与实现一致（R-004）
- `IDEAS.md` R-004 两行 active → done；残余 S2/S4 入池（R-004）

### 审查

- 独立子代理两轮（新上下文、非作者、只读）：首轮 must-fix 2（A9 只读负控、A10 缺节夹具）；复检 must-fix 0，建议发布。
- 残余 should/nit：STATE 裁决区下一步待人裁（S1）、锚点单独分支夹具（S2）、corrupt bundle 未隔离 verify（S4）；已记入 IDEAS 与 STATE。
- 审查单随发布整合删除：`git show c4335c7:docs/reviews/R-004.md`。

### 回滚

- 从 v0.4.0 回到 v0.3.0：`git revert --no-commit v0.3.0..v0.4.0`，检查后提交。
- 只读回看：`git checkout v0.3.0`。
- 发布提交见 tag `v0.4.0` 的注解（含提交哈希）。

## [0.3.0] - 2026-12-14

第三圈：圈迹数据层。骨架文件（`AGENTS.md` / `PROCESS.md` / `tools/gate.mjs` / 回执 schema）在 `v0.2.0..v0.3.0` 之间零改动；与 v0.2.0 连续两圈零改动，七段循环稳定条件成立。

### 新增

- `tools/trace.mjs` + `tools/lib/trace.mjs`：只读派生每圈七段证据、门禁读数与历史圈；终端按实际顺序，`--json` 给 DSH 左栏「圈迹」页同一份数据（R-003）
- 10 条 trace 夹具：七段齐、缺 review、缺 tag、仅声明、状态行历史、实际顺序、未识别、只读、`--all` 摘要、当前圈回落；全库契约测试 46 → 56（R-003）

### 变更

- `README.md` 增圈迹用法与 `--json` 数据契约；STATE 同步（R-003）
- `IDEAS.md`「圈迹」行 active → done（R-003）

### 审查

- 独立子代理两轮（新上下文、非作者、只读）：首轮 M1 只读双快照等；复检 must-fix 0，M1 负控真红、还原全绿。
- 审查单随发布整合删除：`git show 061af8a:docs/reviews/R-003.md`。
- S6（R-003.4 改裁决区「下一步」缺人裁记录）由用户 2026-12-14 追认，随本笔记录。

### 回滚

- 从 v0.3.0 回到 v0.2.0：`git revert --no-commit v0.2.0..v0.3.0`，检查后提交。
- 只读回看：`git checkout v0.2.0`。
- 发布提交见 tag `v0.3.0` 的注解（含提交哈希）。

## [0.2.0] - 2026-12-13

第二圈：docs doctor 只读面。骨架文件（`AGENTS.md` / `PROCESS.md` / `tools/gate.mjs` / 回执 schema）在 `v0.1.0..v0.2.0` 之间零改动。

### 新增

- `tools/docs.mjs doctor`：四行文档体检（槽位 / 触发器 `n/a` / 台账 / process 积压），`--json`；只读（R-002）
- 6 条夹具测试：七槽位、缺槽位 + unmatched、路径优先级与 fact 配置、process 首次提交年龄、台账状态与悬挂、只读（R-002）

### 变更

- 全库契约测试 40 → 46；README 增 doctor 用法（R-002）
- `design/docs.md` 补 2026-12-13 注：process 已开、2G 路径扩展、台账状态口径（R-002）

### 审查

- 独立子代理两轮：首轮 6 条 must-fix；复检 M3–M6 清零；M1/M2 由用户 2026-12-13 选择「批」，确认 7 条验收并授权下一步 R-002。
- 审查单随发布整合删除：`git show 770c06b:docs/reviews/R-002.md`。

### 回滚

- 从 v0.2.0 回到 v0.1.0：`git revert --no-commit v0.1.0..v0.2.0`，检查后提交。
- 只读回看：`git checkout v0.1.0`。
- 发布提交见 tag `v0.2.0` 的注解（含提交哈希）。

## [0.1.0] - 2026-12-13

首版是**自用骨架**：2G 能用自己的七段循环走完这一圈，不是可分发给其他项目的流程包。

### 新增

- 七段循环骨架：`AGENTS.md` 最小宪法、`PROCESS.md` 七段规约、`STATE.md` 状态、`IDEAS.md` 想法池（R-001）
- `tools/gate.mjs`：tests + 全历史回执两条判据；7 条契约测试（空目录 / 失败 / 全跳过 / merge 黄 / 缺 trailer / Anchor 不符 / 绿）（R-001）
- `docs/decisions/2026-12-13_loop-contract.md`：七段循环契约与两圈验收（R-001）

### 变更

- `AGENTS.md` 由占位改为最小宪法；规则版本 `2026-12-13.2`（R-001）
- 提交回执的 `Card` 语义定为需求号（`R-xxx`），`Batch` 为需求内批次（R-001）
- 全库契约测试 33 → 40 条；`gate` 成为"完成"的唯一入口（R-001）

### 审查

- 两轮独立子代理审查：首轮 6 条 must-fix，复检新增 1 条（M7 全跳过假绿），全部清零后发布。
- 审查单随发布整合删除：`git show bedec48:docs/reviews/R-001.md`。

### 回滚

- v0.1.0 是首版，没有上一发布。只读回看骨架发布前：`git checkout d872496`。
- 撤销整圈改动：`git revert --no-commit d872496..v0.1.0`，检查后提交。
- 发布提交见 tag `v0.1.0` 的注解（含提交哈希）。
