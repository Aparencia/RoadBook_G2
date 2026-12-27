# RoadBook 圈迹（roadbook-2g-trace）

统一包 `roadbook-2g` 的第七行，行 id `roadbook-2g-trace`，默认启用、可独立关闭。它不是单独安装的 bundle：安装和启停都走根目录 `plugin/roadbook-2g`。

宿主限制：本行以相对模块路径挂载以便加载自己的客户端；DSH `0.4.0-rc.1` 对路径式模块行不读取嵌套 locale/图标，插件页按模块名回退显示，功能与独立开关不受影响。

左侧栏常驻入口「RoadBook 圈迹」，打开一页只读的 RoadBook 2G 圈迹：当前圈七段路线（产物 / 仅声明 / 缺失）、门禁读数与历史圈列表。数据只来自受信 RoadBook 工作树里的 `node tools/trace.mjs --json`。页面不在前端重写 git 解析，也不改仓库；该命令缺失、超时或失败时显示空状态与具体原因。

## 使用

1. 安装并启用根包后，在左侧栏点圆环图标「圈迹」，主区打开圈迹页。
2. 「刷新」重新读一次；「返回对话」回到原来的对话。
3. 「插件」里关闭 `roadbook-2g-trace` 行，只移除本行入口、页面与只读路由；其他六行不变。

## 数据契约

Host 半（`index.js`）在配置的可信 RoadBook 根目录执行 `node tools/trace.mjs --json`（不读取任意工作区提供的工具路径），把输出归一化成面板负载。可识别字段：

| 负载字段 | 用途 |
| :-- | :-- |
| `round` / `currentRound` | `{ id, title, status, version }`，当前圈 |
| `segments` / `stages` / `route` | 七段，每项 `{ key, state, artifact }`；`state` 取 `artifact` / `declared` / `missing` |
| `gate` | `{ exitCode, ok, tests: { passed, failed, total }, receipts: { ok, warn, red, total } }` |
| `history` / `rounds` | 历史圈数组，每项 `{ id, title, status, version, date }` |

七段固定按 `PROCESS.md` 顺序展示；工具没报的段显示「未报告」，不当作缺失。没有可展示的圈号、七段状态或历史圈时，页面按 `TOOL_UNSUPPORTED` 空状态处理，不猜。

## 数据流

- Host 半注册只读路由 `GET /roadbook-trace/trace`（`HEAD` 交宿主处理，其余方法返回 405 与 `Allow: GET, HEAD`；走应用自身的对等端认证，不额外放开）。
- Client 半（`client.js`）注册左栏入口与主区页，卸载时一并移除。
- `repoRoot` 可省略：默认取本 bundle 所在 RoadBook checkout 根；只接受绝对路径且根目录同时含 `AGENTS.md`、`STATE.md` 与 `tools/`，否则返回 `REPO_NOT_FOUND`。命令超时 180 秒、标准输出上限 2 MiB。

## 迁移与回退

统一包验证通过后，旧独立「RoadBook 圈迹」视图插件（`@dsh-local/view-fd73c2d8-e357-4ed5-a565-347c2cf085fd`）先备份再移除登记，只保留本行，禁止双重装载。备份位置、恢复步骤和真机证据见 `design/plugin.md` 第 9 节与 `STATE.md`。
