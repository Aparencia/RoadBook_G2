# CHANGELOG

## [0.18.0] - 2026-12-31

R-019 本地实验性 RoadBook Sync：新增 `tools/sync.mjs`（doctor / plan / apply / rollback）与 `tools/sync-local.mjs`，在 Windows 本机把纯文本 user/assistant 会话在 DSH v4 与 Codex rollout 之间显式、逐会话迁移并可在另一端继续。定位仍是本地实验性 CLI，不并入七行插件 bundle、不做后台/自动/云端同步、不发布插件包；真实宿主续聊仍是未关闭的人验门槛。R-020.1「自推进 Agent 系统设计讨论稿」随本版自 `docs/specs/` 移至 `docs/discussions/`（仍为 draft，非批准需求）。

### 范围与提交

- R-019 建设（`feature/R-019-sync`，从发布后 main `7ee556e` 开出；用户 2026-12-30 批准「按单建设」）：R-019.1 `e25ca6e` 需求草案；R-019.2 `f458aaf` 批准；R-019.3 `aa258e9` 严格解析 v4/rollout；R-019.4 `65e73f5` 锁内新建与回滚；R-019.5 `aab8f27` CLI 接入、隔离宿主转换与人验演练脚本；R-019.6 `01730f6` 首轮独立审查；R-019.7 `ff4bf8f` / R-019.8 `c04399f` 首轮修复；R-019.9 `98e5c48` 第二轮独立审查；R-019.10 `1ea7163` / R-019.11 `5ec182b` 二轮修复；R-019.12 `77f2f97` 第三轮独立审查；R-019.13 `25b1eba` 三轮修复；R-019.14 `1cff0e5` 第四轮独立复审；R-019.15 `562b28c` 交付 HEAD 状态回写；R-019.16 `f23cd4e` 记录用户「只先将 R-019 现有成果合入 main」并 fast-forward 合入 main。
- 范围：`doctor` 版本/路径/能力诊断；`plan` 只读预演；DSH ↔ Codex 纯文本转换、隔离环境冷读校验；`apply` 事务写入（互斥锁、备份清单、同目录临时名+硬链接发布、幂等 NOOP、冲突拒绝）；`rollback` 写句柄保护与恢复清理；严格拒绝工具/附件/推理/编辑/分支/未知内容与版本漂移，`--allow-version` 仅限系统临时隔离目录；文档见 `design/sync.md` 与 README。不改 `gate`/回执 schema/七行插件/DSH 与 Codex 安装文件。
- 独立审查（四轮，DeepSeek 独立复审）：首轮 must-fix 7 / should 5 / nit 1 → 第二轮 must-fix 5 / should 2 → 第三轮 must-fix 2 / should 3 / nit 4 → 第四轮 **must-fix 0** / should 2（R4-S1、R4-S2）/ nit 1（R4-N1）；第三轮 9 项全部关闭，R2 与首轮项无回退。用户 2026-12-31 裁决「按现状发布 v0.18.0」：R4-S1（极端双重清理故障下 `.aborted` 标记受 manifest 临时硬链接阻断、重试 rollback 报 CONFLICT）、R4-S2（`project_roots`/`unknown` 特殊路径与 `SessionSource` 对象等合法 schema 形状被 fail-closed 拒绝，属兼容性收缩）、R4-N1（成功但带 `TEMP_RETAINED` 后再次 plan 返回裸 `UNSAFE_PATH`）记非阻断遗留入 IDEAS；验收 5（真实 DSH 桌面/Codex 可见性、真实续聊、重启后可见、唯一性与真实场景回滚）保持未验，不写成通过。审查全文见 `git show b6aaad85b38134205797b8e06009f1ab9f7d7501:R-019/review.md`（docs-archive 归档）。

### 验证与边界

- 交付 HEAD `562b28c7c4920c6f123843494b972056751ee72d` 全量 `node tools/gate.mjs` 退出 0：tests 370/370、receipts 190/190、cards 18/18、耗时 566.212s（2026-12-30，日志 `%TEMP%\R019-562b28c-gate.log`）。
- 独立定向演练（四轮审查记录）：临时 profile 下 DSH→Codex→DSH 十步双向转换/冷读/重复 NOOP/回滚隔离演练通过；真实 CLI 9 份合法 rollout（含 `thread_settings_applied`）通过；畸形 `thread_settings`/`meta.source` 拒绝且零写入；作者红绿与 11 组变异均被检出。
- 未验边界：验收 5 真实桌面可见性、真实续聊、重启、宿主索引重建与真实场景回滚仍待人验（见 `design/sync.md`「人验门槛」）；非 Windows、异常磁盘/强杀/断电/磁盘耗尽等留待后续；9 份真实样本均为 `vscode` + read-only root 配置，其他合法来源/权限配置未验。

### 归档、清点与结论留存

- 5-1 归档：R-019 定稿需求单/审查单由 `archive.mjs export` 以源 `562b28c7c4920c6f123843494b972056751ee72d` 追加到 `docs-archive`（Docs-Commit `b6aaad85b38134205797b8e06009f1ab9f7d7501`，父 `e1f0ca8d916fc85813c54800f371c94c46332c48`；review.md 140738 字节、spec.md 9603 字节）。主分支随本发布提交清点删除 `docs/specs/R-019.md`、`docs/reviews/R-019.md`；R-020.1 讨论稿移至 `docs/discussions/R-020.md` 保留（仍为 draft，未批准）。长期结论留在本 CHANGELOG、README、STATE、`design/sync.md` 与 `docs-archive:R-019`。
- 用卡改变决定（R-019）：2-1/2-2 将 Sync 收敛为本地实验性 CLI 与纯文本显式迁移、真实宿主续聊单列人验门槛；4-2 四轮独立审查把畸形 `thread_settings`/`meta.source`、双向发布后代际复核、回滚写句柄保护、恢复清单与临时硬链接补偿、物理路径隔离与失败信封拉回事实；5-1 归档先行、清点删除与干净副本门禁保留发布证据，R4 三项与验收 5 不被冒称已解决。
- 图示取舍：不新增图；沿用 `design/sync.md` 的格式转换数据流与 `plan → apply（备份/锁/幂等）→ 验证 → rollback` 文字边界，命令、稳定码与字节快照负控足以判定。

### 回滚

仅在从 `v0.18.0` 创建的干净演练副本中执行 `git revert --no-commit 7ee556e..v0.18.0`，再 `git write-tree` 与 `git rev-parse 7ee556e^{tree}` 核对；回滚目标是合入 R-019 前的 main `7ee556e`（含 v0.17.0 后证据，不含本版 R-019 与 R-020.1 讨论稿）。`docs-archive` 与其历史不由 git revert 删除，归档 R-019 仍可按 tag 查看。发布提交与 tag 注解见 `v0.18.0`。

## [0.17.0] - 2026-12-30

R-018 流程小项落地（并随本版发布已合入 main 的 R-017 工具层/知识查询审查遗留清零）：`gate` 增加全历史需求卡对账（`R-\d{3}` 必须在工作树 `STATE.md` 以完整 token 出现，历史 G 系列兼容，异常卡判红）；新增只读删除台账 `tools/deletions.mjs`；`docs doctor` 增加想法池 30 天到期只读提示；`batch.mjs pre/post` 与 `receipt.mjs commit --evidence` 接入 git-dir 私有 Gate 证据对账。不改回执五字段/schema/verify 退出码，不改其他插件行为（Review 插件仅一行四/五行 gate 兼容回归修复），不发布插件包。

### 范围与提交

- R-017（已合入 main `1d41f19`，未单独发布；随本版发布）：R-012 S1/S2/S3 离线/本机部分与 S-4、R-013 S1 单卡查询归档整体核验；四轮独立审查 M1–M7 全关闭，最终 must-fix 0 / should 2 / nit 0；用户 2026-12-30 接受 S3/S4 为遗留并合入 main（已入 IDEAS）。DSH PTC 真机验收、Review 真机流程等仍留未验。过程文档不单独占用归档版本，原文可在 git 历史 `1d41f19` 查看。
- R-018 建设（`feature/R-018-flow-items`，用户 2026-12-30「使用codex」授权；从 main `1d41f19` 开出）：R-018.3 `7937caa` gate 需求线对账（判据改动单独一笔，改前红/改后绿）；R-018.4 `3cae38e` 只读删除台账；R-018.5 `db4d43b` doctor 想法池到期；R-018.6 `d955b50` 回执证据对账接入；R-018.7 首轮独立审查 `2723f37`；R-018.8 `5f23451` M1 Review 插件四/五行 gate 兼容（唯一插件例外，一行解析器）；R-018.9 `07cb8fa` M2/S1 证据重试与隔离索引、M3 pre 早失败旧证据失效；R-018.10 `07c620c` M4 gitlink 删除配置隔离与 S3 想法表围栏/表外行；R-018.11 第二轮复审 `665f98c`；R-018.12 `0a2de2c` R2-M1 空暂存保护既成证据；R-018.13 `fb8d34f` R2-S1 表内缺列行保留后续行；R-018.14 第三轮复审 `86588df`；R-018.15 状态回写 `946528f`。
- R-018 S2/N1 修复（用户 2026-12-30 裁决「先修复 S2/N1 再交付」）：R-018.16 `c48f54f` S2 异常卡判红并保留历史 G 系列兼容（判据改动单独一笔，改前 0/4 → 改后 4/4；full 证据拒绝异常 invalid）；R-018.17 `f78c1e0` N1 同步 AGENTS §1 三条门禁判据（规则版本 2026-12-30.1）与 STATE 项目身份门禁摘要；R-018.18 第四轮定向复审 `29d5525`；R-018.19 状态回写 `795d4e4`。
- 独立审查（reviewer R-018，四轮）：首轮 must-fix 4（M1–M4）/ should 3（S1–S3）/ nit 1（N1）；第二轮 M1–M4、S1、S3 关闭，新增 must-fix R2-M1 与 should R2-S1；第三轮 R2-M1/R2-S1 关闭并通过（must-fix 0 / should 1（S2）/ nit 1（N1））；用户裁决修复 S2/N1 后第四轮定向复审 S2/N1 关闭、must-fix 0 / should 1（R4-S1）/ nit 1（R4-N1），无新增阻断。R4-S1（full 私有证据未校验 legacy 字段类型/元素，仅证据自洽缺口，无真实 gate 绕过）与 R4-N1（AGENTS §2 Card 格式人判文案与 §1 表述歧义）经用户 2026-12-30 裁决接受为 R-018 非阻断遗留并发布 v0.17.0（已入 IDEAS）。审查全文见 `git show e1f0ca8d916fc85813c54800f371c94c46332c48:R-018/review.md`（docs-archive 归档）。

### 验证与边界

- 交付 HEAD `795d4e4c8a1d1941e210e929124557cf9f7a252f` 全量 `node tools/gate.mjs` 退出 0：tests 321/321、receipts 173/173、cards 17/17、耗时 610.100s（2026-12-30，日志 `%TEMP%\R-018-795d4e4-gate-lead.txt`）；真实历史 17 个 `R-\d{3}` 需求卡全部在 STATE token 出现，历史 `G0`/`G1`/`G1a` 作为 legacy 兼容。
- S2 判据改前红/改后绿：`tools/test/gate.test.mjs` 与 `tools/test/evidence.test.mjs` 定向 0/4 → 4/4；真实仓库 `cards: {ok:true,total:17,matched:17,missing:[],invalid:[],legacy:["G0","G1","G1a"]}`。
- 未验边界：DSH 真机安装/PTC 验收、Review 真机派发、跨平台、异常磁盘/并发/恶意 hooks 等留待后续；私有证据对账只检查本地一致性，不能证明原始执行来源（人判）。
- 插件例外：`plugin/roadbook-2g/review/review.js` 仅一行 gate 输出正则兼容四行与合法五行，拒绝异常 cards；不改插件其他行为，已由独立审查接受并经用户裁决。
- 插件/工具包版本保持 `roadbook-2g@0.3.0`，未新增插件行，未修改 DSH 安装文件，不对外分发。

### 归档、清点与结论留存

- 5-1 归档：R-018 定稿需求单/审查单由 `archive.mjs export` 以源 `795d4e4` 追加到 `docs-archive`（Docs-Commit `e1f0ca8d916fc85813c54800f371c94c46332c48`，父 `3a3aaf8129ff3696afbe4ae177022d981f49823e`；review.md 85136 字节、spec.md 10858 字节）。主分支随本发布提交清点删除 `docs/specs/R-018.md`、`docs/reviews/R-018.md`；同批删除未单独发布的 R-017 过程文档 `docs/specs/R-017.md`、`docs/reviews/R-017.md`（原文可在 git 历史 `1d41f19` 查看）。长期结论留在本 CHANGELOG、README、STATE 与 `docs-archive:R-018`。
- 用卡改变决定（R-018）：gate 需求线对账按批准采用 STATE 完整 token 最小机械口径并处罚异常卡；删除台账保持独立只读不接 gate/release；doctor 仅提示 kill/promote 不自动改想法池；回执证据接入保留默认无证据提交行为与缓存复用；复审发现的 Review 五行回归、`--evidence` 重试、pre 证据生命周期、gitlink 删除、表内缺行等问题均以红绿负控修复，S2/N1 由用户裁决修复后发布。
- 图示取舍：R-018 需求单不新增图（验收与命令/证据足以判定）；沿用既有 batch/回执数据流说明。

### 回滚

仅在从 `v0.17.0` 创建的干净演练副本中执行 `git revert --no-commit 1d41f19..v0.17.0`，再 `git write-tree` 与 `git rev-parse '1d41f19^{tree}'` 核对；回滚目标是合入 R-018 前的 main `1d41f19`（含 R-017 记录与 R-017/R-018 过程文档，不含本版 R-018 与发布整合）。`docs-archive` 与其历史不由 git revert 删除，归档 R-018 仍可按 tag 查看。发布提交与 tag 注解见 `v0.17.0`。

## [0.16.0] - 2026-12-28

R-016 修复 DSH `0.4.0-rc.1` Plugins 页中 Preview/Trace 两行显示为 file URL、无本地化标题/描述/图标的问题：统一本地 bundle `roadbook-2g` 保持一个安装入口、七行独立开关与原行 ID，bundle 升至 `0.3.0`；Preview/Trace 行改用 DSH bundle 子插件裸包名 `roadbook-2g-preview`、`roadbook-2g-trace`，由根包 `dependencies` 绑定的两个第一方转发子包解析，`readPluginMeta` 可读取中英 locale 与 SVG 图标，客户端仍加载规范目录的 `preview/client.js` / `trace/client.js`。不改 DSH 安装文件、不新增独立安装入口、不安装第三方依赖、不对外发布插件包、不动 R-015 Sync。

### 范围与提交

- 主线整合提交 `4d5bddb`（R-016.6）：将 feature/R-016-plugin-meta 的 R-016.1–.5 净变更以 squash + 单父回执提交合入 main@072ea47；整合树 `e7dac20f8ab853bd0924f213458fc6b7873563d3` 与已审 feature 头 `cbeaef5` 的树一致（0 文件差）。保留 R-014/v0.14.0 及更早发布记录；R-015 草稿不纳入 main。
- R-016.2 建设：bundle `roadbook-2g@0.3.0`（根与 preview/trace 规范清单一致）；`cordis.patch.yml` 七个行 ID/顺序/默认值不变，Preview/Trace 行 `name` 改为裸包名；根 `dependencies` 只含 `roadbook-2g-preview: file:./preview` 与 `roadbook-2g-trace: file:./trace`（无第三方依赖、无 devDependencies/安装脚本）；新增随仓库提交的两个第一方转发子包 `plugin/roadbook-2g/node_modules/roadbook-2g-preview`（CJS 转发 `../../preview/index.js`）与 `roadbook-2g-trace`（ESM `export * from '../../trace/index.js'`），各含与规范目录逐字节一致的中英 locale、`icon.svg`、一致的 `dsh.client` 与指向规范 `client.js` 的 `./client` 导出；`.gitignore` 只对这两个目录及其文件开例外。规范目录运行代码未改，仅版本同步 `0.3.0`。更新统一包/preview/trace README、[design/plugin.md](design/plugin.md) §10 与契约测试（plugin-unified/plugin-package/dsh-compat）。
- R-016.3/R-016.4 审查修复与 R-016.5 复审记录：按用户「允许你刷新并复测」「批准按实测修订」最小修订验收口径并落盘批准；`files` 移除 `node_modules` 项并明确仅本地目录/link 安装（`npm pack --dry-run --json --ignore-scripts` 实测 48 文件、`node_modules/*` 0）；`plugin-unified` 递归枚举转发目录并拒绝 `files` 中任何 `node_modules` 前缀项；停用/显示口径与用户确认状态统一。
- 独立审查（reviewer-r016，三轮独立复审）：首轮 F1–F6 全关闭，第二轮新增 F7–F9，第三轮 F7–F9 关闭，最终 must-fix 0 / should 0 / nit 0，无新增 finding。审查全文见 `git show 3a3aaf8129ff3696afbe4ae177022d981f49823e:R-016/review.md`（docs-archive 归档 `3a3aaf8`）。

### 验证与边界

- 宿主（DSH `0.4.0-rc.1` desktop）：`plugin_manager list_bundles` 见 `roadbook-2g@0.3.0` 七行；`list_plugins` 见 `include:roadbook-2g-preview`/`-trace` 的 `moduleName` 为裸包名、`enabled:true, fiberPhase:"active"`；`cordis_inspect` 客户端槽位见 `sidebar.right.tab.document` 的 `roadbook-2g-preview` 与 `sidebar.panellist`/`main` 的 `view-fd73c2d8-roadbook-trace` active（原生预览槽位仍在）；`Tool.listTools` 143 个工具，含 `roadbook_query`，无 `roadbook_write`、无 `roadbook_review_handoff`。本地 profile 对 `roadbook-2g-review` 有用户 `disabled:false` 覆盖（当前 active），仓库默认 `disabled:true` + `enabled:false` 未变。
- 用户 2026-12-27 手动刷新后确认 Plugins 页两行本地化中文标题、描述和图标显示正常（未附截图）。元数据解析在离线契约中按 DSH `readPluginMeta` 同口径复现；`plugin_manager` 工具会剥掉行 `meta`，不能以其输出判 meta。
- 用户批准的边界：停用 Preview/Trace 行在宿主侧独立生效（目标行 `enabled:false, fiberPhase:null`，其余 RoadBook 行仍 active），但当前 desktop 页面已注册的客户端槽位未随刷新移除（用户也确认界面仍能看到「圈迹」入口与「RoadBook · 图文」预览；R-014 的清理记录本轮未复现），留待后续或用户验收；重新启用并刷新后两行与圈迹入口恢复且显示正常。仅支持从工作树以本地目录/link 安装，不支持 npm tarball，勿在包目录执行 `pnpm install`。
- 门禁：整合提交前 `node tools/gate.mjs`（main@072ea47 + 整合树）退出 0，tests 232/232、receipts 133/133、380.3s；发布提交前复跑读数与发布后干净副本复跑见 R-016.7/R-016.8 记录、tag 注解与 STATE。
- 长期保留的未验边界：预览实际交互、圈迹页面渲染、完整 R-012 PTC 写/复原与 Review 真机流程仍留待用户验收；R-015 Sync 未产品化。

### 归档、清点与结论留存

- 5-1 归档：R-016 定稿需求单/审查单由 `archive.mjs export` 以源 `4d5bddb` 追加到 `docs-archive`（docsCommit `3a3aaf8129ff3696afbe4ae177022d981f49823e`，父 `c734b8a`）；主分支随本发布提交清点删除 `docs/specs/R-016.md`、`docs/reviews/R-016.md`。长期结论留在 [design/plugin.md](design/plugin.md) §10、[plugin/roadbook-2g/README.md](plugin/roadbook-2g/README.md)、本 CHANGELOG 与 STATE。
- 用卡改变了什么决定（R-016）：2-1/2-2 把「两行显示 file URL」收敛为不改 DSH、不拆包、保持单包七行原行 ID 与独立开关的本地化元数据修复；4-1 以 DSH 源码核对 bundle 子插件/客户端导出机制；4-2 三轮独立审查把验收口径、打包边界、tool meta 不可读、README 与实际确认状态拉回事实；5-1 以归档先行、清点删除与干净副本门禁保留发布证据，不把客户端槽位边界冒称已修。
- 图示取舍：不画新图；装配变化是清单/依赖边界，`design/plugin.md` §10 与七行清单足以判定（需求单 `## 图示` 记理由），不新增装饰图。

### 回滚

仅在从 `v0.16.0` 创建的干净演练副本中执行 `git revert --no-commit 072ea47..v0.16.0`，再 `git write-tree` 与 `git rev-parse '072ea47^{tree}'` 核对；回滚目标是合入 R-016 前的 main `072ea47`（含 v0.14.0 发布后证据，不含本版 R-016）。`docs-archive` 与其历史不由 git revert 删除，归档 R-016 仍可按 tag 查看。发布提交与 tag 注解见 `v0.16.0`。

## [0.14.0] - 2026-12-27

R-014 收尾：一个 RoadBook 本地 bundle `roadbook-2g@0.2.0` 统一管理核心、需求澄清、图导、Tools、Preview、Review 与圈迹七行（独立开关、统一安装入口）。R-010 之后新增的 Tools（R-012）、Preview/Review（R-014）与原独立圈迹并入主包；Tools 默认只读、Review 默认关闭、Preview 与圈迹只读；不对外分发插件、不安装第三方依赖。

### 范围与提交

- 主线整合提交 `e0bf2d8`（R-014.16）：将 feature/R-014-close 的 R-014.9–.15 净变更以 squash + 单父回执提交合入 main@55f8dc1；保留 R-013.6 已发布的 v0.12.0/v0.13.0 记录与主分支 R-012/R-013 过程文档删除。R-014 的插件/工具/设计/测试文件相对已审 feature 头（代码头 `608527d`、交接头 `d018c33`）无差异；R-015 草稿需求不纳入本版（留在 feature/R-015-sync / feature/R-014-close）。
- R-014.9–.10：R-015.1 双向原生会话迁移可行性预研作为 R-014 A 的仓内实测样本，证据在 `tools/sync-probe/` 与 `design/plugin.md`；不导入真实对话、不调用模型回答、不安装插件、不推断宿主注册或实际续聊。
- R-014.11–.15：统一包实现、契约测试与文档、首轮审查修复、两轮独立审查单、合并前交接文档与最终门禁读数。
- 独立审查：首轮 must-fix 1 / should 4 / nit 2 全关闭；复审 must-fix 0 / should 0 / nit 1 已修。审查全文见 `git show c734b8a39fb54c0af3e063badd87621ebfaadefb:R-014/review.md`（docs-archive 归档 `c734b8a`）。验证边界：DSH 0.4.0-rc.1 desktop 的宿主装载/七行开关/槽位/工具可见性已验证；界面视觉观察、预览实际交互、圈迹页面渲染、完整 R-012 PTC 写/复原与 Review 真机完整流程留待用户验收；preview/trace 两行在插件页按模块名回退、无本地化标题/图标。

### 归档、清点与结论留存

- 5-1 归档：R-014 定稿需求单/审查单由 `archive.mjs export` 以源 `e0bf2d8` 追加到 `docs-archive`（docsCommit `c734b8a39fb54c0af3e063badd87621ebfaadefb`，父 `87031e3`）；主分支随本发布提交清点删除 `docs/specs/R-014.md`、`docs/reviews/R-014.md`；合并前交接文档 `docs/handoffs/R-014.md` 为过程材料，一并移除（内容可在 `e0bf2d8` 查看）。长期结论留在 [design/plugin.md](design/plugin.md) §9、`plugin/roadbook-2g/README.md`、本 CHANGELOG 与 STATE。
- 用卡改变了什么决定（R-014）：4-2 独立审查把 STATE 记录区同步、preview/trace 元数据口径、Review 仅 `enabled:true` 且绝对 `roadbookRoot` 才注册、圈迹 HEAD、工具 host 先拒绝后读 cwd 以及客户端卸载断言拉回真实契约；5-1 卡以归档先行与清点删除保留归档证据，不把未验界面或 PTC 写成已验。
- 图示取舍：沿用需求单既有 B/C 图（预览、独立审查）与 `design/plugin.md` §9.1 七行清单描述装配边界；不新增结构图（装配是清单/表格，七行职责与边界已可判定），不画 ER/类图（无数据库/类层次）。

### 回滚

仅在从 `v0.14.0` 创建的干净演练副本中执行 `git revert --no-commit 55f8dc1..v0.14.0`，再 `git write-tree` 与 `git rev-parse '55f8dc1^{tree}'` 核对；回滚目标是合入 R-014 前的 main `55f8dc1`（包含已发布的 v0.12.0/v0.13.0 发布记录，不含本版 R-014）。`docs-archive` 与其历史不由 git revert 删除，归档 R-014 仍可按 tag 查看。

## [0.13.0] - 2026-12-27

R-013 支持从本地 `docs-archive` 查询历史需求、核对材料并复用有证据的步骤。先运行 `node tools/knowledge.mjs list`，再用 `node tools/knowledge.mjs recipe --card R-011` 查看计时示例。缺失的计时来源保留为未知，替代关系由人判断。

- R-013 的独立审查覆盖 `2c358f0`。主线整合提交 `20aa124` 保留 R-012 的 `9fc2bac`，四个新增实现、测试和数据文件与审查头逐字节一致。没有必须修复项。单卡查询仅校验所读来源，整库核验另跑 `node tools/archive.mjs verify --all`。审查记录见 `git show 87031e34c2895e120d0e02a79f949bf0213c6b01:R-013/review.md`。
- R-013 使用 2-2 和 4-2 卡区分证据可核对与做法仍然适用。5-1 卡保留下图，展示查询与配方的不同验证路径。

**历史证据怎样变成可复用步骤？**

```mermaid
flowchart LR
  A[归档清单与定稿文档] --> B[核对来源与摘要]
  T[计时账本] --> R[按卡生成计时报告]
  B --> K[知识页]
  R --> K
  C[人工整理的替代声明和步骤] --> V[检查引用与验证证据]
  B --> V
  R --> V
  L[版本标签与归档提交] --> V
  V --> K
  V -->|校验通过| P[配方步骤与证据]
  V -->|未通过或已替代| N[原因与空步骤]
  N --> O
  K --> O[Markdown 或 JSON]
  P --> O
```

用例图不画，人与 agent 共用同一查询路径。ER 图不画，首版无独立知识库，卡号和引用约束见验收 4。

### 回滚

两个发布标签分别从对应的主线代码头创建。仅在从 `v0.13.0` 创建的干净演练副本中依次执行 `git revert --no-commit 9fc2bac..v0.13.0`、`git cherry-pick --no-commit v0.12.0`。用 `git write-tree` 与 `git rev-parse 'v0.12.0^{tree}'` 核对。

## [0.12.0] - 2026-12-27

R-012 把 RoadBook 的 13 个只读动作和 6 个写动作放进同一个版本化 JSON 接口。运行 `node tools/roadbook.mjs describe` 查看契约。写操作默认关闭，显式启用后仍需唯一请求编号。重复请求核对既有结果，归档恢复校验追加关系，计时账本临时文件保存在 Git 私有目录。

- R-012.1–.8 从 `4d2abc9` 到 `9fc2bac`。工具层 `dae7030`、回归 `fc43dda`、可选 DSH 工具包 `e7ad90d`、审查 `bb28542`、修复与复审 `9fc2bac`。两个必须修复项已关闭。读适配器退出码、错误映射和测试覆盖仍有改进项。未验证 DSH 真机 PTC，不提供安装包。
- R-012 通过 2-2 卡把任意命令执行排除在严格重试范围外。4-2 卡要求验证崩溃恢复。5-1 卡将请求流程和写入边界留在 [工具层设计](design/tool-layer.md)，完整审查见 `git show 257a17da476d3d09b8a849284e216d774f9c9d5e:R-012/review.md`。

### 回滚

仅在从 `v0.12.0` 创建的干净演练副本中执行 `git revert --no-commit v0.11.0..v0.12.0`。用 `git write-tree` 与 `git rev-parse 'v0.11.0^{tree}'` 核对。

## [0.11.0] - 2026-12-25

第十一圈：分段计时账本——新增宿主中立的只追加账本 `docs/timing/ledger.jsonl` 与 `tools/timing.mjs`，用 `start / stop / log / exec / report` 把阶段墙钟、代理活跃、人等待、工具/门禁分开记。没有来源的时间保持 `null` / `unknown`，不补零、不猜测；`exec` 真实测量命令并保留子进程退出码。R-011 自用账本记录了一次真实 `build` 与经 `timing exec` 包装的全量 `gate`，代理活跃/人等待如实未知。本版不接 DSH，不改 `AGENTS.md`、`PROCESS.md`、`cards/`、`gate`、回执 schema、`flow`/`trace`/`archive`/`release`、插件或 `docs-archive` 格式；骨架改动仍为 3，既有 159 条测试零改动，新增 `timing.test.mjs` 11 条，共 170 条。

### 新增

- `tools/timing.mjs` + `tools/lib/timing.mjs`：五命令与严格契约。账本固定 UTF-8、LF、每行一个 JSON，只追加；读/写前严格原始字节校验与整本语义校验，畸形、截断/缺末尾 LF、CRLF、非法 UTF-8、重复 id、无匹配 `phase_end` 均 `LEDGER_CORRUPT` 并带行号，不跳过、不覆盖。时间必须是带时区且日历真实存在的 ISO 8601（含闰年/小月/偏移边界），规范化为 UTC 毫秒；归一化后越出四位年 `0000–9999` 拒绝且不落账。`log --id` 同 id 同规范化记录为 `NOOP`，异内容 `ID_CONFLICT`；自动 id 用 `crypto.randomUUID()` 并对照既有记录查重。`--json` 的解析期与业务失败统一一行 `{ok:false,code,message}`；独立值以 `--` 开头需 `--flag=value`，显式空/空白 `--cwd` 退出 2，不回退误写调用者目录。
- 四类时间派生：`wallMs` 是已闭合阶段窗口并集（续做多次 start/stop 相加）；`agentActiveMs`/`humanWaitMs`/`toolGateMs` 各自先合并重叠/相接区间，再裁剪到该卡该阶段的闭合墙钟窗口。同 kind 无记录为 `null` 并进入 `unknown`；有记录但全在窗外为 `0` 且不算 unknown；无任何闭合窗口则四类全 `null`、unknown 全四类（即使有打开阶段）。报告字段顺序固定 `phase/wallMs/agentActiveMs/humanWaitMs/toolGateMs/unknown/open/openSince`，phases 按 slug 字典序；多卡隔离，文本与 JSON 同值，缺来源显示“未知”。
- `exec -- <command> [args...]`：`spawnSync` 直接传数组、不经 shell、继承标准流；记录真实起止 `tool_gate` 区间（`source:"timing:exec"`、可选 label、exitCode），0–255 子进程退出码原样返回；启动失败/信号在落账后退出 2，落账失败优先退出 1。即使子进程非零也先记账；`agent_active`/`human_wait` 本版只接受显式 `log`，不自动推断。
- 本机跨进程写互斥：系统临时目录仓库专属 `.queue` 中按 Lamport bakery 使用每参与者随机 token 的不可变 `choosing.<token>` / `ticket.<token>` 登记，原子改名发布；只在所有存活 choosing 撤下且没有更小 `(number, token)` 存活票据时进入临界区。只删除自己的登记；仅 `process.kill(pid,0)` 明确 `ESRCH` 的死亡登记被忽略/清理，存活或判不了永不按等待时长夺锁；超时/失败只撤自己的登记并退出 `LEDGER_LOCKED`/`LEDGER_LOCK_FAILED`。`start/stop/log` 整个“读—校验—追加”持锁，`exec` 只在子进程结束后的落账段持锁，`report` 不取锁不改文件；不在仓库内创建锁文件，仓库内仍只追加账本。
- `docs/timing/ledger.jsonl`：R-011 自身真实自用证据（3 行，已随 R-011.4 入库）：`build` 2026-12-24T05:53:04.376Z→06:01:02.522Z 墙钟 478146ms；其中 `timing exec` 包装的真实全量 gate 区间 471021ms、`exitCode:0`；`agentActiveMs`/`humanWaitMs` 无来源为 `null`/unknown，未人工编造。`report --card R-011 --json` 可复跑。
- `design/timing.md`：命令、记录 schema、规范化/错误码、四类时间并集裁剪与未知语义、只追加/严格编码、bakery 锁协议、exec 边界、DFD 与阶段状态图；`tools/test/timing.test.mjs` 11 条真实临时仓库契约（旧 8 条群组 + 严格时间/格式、参数与 JSON 边界、并发/崩溃登记三组扩展到 11），覆盖正反控、非零退出码、真测量、幂等/冲突、损坏定位、只追加/只读、存活慢持有者不夺锁、超时竞争者只清自己、真实退出登记清理和并发单开/幂等。

### 变更

- `README.md`：状态升到 v0.11.0 已发布、自检 170 条；新增“分段计时账本（R-011）”五命令、未知与窗外口径、并发排队锁、JSON 信封、空 cwd 与 DSH 非目标；设计目录补 `design/timing.md`。
- `IDEAS.md`：分段计时账本 active → done（v0.11.0）；保留 v0.12.0 稳定可复用工具层、v0.13.0 编译知识页/配方候选，并入池 N3 临时残留 GC 小修。
- `STATE.md` 发布收尾：当前需求无、下一步待意图（建议下一版 v0.12.0 稳定可复用工具层，先经意图澄清立单；DSH 原生接入继续暂缓）；版本/锚点 v0.11.0；已发布版本 10→11；骨架改动仍 3（R-011 零改动）；未决保留旧项并记录 N3 可选残余与发布后证据。需求单/审查单定稿先归档 `docs-archive:R-011`，主分支过程文档随本发布提交按清点删除。
- 用卡记录与卡改变了什么决定（R-011）：
  - `2-1 需求澄清` + `2-2 需求范围`：把“耗时说不清”收敛成五命令、只追加账本、四类时间与八条可执行验收；明确不接 DSH、不做门禁/UI/预算/补算历史。用户「批准 R-011，按单建设」后进入建设。
  - `4-1 分批编码`：先写临时仓库契约并见真红，再实现核心/入口与真实自用 `exec gate`；旧 159 条测试零改动，新增 8 条起。用真实自用报告检验“未知不补零”，未为凑满四类编造时间。
  - `4-2 代码审查`：独立 `reviewer-r011` 四轮只读复检（详见下）；审查从协议边界挖出真实缺陷，四轮后 must-fix/should 清零，仅余可选 N3；未降低判据或改门禁/旧测试。
  - `5-1 归档`：定稿需求单/审查单由 `archive.mjs export` 以源 `4b23d03` 追加到 `docs-archive`（docsCommit `10c515ce35dace1a7cbed7f76d0d7bc7f66b2e5c`，父 `3b25f2b5`，R-011 两文件逐字节校验）；tag 注解绑定发布提交全哈希、`Docs-Commit`、回滚命令与用户放行原话。
- 图示取舍（R-011）：需求单与 `design/timing.md` 留存数据流图与阶段开关状态图；未画 ER（无数据库/表）、类图/对象图（无类层次）、部署图（本机 Node+仓库文件，无服务拓扑）；未引入渲染器，不声称视觉渲染验证。

### 审查

- `reviewer-r011` 四轮独立只读复检，四轮报告全文保留于归档 `docs-archive:R-011/review.md`：
  1. 首轮 @`1c976a1`：不通过 must-fix 2 / should 4 / nit 2。M1 缺末尾 LF 截断报 `LEDGER_CORRUPT` 却不带行号；M2 `Date.parse` 把不存在日期（2 月 30 日等）悄悄滚到别的日期并落账。S1 参数值含 `--` 误判/吞 flag；S2 `--json` 解析期错误非 JSON；S3 宽松接受 CRLF/非法 UTF-8；S4 读—校验—追加无并发互斥；N1 自动 id 未查重；N2 IDEAS/STATE 记录滞后。R-011.5（`e23b1a9`）修严格日历/截断行号/UTF-8 LF/参数与 JSON 信封/自动 id 查重，并初版加锁；新增 3 条回归，旧实现 8/11 红、新 11/11 绿。
  2. 二轮 @`e23b1a9`：M1/M2/S1–S3/N1/N2 关闭；初版锁被指出 M3（仅按 mtime 30s 判陈旧，会夺活跃慢持有者锁）与 M4（查后按路径删/改名可误删新锁），并留 S5 四位年经偏移归一化溢出、S6 显式空 `--cwd` 回退误写。R-011.6（`f8627b0`）改 PID 存活判据+按代次墓碑/私有化释放并修 S5/S6，在旧副本上 8/11 红、新 11/11 绿。
  3. 三轮 @`f8627b0`：M3/M4/S5/S6 关闭；新 M5——等待者凭旧 owner 快照，在旧持有者正常释放并退出、新持有者接管后迟到，会按固定路径把新锁搬走。R-011.7（`173b007`）彻底移除固定锁槽/墓碑/跨代回收，改 Lamport bakery 唯一不可变 choosing/ticket 登记排队；只删自己的登记，死亡登记按唯一 token 清理，无 ABA。
  4. 四轮 @`173b007`：**通过，must-fix 0 / should 0 / nit 1（可选 N3）**。M1–M5、S1–S6、N1/N2 全部关闭；实跑旧快照同类交错、choosing 窗口、同号 token 平局、后来者取更大号、SIGKILL 死登记回收、PID 复用保守等待、默认 35s 超时 `LEDGER_LOCKED`、40 路同 id（1 OK+39 NOOP）、40 路同 start（1 OK+39 `PHASE_ALREADY_OPEN`）、30 路唯一 id、8 进程×80 次带标记临界区零重叠、参考模型 1500×3 零差异与变异红检均通过。N3 仅为进程在 `.tmp-*` 写完、rename 发布前被硬杀会留下隐藏系统 Temp 文件使空队列目录暂留，不影响互斥/账本/仓库，列为可选后续 GC（已入 IDEAS/STATE）。
- 审查定稿经 R-011.8（`4b23d03`）入库；最终候选 HEAD 全量 `gate`：tests 170/170、receipts 116/116、exit 0、274s；真实账本全程未改写。

### 回滚

- 从 v0.11.0 回到 v0.10.0：`git revert --no-commit v0.10.0..v0.11.0`，检查后提交。
- 只读回看：`git checkout v0.10.0`。
- 发布提交见 tag `v0.11.0` 注解（含发布提交全哈希、回滚命令与 `Docs-Commit`）；归档分支 `docs-archive` 与其历史不由 git revert 删除，回退代码后归档与计时账本证据仍可按 tag 查看；发布备份 `.git/backups/roadbook-2g-v0.11.0.bundle` 应包含 `refs/heads/docs-archive`。回退后确认工作树干净、归档 ref 保留。R-011 未改判据、回执 schema 或流程卡，无需额外规则回退。

## [0.10.0] - 2026-12-24

第十圈：归档分支与可追溯发布——定稿过程文档在发布前写入独立孤儿分支 `docs-archive`，主分支继续只保留运行真值与长期知识；R-001–R-009 已回填，R-010 定稿归档为第 10 条，`v0.10.0` 起注解 tag 用 `Docs-Commit` 绑定归档提交。R-010.5 按红线单独一笔把 `PROCESS.md` 发布清点从六条改为七条（归档先行、先归档后删过程文档）；`AGENTS.md`、`gate`、回执 schema 与插件未改。原有 132 条测试零改动，新增 27 条（`archive.test.mjs` 20 + `archive-integration.test.mjs` 7），总 159 条。

### 新增

- `tools/archive.mjs` 与 `tools/lib/archive.mjs`：归档分支 `docs-archive` 的 `export`（从已提交源快照写孤儿/追加提交，只用临时索引、对象与 `update-ref`，不切分支、不碰主索引与工作树）、`show`（查看记录/原样输出单文件）、`list`、`verify --tag|--all`。归档目录为 `R-xxx/{manifest.json,spec.md,review.md,review-*.md}` 加派生 `index.json`；每文件记录 `sourceCommit`/`sourcePath`/`bytes`/`sha256`，manifest 记录 `sourceCommits`。按原始字节（`gitBuffer`）读取、写入与校验，支持非 UTF-8 材料。
- `docs-archive` 历史回填：R-001–R-009 九条、共 19 个文件逐字节取自各自定稿源提交；R-008 的需求单/主审单来自 `e34fd7e`，补审单来自 `14f64fd`，manifest 逐文件记录双源。归档首条无父、后续单父追加，`archive verify --all` 核对非空、版本唯一、每个版本 tag 有对应记录与 card、根树/记录树精确 100644 blob 与内容校验。
- `tools/lib/git.mjs` 增 `gitBuffer`（原始字节读取）；`tools/lib/release.mjs` 对 `v0.10.0` 起且仓库含归档工具的 tag 自动增 `archive` 检查（旧 tag 仍六项、不新增），并在空临时 bare 对象库隔离 `bundle verify`/`unbundle` 后核对 bundle 内含 `docs-archive` 头与 `Docs-Commit` 对象；`flow` 对已交付且归档版本匹配的记录附只读 `archive:{ref,path,docsCommit,version}`，不改阶段与 `missing`。
- `design/archive.md`：归档格式、多源回填、写入失败边界、错误码、隔离 bundle 口径、数据流图与发布时序图；`tools/test/archive.test.mjs` 20 条与 `tools/test/archive-integration.test.mjs` 7 条，覆盖导出/只读/幂等/冲突/篡改/多源/Docs-Commit/bundle/flow、原始字节、精确树模式与 root 杂项、非法后缀、全局 Git 配置隔离、thin bundle 及临时目录不可用受控失败。

### 变更

- `PROCESS.md` 发布清点六条→七条（R-010.5 单独一笔）：发布提交前先用 `archive.mjs export` 归档、保留 `Docs-Commit`，旧版本补档不改旧 tag；tag 注解加 `Docs-Commit`（v0.10.0 起），发布后 `archive verify`、`release check`、含 `docs-archive` 的 bundle `--all` 备份校验。改前红/改后绿探针证据记在 R-010.5 提交正文；同步 `cards/5-1-归档.md` 与 README 用法。
- `README.md`：状态升到 v0.10.0，自检 159 条，新增“归档分支与可追溯发布（R-010）”命令/口径与设计目录；说明 bundle 检查在系统临时隔离 bare 库执行并清理、不写真实仓库。`design/archive.md` 同步隔离 bundle 与测试计数。
- `IDEAS.md`：R-010 归档分支 active → done（v0.10.0）；保留 v0.11.0 分段计时账本、v0.12.0 稳定工具层、v0.13.0 编译知识页/配方为候选；旧残余不动。`STATE.md` 按发布收尾：当前需求无、下一步待意图（建议 v0.11.0 分段计时，先经意图澄清立单），版本/锚点 v0.10.0，已发布版本 10，骨架改动 2→3（R-010 只改 PROCESS 发布清点，未改 AGENTS/gate/回执 schema）。
- 用卡记录与卡改变了什么决定（R-010）：
  - `2-1 需求澄清` + `2-2 需求范围`：把多轮探讨收敛为三条人裁（归档只收过程文档、回填 R-001–R-009、计时/PTC 工具不进本版），形成 8 条可执行验收与明确非目标；用户“可以 按照推荐”批准。
  - `4-1 分批编码`：先做归档核心与真实临时仓库负控，再做发布/flow 接入和回填；R-008 多源与逐字节校验在实现中显式处理，测试原 132 条不改；独立审查后将 150 条扩到 159 条回归。
  - `4-2 代码审查`：独立 `reviewer-r010` 首轮抓出 5 个 must-fix（`verify --all` 空/缺记录与重复版本误绿、非 UTF-8 有损改写、已有他卡 tag 版本可复用、thin bundle 依赖外层对象库）与 3 should/nit；R-010.6 修复后二轮通过但留 1 个非阻断口径 should（隔离临时盘与“不写盘”措辞/无 TEMP 时裸 ENOENT）；R-010.8 修口径并让 TEMP 不可用返回受控 bundle fail，三轮 **0/0/0**。
  - `5-1 归档`：先导出 R-010 定稿（`source=715428a`，归档提交 `3b25f2b58545ba6a8101842618946282ba93cea2`）再由发布提交删除主分支 `docs/specs/R-010.md`、`docs/reviews/R-010.md`；tag 注解同时记录发布提交全哈希、回滚命令与 `Docs-Commit`；结论留存 `design/archive.md`、README、本 CHANGELOG。
- 图示取舍（R-010）：需求单与 `design/archive.md` 留存归档 DFD 与发布时序图；未画 ER（无数据库）、类图/对象图（函数与 JSON，无类层次）、部署图（本机 Node+git，无服务拓扑）；未引入渲染器，未声称视觉渲染验证。

### 审查

- `reviewer-r010` 三轮独立只读复检。首轮 @`1450061`：退回 must-fix 5 / should 3 / nit 1；R-010.6（`5451381`）逐项修复：`verify --all` 非空/版本唯一/tag 记录完备、原始 Buffer 归档与校验、tag 归属防复用、临时 bare 库隔离 bundle、根/记录树精确模式、非法审查后缀前置拒绝、测试隔离全局 git 配置、manifest 原字节输出。二轮 @`5451381`：must-fix 0 / should 1（新 R2-S1）/ nit 0；R-010.8（`24167ea`）改“不写真实仓库，仅用并清理系统临时 bare 库”口径并让临时目录缺失返回受控 fail（exit 1 结构化 checks），新增回归后 159 条。三轮 @`24167ea`：**通过，must-fix 0 / should 0 / nit 0**；审查者实跑 `gate` tests 159/159、receipts 105/105、exit 0、531.5s，定向 archive 集成 7/7，历史归档 9 条全绿，旧 v0.1–v0.9 九 tag/九 bundle `release check` 仍六项全绿。
- 审查单定稿经 R-010.9（`715428a`）入库；三轮报告归档于 `docs-archive:R-010/review.md`，主分支过程文档随本发布提交清点删除。发布后证据见 STATE R-010.11。

### 回滚

- 从 v0.10.0 回到 v0.9.0：`git revert --no-commit v0.9.0..v0.10.0`，检查后提交。
- 只读回看：`git checkout v0.9.0`。
- 发布提交见 tag `v0.10.0` 注解（含发布提交全哈希、回滚命令与 `Docs-Commit`）；归档分支 `docs-archive` 与其历史不由 git revert 删除，回退代码后仍可读；发布备份 `.git/backups/roadbook-2g-v0.10.0.bundle` 应包含 `refs/heads/docs-archive`。回退后确认工作树干净、归档 ref 保留。R-010.5 的 `PROCESS.md` 判据改动如需单独回退，应另立规则改动并保留本记录。

## [0.9.0] - 2026-12-21

第九圈：插件化——RoadBook 2G 首次成为可真实装入本机 desktop profile 的 DSH Host bundle `roadbook-2g`：核心行持久加载工作法，两个可选 skill 扩展（需求澄清、图导）各自独立开关。核心在所有 git 项目的开发意图回合自动注入；目录取宿主当前 `workingDirectory` 投影（Host move / worktree 生效），抗上下文压缩，只注入指导、不拦截工具、不写目标项目、不建遥测或常驻服务。`AGENTS.md §6` 仅按用户批准改一条边界（R-009.4 单独一笔）；`PROCESS.md`、`tools/gate.mjs`、回执 schema 与发布检查零改动；原有 111 条测试零改动，新增插件契约 21 条。

### 新增

- `plugin/roadbook-2g/`：私有、纯 Node ESM、零第三方运行时依赖的 DSH bundle（`engines.dsh: ^0.3.0-rc.4`）；含 `package.json`、`cordis.patch.yml` 三行、核心 `index.js`、可选 `clarify.js`/`diagram.js`、`lib/autoload.mjs`/`lib/skills.mjs`、三份自包含 `SKILL.md`、根与子路径中英 locale、三枚原创 36×36 SVG、README/DETAIL（R-009）
- 核心行 `roadbook-2g`：注册运行时 `roadbook` skill；`agent/pre-step` 在有效 cwd 为 git 项目、开发意图命中时追加完整核心指导（原用户消息保留），每轮贡献 ≤300 字符 `[roadbook-2g]` 常驻提醒；ASCII 关键词按完整 token 边界并展开常见屈折形、中文按包含匹配、中英文抑制词；优先读 `ctx.workingDirectory.get(session)`，服务缺失/抛错按已提交 `workspace-root/change` 折叠（原始 `header.cwd` 仅初始值）；按可见面来源或字面固定标记去重（含原生 `skill` 工具的 `tool/result`），压缩 shadow 后重注；用户按宿主边界手打 `/roadbook` 让路；子代理只认 `origin`/`kind === "subagent"` 或 `delegationDepth > 0`，不以 `parentSession` 推断；正文按安装版 `renderSkillContent` 原样嵌入；`systemPrompt` 可选服务缺失/抛错只丢微提示（R-009）
- 可选行 `roadbook-2g-clarify`、`roadbook-2g-diagram`：默认启用、可各自独立关闭；只注册各自运行时 skill，不挂监听/提示/工具，不改核心正文或注入；关闭后对应 skill 从宿主目录消失，核心与微提示保留，重开恢复。澄清 skill 自包含 R-008 三档、每轮默认 ≤3 个决策问题、四包候选、按需四种探索手段、`## 澄清` 与四条硬条件；图导 skill 自包含 R-007 先选图、六类阶段、`## 图示` 或「不画：理由」（R-009）
- `tools/test/plugin-package.test.mjs`、`plugin-core.test.mjs`、`plugin-optional.test.mjs` 与 `plugin-helpers.mjs`：21 条插件契约（包/清单/元数据/三份正文 5 条、核心 13 条、可选独立 3 条），覆盖真实形态当前目录双向/worktree、token 边界与英文屈折、原生 tool/result 去重、shadow 重注、宿主同形渲染、子代理标记、严格配置回退、手势边界、只读、可选清理；原有 111 条不改，总数 132（R-009）
- `design/plugin.md`：留存宿主契约（DSH `0.3.0-rc.4`）、三行生命周期图、加载判定顺序、后续扩展接入方式、真机证据与边界（R-009）

### 变更

- `AGENTS.md §6` 第一条：从「本仓库现在只服务自己：不接其他项目、不打包分发、不写常驻服务。」改为「自用优先：可作为本机 DSH 插件安装并用于本机其他项目；不对外发布或分发插件，不写独立常驻服务。」由 R-009.4（`fda0c4c`）单独一笔完成，提交正文记用户批准依据；其余两条与骨架判据不动（R-009）
- `README.md`：状态升到 v0.9.0、自检 132 条；新增「本机 DSH 插件（R-009）」用法/边界、目录条目；删去「没有 DSH 插件」旧表述，明确无对外发布/无图侧栏/无自动审查闭环（R-009）
- `IDEAS.md`：插件化 active → done（v0.9.0 / R-009）；图侧栏、审查自动闭环改为 R-009 已发布后可继续细化（建议先用插件做真实竖切）；R-009 两项非阻断审查 residual 入池。`STATE.md` 按发布收尾（R-009）
- **真机安装与独立开关**（desktop profile，DSH `0.3.0-rc.4`）：`plugin_manager install_bundle` 指向 `plugin/roadbook-2g` 返回 `application:"applied"`、`bundle:"roadbook-2g"`、`version:"0.1.0"`、`warnings:[]`；宿主技能目录实际出现 `roadbook`/`roadbook-clarify`/`roadbook-diagram`，系统上下文实际出现 `[roadbook-2g]` 微提示；三行 `enabled:true, fiberPhase:"active"`。先关 clarify 再关 diagram：对应 skill 从宿主目录消失，核心 `roadbook` 与微提示仍在；逐个重开恢复三行 active；修后对核心重新 `set_plugin enabled:true` 重组合返回 applied/warnings:[]；profile 为指向仓库的本地链接，清单 SHA-256 与仓库一致（R-009）
- **真机证据边界**：真实新开发用户消息的 `agent/pre-step` 注入未单独机验（现有会话未发新开发消息读取模型上下文），由离线契约覆盖；Plugin Manager 图标/本地化标题视觉未截图；已在 README/design/STATE/审查单如实标明，不以离线或只读状态冒充（R-009）
- **用卡记录与卡改变了什么决定**（R-009）：
  - `2-1 需求澄清` + `design/requirements/plugin-integration.md`：把「插件化」宽泛意图问成 DSH 自用核心 + 两个独立可选 skill、所有 git 项目开发意图自动加载并抗压缩、只注入不拦截；写进 `## 澄清` 与 7 条采用假设，经用户明确批准后才取卡。
  - `2-2 需求范围`：将范围收成 5 条可判验收与明确非目标；真机 pre-step 无法自动读取时如实标边界、不把离线单测当真实会话实测；§6 入宪单独一笔。
  - `4-1 分批编码`：「先让判据能红」——测试先因缺模块 3/3 文件失败，首轮实现后绿 14/18，修后 18/18；独立审查后又增 3 条契约到 21 条（每轮先重放反例真红再修）；三笔修复 R-009.8/.9 共修 5→1→0 must-fix。
  - `4-2 代码审查`：独立子代理三轮只读；首轮抓出 5 条真实宿主契约偏差（当前目录投影、parentSession、正文转义、原生 tool/result 去重、英文词边界）而不是只看测试全绿；二轮确认旧项全关又抓出屈折形回归与文档矛盾；三轮通过并留 2 条非阻断 should。
  - `5-1 归档`：宿主契约、三行图、真机证据上移到 `design/plugin.md`/CHANGELOG；需求单/审查单按发布清点删除；插件作为可回溯代码保留并真实安装于 profile，下一步指向真实跨项目竖切。

### 审查

- 独立子代理 `reviewer-r009` 三轮只读复检。首轮审查头 `9c55586`：**退回，must-fix 5 / should 2 / nit 0**（M1 原 header.cwd 非当前目录；M2 parentSession 误判子代理；M3 正文被 HTML 转义不符宿主；M4 原生 skill 的 tool/result 不参与可见去重；M5 ASCII 无边界子串与缺英文抑制；S1 混合非法数组未整字段回退；S2 手势标点让路与宿主不一致）。二轮审查头 `db64fed`：首轮 5M+2S 全部销项，但新 **must-fix 1 / should 1 / nit 0**（英文屈折形未覆盖 tests/refactoring/plugins/translating/explaining 等；design 手势措辞残留）。三轮最终审查头 `c61a703`：**通过，must-fix 0 / should 2 / nit 0**，二轮项全部销项。
- 三轮实测：`node --test tools/test/plugin-*.test.mjs` 21/21 pass；全量 `node tools/gate.mjs` @`c61a703` tests 132/132、receipts 94/94、exit 0；审查者 Electron 实调安装版 `renderSkillContent` 与包函数对 core/特殊字符/directory/url/opaque 全部等值；M1–M5 所有原始反例独立复跑关闭；新逻辑变异（绕回 header.cwd、删 tool/result 标记扫描、关屈折规则）均真红。
- 非阻断残余（用户放行发布时接受，已入 IDEAS/STATE）：R3-S1 ASCII 边界负控被句内抑制词掩盖，建议后续补隔离测试（当前生产代码边界正确）；R3-S2 裸词 `feature` 与屈折启发式会把 `featured film`、`tested recipe` 等多义普通英语句当开发意图，属关键词启发式的非阻断误报边界，后续收窄或记录限制。无未关闭 must-fix；旧 R-006/R-007 残余未触碰。
- 审查单定稿 `cbd92be`（R-009.10 `docs/reviews/R-009.md`）；需求单最终版可回看 `git show cbd92be:docs/specs/R-009.md`；审查单可回看 `git show cbd92be:docs/reviews/R-009.md`。过程文档随发布整合删除。

### 回滚

- 从 v0.9.0 回到 v0.8.0：`git revert --no-commit v0.8.0..v0.9.0`，检查后提交。
- 只读回看：`git checkout v0.8.0`。
- 发布提交见 tag `v0.9.0` 的注解（含提交哈希）。`AGENTS.md` 边界可单独回退 R-009.4 `fda0c4c`；本机 profile 中的插件需在 Plugins 界面或 `plugin_manager remove_bundle` 单独移除，git 回退不会自动卸载它。

## [0.8.0] - 2026-12-21

第八圈：需求澄清与定型——在开工前把宽泛的自然语言意图问成可判需求。新增 `2-1 需求澄清` 卡、四份初始问卷包与 `## 澄清` 证据接入 `flow`/`2-2`/README；标准需求工程手段作为常备可选工具箱，直通/标准/探索三档按需启用，不强制每次全跑。骨架文件 `AGENTS.md`、`PROCESS.md`、`tools/gate.mjs`、回执 schema 与发布检查在 `v0.7.0..v0.8.0` 零改动；原 99 条测试零改动。

### 新增

- `cards/2-1-需求澄清.md`：需求阶段第 2 张卡；三档（直通/标准/探索）、六类需求分类、规则问卷 + LLM 按情境追问 + 人裁决边界、每轮默认 ≤3 个决策问题附推荐默认；四类可选工程手段（合法借鉴/竞品调研、可视化确认、头脑风暴、原型）的触发/产出/停止/合法边界；四条硬条件 + 用户明确批准出口（R-008）
- `design/requirements/README.md` + 四份初始问卷包 `universal.md`、`ui-visual.md`、`plugin-integration.md`、`cli-workflow.md`：候选清单非强制问卷，逐项有通俗问法、原因/后果、推荐默认、何时跳过；界面包含 12 行**文件树默认交互矩阵**（逐项标默认要/可选/首版不做），插件含持久/独立开关/失败隔离，CLI 含退出码/证据/回退/人工裁决（R-008）
- `tools/test/requirements.test.mjs`（6 条）：2-1 五字段与关键约定、四包结构、逐行非空推荐默认/跳过条件、文件树矩阵档位、相对链接可解析（R-008）
- `tools/test/flow-clarification.test.mjs`（6 条）：`## 澄清` 缺失/空白/注释/空围栏/注释内假标题/围栏模板/未闭合注释/普通标签空壳负控，直通短记录与标准记录正控，阶段不变，2-1/2-2 候选卡，只读与 R-007 历史不回归；契约测试 99 → 111（R-008）

### 变更

- `tools/lib/flow.mjs` + `tools/flow.mjs`：`sectionHasSubstance` 状态化扫描 Markdown，忽略 HTML 注释（含未闭合）与代码围栏里的假标题，只认真实 `## 澄清`/`## 图示` 节；`hasClarification` 导出。draft 缺真实 `## 澄清` 时列入 `missing`（需求澄清：类型/模式/已问已答/假设/待决）且 `next` 先提示澄清；有真实内容后仍提示请用户批；缺它不改阶段、不阻断 `gate`；`flow` 仍只读（R-008）
- `cards/2-2-需求范围.md`：报批前先过 2-1，需求单加 `## 澄清`；提问预算明确引用 2-1「每轮默认最多 3 个」，删除旧的「最多五个」绝对口径；产品/出口/报批前检查纳入澄清硬条件（R-008）
- `README.md`：状态、自检条数 99 → 111，新增「需求澄清（R-008）」用法与边界；卡片改为五张，目录加 `design/requirements/`（R-008）
- `tools/test/requirements.test.mjs` 的链接检查兼容发布清点：过程单 `docs/specs/R-008.md` 存在时顺带查，发布删除后只查 README/卡片/指南等永久文档；修复发布前门禁曾因硬读已删过程单报 110/111 红的问题（R-008）
- 用卡记录与卡改变了什么决定（R-008）：
  - `2-2 需求范围`：「判不了写人判」让本轮把机器判据限定为 `## 澄清` 是否有实际正文，需求是否通俗、假设是否成立、验收是否充分交人审与独立审查；报批前先过 2-1，避免把宽泛愿望直接写成 Must。
  - `4-1 分批编码`：「先让判据能红」让 `requirements` 4 条先 0/4 红、`flow-clarification` 6 条先 3 红（只读/候选卡/历史守卫保持绿），再实现转绿；审查修复先补 8 个空壳负例和逐行表校验再修实现，新增 2 条测试（109 → 111）；发布前又因门禁红发现链接测试依赖过程单，测试改为兼容清点后再走。
  - `4-2 代码审查`：独立 reviewer 只读需求、diff、gate 输出；首轮退回 must-fix 1（注释/围栏内假标题被当真实 `## 澄清`）、should 4（未闭合注释/普通标签、问卷测试清空默认仍假绿、硬条件数字、提问预算、图示措辞）、nit 1；修复后第二轮复检 0/0/0 通过。
  - `5-1 归档`：「结论上移」让 2-1 卡与 `design/requirements/` 四包留在磁盘；过程需求单/审查单按清点删除，历史可回查；发布后的竖切首跑（用本卡细化四项方向）记入 STATE 未决待下一圈。
- `IDEAS.md` R-008 active → done；插件化、图侧栏、审查自动闭环三行去向改为「R-008 已发布，可进入细化（建议先插件化）」；`STATE.md` 收尾回写（R-008）

### 审查

- 独立子代理 `reviewer-r008` 两轮只读复检：首轮退回 **must-fix 1 / should 4 / nit 1**；第二轮最终通过 **must-fix 0 / should 0 / nit 0**，旧 findings 全部核销、无新开项。审查头 `819f0ad`（R-008.6）；审查单定稿 `cb0808e`；定稿提交复跑 gate 为 tests 111/111、receipts 80/80、exit 0。
- 发布清点补审：R-008.8（`e34fd7e`）修复链接测试硬读将被发布清点删除的需求单问题；独立 reviewer 追加补审通过（补审头 `e34fd7e`，must-fix 0 / should 0 / nit 0；过程单存在与不存在时坏链负控均真红），最终以补审头 `e34fd7e` 作为审查头守卫基线。
- 首轮关闭摘要：F1/F2 `scanMarkdown` 状态化处理 HTML 注释/未闭合注释/代码围栏，只把真实 `## 澄清` 标题当章界，格式标签空壳不算正文；F3 问卷测试逐行校验四列非空非占位、文件树矩阵档位与相对链接，重做首轮清空变异已真红；F4 将「五条硬条件」改「四条」；F5 提问预算统一到 2-1 每轮 ≤3；F6 两处 Mermaid 改为「missing / next 提示」。独立复检 18 个空壳/负例均 false、9 个真实记录均 true，未引入阶段或只读回归。
- 残余：无 R-008 审查残余。R-006/R-007 旧残余仍留 IDEAS；发布后竖切首跑（用 R-008 能力细化插件化/图侧栏/审查自动闭环）尚未到期，记入 STATE 未决，不冒充已完成。
- 过程文档随发布整合删除：审查单 `git show cb0808e:docs/reviews/R-008.md`；补审单 `git show 14f64fd:docs/reviews/R-008-addendum.md`；需求单最终版 `git show cb0808e:docs/specs/R-008.md`。

### 回滚

- 从 v0.8.0 回到 v0.7.0：`git revert --no-commit v0.7.0..v0.8.0`，检查后提交。
- 只读回看：`git checkout v0.7.0`。
- 发布提交见 tag `v0.8.0` 的注解（含提交哈希）。

## [0.7.0] - 2026-12-20

第七圈：图导——让 RoadBook 开发过程按阶段用图。在 `v0.6.0`（G2 四张卡 + 只读 `flow`）之上，新增六类选图目录与只读入口 `tools/diagram.mjs`；`flow` 按阶段提示图类，并把需求单 `## 图示` 记为「图示取舍」证据；四张流程卡接上选图、画图、核对与留存动作；R-007 自己按新口径用图并留存样例。骨架文件 `AGENTS.md`、`PROCESS.md`、`tools/gate.mjs`、回执 schema 与发布检查在 `v0.6.0..v0.7.0` 零改动；原 88 条测试零改动。

### 新增

- `tools/lib/diagrams.mjs` + `tools/diagram.mjs`：唯一选图目录（需求/分析、总体/架构设计、详细/程序设计、面向对象设计、数据库设计、测试/维护辅助六类、33 条）；每条含所答问题 `question` 与何时用 `when`；`--phase`/`--stage`/`--json`，未知阶段或参数退出 2；只读、不画图、不渲染（R-007）
- `tools/lib/flow.mjs` + `tools/flow.mjs`：文本多一行 `图：` 阶段提示，JSON 多 `diagrams` 数组；需求单 `## 图示` 计入 `have`/`missing` 的「图示取舍」证据。空节、仅注释、空代码围栏、纯标题/整行标签空壳不算；缺它不改变阶段、不阻断 `gate`（R-007）
- `tools/test/diagram.test.mjs`（6 条）+ `tools/test/flow-diagrams.test.mjs`（5 条）：目录/筛选/阶段映射/错误/只读，flow 阶段提示，图示取舍正反控（含短理由、未围栏 ASCII、数据行表、长标题、空表），R-001…R-006 历史不回归；契约测试 88 → 99（R-007）
- `design/diagrams.md`：先问再画、六类选图入口、`## 图示` 写法、留存规则与机器/人判边界；`README.md` 增「图导」用法（R-007）
- `docs/decisions/2026-12-20_diagram-first.md`：留存决策与图——系统架构/组件图、一次 flow 调用的时序图、图在开发循环里的状态图、选图判定表、命令/库/测试调用图；需求单另画用例图与上下文 DFD，对 UML 类图、对象图、协作图、ER 图、表结构图、部署图、程序流程图、活动图等逐项写明「不画：理由」（R-007）

### 变更

- 四张流程卡接入图示动作：`2-2` 报批前选图并写 `## 图示`；`4-1` 图随结构/行为/数据/测试同批更新；`4-2` 新增图示专项，核对图与 diff/代码/测试一致；`5-1` 复用图上移到 `docs/decisions/` 或 `design/` 并在 CHANGELOG 回流（R-007）
- 用卡记录与卡改变了什么决定（R-007 竖切首跑）：
  - `2-2 需求范围`：「判不了写人判」让机器只判是否写过图示取舍，不判图的质量、语法或渲染，也不新增门禁；R-007 需求阶段只画用例图与上下文 DFD，ER 图明确不画。
  - `4-1 分批编码`：「先让判据能红」让 `diagram` 实现前 0/6 红、`flow` 接线前 4 红 1 绿（只读守卫），再小批实现；审查返工也先补反例/红再改实现，修复分笔提交。
  - `4-2 代码审查`：独立 reviewer 只读需求、diff 与实跑输出，首轮揪出 2 条 must-fix（空壳标题被当图示取舍、需求单 DFD 数据边界错误）；第二轮揪出启发式假阴性/假阳性与长标题负控缺口；复检后全部关闭。
  - `5-1 归档`：「结论上移」让指南与架构/时序/状态/判定表/调用图留在 `design/` 与 `docs/decisions/`，过程文档按清点删除，决策与样例仍可读。
- `IDEAS.md` R-007 图导 active → done；新增 R-007 审查残余 F9 与瞬红留痕两条入池；`STATE.md` 收尾回写（R-007）

### 审查

- 独立子代理 `reviewer` 三轮只读复检：首轮退回 must-fix 2 / should 2 / nit 2；第二轮通过 must-fix 0 / should 1 / nit 1；第三轮最终通过 **must-fix 0 / should 0 / nit 1**（仅 F9 非阻断残余，用户裁定「接受残余，发布 v0.7.0」）。审查头 `406a212`；审查单定稿 `f237889`；定稿提交复跑 gate 为 tests 99/99、receipts 71/71、exit 0。
- 已关闭项：F1 空壳标题/加粗标签被误判已有 → `hasDiagramDecision` 改剔纯标题/整行标签/空围栏/空表壳，保留短理由、未围栏 ASCII 与数据行表并补反例；F2 需求单 DFD 读边错误 → 按 `buildFlow` 实读重画；F3–F6 依赖图漏边、UML 不画理由失实、程序流程图理由混用、时序顺序失真 → 逐项校正；F7/F8 启发式假阴性/假阳性与长标题独立负控 → 收敛并关闭。
- 残余：F9（非阻断，已入 IDEAS）——`isTableLine` 只认首尾都有 `|` 的 Markdown 表，无外侧管道的 GFM 空表头会绕过空表判断；只影响非门禁的 `missing` 提示，按指南写法可用。
- 执行留痕：R-007.3 后一次提交后复跑 gate 在既有 `release.test.mjs` 临时仓库 `git add` 遇 Windows `Permission denied`（tests 87/88，receipts 62/62）；单跑该文件 17/17 绿，其后各次全量复跑与审查者三轮复跑均绿，根因判不了，保留原始事实，不当作通过读数。
- 过程文档随发布整合删除：审查单 `git show f237889:docs/reviews/R-007.md`；需求单最终版 `git show 406a212:docs/specs/R-007.md`。

### 回滚

- 从 v0.7.0 回到 v0.6.0：`git revert --no-commit v0.6.0..v0.7.0`，检查后提交。
- 只读回看：`git checkout v0.6.0`。
- 发布提交见 tag `v0.7.0` 的注解（含提交哈希）。

## [0.6.0] - 2026-12-16

第六圈：G2 竖切——从需求提出到交付。新增四张重写流程卡与只读入口 `tools/flow.mjs`。骨架文件在 `v0.5.0..v0.6.0` 改了 `PROCESS.md` 一处入口指引（不是判据）；`AGENTS.md`、`tools/gate.mjs`、`tools/lib/receipts.mjs` 零改动。

### 新增

- `cards/2-2-需求范围.md`、`cards/4-1-分批编码.md`、`cards/4-2-代码审查.md`、`cards/5-1-归档.md`：重写自 v1 同名卡，中文单源，头部五字段（阶段 / 触发 / 产物 / 出口 / 出处）（R-006）
- `tools/flow.mjs` + `tools/lib/flow.mjs`：按需求号只读派生阶段（需求 / 取卡 / 建设 / 审查 / 已交付）、已有与缺失证据、下一步与适用卡；`--json` 给同一份数据，未知 R 号退出 1（R-006）
- `tools/test/flow.test.mjs`：13 条夹具——draft / 取卡 / 建设 / 审查 / 已交付、空取卡、缺 CHANGELOG 节、未知 R、只读、用法、四卡字段、真仓库 R-005；契约测试 75 → 88（R-006）
- `README.md` 增流程入口（G2）用法；`PROCESS.md` 增入口指引（只指路，不是新判据）（R-006）

### 变更

- `tools/lib/trace.mjs` 仅导出 `findVersion` 供 flow 复用；既有 trace 输出未变（R-006）
- `IDEAS.md` G2 竖切行 active → done，审查残余入池；`STATE.md` 收尾回写；过程文档随发布整合删除（R-006）
- 用卡记录：`2-2 需求范围`、`4-1 分批编码`、`4-2 代码审查`、`5-1 归档（交付）`。卡改变了什么决定：`4-1` 的「判据宁少勿假、判不了写人判」让本轮只做只读派生，没有新增门禁判据（R-006）

### 审查

- 独立子代理一轮（新上下文、非作者、只读）：must-fix 0，should 3、nit 1，结论通过。审查头 `dc50854` 复跑 gate 88/88、receipts 56/56、exit 0；另做五项临时变异均真红。
- 残余：S1 flow 只认精确 `approved`，状态推进到 building / review / released 会被报回「需求」；S2 轻量 tag 也算已交付；S3 tag 打在本卡之外的后续整合提交会漏判已交付；N1 空代码围栏算非空取卡记录。四条已入 IDEAS，下一圈处理。
- 审查单随发布整合删除：`git show 0ab0446:docs/reviews/R-006.md`。

### 回滚

- 从 v0.6.0 回到 v0.5.0：`git revert --no-commit v0.5.0..v0.6.0`，检查后提交。
- 只读回看：`git checkout v0.5.0`。
- 发布提交见 tag `v0.6.0` 的注解（含提交哈希）。

## [0.5.0] - 2026-12-14

第五圈：圈迹想法识别（来源多行）。骨架文件（`AGENTS.md` / `PROCESS.md` / `tools/gate.mjs` / 回执 schema）在 `v0.4.0..v0.5.0` 之间零改动；连续四圈零改动。

### 修复

- `tools/lib/trace.mjs`：`findIdea` 把来源里成对引号引用的每条想法逐条匹配，引号/空白归一；任一引用未命中整段记缺失，不做部分命中（R-005）
- R-004 圈迹 ① 由「缺失」修正为产物：`IDEAS.md「发布检查：…」「审查头守卫：…」@2c66865`（R-005）
- 2 条 trace 夹具：来源引两行、两行中一行未命中的负控；全库契约测试 73 → 75（R-005）

### 变更

- `IDEAS.md` R-005 行 active → done；审查 S1/S2/S3 残余入池（R-005）
- `STATE.md` 收尾回写；过程文档随发布整合删除（R-005）

### 审查

- 独立子代理一轮（新上下文、非作者、只读）：must-fix 0，should 4、nit 2，结论通过。
- 残余：S1 R-005.5 回执 Gate 计数误记（44/44，应为 45/45）、S2 验收 #5 缺入库夹具、S3 未闭合引号静默部分命中；已记入 STATE 与 IDEAS。
- 审查单随发布整合删除：`git show 82a8dbf:docs/reviews/R-005.md`。

### 回滚

- 从 v0.5.0 回到 v0.4.0：`git revert --no-commit v0.4.0..v0.5.0`，检查后提交。
- 只读回看：`git checkout v0.4.0`。
- 发布提交见 tag `v0.5.0` 的注解（含提交哈希）。

## [0.4.0] - 2026-12-14

第四圈：发布证据链。骨架文件（`AGENTS.md` / `PROCESS.md` / `tools/gate.mjs` / 回执 schema）在 `v0.3.0..v0.4.0` 之间零改动；与 v0.2.0、v0.3.0 连续三圈零改动。

### 新增

- `tools/release.mjs` + `tools/lib/release.mjs`：只读核对发布证据——注解 tag 与 R 号、tag 树 `docs/specs` / `docs/reviews` 为空、CHANGELOG 本节与回滚、审查头到 tag 之间除整合文档外零改动、STATE 下一步、可选 bundle 精确 ref（R-004）
- 17 条 release 夹具：绿、轻量 tag、process 非空、CHANGELOG 缺节/回滚、缺 Card/全哈希、审查头后改代码/非祖先/不可解析、STATE 下一步/版本/后缀、bundle 缺文件/verify 失败/后缀 tag、只读前后快照与变异负控；全库契约测试 56 → 73（R-004）

### 变更

- `README.md` 增发布检查用法与边界；`--cwd` / `--help` / `--json` / `--bundle` 与实现一致（R-004）
- `IDEAS.md` R-004 两行 active → done；残余 S2/S4 入池（R-004）

### 审查

- 独立子代理两轮（新上下文、非作者、只读）：首轮 must-fix 2（A9 只读负控、A10 缺节夹具）；复检 must-fix 0，建议发布。
- 残余 should/nit：STATE 裁决区下一步待人裁（S1）、锚点单独分支夹具（S2）、corrupt bundle 未隔离 verify（S4）；已记入 IDEAS 与 STATE。
- 审查单随发布整合删除：`git show c4335c7:docs/reviews/R-004.md`。

### 回滚

- 从 v0.4.0 回到 v0.3.0：`git revert --no-commit v0.3.0..v0.4.0`，检查后提交。
- 只读回看：`git checkout v0.3.0`。
- 发布提交见 tag `v0.4.0` 的注解（含提交哈希）。

## [0.3.0] - 2026-12-14

第三圈：圈迹数据层。骨架文件（`AGENTS.md` / `PROCESS.md` / `tools/gate.mjs` / 回执 schema）在 `v0.2.0..v0.3.0` 之间零改动；与 v0.2.0 连续两圈零改动，七段循环稳定条件成立。

### 新增

- `tools/trace.mjs` + `tools/lib/trace.mjs`：只读派生每圈七段证据、门禁读数与历史圈；终端按实际顺序，`--json` 给 DSH 左栏「圈迹」页同一份数据（R-003）
- 10 条 trace 夹具：七段齐、缺 review、缺 tag、仅声明、状态行历史、实际顺序、未识别、只读、`--all` 摘要、当前圈回落；全库契约测试 46 → 56（R-003）

### 变更

- `README.md` 增圈迹用法与 `--json` 数据契约；STATE 同步（R-003）
- `IDEAS.md`「圈迹」行 active → done（R-003）

### 审查

- 独立子代理两轮（新上下文、非作者、只读）：首轮 M1 只读双快照等；复检 must-fix 0，M1 负控真红、还原全绿。
- 审查单随发布整合删除：`git show 061af8a:docs/reviews/R-003.md`。
- S6（R-003.4 改裁决区「下一步」缺人裁记录）由用户 2026-12-14 追认，随本笔记录。

### 回滚

- 从 v0.3.0 回到 v0.2.0：`git revert --no-commit v0.2.0..v0.3.0`，检查后提交。
- 只读回看：`git checkout v0.2.0`。
- 发布提交见 tag `v0.3.0` 的注解（含提交哈希）。

## [0.2.0] - 2026-12-13

第二圈：docs doctor 只读面。骨架文件（`AGENTS.md` / `PROCESS.md` / `tools/gate.mjs` / 回执 schema）在 `v0.1.0..v0.2.0` 之间零改动。

### 新增

- `tools/docs.mjs doctor`：四行文档体检（槽位 / 触发器 `n/a` / 台账 / process 积压），`--json`；只读（R-002）
- 6 条夹具测试：七槽位、缺槽位 + unmatched、路径优先级与 fact 配置、process 首次提交年龄、台账状态与悬挂、只读（R-002）

### 变更

- 全库契约测试 40 → 46；README 增 doctor 用法（R-002）
- `design/docs.md` 补 2026-12-13 注：process 已开、2G 路径扩展、台账状态口径（R-002）

### 审查

- 独立子代理两轮：首轮 6 条 must-fix；复检 M3–M6 清零；M1/M2 由用户 2026-12-13 选择「批」，确认 7 条验收并授权下一步 R-002。
- 审查单随发布整合删除：`git show 770c06b:docs/reviews/R-002.md`。

### 回滚

- 从 v0.2.0 回到 v0.1.0：`git revert --no-commit v0.1.0..v0.2.0`，检查后提交。
- 只读回看：`git checkout v0.1.0`。
- 发布提交见 tag `v0.2.0` 的注解（含提交哈希）。

## [0.1.0] - 2026-12-13

首版是**自用骨架**：2G 能用自己的七段循环走完这一圈，不是可分发给其他项目的流程包。

### 新增

- 七段循环骨架：`AGENTS.md` 最小宪法、`PROCESS.md` 七段规约、`STATE.md` 状态、`IDEAS.md` 想法池（R-001）
- `tools/gate.mjs`：tests + 全历史回执两条判据；7 条契约测试（空目录 / 失败 / 全跳过 / merge 黄 / 缺 trailer / Anchor 不符 / 绿）（R-001）
- `docs/decisions/2026-12-13_loop-contract.md`：七段循环契约与两圈验收（R-001）

### 变更

- `AGENTS.md` 由占位改为最小宪法；规则版本 `2026-12-13.2`（R-001）
- 提交回执的 `Card` 语义定为需求号（`R-xxx`），`Batch` 为需求内批次（R-001）
- 全库契约测试 33 → 40 条；`gate` 成为"完成"的唯一入口（R-001）

### 审查

- 两轮独立子代理审查：首轮 6 条 must-fix，复检新增 1 条（M7 全跳过假绿），全部清零后发布。
- 审查单随发布整合删除：`git show bedec48:docs/reviews/R-001.md`。

### 回滚

- v0.1.0 是首版，没有上一发布。只读回看骨架发布前：`git checkout d872496`。
- 撤销整圈改动：`git revert --no-commit d872496..v0.1.0`，检查后提交。
- 发布提交见 tag `v0.1.0` 的注解（含提交哈希）。
