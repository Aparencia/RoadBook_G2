# DSH 真机验收提示词

本轮按用户裁决暂不安装。以下各段在用户决定开始真机验收后分步发送。先将本机可信安装根设为 `D:/Code/RoadBook_2G`，新会话选择 PTC 模式。测试工作区必须是仓库外的临时 Git 副本。本轮准备的目录为 `C:/Users/Administrator/AppData/Local/Temp/RoadBook-PTC-ab8c9bad`。若已清理，先换成新的隔离副本。不要在原仓库验证写入。

## 1. 安装和只读验收

在 DSH 标准模式中发送：

```text
请按 RoadBook R-012 验收第 8 项执行本机 desktop 的安装检查。只操作新增包 roadbook-2g-tools，保留已有 roadbook-2g 三行及所有其他插件。核对 Runtime.getVersion 为 0.4.0-alpha.1，记录安装前插件列表。若用户已明确放行安装，通过 plugin_manager 从 D:/Code/RoadBook_2G/plugin/roadbook-2g-tools 安装并启用本地包，allowWrites 必须为 false。若未放行、版本不符或有额外依赖，先停下报告。输出真实安装结果、列表和新增行状态，不改源码，不发布。
```

在临时副本新建 PTC 会话，发送：

```text
这是 RoadBook R-012 PTC 默认只读验收。只允许在当前临时副本执行。请根据实际生成 SDK 核对 roadbook_query 存在、roadbook_write 不存在，给出可核实的工具列表或事件证据。必须通过 run_code 实际调用 await tools.roadbook_query({contractVersion:1,action:"timing.report",params:{card:"R-012"}})，输出完整原始 JSON。不得用 shell、旧 CLI 或模拟输出替代。若不是 PTC 或缺工具就报告阻塞，不猜测。不要改配置、写文件或调用其他业务工具。
```

## 2. 显式写与恢复

仅待人批准后，将新增行 allowWrites 改为 true。核对本轮临时副本起始账本为空，重跑时换新 requestId。新建同一副本的 PTC 会话，发送：

```text
这是 R-012 幂等写验收。仅当 cwd 确认为 C:/Users/Administrator/AppData/Local/Temp/RoadBook-PTC-ab8c9bad 且 SDK 有 roadbook_write 时继续，否则报告阻塞。只允许调用 run_code 中的 tools.roadbook_write。令 req={contractVersion:1,action:"timing.log",requestId:"r012-desktop-probe-01",params:{card:"R-012",phase:"build",kind:"agent_active",start:"2026-12-25T12:00:00Z",end:"2026-12-25T12:00:01Z"}}。按顺序两次 await tools.roadbook_write(req)。输出两份真实 JSON 和事件证据，核对 replayed 依次为 false、true 且 data 深度相等。不得修改其他文件、调用 shell 或模拟结果。
```

无论写测结果如何，立即将新增行 allowWrites 恢复为 false，再用新的 PTC 会话重复只读验收。独立核对临时副本 `docs/timing/ledger.jsonl` 仅新增一行，三行指导包保持启用。向独立审查人提供宿主原始事件、CLI 基线、账本行数和复原证据，缺任何一项说明未验范围。
