# R-016 插件页 Preview/Trace 行本地化显示修复

状态：approved（2026-12-27，用户确认「按这个方向修」「修完直接合 main 并发布」；同日用户确认「允许你刷新并复测」「批准按实测修订」验收口径，见 ## 澄清）
来源：IDEAS.md「修复 Plugins 页 RoadBook Preview/Trace 两行显示为 file URL」；用户 2026-12-27 截图
档位：S

## 现象

v0.14.0 在 DSH `0.4.0-rc.1` desktop 的 Plugins 页中，`roadbook-2g` 主包七个组件里，`roadbook-2g-preview` 与 `roadbook-2g-trace` 两行显示成 `file:///C:/Users/Administrator/.dsh/profiles/desktop/node_modules/roadbook-2g/preview/index.js` 与 `.../trace/index.js`，没有本地化标题、描述与图标。原因是 DSH 的行元数据读取（`readPluginMeta`）只识别裸包名/子路径，而这两行此前为了加载各自客户端只能使用相对模块路径。

## 目标

把 Preview 与 Trace 改成 DSH 原生的 bundle 子插件包：根包声明内部依赖，patch 行使用子包名 `roadbook-2g-preview`、`roadbook-2g-trace`。Plugins 页两行显示正常的本地化标题、描述和图标（与核心、Tools、Review 相同口径），同时仍然只有 `roadbook-2g` 一个安装入口、七个组件行、原有行 ID 与独立开关；不修改 DSH 安装文件。

## 验收

1. **单包七行与元数据**：`plugin/roadbook-2g` 仍是唯一 bundle / 安装入口；`cordis.patch.yml` 仍是七个行 ID（`roadbook-2g`、`-clarify`、`-diagram`、`-tools`、`-preview`、`-review`、`-trace`），前五行默认启用、`-review` 默认关闭；Preview/Trace 行的模块名为裸包名 `roadbook-2g-preview`、`roadbook-2g-trace`，由根包声明的内部依赖解析。宿主元数据读取（`readPluginMeta`，按行模块名）对 Preview/Trace 解析出中英本地化 `title`、`description` 与 SVG `icon`（不再是缺失/文件 URL 标题）；`plugin_manager` 工具输出会剥掉行 `meta`，故元数据证据采用与宿主同口径的离线解析复现，界面实际显示由用户复核（2026-12-27 用户确认两行显示正常）。
2. **独立开关与客户端加载**：桌面宿主中七行仍为同一 bundle 行；Preview/Trace 客户端槽位（`sidebar.right.tab.document` 的 `roadbook-2g-preview`、`sidebar.panellist`/`main` 的 `view-fd73c2d8-roadbook-trace`）在启用状态下正常注册；逐行关闭/重开在宿主侧独立生效（目标行 `enabled:false, fiberPhase:null` → `active`），其他行不受影响。当前 desktop 页面关闭行后客户端槽位未随刷新移除（用户亦确认仍能看到圈迹入口与 RoadBook 预览；R-014 的清理记录本轮未复现），按用户 2026-12-27 批准如实记为 DSH 客户端边界、留待后续或用户验收；Tools 默认只读、Review 默认关闭、查/写/审查工具注册与 R-014 一致。
3. **可复跑契约与打包**：新增/更新测试证明：七行顺序与默认值、Preview/Trace 行模块名为包名、根包内部依赖声明只含这两个本地子包且无第三方依赖/安装脚本、子包入口/客户端/语言/图标解析与主源码一致、宿主行状态与工具注册及离线测试中的客户端卸载/模块 disposer 清理、现有 232 条测试不回退（desktop 已注册客户端槽位未随刷新移除按验收 #2 的批准边界记录，不属本条的清理判据）。全量 `node tools/gate.mjs` 退出 0。
4. **证据分层**：宿主的 `list_bundles` 行清单/版本（工具剥掉行 `meta`，不以其输出判 meta）、`Slots` 槽位、逐行开关与 `Tool.listTools` 分别记录为宿主验证；离线测试为模拟/契约验证；界面视觉观察由用户确认（2026-12-27 用户确认 Preview/Trace 两行本地化标题、描述与图标显示正常，未附截图）。不以离线测试冒称界面已验。
5. **交付**：用户已授权修完合 main 并发布；按 5-1 卡归档 R-016 定稿、写 CHANGELOG/STATE、打注解 tag `v0.16.0`（与需求号对齐；R-015 仍未产品化发布）、推送远程并创建 GitHub Release；保留回滚点与验证证据。插件版本升为 `0.3.0`（统一三个 package.json）。

## 非目标

- 不修改 DSH 安装包/源码或插件管理器 UI；不要求树状嵌套显示。
- 不新增独立安装入口，不把 Preview/Trace 变成需要用户单独安装的包；不新增插件行。
- 不改变 Preview/Trace 的功能、权限与未验边界，不启用 Review 真机流程，不做完整 R-012 PTC 验证。
- 不动 R-015 Sync 草稿/预研，不重写 R-014 已发布记录，不发布插件安装包。

## 澄清

- 类型：插件/集成（主），修复（次）。模式：标准。
- 已知事实：DSH `0.4.0-rc.1` `readPluginMeta` 对相对/file URL 行返回 undefined；`locatePkgJson` 对子路径行不加载客户端、对路径行按最近 manifest 加载；DSH 存在 bundle 子插件解析（patch 裸包名 + 根 manifest dependencies 绑定到根包目录，再由 Node 解析）。用户截图证明两行当前显示 file URL。
- 已问已答：用户选择「按这个方向修」「修完直接合 main 并发布」；保持单包、七行独立开关、不改 DSH 安装文件。2026-12-27 复审口径：用户「允许你刷新并复测」；因停用 Preview/Trace 并刷新后客户端槽位仍在（用户确认界面上仍能看到圈迹入口与 RoadBook 预览），用户「批准按实测修订」：元数据证据改为同口径解析 + 界面复核，槽位清理边界如实记录并留待后续/用户验收，子包仅本地目录/link 安装、不承诺 npm tarball。
- 采用假设：子包放在主包 `node_modules/roadbook-2g-preview` 与 `node_modules/roadbook-2g-trace`（随仓库源码提交的第一方转发包，只含清单、locale、图标与入口转发，非第三方依赖），根 `dependencies` 用 `file:./preview`、`file:./trace` 声明；仅支持从工作树以本地目录/link 安装，`files` 不列 `node_modules`、`npm pack` 不包含转发子包，不支持 tarball 安装，不在包目录执行 `pnpm install`。发布版本 `v0.16.0`，bundle `0.3.0`。
- 口径修订：用户 2026-12-27 确认「允许你刷新并复测」「批准按实测修订」；原始已批文本见 R-016.1 `492b386`，修订仅限证据方式与安装边界，核心目标（两行本地化显示、单包七行原行 ID 与独立开关）不变。
- 待决：无（实现细节以实测与审查为准）。

## 取卡

- 2-1 需求澄清：用户截图与确认把「两行显示 file URL」收敛为本地化元数据修复，明确不改 DSH UI、不拆包。
- 2-2 需求范围：单包七行、独立开关、不改功能/权限为 Must；独立安装、树状 UI、R-015/PTC 为 Won't。
- 4-1 分批编码：先小样验证 bundle 子插件解析与元数据，再落源码/测试；每步留回退。
- 4-2 代码审查：建设完成后用全新上下文独立审查，must-fix 清零后再合并发布。
- 5-1 归档：归档定稿、清点删除过程文档、发布 v0.16.0 与发布后证据。

## 图示

不画新图：装配变化是「主包 → 两个子包」的清单/依赖边界，七行清单与 `design/plugin.md` §10 足以判定；沿用既有预览/审查图，不为清单画装饰图。
