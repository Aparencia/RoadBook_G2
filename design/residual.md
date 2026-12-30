# R-014 D 历史问题回归

从 9b2707b 开始，回退点为该提交。依据 IDEAS、STATE 与本地 docs-archive 中 R-001 至 R-011 的 review.md。只处理 R-014 明列的验收项，R-008 真实项目另待用户选定。R-012、R-013 保留原线。

| 来源 | 观察与复跑 |
| --- | --- |
| R-004 测试隔离 | release.test 新增仅锚点错误。已有损坏 bundle 和只含后缀标签的夹具分别触发隔离 verify 和缺精确引用，后者断言具体原因。运行 node --test tools/test/release.test.mjs |
| R-005 S2/S3 | 先核对引号成对，再用相同规则比较来源与想法。缺半边、多条仅部分命中返回缺失 |
| R-005 S1 | 只读对账见下。旧记录没有原文时不能断定为真 |
| R-006 S1–3/N1、R-007 F9 | building、review、released 已越过批准，仍要检查取卡及审查单。flow 排除轻量标签。整合提交另核验祖先、注解、版本节和同卡归档。空围栏、无外框空表不算正文 |
| R-007 Windows | 暂无稳定复现，保留 IDEAS 原条目。再次遇到时保留出错路径、退出码与原文 |
| R-009 R3-S1/S2 | 关闭抑制词，单独检查 contest、testament。内存移除双侧边界后 contest 命中 test，断言退出 1。默认关键词排除 featured、tested 单独触发，显式配置仍尊重用户 |
| R-011 N3 | 只在当前仓库队列扫描完整的 UUID 临时登记，核对 token、PID、票号。仅 ESRCH 回收。并发者按唯一文件名清理，缺失无害。活、未知和无关文件保留。并发账本回归另见 timing.test |

2026-12-26 北京时间，`node --test tools/test/residual.test.mjs`。12:04:36 改前退出 1，12:06:02 改后退出 0。原文节选如下。

```text
ℹ tests 6
ℹ suites 0
ℹ pass 0
ℹ fail 6

ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
```

## 提交前读数对账

把提交前取得的 JSON 从标准输入传给 `node tools/audit.mjs check <commit>`。字段 parent 为当时完整 HEAD，tree 为 stage 树，output 为默认 gate 标准输出原文，exit 为数字退出码。证据保存在工作树外。不得从回执反推原文。

```mermaid
flowchart LR
  A[收到原文与提交] --> B{单父提交且证据完整}
  B -->|否| U[unknown 退出 2]
  B -->|是| C{父提交、候选树、读数一致}
  C -->|是| M[match 退出 0]
  C -->|否| N[mismatch 退出 1]
```

R-018 起，`receipt.mjs commit --evidence <file|->` 可在提交前核对相同的 JSON，校验失败退出 1，不创建提交。完整 gate 摘要格式为 `gate=0;tests=N/T;receipts=M/M`，原文兼容旧四行和含 cards 的五行。也接受 batch pre 的 full 证据与对应 batch=full 摘要。非 full 批由 batch post 单独核对。

带证据的新提交在实际 Git 目录的临时索引副本上计算候选树，失败不刷新原索引。原样重试同卡同批同树时，按既成提交的唯一父提交、提交树、实际 Gate 和请求消息复核，匹配返回 NOOP。不同树仍报 CONFLICT。

手工 audit 只比较完整门禁格式。部分验证、缺数据或格式不支持显示判不了。对账不验证原文来源，不能替代完整门禁，不改历史回执。
