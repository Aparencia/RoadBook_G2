# Git 文件管理与回执 · 设计

> 2026-12-09 · 2G 设计稿 · 待确认 ｜ 关联：[2G 重构计划](../docs/refactor/REFACTOR_2026-12-09_roadbook-2g.md)
> 2026-12-11 修订：§2 索引按 [docs.md §4](<docs.md>) 同口径拆成派生缓存与异常台账——派生的不入库，判断的才入库。
> 范围：RoadBook 自身仓库（self）与它指导的项目（target）两档。不含 GUI、常驻进程、数据库。

## 0. 一句话

git 是唯一事实源：文件的存在、变化、范围与门禁结果全部由 git 派生；仓库内的索引是可重建的缓存，提交消息里的 trailer 是不可编辑的回执。

## 1. 两个根，两档规则

| 档 | 对象 | 启用 | 
| :-- | :-- | :-- |
| self | RoadBook 自身 | 异常台账、引用、预算、D14 拆分、双语镜像、包白名单 |
| target | 被指导项目 | 锚点、批次账本、工作树干净、回滚点（只这四项） |

不混用的理由：用户项目没有 49 张双语卡，也不该因为一个文件超过 500 行判红。把 self 的判据套上去会红一片，然后所有人开始忽略告警。

## 2. 索引表

两个文件，与 [docs.md §4](<docs.md>) 同口径：派生的不入库，判断的才入库。

| 文件 | 入库 | 内容 |
| :-- | :-- | :-- |
| `files.cache.jsonl`（派生） | 否 | `path` / `blob`（`git ls-files -s` 的哈希）/ `lines`（node 计数，不用 PowerShell）/ `refs`（import 与显式路径）/ `runtime`（是否在包白名单） |
| `docs/registry/files.ledger.jsonl`（异常台账） | 是 | 只有非默认状态：`lifecycle`（`planned` / `deprecated` / `retired`）、`expires`、`replacedBy` |

在库文件默认 `active`，**默认状态不登记**——「未登记」不再作为判据，因为不登记就是 active，漏不了。台账每条的路径必须存在（`retired` 除外），否则红。

状态机四个不变：`active` / `planned` / `deprecated` / `retired`。`planned` 覆盖「声明了还没建」，`retired` 留墓碑带提交哈希，`deprecated` 必须带接替者与到期。

快照不进库：要某一版的清单，`git ls-tree <tag>` 重算即可。提交一份会过时的索引，等于给自己造第二份状态。

## 3. 四个视图

- **登记**：改为**异常**——台账每条路径必须存在（`retired` 除外），`deprecated` 必带接替者与到期。不再要求「在库文件必须有记录」，默认 `active`。
- **引用**：只认代码 import 与显式路径；散文引用不判，避免误报。
- **预算**：双计数器读 `git ls-files`；D14 强制拆分件沿用旧版那五条可证伪断言，不重新发明。
- **变更**：`diff --name-status -z <锚点>..HEAD` 出净增删与范围，未申报的删除判红。

## 4. 检查点

每个主动动作四段：前置探针 → 计划输出（只印不写）→ 执行 → 验收与旁路检测。

三条硬要求：回执有原文（命令、退出码、时间戳）；负控能证明它会红；写清怎么回退。
第四条：**检查点自己要被检查** —— 回执进账本，账本核对覆盖率，否则会和旧版那份自检一样烂掉没人发现。

阻断与留痕分档。全阻断：嵌套仓库、密钥命中、范围不符、锚点失效、缺回执。只留痕：行数超限、生成物混入、hook 漂移。阻断项一多，第一天就有人绕过。

## 5. 三个主动动作

**5.1 init 与首次提交**
前置先查嵌套仓库（`rev-parse --show-toplevel` 指到上一层就是）—— 在父仓库里 `git init` 会做出父仓库看不见的嵌套仓库，那是让后续判据全部失效的操作。内容探针列清单、字节、疑似密钥、二进制、生成物、已有 `.gitignore`。计划输出后等人批。执行只补缺的 `.gitignore` / `.gitattributes`。验收复跑 `adopt --check`，必须由红转绿。回退步骤写清删 `.git` 的确认。

**5.2 自动提交**
批次前置：上一批工作树干净、账本已写。暂存后重读索引，与声明范围逐条比，多一个少一个都中止。消息由结构化字段拼（卡号、批号、摘要），不接受自由发挥。提交后跑全量闸，退出码入账本；红了只许追加修复提交或 revert，禁 amend 与 force。

**5.3 hook**
安装时探测已有钩子（husky / pre-commit / `core.hooksPath` 已被占用），不覆盖，链式调用或拒绝，并备份原内容。钩子放仓库内 `.roadbook/hooks/`，用 `core.hooksPath` 指过去，可评审、能看 diff；代价是这条本机 config 会被别的工具抢，需要漂移检测。钩子只跑本地快闸（两秒内、不联网），权威判定永远是显式门槛与真机 CI。

## 6. 回执 = trailer

每条提交五行，值 ≤160 字符：

```
Roadbook-Card: 4-1
Roadbook-Batch: P0.3
Roadbook-Anchor: <父提交哈希，根提交写 root>
Roadbook-Scope-Sha: <声明范围排序后 sha256 前 12 位>
Roadbook-Gate: check=0;route=0;rules=0
```

写入三检查点：拼消息 → 提交前 `git interpret-trailers --parse` 预解析 → 提交后读回比对。中间那步不能省 —— 正文末段一旦有带冒号的行，解析会静默误判，而提交之后已经不能 amend。消息文件由 node 写 UTF-8 无 BOM。

审计 `files verify --range <锚点>..HEAD` 能证明四件事：缺 trailer = 回执空白（`--no-verify` 与外部提交都落这里）；`Anchor` 与实际父提交不同 = 链断（amend、rebase、squash 现形）；`Scope-Sha` 与实际清单对不上 = 范围不符；同 Card+Batch 两个哈希 = 副本（cherry-pick）。

不能进 trailer 的三样：**人的批准**（agent 能写，等于自证）、**长证据**（只放退出码与摘要哈希）、**绝对路径**（永久提交里会带出用户名）。

## 7. 负控清单

每条都要能恰好红在对应判据上：少一行 trailer、手改 `Anchor`、提交后再补一个文件（范围不符）、amend 已认证提交、cherry-pick 出重复批次、`.gitignore` 误排除运行时文件。

## 8. CLI

`files check | report --json | diff <锚点> | verify --range <区间> | index --rebuild | deprecate | retire | restore`，退出码 0 / 1 / 2。没有 `add`：在库即 `active`，不需要登记。git 读只走三样：`ls-files -s`、`diff --name-status -z`、`log --format`；路径一律 `-z`，不解析带引号的输出。

## 9. 未决

- **v1 不导入**（2026-12-10 用户裁决：2G 全量重建、v1 只读参考）：本设计面向 2G 自己的仓库与被指导项目，不涉及历史迁移。原先「单笔导入 + `Roadbook-Init` 边界」的方案随该裁决作废；将来若真要把某个外部仓库并入 2G，再按 §6 的边界标记重新讨论，且必须先证明并入比重建便宜。
- **重命名**：`Scope-Sha` 对重命名敏感，`git diff` 默认不检测重命名，必须带 `-M`，并明确改名算不算范围内。
- **项目内 `.roadbook/` 目录**：要项目方接受；不接受时状态放 RoadBook 侧，项目身份改用 `remote URL` 或 root commit 哈希（不拿路径当身份），继续可用。

## 10. 落地顺序

规则立起来之后的第一切片只做只读：派生索引（现算现用）、`check`、`adopt --check`、`verify`（历史没有 trailer 就全空）。写面（`deprecate`/`retire`、异常台账追加、自动提交、hook 安装）等只读面在真实仓库跑过一轮再加。

## 11. 明确不做

不做常驻进程、不做数据库、不做 GUI；不自动 amend、不自动 force push；判据配置的改动不得与它保护的改动同批。
