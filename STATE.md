# STATE.md · RoadBook 2G

> 事实源。分两区：**裁决区**只由人改（或人当场裁后由 agent 落笔）；**记录区**由 agent 每笔回写。

## 项目身份

- 项目：RoadBook 2G（磁盘即流程；自己先跑通七段循环）
- 门禁：`node tools/gate.mjs`（tests + 全历史回执；黄也判红）
- 规约：`AGENTS.md`（硬规则）、`PROCESS.md`（七段）

## 裁决区（人）

- 当前需求：无（R-014 已发布）
- 下一步：待意图
- 版本：v0.14.0（2026-12-27 发布，tag 指向本笔）
- 锚点：v0.14.0（2026-12-27 发布，tag 指向本笔）

## 记录区（agent）

- 圈状态：R-014 released v0.14.0（用户 2026-12-27「合main 进行发布」放行；两轮独立审查 must-fix 0 / should 0 / nit 1 已修；R-014.16 `e0bf2d8` 整合 main，R-014.17 `14e190d` 发布整合；归档 docs-archive R-014，Docs-Commit `c734b8a39fb54c0af3e063badd87621ebfaadefb`；发布后证据见 R-014.18）。统一 bundle `roadbook-2g@0.2.0` 七行已在本机 DSH 0.4.0-rc.1 desktop 装载；旧独立圈迹已备份并移除登记。界面视觉观察、完整 R-012 PTC 写/复原与 Review 真机流程等边界保留在未决。R-013/R-012 已发布 v0.13.0/v0.12.0；R-011 released 证据保留在未决 11 与最近完成。
- 工作树：`main`，R-014.16 `e0bf2d8`、R-014.17 `14e190d`、R-014.18 发布后证据（本笔）；远端 main/docs-archive/tag 已在 R-014.18 前同步，提交后按 git status 复核。
- 交接：合并前交接文档 `docs/handoffs/R-014.md` 记录七行交付、证据分层、备份回退与未验边界，随本发布清点移除（可在 `e0bf2d8` 查看）；长期入口为 CHANGELOG 0.14.0、`design/plugin.md` §9 与 docs-archive:R-014。
- 已发布版本：14（v0.1.0 至 v0.14.0）
- 骨架改动（自 v0.1.0 起）：4（R-014.2 经用户批准独立改建设批次验证，交付判据与回执 schema 不变；R-006 改 PROCESS.md 入口指引一处；R-007、R-008 零改动；R-009 改 AGENTS.md §6 边界一条，用户批准、独立一笔 R-009.4；R-010 仅按批准改 PROCESS.md 发布清点六→七并同步 5-1 卡，独立一笔 R-010.5，未改 AGENTS/gate/回执 schema；R-011 零改动，未改 AGENTS/PROCESS/cards/gate/回执 schema/旧工具/插件/归档格式）
- 槽位：rule / state / fact / judgment / lesson / process / history（process 已开；fact、lesson 暂无文件）
- 未决：
  - R-014 已发布 v0.14.0：A 的 R-015.1 双向格式仍待人判，DSH 自动触发未验；B/C 已并入统一包并完成离线契约、宿主装载、槽位注册与圈迹真实数据路由验证；两轮独立审查已通过（must-fix 0 / should 0 / nit 1 已修）。界面视觉观察、预览实际交互、圈迹页面渲染、完整 R-012 PTC 写/复原与 Review 真机完整流程留待用户验收；preview/trace 两行在 DSH 0.4.0-rc.1 插件页按模块名回退无本地化标题/图标；D 的 Windows 权限问题未复现。下列 R-006、R-007 表格与流程问题已在 R-014.3 回归，见 design/residual.md。
  - R-013 已发布 v0.13.0：独立审查 must-fix 0 / should 1 / nit 1；S1 单卡查询未做归档整体核验，复用适用性仍需人判；R-011 配方核对归档与计时证据，做法适用性仍由人判断。
  - R-012 已发布 v0.12.0：两项必须修复已复审关闭；S1–S3 与 DSH PTC 实测留待后续。R-014 收尾后工具行随统一包 `roadbook-2g@0.2.0` 装载（默认只读、`allowWrites:false`）：宿主 `Tool.listTools` 有 `roadbook_query`、无 `roadbook_write`，实际调用 `timing.report`/`docs.doctor` 返回 ok:true；完整 PTC 模式的 SDK 可见性、幂等写与复原仍按 `plugin/roadbook-2g/tools/ACCEPTANCE.md` 未验，未单独安装工具包。
  1. R-008 竖切首跑（进行中）：已用 2-1 + 插件/集成包把插件化澄清为 R-009 并落地本机 bundle；2026-12-27 与 R-014 A 同口径，允许以本仓库 R-015.1 做一次真实开发竖切（先问清/小步实现/留证据）并确认可选扩展帮上忙，由人判定是否有用；跨仓适用性另列未验证。
  2. R-007 审查残余 F9（非阻断，已入 IDEAS）：`isTableLine` 只认首尾都有 `|` 的 Markdown 表，无外侧管道的 GFM 空表头/分隔线会绕过空表判断；只影响非门禁的 `missing` 提示，按指南写法可用；用户已裁定接受残余，留池后续小修。
  3. R-006 审查残余（已入 IDEAS）：S1 flow 只认精确 approved；S2 轻量 tag 也算已交付；S3 tag 打后续整合提交会漏判已交付；N1 空代码围栏算非空取卡记录。均留池未处理，不阻塞 v0.8.0。
  4. 发布后证据（R-008.12）：干净 worktree 取自 tag `v0.8.0`（HEAD 8c48307），gate 退出 0（tests 111/111、receipts 84/84）；发布头 `8c48307` 在 main 复跑同样 111/111、84/84；回滚演练 `git revert --no-commit v0.7.0..v0.8.0` exit 0，15 个文件，索引树 `1569337c` 等于 `v0.7.0` 树，重置后干净；bundle `.git/backups/roadbook-2g-v0.8.0.bundle`（verify 通过、完整历史，含 11 refs：2 分支 + 8 个 tag + HEAD，本地非异地）；release check 六项全绿（tag/process/changelog/review-head/state/bundle，审查头守卫基线 e34fd7e..v0.8.0：0 code paths）；`flow --card R-008` 判「已交付」、missing 为空。
  5. 人验收：v0.1.0「继续」、R-002「批」、R-003「批」、R-004「是」、R-005「批（按 5 条验收建设）」与「发布 v0.5.0」、R-006「可以」（5 条验收）与「发布」、R-007 批准「批准 R-007，按单建设」与发布放行「接受残余，发布 v0.7.0」、R-008 批准「批准 R-008，按单建设」与发布放行「放行发布 v0.8.0」、R-009 批准「批准 R-009，按单建设」（含本地 bundle 真机安装/启停授权与 §6 单独修改授权）与发布放行「接受两项残余，放行发布 v0.9.0」、R-011 批准「批准 R-011，按单建设」与发布放行「放行本地并同步远程」（2026-12-25，知情 N3 可选残余），均有记录；R-007 三轮最终 0/0/1（F9 非阻断）、R-008 两轮最终 0/0/0、R-009 三轮最终 0/2/0（两项非阻断经用户接受）、R-011 四轮最终 0/0/1（N3 可选非阻断），均有审查记录。
  6. R-009 真机证据边界：desktop profile 0.3.0-rc.4 安装返回 applied（warnings:[]），三行 active；分别关闭 clarify/diagram 后宿主技能目录对应 skill 消失、核心 `roadbook` 与 `[roadbook-2g]` 常驻微提示仍在，逐个重开恢复三行 active。`agent/pre-step` 的模型消息注入仍由离线契约（可见面/shadow 重注/让路/只读）验证，本轮未发真实新开发消息读取模型上下文；Plugin Manager 图标/标题视觉渲染未截图验证。公布与审查时保留此边界，不把离线契约写成真机 pre-step 实测。
  7. R-009 审查残余（非阻断，已入 IDEAS，用户放行发布时接受）：R3-S1 ASCII 边界负控被句内抑制词掩盖，后续补隔离测试（生产代码当前正确）；R3-S2 裸词 `feature`/屈折启发式对多义普通英语句（featured film、tested recipe 等）误报，后续收窄或记录限制。均留池，不阻塞 v0.9.0。
  8. 发布后证据（R-009.12）：干净 worktree 取自 tag `v0.9.0`（HEAD 06b41f6），gate 退出 0（tests 132/132、receipts 96/96，耗时 363.3s）；发布头 `06b41f6` 在 main 复跑同样 132/132、96/96（耗时 347.7s）；回滚演练 `git revert --no-commit v0.8.0..v0.9.0` exit 0，31 个文件，索引树 `cfd4bd98` 等于 `v0.8.0` 树，重置后干净；bundle `.git/backups/roadbook-2g-v0.9.0.bundle`（verify 通过、完整历史，含 12 refs：2 分支 + 9 个 tag + HEAD，本地非异地）；release check 六项全绿（tag/process/changelog/review-head/state/bundle，审查头守卫基线 c61a703..v0.9.0：0 code paths）；`flow --card R-009` 判「已交付」、missing 为空；真机插件三行最终 enabled:true、fiberPhase:active。
  9. 发布后证据（R-010.11）：干净 worktree 取自 tag `v0.10.0`（HEAD `7bbe459`），gate 退出 0（tests 159/159、receipts 107/107，耗时 471.3s）；发布头 `7bbe459` 在 main 复跑同样 159/159、107/107（耗时 449.1s）；回滚演练 `git revert --no-commit v0.9.0..v0.10.0` exit 0，17 个文件，索引树 `7007f162` 等于 `v0.9.0` 树，重置后干净、`docs-archive` 仍为 `3b25f2b5`；bundle `.git/backups/roadbook-2g-v0.10.0.bundle`（verify 通过、完整历史，含 14 refs：3 分支 + 10 个 tag + HEAD，含 `refs/heads/docs-archive` 与 `Docs-Commit`，本地非异地）；`release check --bundle` 七项全绿（tag/process/changelog/review-head/archive/state/bundle，审查头 `24167ea..v0.10.0`：0 code paths）；`archive verify --all` 10 条全绿（28.8s）；`flow --card R-010` 判「已交付」、missing 为空、archive docsCommit `3b25f2b5`。归档分支与主分支无共同历史，源仅为本地 bundle 备份，不是异地副本。
  10. R-011 审查残余 N3（可选非阻断，已入 IDEAS，用户放行发布时知情）：进程在 `.tmp-choosing.<token>`/`.tmp-ticket.<token>` 写完、rename 发布前被硬杀会留下隐藏 Temp 文件，之后空队列目录因非空无法 rmdir；不影响互斥、账本或仓库，正常异常捕获会清理，后续可加安全 GC。R-011 另外保留 DSH 非目标：不接宿主日志/插件/goal/自动化，agent_active/human_wait 只接受显式 log 或未来适配器写同格式。
  11. 发布后证据（R-011.10）：干净 worktree 取自 tag `v0.11.0`（HEAD `76b674b`），gate 退出 0（tests 170/170、receipts 117/117，耗时 268.1s）；发布头 `76b674b` 在 main 复跑同样 170/170、117/117（耗时 269.9s）；回滚演练 `git revert --no-commit v0.10.0..v0.11.0` exit 0，9 个文件，索引树 `73d5f2b1` 等于 `v0.10.0` 树，重置后干净、`docs-archive` 仍为 `10c515ce`；bundle `.git/backups/roadbook-2g-v0.11.0.bundle`（verify 通过、完整历史，含 18 refs：3 本地分支 + 3 远程跟踪 + 11 tag + HEAD，含 `refs/heads/docs-archive` 与 `Docs-Commit`，本地非异地）；`release check --bundle` 七项全绿（tag/process/changelog/review-head/archive/state/bundle，审查头 `173b007..v0.11.0`：0 code paths）；`archive verify --all` 11 条全绿（22.6s）；`flow --card R-011` 判「已交付」、missing 为空、archive docsCommit `10c515ce`；远程同步：发布头 `76b674b`、docs-archive `10c515ce`、tag `v0.11.0` 已推送；GitHub Release `v0.11.0` 正式、非 draft、Latest，正文与本地 CHANGELOG 0.11.0 节逐字一致（5245 字符）。归档分支与主分支无共同历史，源仅为本地 bundle 备份，不是异地副本。
  12. DSH 0.4.0-alpha.1 升级附带观察（R-012.3 未处理）：desktop profile 的 `plugin_manager list_bundles` 仍显示 `dsh-ops@0.5.7`、`dsh-local-3d-studio@0.3.1`、`dsh-drawai@0.5.5`、`@local/dsh-figma-mcp@1.2.0` 因 `incompatible-version` 被拒、`rows: []`。它们均为外部或注册表来源，非本仓库自用插件；本次只适配 `roadbook-2g`，未改 profile 中其他插件或豁免。
- 最近完成：
  - R-014.18（2026-12-27）：发布后证据（v0.14.0）——干净 worktree 取自 tag `v0.14.0`（HEAD `14e190d`）gate 退出 0（tests 232/232、receipts 132/132，369s）；发布头 `14e190d` 在 main 复跑同样 232/232、132/132（389.2s）；回滚演练 `git revert --no-commit 55f8dc1..v0.14.0` exit 0，59 文件，索引树 `0030f1929e03eb0c9eeaed36382104fce291254e` 等于 `55f8dc1` 树，重置后干净、`docs-archive` 仍为 `c734b8a`；bundle `.git/backups/roadbook-2g-v0.14.0.bundle` verify exit 0、完整历史 30 heads（含 `refs/tags/v0.14.0`、`refs/heads/docs-archive` c734b8a），大小 4527464 字节、SHA-256 `8db682156a6b3a43e557ae41a769746aefe6ede77098f1f94beda93600aec5a6`；`release check --bundle` 七项全绿（tag/process/changelog/review-head/archive/state/bundle；审查头 `e0bf2d8..v0.14.0`：0 code paths）；`archive verify --all` 14 条全绿（exit 0）；`flow --card R-014` 判「已交付」、missing 为空、archive docsCommit `c734b8a`。远程同步：主分支 `55f8dc1→14e190d`、`docs-archive` `87031e3→c734b8a`、tag `v0.14.0` 已推送并 ls-remote 核对；GitHub Release `RoadBook 2G v0.14.0` 非 draft、非 prerelease、Latest，URL `https://github.com/Aparencia/RoadBook_G2/releases/tag/v0.14.0`，正文 446 字符，按「合main 进行发布」放行；未另发插件安装包。
  - R-014.17（2026-12-27）：发布 v0.14.0（用户「合main 进行发布」）：先归档 R-014 定稿到 docs-archive（源 `e0bf2d8`，Docs-Commit `c734b8a39fb54c0af3e063badd87621ebfaadefb`），再写 CHANGELOG 0.14.0/README/IDEAS/STATE 并按清点删除 `docs/specs/R-014.md`、`docs/reviews/R-014.md`、`docs/handoffs/R-014.md`；注解 tag v0.14.0 指向本笔；版本/锚点/下一步按放行落笔。发布后证据见 R-014.18。
  - R-014.16（2026-12-27）：用户「合main 进行发布」。将 feature/R-014-close 的 R-014.9–.15 净变更以 squash + 单父回执提交整合到 main；保留 R-013.6 的 v0.12.0/v0.13.0 发布记录与 R-012/R-013 过程文档删除；冲突合并 IDEAS/STATE；R-015 草稿 docs/specs/R-015.md 不纳入 main 发布（留在 feature/R-015-sync / feature/R-014-close）；R-014 代码/测试/数据相对已审 feature 头保持不变。发布 v0.14.0 待执行。
  - 2026-12-27 用户「r12-13 可以发版了」，确认公开仓库发布，未另发插件安装包。按放行更新版本与锚点至 v0.13.0。主线保留 R-014 的当前需求与下一步。
  - R-014.15（2026-12-27）：仅文档回写 R-014.14 提交 `7dcf51a` 与其后干净 HEAD 全量门禁（tests 232/232、receipts 135/135，402.5s）到交接文档、审查单与 STATE；R-014.14 的 batch pre 232/232、receipts 134/134（377.5s），batch post 232/232、135/135（405.5s）。未改代码/测试，未合 main、未发布，工作树干净。
  - R-014.14（2026-12-27）：新增 `docs/handoffs/R-014.md`（状态速览、七行清单、提交/门禁/宿主证据分层、profile 备份与回退、未验边界、人验收清单、复跑命令）；审查单补最终门禁时点（608527d gate 232/232、receipts 134/134，393.7s）；STATE 记录区补齐交接入口与 main 分叉说明。提交 `7dcf51a`，仅文档变更，代码/测试不变；提交前 batch pre 232/232、receipts 134/134（377.5s）；提交后 batch post 232/232、135/135（405.5s）；干净 HEAD 全量 gate 232/232、receipts 135/135（402.5s）。不合并 main、不发布。
  - R-014.13（2026-12-27）：第二轮独立复审（头 `afc9593`）确认首轮 7 项 7/7 关闭，must-fix 0 / should 0 / nit 1；审查单入库 `docs/reviews/R-014.md`。按复审 nit 补强 `plugin-trace.test.mjs` 客户端卸载断言：fake disposer 记录调用并验证 main/sidebar.panellist 两个槽位与 en/zh/zh-CN 三个字典都被回收，4/4 通过。复审在临时副本改坏 Review 根守卫、tools host 顺序、trace HEAD、PANEL_ID 均使对应测试变红；全量门禁见本笔回执与最终复跑。未改生产代码，未发布。
  - R-014.12（2026-12-27）：处理首轮独立审查（审查头 `8061900`；must-fix 1 / should 4 / nit 2）：M1 同步本记录区；S1 文档明确 preview/trace 相对模块行在 DSH 0.4.0-rc.1 `readPluginMeta` 返回空、按模块名回退显示，测试只断言包内 locale/图标资源；S2 Review `apply` 只在 `enabled:true` 且绝对 `roadbookRoot` 时注册工具并补正负控；S3 圈迹路由允许 HEAD、其余方法 405 带 `Allow: GET, HEAD`；S4 工具层先拒绝非本机 `workingDirectory.host` 再读 cwd，补不读 cwd/不启动 CLI 负控；N1 补圈迹客户端工厂/槽位/语言字典测试；N2 备份文件数更正为 11。提交前 batch pre：scope=full、tests 232/232、receipts 132/132、388.4s；提交 `afc9593` 后 batch post：232/232、133/133、393.7s；干净 HEAD 全量 gate 退出 0：tests 232/232、receipts 133/133、391.6s；复审 7/7 关闭。
  - R-014.11（2026-12-27）：用户确认「准确，按此范围推进」后，统一本地 bundle `roadbook-2g@0.2.0`：Tools、Preview、Review、圈迹并入，源码只留 `plugin/roadbook-2g/`，七行平铺、原三行 ID 不变。提交前 `node tools/gate.mjs` 退出 0（tests 229/229、receipts 131/131，370.9s）；提交 `8061900` 后复跑退出 0（229/229、132/132，378.9s）。真机 desktop：六行 active + review 关闭；Slots 有圈迹左栏/主区与 `roadbook-2g-preview` 文档页；`Tool.listTools` 有 `roadbook_query`，无 `roadbook_write`/`roadbook_review_handoff`；逐行关开 trace/preview/tools 的槽位/工具增减与恢复均 `applied/warnings:[]`。圈迹默认 repoRoot 经注册路由调用真实 `tools/trace.mjs --json` 返回 200（round R-014、七段、gate 222/222、receipts 130/130、history 13、约 41.8s）。旧圈迹先备份到 `.git/backups/roadbook-2g-trace-pre-unify-2026-12-27`（11 个原插件文件 + 4 个 profile 文件，SHA256 15/15 一致、清单哈希 `d3eef85e…`），再 `remove_bundle` 旧 `@dsh-local/view-fd73c2d8-e357-4ed5-a565-347c2cf085fd` 返回 `applied/warnings:[]`；profile 不再含旧依赖，原 created-plugins 源目录保留可回退。界面视觉观察未做（Computer Use 授权超时），完整 PTC 写/复原待验，未发布。
  - R-014.8（2026-12-27）：按用户要求整合 eab2c44 至 aa9dff7 的历史回归、审查闭环、图文预览及兼容测试。原分支保留，未发布。
  - R-014.6（2026-12-27）：本机 DSH 已升级至 0.4.0-alpha.2。核对两个新包的预览、派发和提问接口，支持 alpha.1 与 alpha.2，并增加非本机执行环境的隔离测试。未安装或发起真实审查。
  - R-014.10（2026-12-27）：feature/R-015-sync 用已安装技能指导 R-015.1 预研，探针与脱敏证据见 tools/sync-probe/README.md。双方格式重读通过，宿主注册与实际续聊待验。R-008 有用性待人判。
  - R-014.9（2026-12-27）：用户裁决 A 允许仓内真实需求，选定 Sync 双向迁移验证。原跨仓项单列，未据此关闭。
  - R-014.5（2026-12-27）：Markdown 文档内嵌本地 SVG，支持项目常用流程、时序、状态图子集。离线浏览器验过目录、缩放、刷新与坏图回退。B、C 均未安装，真机步骤分别见 plugin/roadbook-2g-preview/README.md 与 plugin/roadbook-2g-review/README.md。A 待真实项目，整圈未交付。
  - R-014.4（2026-12-26）：独立审查闭环插件默认关闭。离线用真实临时 Git 和模拟会话测试，按用户选择不安装、不向 DSH 发送消息。真机步骤见 plugin/roadbook-2g-review/README.md。
  - R-014.3（2026-12-26）：用户「建设其他」后启动 B/C/D。历史残余回归与回执对账见 design/residual.md。Windows 偶发权限问题未复现，保留未决。
  - R-014.2（2026-12-26）：独立判据批，建设中间批按暂存树分级，提交后核对证据并重验历史。负控与边界见 design/batch.md。R-014 仍在建设，A 等项目，B/C/D 当时待确认，未交独立审查。
  - R-014.1（2026-12-26）：用户对分级验证方案回复「批准」。据此在独立分支记录当前需求与下一步，版本和锚点不变。
  - R-014.7（2026-12-27）：用户指示将 R-014 合入 main，当前需求和下一步据此切换，版本和锚点不变。先整合 72614b3、9b2707b 的需求与分级验证判据，负控见 design/batch.md。
  - R-013.4（2026-12-26）：按用户「合并分支到主支上」把 R-013.1–.3 的净变更合入 main；普通双父 merge 被 gate 判黄，故用 squash + `receipt.mjs` 单父回执提交。冲突合并保留 R-012.8 更新与 R-013 记录；原审查链 feature/R-013 @ afa8eca 与预合并备份 bundle 保留。独立审查证据见 R-013.3：must-fix 0 / should 1（S1 归档整体校验，非阻断）/ nit 1（已在本次记录区补记后置读数）。
  - R-012.8（2026-12-26）：用户「M1 和 M2 都按 must-fix 修掉，修完补上对应的崩溃残留和归档恢复测试再跑门禁」。M1：计时账本整本替换的临时文件移入实际 git-dir 的 `roadbook-2g/tmp/`，每次计时写持锁只清理该私有目录的 `ledger-*.tmp`，不按名清理工作树；rename/跨卷失败删除隐藏临时文件、返回 `LEDGER_WRITE_FAILED` 并删 prepared。M2：archive.export 恢复先逐提交验证旧头到当前头均为正常追加（单父、subject、唯一新卡目录、旧文件逐字节保留、`verifyIndex` 规范索引、新增卡 `verifyRecordTree` 的 mode/文件集合/字节/SHA-256；`archive.mjs` 仅加两处 export），prepared 未生效且无该卡时推进并持久化 oldTip 后重试，已生效返回原 docsCommit，同卡异内容/后代改写/伪造新卡返回 RECOVERY_CONFLICT 并保留 prepared。新增 5 条回归（崩溃残留与同名用户文件保留、归档 prepared/已生效/二次崩溃持久化、后代删除改写拒绝、同卡异版本冲突、伪造新卡拒绝）；定向 `node --test --test-name-pattern "timing crash before ledger rename|archive recovery" tools/test/tool-writes.test.mjs` 5/5（54.8s）。独立复审 r012-fix-review 两轮+末次快查：M1/M2 与复审中两处回归均关闭，无 must-fix；S1–S3 与 S-4 非阻断 should 留待后续。提交前 gate 见本笔回执 Roadbook-Gate。
  - R-013.2（2026-12-26）：node --test tools/test/knowledge.test.mjs 退出 0（4/4），list --json 与逐卡 show --json 实测 11/11，R-010 无记录、R-011 build 478146 ms，toolGateMs 471021，另两项未知。替代后 JSON 仍含步骤的负控已修复。R-013.1 提交 0a5cbd5 后 node tools/gate.mjs 退出 0（185/185、125/125，11:13:47 +08:00，248.3s）。
  - R-013.1（2026-12-26）：用户「批准R-013，按需求单在独立分支继续建设，R-012保持原样。」据此仅在 feature/R-013 切换当前需求和下一步，版本与锚点不变。
  - R-012.6（2026-12-25）：独立 roadbook-2g-tools 与 plugin/roadbook-2g-tools/ACCEPTANCE.md。node --test tools/test/plugin-tool-layer.test.mjs 2/2，离线夹具覆盖注册与回收、默认禁写、显式重放、契约漂移及当前工作目录。R-012.5 提交后 node tools/gate.mjs 退出 0（183/183、123/123，21:19:09 +08:00，310.4s）。按用户决定停在建设交付，独立审查基线 24bbf17。
  - R-012.5（2026-12-25）：node --test tools/test/tool-*.test.mjs 13/13（83.35s），13 读对照旧 CLI、六写三处崩溃、提交对象与 ref 之间、并发与损坏负控。修复响应被改仍重放和恢复覆盖外部索引，未改旧测试。R-012.4 提交后 node tools/gate.mjs 退出 0（172/172、122/122，20:40:05 +08:00，236.4s）。DSH 工具包和真机验收待办。
  - R-012.4（2026-12-25）：用户批准接管 1e91922 上的三份草稿。新增工具入口校验和调用方 git-dir 内目标绑定，临时仓库负控复现换 --cwd 重复写、null 被接受，修复后 node --test tools/test/tool-layer.test.mjs 2/2。独立调用方无全机索引。读动作等价、六写恢复、DSH 和独立审查待验。
  - 2026-12-25 · R-012.3：roadbook-2g 适配 DSH 0.4.0-alpha.1——只升 `plugin/roadbook-2g/package.json` 到 0.1.1 与 `engines.dsh: ^0.4.0-alpha.1`，同步 `plugin-package` 断言与 README/design/plugin；按 v0.3.0-rc.4 指南 13 项逐项排除并复核安装版 0.4.0-alpha.1 源码，插件运行代码零改动。真机：`list_bundles` 无 error、`set_bundle(roadbook-2g, enabled:true)` → `application:"applied", warnings:[]`；`list_plugins` 读回 `include:roadbook-2g`、`include:roadbook-2g-clarify`、`include:roadbook-2g-diagram` 三行 `enabled:true, fiberPhase:"active"`；会话技能目录实际出现 `roadbook`/`roadbook-clarify`/`roadbook-diagram` 与 `[roadbook-2g]` 常驻微提示。预提交 gate exit 0：tests 170/170、receipts 120/120（512.3s）。`agent/pre-step` 自动注入仍只由离线契约覆盖，未声称真机实测。
  - 2026-12-25 · R-012.2：用户「批准 R-012，按单建设」批准 R-012 需求；需求单转 approved，裁决区落 R-012、下一步进入建设；明确 v0.12.0 范围含严格写幂等/崩溃恢复与真实 DSH PTC，任意 `timing.exec` 不进严格层。
  - 2026-12-25 · R-011.10：发布后证据——干净 tag 副本与发布头 gate 均 tests 170/170、receipts 117/117（268.1s / 269.9s）；回滚演练 9 文件且树等于 v0.10.0，重置后干净、归档 ref 保留；bundle verify 完整历史 18 refs（含本地 docs-archive、tag v0.11.0 与 Docs-Commit）；release check 七项全绿；archive verify --all 11 条全绿；flow R-011 已交付、archive docsCommit 10c515ce；远程 main/docs-archive/tag 已同步，GitHub Release v0.11.0 Latest，正文逐字一致。版本/锚点按用户「放行本地并同步远程」落笔至 76b674b。
  - 2026-12-25 · R-011.9：发布整合 v0.11.0——先归档 R-011 定稿（源 4b23d03，Docs-Commit 10c515ce35dace1a7cbed7f76d0d7bc7f66b2e5c）再写 CHANGELOG/README/IDEAS/STATE 并清点删除主分支 docs/specs/R-011.md、docs/reviews/R-011.md；决策区按用户「放行本地并同步远程」落笔版本/锚点/下一步；tag 与发布后证据见 R-011.10。
  - 2026-12-25 · R-011.8：第四轮独立复审通过（reviewer-r011，must-fix 0 / should 0 / nit 1 可选 N3）；M5 同类交错、choosing 窗口、同号平局、后来者取更大号、死登记回收、PID 复用保守等待、默认 35s 超时、40 路同 id/start、640 次带临界区标记零重叠均通过；审查单四轮全文入库，README/IDEAS/STATE 记录区同步为 reviewed 待放行；裁决区未改。
  - 2026-12-24 · R-011.7：第三轮复审 M5 修复——写锁从固定锁目录/PID 快照回收改为 Lamport bakery 排队：系统 Temp 仓库专属 `.queue` 下每参与者原子发布唯一 `choosing.<token>` 与 `ticket.<token>`（number=max活票据+1，token破同号），等所有存活 choosing 消失且无更小 (number,token) 才进入；只删除自己的登记，死亡（仅 ESRCH）登记忽略并按唯一 token 文件清理，无固定槽位/墓碑/跨代改名。第三轮新增 M5 的旧实现冻结快照不再可能误删新参与者；文档改为排队协议；定向 11/11、20 路同 id 与 20 路 start 压测通过、Temp 残留 0；总测试仍 170。
  - 2026-12-24 · R-011.6：第二轮复审 findings 修复——M3/M4：写锁改为候选目录完整 owner 原子发布，等待/回收只以 `process.kill(pid,0)` 明确 `ESRCH` 为死亡判据（存活或判不了永不按 mtime/等待时长夺锁）；死锁原子改名 `.dead-<旧token>` 非空永久哨兵（此固定槽/墓碑设计因 M5 已由 R-011.7 的 Lamport bakery 替换）；S5：归一化 UTC 年超出 0000–9999 拒绝（exit 2，不落账）。S6：显式空/空白 `--cwd` 退出 2 `USAGE_INVALID`。3 条定向回归扩边界；旧提交隔离副本 8/11 红，新实现 11/11 绿；总测试仍 170。
  - 2026-12-24 · R-011.5：首轮独立审查 findings 处理——M1 截断/缺末尾 LF 报 `LEDGER_CORRUPT` 带行号；M2 严格日历/时刻/偏移校验拒绝不存在的日期；S1 重写参数边界、S2 JSON 解析期错误统一信封、S3 严格 UTF-8/LF 原始字节校验、S4 跨进程写锁初版（按 mtime 回收，已由 R-011.6 重设计替换）；N1 `crypto.randomUUID()` + 既有 id 查重。新增 3 条定向回归（先红后绿），总测试 170；README/design 同步。
  - 2026-12-24 · R-011.4：自用真实计时账本入库 `docs/timing/ledger.jsonl`——R-011/build 墙钟 478146ms、由 `timing exec` 包装的真实 gate toolGateMs 471021ms；代理活跃/人等待保持 unknown，未补零。
  - 2026-12-24 · R-011.3：分段计时账本实现——`tools/timing.mjs`、`tools/lib/timing.mjs`、`tools/test/timing.test.mjs` 8 条临时仓库契约、`design/timing.md` 与 README；旧 159 条测试零改动，全量 167/167。
  - 2026-12-24 · R-011.2：用户「批准 R-011，按单建设」批准需求草稿；需求单转 approved，裁决区落 R-011，进入建设。
  - 2026-12-24 · R-011.1：R-011 分段计时账本需求草稿入池并激活 IDEAS；需求待人批准。
  - 2026-12-24 · R-010.11：发布后证据——干净副本与发布头 gate 159/159、107/107（471.3s / 449.1s）；回滚演练 17 文件且树等于 v0.9.0，重置后干净、归档 ref 保留；bundle verify 14 refs（含 docs-archive 与 Docs-Commit）；release check 七项全绿；archive verify --all 10 条全绿；flow R-010 已交付。版本/锚点按用户「发布」放行落笔至 7bbe459。
  - 2026-12-24 · R-010.10：发布 v0.10.0——先归档 R-010 定稿（源 715428a，Docs-Commit 3b25f2b58545ba6a8101842618946282ba93cea2），发布整合 CHANGELOG/README/IDEAS/STATE 并清点删除主分支 docs/specs/R-010.md、docs/reviews/R-010.md；注解 tag v0.10.0 指向本笔并带 Docs-Commit 与回滚命令（用户「发布」放行；发布后证据见 R-010.11）。
  - 2026-12-24 · R-010.9：三轮审查定稿入库（三轮 must-fix 0 / should 0 / nit 0；审查者 @24167ea gate 159/159、105/105、531.5s；归档集成 7/7）。
  - 2026-12-24 · R-010.8：处理 R2-S1——release check bundle 检查改为“不写真实仓库、仅系统临时 bare 库并清理”，TEMP 不可用给受控 bundle fail；新增回归，测试 159；预提交 gate 159/159、104/104。
  - 2026-12-24 · R-010.7：R-010 二轮审查单入库（必须修复 0 / should 1 非阻断）。
  - 2026-12-24 · R-010.6：首轮审查 5 must-fix / 3 should / 1 nit 全部处理（全量归档完备性、原始 Buffer 字节、版本 tag 归属、隔离 bundle、树模式/后缀/测试隔离/manifest 原字节），新增 8 条回归；预提交 gate 158/158、102/102。
  - 2026-12-24 · R-010.5：PROCESS 发布清点六→七，同步 5-1 卡与 README；改前红/改后绿探针证据入提交正文（单独规则提交，未改 AGENTS/gate/回执 schema）；预提交 gate 150/150、101/101。
  - 2026-12-23 · R-010.4：发布与 flow 接入归档；真实回填 R-001–R-009（九条 verify --all 绿；R-008 双源三文件）；预提交 gate 150/150、100/100。
  - 2026-12-23 · R-010.3：归档核心工具与 13 条真实临时仓库契约（后续扩至 20）；预提交 gate 145/145、99/99。
  - 2026-12-23 · R-010.1：归档分支与可追溯发布需求单草稿入池（四条方向入 IDEAS）；预提交 gate 132/132、97/97。
  - 2026-12-23 · R-010.2：用户「可以 按照推荐」批准 R-010 推荐方案（归档只收定稿过程文档并独立分支、回填 R-001–R-009、计时排 v0.11.0）；需求单转 approved，裁决区落 R-010，进入建设。
  - 2026-12-21 · R-009.12：发布后证据（干净副本 gate 132/132、96/96；发布头复跑 132/132、96/96；回滚演练 31 文件且树等于 v0.8.0；bundle verify 12 refs；release check 六项全绿；flow R-009 已交付）；版本/锚点按用户「接受两项残余，放行发布 v0.9.0」放行落笔。
  - 2026-12-21 · R-009.11：发布整合 v0.9.0——CHANGELOG 第九圈、README 状态/用法、IDEAS 插件化 done + 两项残余入池、STATE 收尾；按清点删除 `docs/specs/R-009.md` 与 `docs/reviews/R-009.md`；注解 tag `v0.9.0` 指向发布提交 `06b41f6`（发布后证据见 R-009.12）。
  - 2026-12-21 · R-009.10：独立审查定稿入库（`cbd92be`，`reviewer-r009` 三轮最终通过 must-fix 0 / should 2 / nit 0；首轮 5M+2S 与二轮 1M+1S 全销项；用户接受两项非阻断残余）；预提交 gate 132/132、94/94。
  - 2026-12-21 · R-009.9：二轮复检新 R2-M1/R2-S1 修复——ASCII 单 token 在保留完整 token 边界的前提下展开常见屈折形（tests/testing/tested、refactoring、plugins、translating、explaining 等，debug 等短闭音节双写），关键词增 feature、抑制词增 explanation；测试补 8 条独立英文屈折正控与 Translating/explaining 负控，仍 21 条插件契约；design/plugin 第 6 步清除旧「或标点」残留，与代码/README 一致。预提交 gate 132/132、receipts 93/93；重载核心 applied、warnings:[]。
  - 2026-12-21 · R-009.8：独立审查首轮 5 must-fix / 2 should 全关修复——当前目录改读 workingDirectory 投影（缺失按 workspace-root/change 折叠，原 header 仅初始值，双向/worktree 回归）；子代理只认 origin/kind/delegationDepth、删除 parentSession 推断；renderSkillContent 正文原样仅属性/提示转义；可见面与决策消息按字面固定标记去重（含原生 skill 的 tool/result）；ASCII 词按 token 边界 + 英文抑制；关键词/抑制词混合非法数组整字段回退默认；/roadbook 手势对齐宿主空白/行尾边界。插件契约 18→21，README/design/plugin 同步；预提交 gate 132/132、receipts 92/92。修复后真机 `set_plugin(include:roadbook-2g, enabled:true)` 重新组合返回 applied、warnings:[]。
  - 2026-12-21 · R-009.6：插件宿主设计/用法入库（`design/plugin.md`、README）；预提交 gate 129/129、90/90。真机证据：安装 applied/warnings:[]；三行 active；分别关闭 clarify、diagram 时宿主技能目录对应消失而核心 `roadbook` 与 `[roadbook-2g]` 微提示保留；逐个重开恢复三行 active。未做真实新开发消息 pre-step 注入读取，未截图面板图标，边界已记设计文档与未决 6。
  - 2026-12-21 · R-009.5：本机 DSH bundle 落地（`plugin/roadbook-2g/`：package/patch、核心入口、clarify/diagram 可选入口、纯函数库、三份自包含 skill、中英 locale、三枚原创 SVG、README/DETAIL）与 18 条离线契约测试（先红后绿；实现前 3/3 个测试文件因缺模块失败，首轮实现后绿 14/18，修后 18/18；原 111 条不变）；预提交 gate 129/129、89/89。真机 `plugin_manager install_bundle` 返回 `application:"applied"`、`bundle:"roadbook-2g"`、`version:"0.1.0"`、`warnings:[]`。
  - 2026-12-21 · R-009.4：`AGENTS.md §6` 边界单独一笔入宪（自用优先：可本机 DSH 插件用于本机其他项目；不对外发布/分发，不写独立常驻服务）；提交正文记用户批准依据；gate 111/111、88/88 预提交绿，仅改 AGENTS 一行。
  - 2026-12-21 · R-009.3：取卡记录（2-1/2-2/4-1/4-2/5-1）；flow 判 R-009 进入建设；预提交 gate 111/111、87/87。
  - 2026-12-21 · R-009.2：用户选择「批准 R-009，按单建设」；需求单转 approved，裁决区落 R-009，进入建设（含本地 bundle 安装/启停真机验证与 §6 单独修改授权）。
  - 2026-12-21 · R-008.12：发布后证据（干净副本 gate 111/111、84/84；发布头复跑 111/111、84/84；回滚演练 15 文件且树等于 v0.7.0；bundle verify 11 refs；release check 六项全绿；flow R-008 已交付）；版本/锚点按用户「放行发布 v0.8.0」放行落笔。
  - 2026-12-21 · R-008.11：最终发布整合——收入补审单 `14f64fd` 并随清点删除过程文档，更新 CHANGELOG/STATE；注解 tag `v0.8.0` 指向本笔（发布后证据见 R-008.12）。
  - 2026-12-21 · R-008.10：独立补审单入库（补审头 `e34fd7e`，R-008.8 发布清点兼容通过 must-fix 0 / should 0 / nit 0）。
  - 2026-12-21 · R-008.9：首次发布整合 75bb49c；发现发布清点导致链接测试红后补 R-008.8 并补审，由 R-008.11 重新整合，v0.8.0 最终指向 R-008.11 发布提交。
  - 2026-12-21 · R-008.8：发布整合前门禁因链接测试硬读即将删除的需求单而红（110/111）；改为过程单存在时顺带查、发布后只查永久文档，复跑 gate 111/111、80/80。
  - 2026-12-21 · R-008.7：独立审查单定稿（两轮复检最终通过，must-fix 0 / should 0 / nit 0）；提交前 gate 111/111、79/79，提交后复跑 111/111、80/80。
  - 2026-12-21 · R-008.6：审查修复——`scanMarkdown` 忽略注释/围栏假标题与普通标签空壳，问卷测试逐行校验默认/跳过/矩阵/链接，统一四条硬条件、提问预算与图示文案；gate 111/111、78/78。
  - 2026-12-21 · R-008.5：`## 澄清` 接入 flow/2-2/README——draft 缺真实记录时 missing + next 先澄清，不改阶段/gate；6 条夹具先 3 红后绿，原 flow 13/13；gate 109/109、77/77。
  - 2026-12-21 · R-008.4：2-1 需求澄清卡 + `design/requirements/` README 与通用/界面/插件/CLI 四包（含文件树默认交互矩阵），4 条契约先 0/4 红后 4/6→6/6；gate 103/103、76/76。
  - 2026-12-21 · R-008.3：取卡记录（2-2/4-1/4-2/5-1 的理由与改变的决定）；gate 99/99、75/75。
  - 2026-12-21 · R-008.2：用户选择「批准 R-008，按单建设」；需求单转 approved，裁决区落 R-008，进入建设。
  - 2026-12-21 · R-008.1：四项方向入 IDEAS，R-008 需求单草稿（含三档/四包/可选工程手段/自用 `## 澄清` 与 `## 图示`）；gate 99/99、73/73。
  - 2026-12-20 · R-007.14：发布后证据（干净副本 gate 99/99、72/72；发布头复跑 99/99、72/72；回滚演练 16 文件且树等于 v0.6.0；bundle verify 10 refs；release check 六项全绿；flow R-007 已交付）；版本/锚点按用户「接受残余，发布 v0.7.0」放行落笔。
  - 2026-12-20 · R-007.13：发布 v0.7.0（图导；过程文档删除；注解 tag `v0.7.0` → 76fc3ce；bundle `.git/backups/roadbook-2g-v0.7.0.bundle`）。
  - 2026-12-20 · R-007.12：独立审查单定稿（三轮复检最终通过，must-fix 0 / should 0 / nit 1 F9 非阻断）；提交前 gate 99/99、70/70，提交后复跑 99/99、71/71。
  - 2026-12-20 · R-007.11：审查 F7/F8 收敛——图示取舍改剔空壳语义，补短理由、未围栏 ASCII、数据行表与长标题反例；gate 99/99、69/69。
  - 2026-12-20 · R-007.10：审查图/文档修复——DFD 按实读重画，补依赖直接边，时序按真实顺序，改实不画理由；gate 99/99、68/68。
  - 2026-12-20 · R-007.9：审查 F1 加固——长加粗标签与标签加句号不算正文，加粗理由仍算；gate 99/99、67/67。
  - 2026-12-20 · R-007.8：审查 F1——图示取舍排除空壳标题/标签，补反例；gate 99/99、66/66。
  - 2026-12-20 · R-007.7：自查校正留存架构图误边（flow 不读 guide，原测试不调新 CLI）；gate 99/99、65/65。
  - 2026-12-20 · R-007.6：四张流程卡接图、图导指南、R-007 留存图（架构/时序/状态/判定表/调用图）；gate 99/99、64/64。
  - 2026-12-20 · R-007.5：图导接入 flow——阶段 `图：` 行、JSON `diagrams`、`## 图示` 证据（5 条夹具先 4 红后绿）；gate 99/99、63/63。
  - 2026-12-20 · R-007.4：图导只读目录与 CLI（六类 33 条、6 条夹具先 0/6 红后 6/6 绿）；gate 94/94、62/62。
  - 2026-12-20 · R-007.3：取卡记录（四张卡的理由与改变的决定）；gate 88/88、61/61。
  - 2026-12-20 · R-007.2：用户选择「批准 R-007，按单建设」；需求单转 approved，裁决区落 R-007，进入建设。
  - 2026-12-20 · R-007.1：想法激活 + 带用例图/上下文 DFD 的 R-007 需求单草稿；gate 88/88、59/59。
  - 2026-12-16 · R-006.8：发布后证据（干净副本 gate 88/88、58/58；回滚演练 13 文件；bundle verify；release check 全绿）；版本/锚点按用户「发布」放行落笔。
  - 2026-12-16 · R-006.7：发布 v0.6.0（G2 竖切；过程文档删除；tag 544f379；bundle）。
  - 2026-12-16 · R-006.6：独立审查通过（must-fix 0，should 3 / nit 1）；审查单入库。
  - 2026-12-16 · R-006.5：README 流程入口用法 + PROCESS 入口指引（单独一笔，不改判据）；gate 88/88、55/55。
  - 2026-12-16 · R-006.4：只读 flow 入口、lib 与 13 条夹具；gate 88/88、54/54。
  - 2026-12-16 · R-006.3：四张首批流程卡入库 + R-006 取卡记录；gate 75/75、53/53。
  - 2026-12-16 · R-006.2：R-006 需求单获批，裁决区落 R-006，进入建设。
  - 2026-12-16 · R-006.1：IDEAS 激活 + R-006 需求单草稿。
  - 2026-12-14 · R-005.10：发布后证据（干净副本 gate 75/75、50/50；回滚演练 6 文件；bundle verify；release check 全绿）；版本/锚点按用户批准落笔。
  - 2026-12-14 · R-005.9：发布 v0.5.0（圈迹想法识别；过程文档删除；tag）。
  - 2026-12-14 · R-005.8：独立审查通过（must-fix 0，should 4 / nit 2）；gate 75/75、49/49。
  - 2026-12-14 · R-004.7：发布 v0.4.0（发布证据链；过程文档删除；tag）。
