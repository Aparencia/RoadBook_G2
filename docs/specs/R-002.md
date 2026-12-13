# R-002 docs doctor 只读面

状态：approved（2026-12-13 用户确认 7 条验收；对话选择「批：7 条验收 + 下一步 R-002」）
来源：`IDEAS.md` docs doctor 行
档位：S

批准记录：2026-12-13 用户选择「批」，确认本单 7 条验收，并授权 `STATE.md` 下一步 = R-002（审查后发布）。

## 现象

`design/docs.md` 写了七槽位、认领制、触发器、台账、process 积压，但没有任何可跑的东西；文档有没有腐坏只能靠人翻。

## 目标

一条只读命令输出四行体检，红不红都跑，不改任何文件；同时用它验证第二圈"骨架不动也能上一个功能"。

## 验收

1. `node tools/docs.mjs doctor` 在当前仓库输出四行，前缀分别为 `slots:` / `triggers:` / `ledger:` / `process:`，退出 0；`--json` 给同一份数据。
2. 槽位：先按生命周期路径识别，名称关键词只用于剩余文件；缺槽位写进 `(missing: ...)`；无法归类的 `.md` 与配置文件计入 `unmatched`。
3. 台账：`docs/registry/docs.ledger.jsonl` 存在时逐行校验；只认 `planned` / `deprecated` / `retired`（`expires` / `replacedBy` 是字段，本圈不校验内容）；非 `retired` 且路径不在库 = `dangling`。
4. process：统计 `docs/specs`、`docs/reviews`、`docs/plans` 的文件数与最旧天数（git 提交日期）。
5. 夹具测试覆盖：七槽位齐、缺槽位 + unmatched、路径优先级与 fact 配置扫描、process 积压、ledger 状态与悬挂、只读。
6. 只读：不写盘、不改索引。
7. 第二圈闭环判据：`AGENTS.md` / `PROCESS.md` / `tools/gate.mjs` / 回执 schema 在 `v0.1.0..v0.2.0` 之间零改动。

## 非目标

- 触发器计数（`hit` / `false` / `miss`）：本圈 `triggers:` 输出 `n/a（无计数）`。
- 认领扫描的覆盖表写入、锚点校验、写面（归档 / 登记）。
- target 项目接入。
