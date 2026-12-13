# STATE.md · RoadBook 2G

> 事实源。分两区：**裁决区**只由人改（或人当场裁后由 agent 落笔；首圈 bootstrap 已结束，见 PROCESS）；**记录区**由 agent 每笔回写。

## 项目身份

- 项目：RoadBook 2G（磁盘即流程；自己先跑通七段循环）
- 门禁：`node tools/gate.mjs`（tests + 全历史回执；黄也判红）
- 规约：`AGENTS.md`（硬规则）、`PROCESS.md`（七段）

## 裁决区（人）

- 当前需求：R-002 docs doctor 只读面
- 下一步：R-002.4 独立审查（`docs/reviews/R-002.md`）
- 版本：v0.1.0（2026-12-13 发布）
- 锚点：v0.1.0（tag 指向 b1ad74b）

## 记录区（agent）

- 圈状态：R-002 review
- 工作树：干净（本笔提交后）
- 已发布版本：1（v0.1.0）
- 骨架改动（自 v0.1.0 起）：0
- 未决：
  1. doctor 实跑：5/7 槽位（缺 fact、lesson），unmatched 5（README + design 三份 + refactor），process 1。
  2. 触发器计数本圈输出 `n/a`。
  3. v0.1.0 是首版，无上一发布可回滚；回滚演练留到 v0.2.0。
  4. 人验收 v0.1.0：用户 2026-12-13 回复「继续」，按上下文视为通过。
- 最近完成：
  - 2026-12-13 · R-002.2：docs doctor 四行只读面 + 5 条夹具测试，全库 45 条。
  - 2026-12-13 · R-002.1：需求单与 v0.1.0 验收记录。
