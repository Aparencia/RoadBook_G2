# RoadBook Sync 本机迁移探针

2026-12-27，R-014 A 使用 R-015.1 作为实际开发样本。起点 f7aafa5，干净分支 feature/R-015-sync，口径变更后探针回退点 3e51e71。需要撤回时可切回原 main。此次不发布。

## 复跑

Windows，Python 3.15.2 标准库，Codex CLI 0.180.0-alpha.5.1，DSH 桌面程序 0.4.0.0。需要 PATH 能调用 codex 和 python。DSH 安装位置不同可设置 ROADBOOK_DSH 为受信的 DeepSeek Harness.exe 绝对路径。从仓库根目录运行以下命令。

```powershell
python tools/sync-probe/probe.py
node tools/timing.mjs report --card R-014 --json
```

2026-12-27 13:57:40–13:57:42 +08:00 经 timing exec 实跑，退出 0。stdout 原文如下。

```text
negative controls 2/2
DSH v4 -> Codex detect/import/list/resume 4/4
Codex -> DSH ZIP/import/strict reopen 4/4 (host registration stubbed)
```

每次新建临时目录，只生成两轮合成文本。失败时检查子进程退出码、stderr、版本和内部符号，不要改用真实用户目录。Codex 子进程将主目录和配置指向临时目录，未发起模型轮次。客户端可能自行尝试联网或输出启动警告。测试过程没有把历史对话发送给模型。

## 判读

- 负控为缺失末条和整体逆序。正例比较全部角色和文本，包含随机标记、中文和代码块。
- DSH 读取使用本机原生 v4 编解码和严格扫描器。Codex 使用临时 Claude 兼容 JSONL，经 externalAgentConfig/detect 和 import 筛选特定会话，等待成功通知。服务退出后新进程执行 thread/list 和 thread/resume，校验项目路径。只剔除额外的末尾标记 <EXTERNAL SESSION IMPORTED>。这不是官方 DSH 直连接口。
- 反向 ZIP 使用 Codex 重启后实际返回的文本。probe.mjs 仅在一次性进程内为本机 DSH 内部导入函数与编解码器添加测试导出。转换和格式验证使用原实现，拦截宿主创建、代理启动与工作区挂接。测试把生成的记录写为独立头帧和事件帧，另起进程重读。未修改应用安装包。内部接口会随版本变化。
- 不能由此推断桌面侧栏、宿主工作区注册、真实追问、重复导入幂等或在旧线程追加成立。未测试附件、工具结果或长历史。初探中 thread/inject_items 后的空白线程无可见轮次，故选择原生导入。仅凭接口返回成功不足以承诺无感续接。

## RoadBook 实测范围

R-008/009 手工读已安装的核心和澄清技能。澄清改变了两项决定，仓内独立分支代替新建外部项目，分开核对原生数据可读与用户可直接续聊。插件是否有用由用户判定。未证明 DSH 自动注入或跨仓适用。

R-010/013 运行 node tools/knowledge.mjs recipe --card R-011 --json 读取归档配方，退出 0。R-011 真实计时记录 wallMs 2147、toolGateMs 1710，其余未知。R-012 的 CLI receipt.show 返回 f7aafa5，flow.get 在缺卡时报告 CARD_NOT_FOUND。DSH PTC、R-014 B/C 未在宿主验证。

R-014 D 观察到沙箱中 Git sh.exe 创建系统对象被拒。宿主一次全量测试在 residual.test.mjs:90 失败，单测与后续全量通过。未证明与历史故障同因，不判已修复。R-014 E 文档批次预检按 docs 执行，post 实际回退 full，未复用。
