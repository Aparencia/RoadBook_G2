# R-018 流程小项：需求线对账、删除台账、想法池到期与回执对账接入

状态：approved（2026-12-30，用户回复「使用codex」授权按单使用 Codex 建设）
来源：IDEAS.md 2026-12-13「gate 增加需求线对账」「想法池到期：30 天未动自动提一条 kill/promote」、2026-12-14「删除台账：tag..HEAD 的 D 项不在允许集合内必须登记（先只读派生）」「回执 Gate 对账：每笔 Roadbook-Gate 的 tests/receipts 必须等于提交前真实读数」；用户 2026-12-29 选择「全部可做项分多轮依次推进」，第二轮做流程小项
档位：M

## 现象

R-017 已合入 main（v0.16.0 之后，未发布）。早先留在 IDEAS 的四个流程小项从未实现：

- `gate` 不核对回执里的 `Roadbook-Card` 是否与 `STATE.md` 中的需求对应；未知卡号或拼错的卡号可穿过门禁回执审计。
- 没有删除台账只读面：从最近发布 tag 到 HEAD 的删除项若不在发布清点允许集合内，也无人提示或登记。
- `docs doctor` 不读取 `IDEAS.md`，没有「满 30 天仍在 idea 状态」的到期提示，想法可无限期滞留。
- 回执的 `Roadbook-Gate` 与提交前真实读数一致只靠人工使用 `tools/audit.mjs` 核对；`batch.mjs pre/post` 不回读/核对证据，直接 `receipt.mjs commit` 也无证据校验入口。

## 目标

以最小、只读优先的方式补齐四项：

1. `node tools/gate.mjs` 增加需求线对账：全历史回执出现过的每个 `Roadbook-Card`，必须在当前 `STATE.md` 中以完整卡号 token（`R-\d{3}`，不被其他字母数字包含）出现；否则 gate 红。此项是判据改动，单独一笔提交并附「改前红、改后绿」证据，不改回执五字段/schema、不改既有 tests/receipts 判据。
2. 新增只读 `tools/deletions.mjs`：按版本 tag..目标提交派生删除项；发布清点允许路径外的删除必须登记在 `docs/registry/deletions.jsonl`，否则退出 1；不自动写台账、不改历史。
3. `node tools/docs.mjs doctor` 增加想法池到期提示：状态为 `idea` 且日期距今满 30 天的行，列出数量/最旧天数及逐条明细（JSON），只提示评估 kill/promote，不自动改 `IDEAS.md`；原有四行与 JSON 字段保持兼容。
4. 回执 Gate 对账接入：`batch.mjs pre` 成功后把本次真实 pre 读数写入实际 git-dir 私有证据（不落工作树），`batch.mjs post` 对提交的 `Roadbook-Gate`/父提交/树与证据自动对账，不一致或缺失即失败；`tools/receipt.mjs commit` 增加可选 `--evidence <file>` 在提交前校验同样证据；`audit.mjs` 手工入口保留。不改既有提交流程的默认行为（未给证据时照旧），不新增回执字段。

## 验收

1. **gate 需求线对账**
   - `node tools/gate.mjs` 在现有 tests + receipts 之外输出需求卡对账结果（文本一行、JSON 字段）；当前仓库全部历史 Card 均在 `STATE.md` 中时保持退出 0。对含未知 `Roadbook-Card: R-999`（STATE 无此卡 token）的临时仓库，gate 必须退出 1 且定位到缺失卡号；把该卡加入 STATE 后退出 0（正/负控都实跑）。
   - 卡号匹配按 token 边界：`R-999` 被 `R-9990`/`XR-999` 包含不算命中；只读（不写盘、不碰索引）。`--skip-tests` 同样必须执行卡对账与回执审计。作为判据改动单独一笔提交，附改前红与改后绿的原始命令输出、退出码与时间；不改 `Roadbook-Gate` 等五字段与既有 receipt verify 语义。
2. **删除台账只读面**
   - `node tools/deletions.mjs [check] [--from <rev>] [--to <rev>] [--cwd <dir>] [--json]`：默认 `--to HEAD`，`--from` 默认取 `--to` 可达的最新 `vX.Y.Z` 版本 tag（无 tag 时退出 2 并给明确错误）；用 `git diff --name-status -z --no-renames <from>..<to>` 仅取 `D` 项。允许集合：`docs/specs/R-\d{3}.md`、`docs/reviews/R-\d{3}.md`、`docs/reviews/R-\d{3}-[A-Za-z0-9._-]+\.md`、`docs/handoffs/R-\d{3}.md`。
   - 台账 `docs/registry/deletions.jsonl` 每行一个 JSON 对象：`path`（仓库根相对、无 `..`、非空）、`reason`（非空字符串）、`card`（`R-\d{3}`）；空文件/不存在视为空台账；坏 JSON、缺字段、重复 path 或非法 path 退出 1 并给稳定错误码。台账中路径命中删除项即视为已登记；允许集合内删除无需登记。存在未登记且非允许的删除时退出 1，报告列出全部删除/允许/已登记/未登记项；无未登记删除退出 0。只读：前后工作树、索引、refs 快照不变（负控变异能红）。用真实临时 Git 仓库测试允许路径、未登记拒绝、登记后通过、坏台账、无 tag 用法、只读与 `--json` 字段。
   - 同步 README/对应设计说明；不接入 `gate`/`release check` 强制判据（本轮只提供只读派生面）。
3. **想法池到期**
   - `docs doctor` 原有四行文本与 JSON 字段（slots/triggers/ledger/process）不变，新增想法池只读输出：`ideas: N stale, oldest Xd`（无到期时 `0 stale`；最旧天数无则 `-`）及 JSON `ideas`（含过期条目数组，字段含行号、日期、ageDays、原文摘要与状态；按行号/日期稳定顺序）。`stale` 判定：`IDEAS.md` 表格行状态为 `idea` 且日期列距当前 UTC 日期满 30 天（`ageDays >= 30`）；`active/done/killed` 与未到期行不计；坏日期行忽略并报告或不计为 stale（测试固定口径）。仅提示 kill/promote 评估，不修改任何文件；`--json` 输出稳定，`docs doctor` 退出码规则不变。用临时仓库/固定日期夹具覆盖 29/30 天边界、四种状态、坏行、只读与 JSON 一致性。
4. **回执 Gate 对账接入**
   - `node tools/batch.mjs pre` 校验成功后，把本次 pre 证据保存到实际 git-dir 下私有目录（如 `roadbook-2g/audit/<tree>.json`，不进入工作树、不被 git 跟踪）：包含父提交、候选树、scope/读数/回执字符串（full scope 含与 `tools/audit.mjs` 同口径的完整 gate 文本证据），并原子发布；`batch.mjs post` 必须找到与提交树/父提交匹配的证据并核对提交 `Roadbook-Gate` 与 pre 原始读数，完全一致才退出 0；证据缺失、内容不符、树/父不符或回执被改时退出 1 并给稳定错误，不修改仓库或掩盖失败。docs/doctor/diagram 等非 full scope 同样按各自 pre `receipt` 精确对账（保留原复用规则）。
   - `node tools/receipt.mjs commit ... --evidence <file|->`：可选参数；提供时在提交前按 `audit.mjs` 同口径验证该证据的 parent/tree/output/exit 与当前暂存树、父 HEAD、`--gate` 摘要一致，校验失败退出 1 且不创建提交；未提供 `--evidence` 时既有行为不变（不强制）。`node tools/audit.mjs check <rev>` 仍可独立使用；新增/修改测试覆盖匹配、篡改、缺证据、错误树、`--gate` 不一致与正常无 `--evidence` 回退。不改回执五字段/schema/Scope-Sha/提交对象格式。
5. **共同约束与交付**
   - 每项都有先失败负控与修复后通过的红绿证据；原有 301 项测试全部保留且通过（如因新增 doctor 行/gate 输出需更新旧断言，只更新与新行为直接相关的期望，不删除覆盖）；最终 `node tools/gate.mjs` 在交付 HEAD 退出 0 并记录真实输出、退出码、耗时、tests/receipts 计数；全量测试须在 gate 内建超时内完成。所有提交经 receipt/batch 工具留回执；工作树干净；不合 main、不发布、不打 tag（交付后由人裁决）。设计与 README 同步，未验边界如实说明。

## 非目标

- 不自动修改 `IDEAS.md`/`STATE.md`/台账/删除任何文件；不做自动 kill/promote 或自动删除；想法池仅提示，是否 kill/promote 由人决定。
- 不做自动删除/回滚/清理历史；不写新的回执字段、不改 `Scope-Sha`/trailer 五字段/回执 schema，不改既有 `verify`/`receipt verify` 退出码语义；需求线对账不判断卡号对应需求是否当前/已批准，只做 STATE 文本 token 对账。
- 删除台账不接入 `gate`/`release check` 强制判据；不读远程、不推送、不合并 main、不发布、不打 tag、不建后台服务、不装第三方依赖。
- 不改 R-011 计时、R-012 工具契约/写幂等、R-013 知识配方、R-005–R-017 已交付功能与插件；不做 R-015 Sync 或早期设计稿其他项。
- 不把 DSH 真机/PTC 或其他未验项冒充已验。

## 澄清

- 类型：CLI/流程（主），修复/重构（次）。模式：标准。
- 已知事实：当前 16 个历史 Card 均已在 `STATE.md` 中出现；`gate.mjs` 现只跑 tests + 全历史回执；`docs doctor` 现固定四行；`audit.mjs` 已有 `check <rev>` 读 stdin 证据；`batch.mjs pre` 仅缓存非 full 的 sealed 读数、`post` 尚无证据对账；`release check` 无删除检查。
- 已问已答：用户 2026-12-29 选择「全部可做项分多轮依次推进」，第一轮 R-017 已合入 main（未发布）；第二轮范围即四个流程小项；本需求单待用户批准。
- 采用假设：需求线对账采用「当前 STATE.md 含完整 R-xxx token」的最小机械口径；删除台账采用 `docs/registry/deletions.jsonl` + 独立只读 `tools/deletions.mjs`，允许集合按发布清点过程文档路径；想法池到期为 doctor 只读新增行（`ageDays >= 30`、仅 status=idea，UTC 日期）；回执对账接入 batch pre/post 自动证据 + receipt commit 可选 `--evidence`，不改默认无证据提交行为。若用户不认可上述口径，按批准意见在建设前修订本单。
- 待决：需求批准；是否授权在 R-018 中修改 `tools/gate.mjs` 的需求线对账（作为独立判据提交并附红绿证据）。

## 取卡

- 2-1 需求澄清：从 IDEAS 四条过期想法收敛为四项可执行、互不混批的流程小项，明确只读优先、人仍决定 kill/promote 与删除。
- 2-2 需求范围：以四项验收为 Must；自动改想法/自动删文件/改回执 schema/接 DSH 为 Won't。
- 4-1 分批编码：按「需求线对账（独立判据提交）→ 删除台账 → 想法池到期 → 回执对账接入 → 文档收口」小步实现，每步先负控后实现并留回退点。
- 4-2 代码审查：建设完成后由未参与实现的独立上下文审查范围、验收、负控与证据，must-fix 清零再交付。
- 5-1 归档：本轮只交付建设与审查证据；归档/发布/合并由用户另行裁决。

## 图示

不新增图：四项分别是只读派生/提示、独立证据接入与一条最小 gate 对账，现有 gate/回执/batch 数据流与文本表足以判定；删除范围与台账字段用验收中的路径清单和 JSONL 字段说明，不画装饰图。
