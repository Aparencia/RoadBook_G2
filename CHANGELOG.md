# CHANGELOG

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
