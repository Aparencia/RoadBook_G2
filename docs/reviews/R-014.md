# R-014 收尾建设：统一插件层级 · 独立审查

- **审查者**：两个独立上下文子代理，均未参与实现。首轮 `reviewer-r014-close-2` 审 `8061900`；复审 `reviewer-r014-close-3` 审 `afc9593`。更早的 `reviewer-r014-close` 因传输错误未产出结论，不计入审查。
- **日期**：2026-12-27
- **审查范围**：累计 `git diff 1e053f68..afc9593`：R-014.11 `8061900`（统一包实现、测试与文档）与 R-014.12 `afc9593`（首轮 findings 修复）；复审头 `afc9593` 工作树干净。其后仅按复审 nit 补强 `tools/test/plugin-trace.test.mjs` 的卸载断言，随本审查单 R-014.13 入库，未改生产代码与判据。
- **需求依据**：[R-014 需求单](../specs/R-014.md)「## 收尾建设 · 2026-12-27 用户批准」四条与「## 澄清」2026-12-27 收尾追加；`cards/4-2-代码审查.md`。
- **最终结论**：**通过；must-fix 0 / should 0 / nit 1（已在 R-014.13 修复并定向验证）。** 收尾范围 reviewed，待用户验收；不发布 R-014、未合入 main。
- **未验边界**：界面视觉观察未做（Computer Use 授权超时），留待用户验收；完整 R-012 PTC 的 SDK 可见性、幂等写与复原仍按 `plugin/roadbook-2g/tools/ACCEPTANCE.md` 待验；Review 真机完整流程未启用；`preview`/`trace` 两行在 DSH `0.4.0-rc.1` 插件页按模块名回退显示，无本地化标题/图标（宿主限制，已记录）。

## 1. 首轮审查（审查头 `8061900`，R-014.11）

结论：must-fix 1 / should 4 / nit 2。

| 编号 | 位置 | 级别 | 问题摘要 | 处理与复审状态 |
| :-- | :-- | :-- | :-- | :-- |
| M1 | `STATE.md:20` | must-fix | 记录区未同步：仍写 main/待真机、工作树旧哈希、未决与 R-012 工具状态矛盾，最近完成缺 R-014.11 | **已关闭**：R-014.12 同步记录区（不改裁决区、不重写历史）；复审确认 `STATE.md:20-21,26,28,42-43` |
| S1 | `plugin/roadbook-2g/cordis.patch.yml:16` 等 | should | preview/trace 行用相对模块路径，DSH `0.4.0-rc.1` 的 `readPluginMeta` 对路径/file URL 返回 undefined，两行无本地化元数据；测试名说“七行元数据可辨”过度表述 | **已关闭（口径修正）**：实查 `barePackageName` 拒绝 `./`、`file:`，而客户端定位要求路径式模块（`locatePkgJson` → `nearestPackage`），故保留路径；README、trace README、`design/plugin.md` §9 明记宿主回退限制；测试更名并仅断言包内 locale/图标资源 |
| S2 | `plugin/roadbook-2g/review/index.js:15` | should | `apply` 仅查 `config.enabled===true`，`enabled:true` 且 `roadbookRoot` 空仍注册工具，与三处文档不符 | **已关闭**：`apply` 同时要求绝对 `roadbookRoot`；`dsh-compat.test.mjs` 覆盖缺省/空串/相对路径不注册、绝对路径注册；复审临时改坏守卫测试变红 |
| S3 | `plugin/roadbook-2g/trace/index.js:481` | should | HEAD 被拒绝为 405 且无 `Allow`，而宿主 webserver 允许 GET/HEAD | **已关闭**：GET/HEAD 放行、其余 405 带 `Allow: GET, HEAD`；测试覆盖 HEAD 200、POST 405 + Allow；核验宿主 `RESOURCE_METHODS="GET, HEAD"` 与 HEAD 丢 body |
| S4 | `plugin/roadbook-2g/tools/index.js:24` | should | 新增 `workingDirectory.host` 拒绝分支无负控，且先读 cwd 再查 host | **已关闭**：先查 `execution.host`/`workingDirectory.host` 再读 cwd；新增测试断言 `get` 调用 0 次、返回 `NOT_ROADBOOK_REPO`；复审改坏顺序测试变红 |
| N1 | `tools/test/plugin-unified.test.mjs:82` | nit | trace 客户端仅静态 `includes` 检查，无 factory/槽位测试 | **已关闭**：新增 `plugin-trace.test.mjs` 客户端测试（假 `__ModuleLoader__`、React、槽位、字典） |
| N2 | `design/plugin.md:138` | nit | 备份 `created-plugin/` 文件数写 13，实为 11 | **已关闭**：更正为 11 个原插件文件 + 4 个 profile 文件 = 15 条 |

复审同时核验：迁移后原三行 ID/模块/配置保持不变；`plugin/` 仅 `roadbook-2g` 一个目录；preview/trace 嵌套包 `0.2.0`、无 `dsh.bundle`；旧圈迹 15/15 哈希一致且 profile 控制文件无旧登记；`item 5` 状态/承诺与实现一致。

## 2. 复审（审查头 `afc9593`，R-014.12）

结论：首轮 7 项 **7/7 关闭**；当前 **must-fix 0 / should 0 / nit 1**。

- **新增 nit（`tools/test/plugin-trace.test.mjs:185`）**：标题说“卸载清理”，但 fake disposer 为空且不记录调用；删掉字典清理仍会绿。
  - **R-014.13 已修**：fake `slots.register`/`locale.register` 返回记录调用的 disposer；fake `slots.inject` 收集返回的清理函数；卸载后断言 `slot:main`、`slot:sidebar.panellist`、`locale:roadbook-trace:{en,zh,zh-CN}` 全部被调用。`node --test tools/test/plugin-trace.test.mjs` 4/4 通过（exit 0，约 562ms）。
- 复审执行的复核：
  - `git rev-parse HEAD` → `afc95936e3c0a0e99f3cfa0c9ad84537926fc88e`；`git status --porcelain` 空；`git log --oneline 1e053f68..afc9593` → 仅 `8061900`、`afc9593`。
  - `node --test tools/test/dsh-compat.test.mjs tools/test/plugin-trace.test.mjs tools/test/plugin-tool-layer.test.mjs tools/test/plugin-unified.test.mjs tools/test/review-loop.test.mjs tools/test/plugin-package.test.mjs` → 29/29，exit 0，72.5s。
  - `node --test tools/test/preview.test.mjs` → 5/5，exit 0。
  - 备份核对：15/15 哈希一致；`created-plugin/` 11 件、`profile/` 4 件；原 `created-plugins/fd73…` 源目录仍存在；清单 SHA-256 `d3eef85e3a9865068742e36d6ee19e2eab22efc99e07036e807723a65d5e8d16`。
  - 负控：在临时副本分别改坏 Review 根守卫、tools 先读 cwd 再查 host、trace 仅允许 GET、客户端 `PANEL_ID`，对应测试均变红（exit 1）；删除客户端字典清理时因 fake 不记录而仍绿，即本轮 nit，已按上修复。

## 3. 需求验收逐条核对

| 验收 | 结论 | 证据 |
| :-- | :--: | :-- |
| 1. 单个本地 bundle 安装入口、统一版本；旧核心/澄清/图导保持原 ID；Tools/Preview/Review/Trace 四行可逐行关闭；检查宿主解析，不承诺树状层级 | **通过** | 根包 `roadbook-2g@0.2.0`、`plugin/` 仅一个目录；`cordis.patch.yml` 七行顺序与默认值由 `plugin-unified.test.mjs` 断言；真机 `plugin_manager list_bundles` 见七行（preview/trace 解析为 `node_modules/roadbook-2g/<part>/index.js` 文件 URL），`list_plugins` 六行 active、review 关闭；七行为平铺显示，未承诺树状。 |
| 2. Tools 默认只读、Review 默认关闭；Preview 沿用当前文档隔离；圈迹七段/门禁/历史且只调用受信 RoadBook 工具；旧圈迹先备份、禁止双重装载、能回退 | **通过** | `allowWrites:false`、`enabled:false`、`roadbookRoot:""` 与 `disabled:true` 由测试与 patch 固定；工具层/预览/审查/圈迹定向测试通过；真机 `Tool.listTools` 143 项含 `roadbook_query`、无 `roadbook_write`/`roadbook_review_handoff`；关闭 tools 后变 142 且 query 消失，恢复后实测调用成功；关闭 preview/trace 槽位消失、恢复出现（`applied/warnings:[]`）；旧圈迹备份 15 件哈希一致、`remove_bundle` `applied`、profile 仅剩统一包 link、原源目录保留。 |
| 3. 检验打包清单、主机和客户端加载、开关与清理、实际圈迹输出和完整门禁；宿主验证、模拟调用、界面观察分开记录，未出现证据留待验收 | **通过（界面观察留待验收）** | 宿主机记录见 `design/plugin.md` §9.2：七行状态、`Slots` 中 trace 左栏/主区与 preview 文档页占位 active、工具列表、三项逐行开关清理；模拟调用见 `tools/test/plugin-trace.test.mjs`（假项目/假 trace.mjs，覆盖七段/门禁/历史、HEAD/POST、缺失/失败/不可读/目录不符/卸载与客户端 factory）；真实数据经同一注册路由处理器、默认 repoRoot 调真实 `tools/trace.mjs --json`：HTTP 200、`ok:true`、round R-014、七段、gate 222/222、receipts 130/130、history 13、约 41.8s（R-014.11 时点读数）；直接 HTTP GET 因对等端认证 401，未绕过；界面视觉观察因 Computer Use 授权超时未做，已明确留待用户验收；全量门禁见 §4。 |
| 4. 仅自用，保留 Sync 预研，不发布 R-014，不装第三方依赖，不自动启动独立审查，沿用 B/C 图示并用七行清单描述装配 | **通过** | `git tag --points-at` 为空；STATE 裁决区版本仍 `v0.11.0`；累计 diff 未改 `tools/sync-probe/`、无 dependencies/devDependencies/scripts；Review 无监听器/自动派发，默认不注册；`docs/specs/R-014.md` 既有 B/C 图示保留，收尾以 `design/plugin.md` §9.1 七行清单描述。 |

## 4. 门禁与回执证据

| 时点 | 命令 | 真实结果 |
| :-- | :-- | :-- |
| R-014.11 提交前（HEAD `1e053f6` + 工作树） | `node tools/gate.mjs` | exit 0；`[绿] tests 229/229`；`[绿] receipts 131/131`；370.9s |
| R-014.11 提交 `8061900` 后干净 HEAD | `node tools/gate.mjs` | exit 0；输出原文：`gate · RoadBook_2G @ 8061900` / `[绿] tests 229/229` / `[绿] receipts 132/132` / `gate = 0`；378.9s |
| R-014.12 提交前（暂存树 `9024e7c…`） | `node tools/batch.mjs pre` / `post` | pre：scope=full，exit 0，tests 232/232、receipts 132/132，388.4s；post：exit 0，tests 232/232、receipts 133/133，393.7s；未将批次读数标为完整门禁 |
| R-014.12 提交 `afc9593` 后干净 HEAD（复审头） | `node tools/gate.mjs` | exit 0；输出原文：`gate · RoadBook_2G @ afc9593` / `[绿] tests 232/232` / `[绿] receipts 133/133` / `gate = 0`；391.6s |
| R-014.13（审查单与 nit 断言）提交 `608527d` 后干净 HEAD | `node tools/gate.mjs` | exit 0；输出原文：`gate · RoadBook_2G @ 608527d` / `[绿] tests 232/232` / `[绿] receipts 134/134` / `gate = 0`；393.7s。其后 R-014.14 `7dcf51a`、R-014.15 仅提交交接文档/本行证据/STATE，不改代码/测试。 |
| R-014.14 交接提交 `7dcf51a` 后干净 HEAD | `node tools/gate.mjs` | exit 0；输出原文：`gate · RoadBook_2G @ 7dcf51a` / `[绿] tests 232/232` / `[绿] receipts 135/135` / `gate = 0`；402.5s。R-014.15 仅回写读数。 |

回执核对：R-014.11 `Roadbook-Card: R-014`、`Roadbook-Batch: R-014.11`、`Roadbook-Anchor: 1e053f68…`、`Roadbook-Gate: gate=0;tests=229/229;receipts=131/131`；R-014.12 `Batch R-014.12`、`Anchor 8061900`、`Gate batch=full;tests=232/232;receipts=132/132`；均由 `tools/receipt.mjs commit` 生成并回读，Scope-Sha 与提交改动一致。

## 5. 结论与残余

- **must-fix 0**：首轮 M1 已关闭；无新增 must-fix。
- **should 0**：首轮 S1–S4 均关闭（S1 为如实记录宿主限制的口径修正）。
- **nit 1**：复审新增的卸载清理断言已在 R-014.13 修复并定向通过。
- **残余限制（非阻断）**：`preview`/`trace` 两行在 DSH `0.4.0-rc.1` 插件页按模块名回退、无本地化标题/图标；界面视觉观察、预览实际交互、圈迹页面实际渲染、Review 真机完整流程与完整 R-012 PTC 写/复原仍待用户按各自步骤验收。未发布，未合并 main。交接入口见 [docs/handoffs/R-014.md](../handoffs/R-014.md)。
