# RoadBook 2G

**状态**：重建中（2026-12-10 起）。仓库里现在只有种子：本文件、`.gitignore`、`.gitattributes`、一份规则占位 `AGENTS.md`、两份设计稿。

## 这是什么

RoadBook 的第二代。目标不变——流程知识放磁盘、agent 按事实取卡、人只做裁决与验收；**实现、规则、门禁、目录结构全部重写**，不继承 v1 的任何代码。

## v1 在哪、怎么用

`D:/Code/RoadBook`（`v0.9.2` @ `67b25b7`）**只读参考**：

- 可以读它的设计稿、卡片判据、踩坑记录
- 可以把它当黑盒 oracle 跑（零依赖 node CLI），比对行为
- 不搬代码、不继承它的规则与文件预算、不假设它的契约必须保留

使用协议见 [重构计划 §3](<docs/refactor/REFACTOR_2026-12-09_roadbook-2g.md>)。

## 目录

- [`design/git-files.md`](<design/git-files.md>) —— git 文件管理与提交回执的设计
- [`docs/refactor/REFACTOR_2026-12-09_roadbook-2g.md`](<docs/refactor/REFACTOR_2026-12-09_roadbook-2g.md>) —— 重建计划与批次

## 当前没有的东西

没有 `check.ps1`、没有 `STATE.md`、没有卡片、没有插件。规则与门禁是 G1 批次的产物，在它们立起来之前，本仓库不接受"门禁通过"这类声明。
