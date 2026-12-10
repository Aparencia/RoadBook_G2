# RoadBook 2G

**状态**：重建中（2026-12-10 起）。仓库里有种子文档、三份设计稿、回执工具（`tools/`，33 条契约测试全绿）、一份规则占位 `AGENTS.md`。

## 这是什么

RoadBook 的第二代。目标不变——流程知识放磁盘、agent 按事实取卡、人只做裁决与验收；**实现、规则、门禁、目录结构全部重写**，不继承 v1 的任何代码。

## v1 在哪、怎么用

`D:/Code/RoadBook`（`v0.9.2` @ `67b25b7`）**只读参考**：

- 可以读它的设计稿、卡片判据、踩坑记录
- 可以把它当黑盒 oracle 跑（零依赖 node CLI），比对行为
- 不搬代码、不继承它的规则与文件预算、不假设它的契约必须保留

使用协议见 [重构计划 §3](<docs/refactor/REFACTOR_2026-12-09_roadbook-2g.md>)。

## 回执工具

`tools/receipt.mjs` 是唯一入口：`verify` 审计历史、`stage` 预演与暂存、`commit` 提交并回读、`show` 读单笔回执。设计见 [design/git-commit.md](<design/git-commit.md>)。

```
node tools/receipt.mjs verify --range e1f39e8..HEAD
node tools/receipt.mjs stage --manifest .git/manifest.txt --dry-run
node tools/receipt.mjs commit --expect-tree <stage 输出的树> --card G1a --batch G1a.4 \
  --type feat --scope receipt --summary "一句话" --gate "tests=33/33"
node tools/receipt.mjs show --rev HEAD
```

自检：`node --test tools/test/`（33 条，含负控与变异检查过的判据）。

## 目录

- [`design/git-files.md`](<design/git-files.md>) —— git 文件管理与提交回执的总设计
- [`design/git-commit.md`](<design/git-commit.md>) —— 提交面（stage / commit）的具体设计与接口契约
- [`design/docs.md`](<design/docs.md>) —— 项目文档管理：七槽位、认领制、tag 即整合证明
- [`tools/`](<tools/>) —— 回执工具与契约测试
- [`docs/refactor/REFACTOR_2026-12-09_roadbook-2g.md`](<docs/refactor/REFACTOR_2026-12-09_roadbook-2g.md>) —— 重建计划与批次

## 当前没有的东西

没有总门禁（`check.ps1` 那类）、没有 `STATE.md`、没有卡片、没有插件。规则体系（A/B/C/D 怎么取）尚未立；在它立起来之前，本仓库只接受"可复跑的命令 + 真实输出"作为证据，不接受"门禁通过"这类声明。
