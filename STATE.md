# STATE.md · RoadBook 2G

> 事实源。分两区：**裁决区**只由人改（或人当场裁后由 agent 落笔）；**记录区**由 agent 每笔回写。

## 项目身份

- 项目：RoadBook 2G（磁盘即流程；自己先跑通七段循环）
- 门禁：`node tools/gate.mjs`（tests + 全历史回执；黄也判红）
- 规约：`AGENTS.md`（硬规则）、`PROCESS.md`（七段）

## 裁决区（人）

- 当前需求：R-005（圈迹想法识别：来源多行）
- 下一步：R-005 建设
- 版本：v0.4.0（2026-12-14 发布，tag 指向 5976010）
- 锚点：v0.4.0（tag 指向 5976010）

## 记录区（agent）

- 圈状态：R-004 released
- 工作树：干净（本笔提交后）
- 已发布版本：4（v0.1.0、v0.2.0、v0.3.0、v0.4.0）
- 骨架改动（自 v0.1.0 起）：0（第四圈；R-002、R-003、R-004 连续三圈零改动）
- 槽位：rule / state / fact / judgment / lesson / process / history（process 已开；fact、lesson 暂无文件）
- 未决：
  1. 下一圈待意图；IDEAS 候选两条（删除台账 / R-004 残余测试隔离）。
  2. 回滚演练通过：`git revert --no-commit v0.3.0..v0.4.0` exit 0，7 个文件，重置后干净。
  3. 备份：`.git/backups/roadbook-2g-v0.4.0.bundle`（`git bundle verify` 通过，含四个 tag；本地非异地）。
  4. 连续三圈骨架零改动已达成（R-002、R-003、R-004）。
  5. v0.4.0 release check 自检全绿（tag/process/changelog/review-head/state/bundle）；doctor 4/7，process 按整合为空，fact/lesson 本就缺；unmatched 5。
  6. 圈迹 R-004 ① 未识别：需求单来源行写了两条 IDEAS 行，trace 只按单条匹配；下一圈候选，不影响 release check。
  7. 人验收：v0.1.0「继续」、R-002「批」、R-003「批」（含 S6 追认）、R-004「是」，均有记录。
- 最近完成：
  - 2026-12-14 · R-005.5：用户「批」5 条验收；需求单转 approved，裁决区落 R-005，进入建设。
  - 2026-12-14 · R-004.8：发布后证据（干净副本 gate 73/73；回滚演练 7 文件；bundle verify；release check 自检全绿）；版本/锚点按用户批准落笔。
  - 2026-12-14 · R-004.7：发布 v0.4.0（发布证据链；过程文档删除；tag）。
  - 2026-12-14 · R-004.6：复检 must-fix 0；审查单定稿；gate 73/73。
  - 2026-12-14 · R-004.5：审查 M1/M2 修复（只读快照、缺节夹具）；bundle 精确 ref；gate 73/73。
  - 2026-12-14 · R-004.4：README 发布检查用法与数据契约；STATE 记录区同步（审查态）。
  - 2026-12-14 · R-004.3：release 只读检查 + 审查头守卫；10 条夹具，gate 66/66。
  - 2026-12-14 · R-004.2：用户「继续」批 10 条验收；裁决区落 R-004，进入建设。
  - 2026-12-14 · R-004.1：IDEAS 三条 + docs/specs/R-004.md draft；gate 56/56、34/34。
  - 2026-12-14 · R-003.8：发布后证据（干净副本 gate 56/56；回滚演练 7 文件；bundle verify）；版本/锚点按用户批准落笔。
  - 2026-12-14 · R-003.7：发布 v0.3.0（圈迹数据层；过程文档删除；tag；S6 追认）。
  - 2026-12-13 · R-003.6：复检 must-fix 0；S2–S5 / N7–N12 清零；审查单定稿；gate 56/56。
