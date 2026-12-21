# roadbook-2g 详情

RoadBook 2G 的本机 DSH 插件包：一个默认启用的核心行，加上两个可独立开关的可选 skill 扩展。

- **核心 `roadbook-2g`**：在任意 git 项目的开发意图回合自动注入 `roadbook` 工作法，上下文压缩 shadow 后重新注入，并每轮显示极短 `[roadbook-2g]` 常驻提醒。
- **可选 `roadbook-2g-clarify`**：只在启用时提供 `roadbook-clarify` 需求澄清 skill（R-008 精简自包含协议）。
- **可选 `roadbook-2g-diagram`**：只在启用时提供 `roadbook-diagram` 图导 skill（R-007 精简自包含协议）。

它只读并只注入指导：不拦截或改写工具，不新增工具，不写目标项目或遥测文件，不建独立常驻服务。不把 RoadBook 仓库的 gate/回执脚本自动复制到其他项目。

安装：在 DSH 中通过 `plugin_manager install_bundle` 指向本包目录。配置：核心行支持 `mode`（keyword/always/off）、`includeSubagents`、`banner`、`keywords`、`suppressKeywords`。停用：在 Plugins 面板独立关闭对应行；卸载只移除 profile 插件登记，不留下插件自有状态。详细口径与限制见包内 README.md 和 RoadBook 仓库 `design/plugin.md`。
