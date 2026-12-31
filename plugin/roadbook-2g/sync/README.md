# RoadBook 同步（roadbook-2g-sync）

统一包 `roadbook-2g` 的第八行，行 id 与模块名 `roadbook-2g-sync`，**默认关闭**、可独立启用。它不是单独安装的 bundle：安装和启停都走根目录 `plugin/roadbook-2g`。

行模块名是裸包名 `roadbook-2g-sync`，由根包 `dependencies` 声明、经 bundle 内的第一方转发子包 `node_modules/roadbook-2g-sync` 解析（规范源码与客户端仍在本目录）。DSH `readPluginMeta` 因此能解析本行的 `locale/zh.json`、`locale/en.json` 与 `icon.svg`（标题「RoadBook 同步」及描述、图标）。转发子包与规范目录资源逐字节一致。

左侧栏入口「同步」，打开一页 RoadBook Sync：展示 `node tools/sync.mjs doctor --json` 的诊断结果；填写方向、源 profile、目标 profile、会话、工作目录与可执行文件覆盖后可只读预演 `plan`，显式确认后执行 `apply`；另可按 runId 与目标 profile 显式确认执行 `rollback`。页面只把结构化字段交给受信 RoadBook 工作树里的 `tools/sync.mjs`，不直接读写 profile，也不接受任意工具路径。

## 使用

1. 在 Plugins 里启用 `roadbook-2g-sync` 行（默认关闭；启用前页面与路由都不注册）。
2. 左栏点同步图标打开页面；首次进入自动运行 doctor，之后可点「重新诊断」。
3. 填写方向、源/目标 profile、会话 ID 或路径；需要时填写工作目录、可执行文件覆盖或 `--allow-version`。先点「预演 plan」查看只读结果。
4. 核对预演结果与目标 profile 后勾选确认，再点「执行迁移 apply」。回滚时填写目标 profile 与 runId、勾选确认，再点「执行回滚 rollback」。
5. 失败时页面展示 Sync CLI 的稳定错误码、hint、`cleanup` / `warnings` / `recovery` 等原始 JSON；按 [design/sync.md](../../../design/sync.md) 核对路径、锁与残留，不盲删。

## 安全边界

- 本行默认 `disabled: true`；关闭行在宿主侧停用页面与四条路由。与 preview/trace 一样，当前 desktop 页面已注册客户端槽位未随刷新移除，见 `design/plugin.md` §10.3。
- Host 半（`index.js`）只接受配置的可信 RoadBook 根目录（默认取本 bundle 所在 checkout，须含 `AGENTS.md`、`STATE.md`、`tools/`），在根目录执行 `node tools/sync.mjs --json`；不读取任意工作区提供的工具路径。
- 路由：
  - `GET /roadbook-sync/doctor`：只读诊断；非 GET/HEAD 返回 405。
  - `POST /roadbook-sync/plan`：只读预演。
  - `POST /roadbook-sync/apply`：必须 `confirm: true`，否则 400 `CONFIRM_REQUIRED`，不执行 CLI。
  - `POST /roadbook-sync/rollback`：必须 `confirm: true`，runId 须为小写 UUID，否则 400。
- 所有路径字段必须是绝对路径；`direction` 只接受 `dsh-to-codex` / `codex-to-dsh`；会话字段不得以 `-` 开头；请求体上限 64 KiB，超时 180 秒，stdout 2 MiB / stderr 64 KiB 上限。
- 页面不发起模型请求、不直连网络，只请求同源路由；所有备份、锁、幂等与回滚事务仍由 Sync CLI 完成。R-019 的验收 5（真实 DSH 桌面/Codex 可见性与续聊）仍待人验；本插件不改变该边界，也不把 CLI 调用成功当作真实宿主可用。

## 本地验证

- 离线契约：`node --test tools/test/plugin-sync.test.mjs`、`tools/test/plugin-unified.test.mjs`、`tools/test/plugin-package.test.mjs`、`tools/test/dsh-compat.test.mjs`。假项目与假 `tools/sync.mjs` 覆盖 doctor/plan/apply/rollback 参数、confirm 拒绝、路径/方向/runId 校验、超时/不可读、卸载与客户端槽位/语言字典。
- 真实宿主：启用行后在 DSH 桌面打开「同步」页；真机装载与页面视觉证据需另行记录，不在离线测试中冒称已验。
