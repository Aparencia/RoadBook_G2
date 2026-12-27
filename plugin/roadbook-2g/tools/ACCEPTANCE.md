# DSH 真机验收提示词

R-012 原独立工具包的完整 PTC 验收因用户决定暂缓。并入统一包 `roadbook-2g` 后，`roadbook-2g-tools` 行随根 bundle 安装、默认只读；以下是后续完整 PTC 验收提示词，不把离线测试或普通工具调用当成 PTC 真机结果。先将本机可信安装根设为 `D:/Code/RoadBook_2G`，新会话选择 PTC 模式。测试工作区必须是仓库外的临时 Git 副本；若原准备的副本已清理，换成新的隔离副本。不要在原仓库验证写入。

## 1. 只读验收

在 DSH 标准模式中发送：

```text
请按 RoadBook R-012 验收第 8 项执行本机 desktop 的检查。现在只有统一包 roadbook-2g，不再有独立工具包。只检查 roadbook-2g-tools 行，保留其他六行及所有其他插件不动。核对 Runtime.getVersion，记录插件列表。确认 roadbook-2g-tools 行已启用且 allowWrites 为 false；若未安装、版本不兼容或有额外依赖，先停下报告。输出真实列表和该行状态，不改源码，不发布。
```

在临时副本新建 PTC 会话，发送：

```text
这是 RoadBook R-012 PTC 默认只读验收。只允许在当前临时副本执行。请根据实际生成 SDK 核对 roadbook_query 存在、roadbook_write 不存在，给出可核实的工具列表或事件证据。必须通过 run_code 实际调用 await tools.roadbook_query({contractVersion:1,action:"timing.report",params:{card:"R-012"}})，输出完整原始 JSON。不得用 shell、旧 CLI 或模拟输出替代。若不是 PTC 或缺工具就报告阻塞，不猜测。不要改配置、写文件或调用其他业务工具。
```

## 2. 显式写与恢复

仅待人批准后，将 `roadbook-2g-tools` 行的 `allowWrites` 改为 `true`。核对本轮临时副本起始账本为空，重跑时换新 `requestId`。新建同一副本的 PTC 会话，发送：

```text
这是 R-012 幂等写验收。仅当 cwd 确认为本次仓库外临时副本且 SDK 有 roadbook_write 时继续，否则报告阻塞。只允许调用 run_code 中的 tools.roadbook_write。令 req={contractVersion:1,action:"timing.log",requestId:"r012-desktop-probe-01",params:{card:"R-012",phase:"build",kind:"agent_active",start:"2026-12-25T12:00:00Z",end:"2026-12-25T12:00:01Z"}}。按顺序两次 await tools.roadbook_write(req)。输出两份真实 JSON 和事件证据，核对 replayed 依次为 false、true 且 data 深度相等。不得修改其他文件、调用 shell 或模拟结果。
```

无论写测结果如何，立即将 `roadbook-2g-tools` 行的 `allowWrites` 恢复为 `false`，再用新的 PTC 会话重复只读验收。独立核对临时副本 `docs/timing/ledger.jsonl` 仅新增一行、其他六行保持原状态。向独立审查人提供宿主原始事件、CLI 基线、账本行数和复原证据，缺任何一项说明未验范围。
