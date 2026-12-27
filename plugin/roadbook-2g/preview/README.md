# RoadBook 图文预览

统一包 `roadbook-2g` 的 `roadbook-2g-preview` 行（bundle 内转发子包模块名；规范 Host 入口 `preview/index.js`、客户端 `preview/client.js`），默认启用、可独立关闭。随根目录一次安装；不要再单独安装 `preview/`、`node_modules/roadbook-2g-preview` 或旧的 `plugin/roadbook-2g-preview`。

在 DSH 右侧打开当前 Markdown 文件，选「RoadBook · 图文」。图留在说明段落下，顶部目录按图号、最近标题和围栏行号定位。使用键盘选择后焦点转到图，按「原尺寸」查看细节。Markdown 文件是唯一图源。无需为每张图创建 HTML。

## 离线使用

在仓库根目录运行以下命令。示例写到工作树外，目标文件需尚不存在。

```powershell
node --test tools/test/preview.test.mjs
node plugin/roadbook-2g/preview/demo.cjs "$env:TEMP/RoadBook-Preview.html"
```

用浏览器打开生成的文件即可试用。它包含两个可渲染图和一个故意写错的图。选择「打开本地 Markdown」可加载自己的文件，修改后重新选择即可更新。页面只接收手动选择的文档，不会上传、不加载远程资源。

## 数据和边界

```mermaid
flowchart TD
  A[DSH 当前会话文档] --> B{核对路径与正文状态}
  B -->|项目内且已读完| C[按原文顺序扫描标题和围栏]
  B -->|路径不符或内容缺失| D[清除旧图并提示]
  C --> E[说明文字与图目录]
  C --> F{可识别的图}
  F -->|支持| G[本地 SVG 与折叠源码]
  F -->|错误或未支持| H[展开源码并提示]
```

- 按本机 0.4.0-alpha.1、0.4.0-alpha.2 与 0.4.0-rc.1 的 documentPreviews、sidebar.right.tab.document 和 text-pages 接口实现；统一包装载与 R-016 子插件元数据证据见 `design/plugin.md` 第 9、10 节。外部实现的优先级可能高于原生预览。可以在文档查看器切回原生 Markdown。预览器只接收宿主交给它的正文，不扫描磁盘。文件选择、无权访问、链接解析与刷新由宿主管理。宿主已读取的项目外文件不在本预览器显示。若 `workingDirectoryHost` 为非本机，清空文档并提示。
- 零新增依赖。支持项目中常用的 flowchart/graph LR、TD、TB 单边连线和带标签分支、sequenceDiagram 的 participant 与消息、stateDiagram-v2 简单状态转换。复杂布局、子图、样式指令等未覆盖。排版与官方 Mermaid 存在差异，交叉边和长标签可能重叠。原尺寸可滚动。普通正文提供基础标题、列表、表格、加粗及代码展示，原始 HTML 和链接作为文字。完整 Markdown 请切回原生预览。
- 文件按 200 万字符限长，离线文件选择另限 2 MB。单图超过 60 个节点、100 条连线或画布上限时回退源码。SVG 用本地 data 图片展示，宿主若禁止此类图片会提示查看源码。

## DSH 真机验收步骤

1. 在 desktop 记录统一包七行状态、宿主版本及两个不同项目测试会话的初始 git status 和 git ls-files --stage；不单独添加预览包。保留现有会话与其他行配置。
2. 在第一会话打开 `design/archive.md`，切换到「RoadBook · 图文」。确认顶部相对路径、两个图号、标题、行号及上下文，分别用键盘跳转，展开源码，对照流程图和时序图。检查原尺寸和适应宽度。
3. 在临时文档里加入一段坏图、一个含 HTML 标签的节点、外部链接和图片。刷新后核对提示、其余图和只读源码。检查没有脚本执行或外部请求。删除图后刷新，应消失。空文件、无权限文件、越界文件分别检查空态、宿主拒绝和预览器路径提示。
4. 第二会话打开同名不同内容的文档，往返切换不残留。关闭 `roadbook-2g-preview` 行在宿主侧生效，原生预览仍可用、其他六行配置与开关不变；当前 desktop 页面已注册的 RoadBook 预览槽位未随刷新移除（见 `design/plugin.md` §10.3）。用户 2026-12-27 确认重新启用并刷新后预览恢复。保存正确图、错误图、切换会话的画面及索引和工作树对比。

离线测试不替代上述用户界面证据；未实际切换和卸载的内容在交付记录里写明未验。
