# roadbook-2g 详情

RoadBook 2G 的本机 DSH 插件包（`0.4.0`）：一个本地 bundle、统一版本、八行独立开关。插件列表里平铺显示，不展示为树状嵌套。

- **核心 `roadbook-2g`**：在任意 git 项目的开发意图回合自动注入 `roadbook` 工作法，上下文压缩 shadow 后重新注入，并每轮显示极短 `[roadbook-2g]` 常驻提醒。
- **可选 `roadbook-2g-clarify`**：只在启用时提供 `roadbook-clarify` 需求澄清 skill。
- **可选 `roadbook-2g-diagram`**：只在启用时提供 `roadbook-diagram` 图导 skill。
- **`roadbook-2g-tools`**：默认只读注册 `roadbook_query`；只有显式 `allowWrites:true` 才注册 `roadbook_write`，只服务本机 RoadBook 工作树。
- **`roadbook-2g-preview`**：右栏「RoadBook · 图文」只读预览，只接收宿主交付的当前项目文档。
- **`roadbook-2g-review`**：默认关闭；显式启用并配置绝对 `roadbookRoot` 后才提供 `roadbook_review_handoff`，由人裁决修复与复审。
- **`roadbook-2g-trace`**：左栏「RoadBook 圈迹」只读页，读取受信 RoadBook 工作树里的 `node tools/trace.mjs --json`，展示七段、门禁与历史圈。
- **`roadbook-2g-sync`**：默认关闭；启用后左栏「同步」页通过受信 RoadBook 工作树里的 `node tools/sync.mjs --json` 展示 doctor、预演 plan，并在显式确认后执行 apply 或 rollback；页面不直接读写 profile。

它不对外分发、不安装第三方依赖、不建独立常驻服务，也不把 RoadBook 仓库的 gate/回执脚本自动复制到其他项目。

安装：在 DSH 中通过 `plugin_manager install_bundle` 指向本包目录（唯一安装入口；不要再单独安装嵌套组件或旧分包）。配置、默认值、停用、卸载与回退见包内 README.md 和 RoadBook 仓库 `design/plugin.md`。
