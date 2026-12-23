# R-001 流程骨架

状态：review（首圈 bootstrap：2026-12-13 用户授权 agent 代行需求批准、must-fix 裁决与裁决区回写；发布由人验收）
来源：IDEAS.md 第 1 条
档位：S

## 现象

2G 有回执工具（verify / stage / commit / show，33 条测试绿），但：

- 规则是占位，`AGENTS.md` 自己写着"没有生效的流程规则"；
- 没有 `STATE.md`，每轮从对话上下文接续；
- 没有一条命令能代表"完成"；
- 七段生命周期（想法 / 需求 / 建设 / 审查 / 上线 / 版本 / 下一圈）没有产物与出口。

## 目标

七段各有一份最小产物与一个可判出口；用这套骨架走完 R-001 自己的发布，圈末打出 `v0.1.0`。

## 验收

1. `node tools/gate.mjs` 在当前 HEAD 退出 0，输出含 tests 与 receipts 两段读数。
2. `AGENTS.md` 只写两类条款：不可委托的、能判的；判不了的写明"人判"，不许装作机器判。
3. 从 `v0.1.0` 的干净副本（`git worktree add` 到 tag）跑 gate 退出 0。
4. 新会话只读 `AGENTS.md` / `STATE.md` / `PROCESS.md`，能报出：当前版本、下一步需求号、门禁命令。
5. 发布提交的树里 `docs/specs` 与 `docs/reviews` 为空（整合已完成）。
6. 独立审查的 must-fix 清零；审查单在 `docs/reviews/R-001.md`。

## 非目标

- docs doctor 的实现（下一圈 R-002）。
- DSH 打包 / 插件 / 其他项目接入。
- v1 的 49 对知识卡（中英 98 份）的迁移与双语。
- 自动裁决、自动提交、hook、路由脚本。
