# RoadBook 2G Tools

统一包 `roadbook-2g` 的工具行（行 id `roadbook-2g-tools`，模块 `roadbook-2g/tools`），随根目录一次安装，不需要第三方运行时依赖。它不再是单独安装的 bundle：不要再安装 `plugin/roadbook-2g-tools`；启停用 `roadbook-2g-tools` 这一行。

## 安装、配置和回退

安装统一包根目录 `plugin/roadbook-2g` 后，Plugins 列表出现 `roadbook-2g-tools` 行。`cordis.patch.yml` 给它的默认配置是 `allowWrites: false`，不写 `roadbookRoot` 时使用本 bundle 所在 RoadBook checkout 的根目录（当前布局 `plugin/roadbook-2g/../../..`）；安装位置改变或根包被复制到别处时，在行配置里显式给绝对 `roadbookRoot`。升级契约后重新组合该行。回退时禁用或重载该行，不动其他六行，不删除仓库请求记录。

默认 `allowWrites` 为 false，只注册 `roadbook_query`。只有布尔 `true` 才注册 `roadbook_write`；该设置对整个 profile 的可见会话生效，真机写测试期间只在隔离工作区调用，验证后立即改回 false 并用新会话检查。请只对可信工作树使用，Git hook 和测试套件会执行本机代码。当前工作目录来自 `ctx.workingDirectory.get(exec.agent.session)` 并核对执行主机，不接受模型提供的 cwd。项目必须有 `AGENTS.md`、`STATE.md`、`tools/roadbook.mjs` 及与安装端一致的 `tools/contracts/roadbook.v1.json`。执行代码来自配置的安装端。`gate.check` 在宿主端只允许安装端默认测试目录。

## PTC 验收

完整 PTC 真机验收提示词见 [ACCEPTANCE.md](ACCEPTANCE.md)。统一包已在 desktop profile 装载为默认只读行；PTC 模式下 SDK 可见性与幂等写/复原仍以该文件的实际证据为准。新建以隔离的 RoadBook Git 副本为工作目录的 PTC 会话，先确认生成的 SDK 有 `roadbook_query`、无 `roadbook_write`。在 run_code 中执行：

```js
const result = await tools.roadbook_query({
  contractVersion: 1, action: "timing.report", params: { card: "R-012" }
})
console.log(JSON.stringify(result))
```

与同目录 CLI 的 call 结果对照。开启 `allowWrites` 后在新 PTC 会话执行下段。使用新的唯一请求号，第二次保持请求不变。

```js
const req = {
  contractVersion: 1, action: "timing.log", requestId: "r012-desktop-probe-01",
  params: { card: "R-012", phase: "build", kind: "agent_active",
    start: "2026-12-25T12:00:00Z", end: "2026-12-25T12:00:01Z" }
}
console.log(JSON.stringify(await tools.roadbook_write(req)))
console.log(JSON.stringify(await tools.roadbook_write(req)))
```

首次 `replayed` 为 false，重试为 true，`data` 相同，副本 `docs/timing/ledger.jsonl` 只新增一行。记录宿主事件、输出和行数。复原只读并核实新 SDK。错误以带稳定码的工具异常返回。离线测试不证明实际安装、会话工具可见性或 PTC 调用；普通原生工具调用也不冒称 PTC 验收。
