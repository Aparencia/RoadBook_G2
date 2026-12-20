# RoadBook 2G

**状态**：**v0.7.0（2026-12-20）已发布**：在 `v0.6.0`（G2 四张卡 + 只读 `flow`）之上新增 R-007 图导——六类选图目录 `tools/diagram.mjs`、`flow` 的阶段图提示与 `## 图示` 取舍证据、四张卡接图、可留存的设计/决策图；独立审查三轮通过（must-fix 0），99 条契约测试。`node tools/gate.mjs` 是"完成"的唯一入口。版本与回滚见 [CHANGELOG.md](<CHANGELOG.md>)。

## 这是什么

RoadBook 的第二代。目标不变——流程知识放磁盘、agent 按事实取卡、人只做裁决与验收；**实现、规则、门禁、目录结构全部重写**，不继承 v1 的任何代码。

## v1 在哪、怎么用

`D:/Code/RoadBook`（`v0.9.2` @ `67b25b7`）**只读参考**：

- 可以读它的设计稿、卡片判据、踩坑记录
- 可以把它当黑盒 oracle 跑（零依赖 node CLI），比对行为
- 不搬代码、不继承它的规则与文件预算、不假设它的契约必须保留

使用协议见 [重构计划 §3](<docs/refactor/REFACTOR_2026-12-09_roadbook-2g.md>)；它只是参考，不是裁决依据。

## 门禁与回执

`node tools/gate.mjs`：tests 实际执行数（passed）> 0 且失败 0，全历史回执无红无黄；退出 0 才是"完成"。
`tools/receipt.mjs` 是提交入口：`stage` 预演与暂存、`commit` 提交并回读、`verify` 审计历史、`show` 读单笔回执。设计见 [design/git-commit.md](<design/git-commit.md>)。

```
node tools/gate.mjs
node tools/receipt.mjs verify --range e1f39e8..HEAD
node tools/receipt.mjs stage --manifest .git/manifest.txt --dry-run
node tools/receipt.mjs commit --expect-tree <stage 输出的树> --card R-001 --batch R-001.5 \
  --type fix --scope gate --summary "一句话" --gate "gate=0;tests=46/46"
node tools/receipt.mjs show --rev HEAD
```

自检：`node --test tools/test/`（99 条，含负控）。

## 文档体检

`node tools/docs.mjs doctor`：只读四行——槽位覆盖与未归类、触发器（本圈 `n/a`）、台账悬挂、process 积压。`--json` 给同一份数据。

## 圈迹

`node tools/trace.mjs` 只读派生每圈七段证据、门禁读数与历史圈；终端按实际顺序，`--json` 给 DSH 左栏「圈迹」页同一份数据。

```
node tools/trace.mjs                      # 当前圈（STATE「当前需求」，取不到取最新）
node tools/trace.mjs --cycle R-002        # 指定圈
node tools/trace.mjs --all                # 跨圈摘要：批次 / 时长 / gate / 骨架 diff / tag
node tools/trace.mjs --cycle R-002 --json # 页面契约：round / segments / gate / history
```

第 5 段「上线」只有 `STATE.md` 一句话，标「仅声明」，不画成产物；数据全来自 git，不写盘。DSH 左栏「圈迹」页是外部查看器，不属于本仓库。

① 想法的来源可写 `第 N 条`、单条自由文本，或成对引号「…」引用的多条；逐条匹配，引号与空白归一，任一引用未命中整段记「缺失」。

## 流程入口（G2）

`node tools/flow.mjs --card R-xxx` 只读派生一个需求走到了哪一段（需求 / 取卡 / 建设 / 审查 / 已交付）、已有和缺失的证据、下一步以及本阶段该读的卡；`--json` 给同一份数据。它只指路，不是新门禁，也不写盘；未知需求号退出 1，不代拟需求。

```
node tools/flow.mjs --card R-006
node tools/flow.mjs --card R-005 --json
```

首批四张流程卡在 `cards/`，中文单源，重写自 v1 的 2-2 需求范围、4-1 分批编码、4-2 代码审查、5-1 归档；每张头部有阶段、触发、产物、出口、出处。开工先跑入口，按卡号读原文。

## 图导（按阶段选图）

`node tools/diagram.mjs` 是只读选图目录：按六类开发阶段列出常见图，每条写清「回答什么问题、何时优先用」。`--phase` 只看一类，`--stage` 按 RoadBook 阶段取建议，`--json` 给同一份数据。完整目录以命令为准，怎么选、写到哪、哪些要留存见 [design/diagrams.md](<design/diagrams.md>)。

```
node tools/diagram.mjs
node tools/diagram.mjs --phase 详细/程序设计
node tools/diagram.mjs --stage 建设
node tools/diagram.mjs --stage 审查 --json
```

- `node tools/flow.mjs --card R-xxx` 的文本多一行 `图：` 提示（含阶段图类与命令），`--json` 多 `diagrams` 数组（当前阶段对应的图类对象）；阶段判定不变。
- 需求单 `## 图示` 写清画什么（Mermaid 源码或等价纯文本）或「不画：理由」。`flow` 把它识别为「图示取舍」证据：缺失、仅标题/加粗标签、仅 HTML 注释、仅空代码围栏只记入 `missing`，不改变阶段、不阻断 `gate`。机器只判有没有写取舍，不判图好不好、准不准。
- 四张流程卡已接上动作：`2-2` 在报批前选图，`4-1` 让图跟实现一起改，`4-2` 核对图与 diff/代码一致，`5-1` 留存复用图并回流。R-007 的实走图见 [docs/decisions/2026-12-20_diagram-first.md](<docs/decisions/2026-12-20_diagram-first.md>)。
- 不安装/不调用 Mermaid、Graphviz 等第三方渲染器；图以 Markdown 里的源码进 git，不声称已做视觉渲染验证。`diagram` 与 `flow` 均只读。

## 发布检查

`node tools/release.mjs check --tag <版本> --reviewed-head <sha>`：只读核对发布证据——注解 tag 与 R 号、tag 树 `docs/specs` / `docs/reviews` 为空、CHANGELOG 有本节与回滚、审查头到 tag 之间除整合文档外零改动、STATE 下一步；可选 `--bundle` 校验备份。`--cwd <dir>` 同其他工具，`--help` 打用法；`--json` 给同一份数据；未给 `--bundle` 时该行 `[跳过]`。

```
node tools/release.mjs check --tag v0.3.0 --reviewed-head bb2c6c0
node tools/release.mjs check --tag v0.3.0 --reviewed-head bb2c6c0 --bundle .git/backups/roadbook-2g-v0.3.0.bundle
```

它只证明这些事实齐全，不证明发布获批；不写盘、不改 `gate`。

## 七段循环

一页纸在 [PROCESS.md](<PROCESS.md>)：想法 → 需求 → 建设 → 审查 → 上线 → 版本 → 下一圈。
硬规则在 [AGENTS.md](<AGENTS.md>)；当下状态在 [STATE.md](<STATE.md>)；想法池在 [IDEAS.md](<IDEAS.md>)。

## 目录

- [`design/git-files.md`](<design/git-files.md>) —— git 文件管理与提交回执的总设计
- [`design/git-commit.md`](<design/git-commit.md>) —— 提交面（stage / commit）的设计与接口契约
- [`design/docs.md`](<design/docs.md>) —— 项目文档管理：七槽位、认领制、tag 即整合证明
- [`design/diagrams.md`](<design/diagrams.md>) —— 图导：按阶段选图、`## 图示` 写法、留存与机器判不了什么
- [`tools/`](<tools/>) —— 回执工具、gate、流程入口与契约测试
- [`cards/`](<cards/>) —— 首批四张流程卡：需求范围 / 分批编码 / 代码审查 / 归档交付
- `docs/specs/`、`docs/reviews/` —— 当前圈的过程文档，发布前整合删除
- [`docs/decisions/`](<docs/decisions/>) —— 决策与判断（永不删）
- [`CHANGELOG.md`](<CHANGELOG.md>) —— 版本记录与回滚命令
- [`docs/refactor/REFACTOR_2026-12-09_roadbook-2g.md`](<docs/refactor/REFACTOR_2026-12-09_roadbook-2g.md>) —— 重建计划与批次

## 当前没有的东西

没有知识卡库（只有 `cards/` 四张流程卡）、没有 DSH 插件、没有其他项目接入、没有自动裁决、没有图渲染器或自动画图。连续四圈不改骨架已达成（v0.2.0–v0.5.0），R-007 再次零改骨架；R-007 作为 v0.6.0 G2 竖切后的首个真实需求，已按选图入口、取卡、分批建设、独立审查与发布清点走到交付（见 CHANGELOG v0.7.0）。
