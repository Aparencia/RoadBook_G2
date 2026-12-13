# STATE.md · RoadBook 2G

> 事实源。分两区：**裁决区**只由人改（或人当场裁后由 agent 落笔）；**记录区**由 agent 每笔回写。

## 项目身份

- 项目：RoadBook 2G（磁盘即流程；自己先跑通七段循环）
- 门禁：`node tools/gate.mjs`（tests + 全历史回执；黄也判红）
- 规约：`AGENTS.md`（硬规则）、`PROCESS.md`（七段）

## 裁决区（人）

- 当前需求：无（R-002 已发布）
- 下一步：待意图（IDEAS 候选：gate 需求线对账 / 想法池到期）
- 版本：v0.2.0（2026-12-13 发布，tag 指向 712dd07）
- 锚点：v0.2.0（tag 指向 712dd07）

## 记录区（agent）

- 圈状态：R-002 released
- 工作树：干净（本笔提交后）
- 已发布版本：2（v0.1.0、v0.2.0）
- 骨架改动（自 v0.1.0 起）：0（第二圈）
- 槽位：rule / state / fact / judgment / lesson / process / history（process 已开；fact、lesson 暂无文件）
- 未决：
  1. R-003 待意图；IDEAS 候选两条（gate 需求线对账、想法池到期）。
  2. 回滚演练通过：`git revert --no-commit v0.1.0..v0.2.0` exit 0，7 个文件，重置后干净。
  3. 备份：`.git/backups/roadbook-2g-v0.2.0.bundle`（`git bundle verify` 通过，含 v0.1.0/v0.2.0 两个 tag；本地非异地）。
  4. 稳定还差第三圈：连续两圈骨架零改动才算稳定，R-002 是第一圈零改动。
  5. v0.2.0 tag 的 doctor 读数为 4/7：process 按整合规则为空，fact/lesson 本就缺。
  6. 人验收：v0.1.0「继续」、R-002「批」，均有记录。
- 最近完成：
  - 2026-12-13 · R-002.8：发布后证据（干净副本 gate 46/46、回滚演练、bundle verify）；版本/锚点按用户批准发布落笔。
  - 2026-12-13 · R-002.7：发布提交 712dd07；tag v0.2.0。
  - 2026-12-13 · R-002 全圈：docs doctor、两轮审查、整合。
