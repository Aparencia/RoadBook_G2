# RoadBook 2G Tools

自用本机 bundle，适配 DSH desktop 0.4.0-alpha.1，Node 22+。与已有 roadbook-2g 三行独立启停，无需安装第三方运行时依赖。

## 安装和回退

在 Plugin Manager 从本地目录安装 `D:/Code/RoadBook_2G/plugin/roadbook-2g-tools`，启用新增的 roadbook-2g-tools 行。核对原有三行仍在。配置中的 roadbookRoot 指向可信的本机实现 `D:/Code/RoadBook_2G`，移动安装位置后需要同步修改。升级契约后重新加载此行。回退时禁用或移除本包，不动三行指导包，不删除仓库请求记录。

默认 allowWrites 为 false。只有布尔 true 注册 roadbook_write。该设置对整个 profile 的可见会话生效，真机写测试期间只在隔离工作区调用，验证后立即改回 false 并用新会话检查。请只对可信工作树使用，Git hook 和测试套件会执行本机代码。当前工作目录来自 ctx.workingDirectory.get(exec.agent.session)，不接受模型提供 cwd。项目必须有 AGENTS.md、STATE.md、tools/roadbook.mjs 及与安装端一致的 tools/contracts/roadbook.v1.json。执行代码来自配置的安装端。gate.check 在宿主端只允许安装端默认测试目录。

## PTC 验收

新建以隔离的 RoadBook Git 副本为工作目录的 PTC 会话。先确认生成的 SDK 有 roadbook_query、无 roadbook_write。在 run_code 中执行：

```js
const result = await tools.roadbook_query({
  contractVersion: 1, action: "timing.report", params: { card: "R-012" }
})
console.log(JSON.stringify(result))
```

与同目录 CLI 的 call 结果对照。开启 allowWrites 后在新 PTC 会话执行下段。使用新的唯一请求号，第二次保持请求不变。

```js
const req = {
  contractVersion: 1, action: "timing.log", requestId: "r012-desktop-probe-01",
  params: { card: "R-012", phase: "build", kind: "agent_active",
    start: "2026-12-25T12:00:00Z", end: "2026-12-25T12:00:01Z" }
}
console.log(JSON.stringify(await tools.roadbook_write(req)))
console.log(JSON.stringify(await tools.roadbook_write(req)))
```

首次 replayed 为 false，重试为 true，data 相同，副本 docs/timing/ledger.jsonl 只新增一行。记录宿主事件、输出和行数。复原只读并核实新 SDK。错误以带稳定码的工具异常返回。离线测试不证明实际安装、会话工具可见性或 PTC 调用。
