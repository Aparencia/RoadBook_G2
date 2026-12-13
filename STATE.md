# STATE.md · RoadBook 2G

> 事实源。分两区：**裁决区**只由人改（或人当场裁后由 agent 落笔；首圈 bootstrap 已结束，见 PROCESS）；**记录区**由 agent 每笔回写。

## 项目身份

- 项目：RoadBook 2G（磁盘即流程；自己先跑通七段循环）
- 门禁：`node tools/gate.mjs`（tests + 全历史回执；黄也判红）
- 规约：`AGENTS.md`（硬规则）、`PROCESS.md`（七段）

## 裁决区（人）

- 当前需求：R-002 docs doctor 只读面（已批准，待发布）
- 下一步：R-002 审查后发布
- 版本：v0.1.0（2026-12-13 发布）
- 锚点：v0.1.0（tag 指向 b1ad74b）

## 记录区（agent）

- 圈状态：R-002 approved
- 工作树：干净（本笔提交后）
- 已发布版本：1（v0.1.0）
- 骨架改动（自 v0.1.0 起）：0
- 槽位：rule / state / fact / judgment / lesson / process / history（process 已开；fact、lesson 暂无文件）
- 未决：
  1. R-002 已批准，待发布 v0.2.0。
  2. doctor 实跑：5/7 槽位（缺 fact、lesson），unmatched 5（README + design 三份 + refactor），process 1。
  3. v0.1.0 是首版，无上一发布可回滚；v0.2.0 发布后做一次回滚演练。
  4. 人验收 v0.1.0：用户 2026-12-13 回复「继续」，按上下文视为通过。
- 最近完成：
  - 2026-12-13 · R-002.6：用户选择「批」，确认 7 条验收并授权下一步 R-002；裁决区按此落笔（人裁记录）。
  - 2026-12-13 · R-002.5：审查单落盘；must-fix 2–6 清零。
  - 2026-12-13 · R-002.4：审查 must-fix（槽位优先级、fact 配置扫描、台账状态），46 条测试。
