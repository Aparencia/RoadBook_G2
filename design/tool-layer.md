# RoadBook v1 工具层（R-012 建设中）

机器定义见 [roadbook.v1.json](../tools/contracts/roadbook.v1.json)。CLI 运行 `node tools/roadbook.mjs describe`，或以 `call --input -` 读取一条 JSON。必须指定 contractVersion、action、params。读可省略 requestId。写必须同时给出 `--enable-writes` 和 1 到 128 位 ASCII 字母、数字、点、下划线、冒号或连字符组成的 requestId。禁止在此入口调用 timing.exec。

```mermaid
flowchart TD
  CLI[roadbook.mjs] --> V[tool-layer.mjs 校验 v1 契约]
  V -->|读| Legacy[旧 CLI --json]
  V -->|显式写和 requestId| Bind[调用方 git-dir 绑定目标]
  Bind --> Lock[目标仓库写锁]
  Lock --> Journal{请求记录}
  Journal -->|新请求| Prepare[写 prepared]
  Journal -->|prepared| Recover[对账]
  Recover -->|无效果| Apply[执行写动作]
  Prepare --> Apply
  Apply --> Done[原子发布 done]
  Recover -->|已生效| Done
  Recover -->|冲突| Error[拒绝重做]
  Journal -->|done| Replay[重放已存响应]
```

## 幂等范围

在已有仓库发起 CLI 调用时，以调用方实际 git-dir 下的 `roadbook-2g/bindings` 保存 requestId 摘要到目标 git-dir 摘要的绑定。首次合法写请求在业务操作前占用绑定。同一调用方换 --cwd 到另一仓库会返回 IDEMPOTENCY_CONFLICT，不触碰第二个仓库。调用方在 Git 外时，以目标自身为范围。互不相识的独立调用方没有共享全机索引。

目标的 `roadbook-2g/requests` 位于其实际 git-dir 内。绑定和请求账均长期保留，不进提交或 bundle。调用方绑定锁先释放，随后再取目标锁，避免跨仓库锁互等。读动作、无效请求、写未开启都不创建这些状态。

R-012.4 仅验证请求校验和目标绑定。六写恢复、读等价和宿主集成的验收另行记录。
