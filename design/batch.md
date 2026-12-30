# 建设中间批如何减少重复验证

只用于 R-014.2 之后的建设中间批。可随时改用提交前后两次完整门禁。交付审查、发布、干净副本仍执行默认 `node tools/gate.mjs`，不读批次缓存。

## 从暂存到回读

1. 用 `node tools/receipt.mjs stage --manifest -` 暂存。运行 `node tools/batch.mjs pre`。核对输出的 `files` 和 `tree`，树必须等于 stage 的树。
2. 仅在退出 0 时，按卡 4-1 调用 `node tools/receipt.mjs commit`，将 stage 的树传给 `--expect-tree`，将 pre 的 `receipt` 原样传给 `--gate`。例如 `batch=docs;documents=1;tests=none;receipts=1/1` 表示只检查了一份文档及一笔历史回执。
3. 提交后立即运行 `node tools/batch.mjs post`。保存两次 JSON。退出 1 表示检查或回执不通过，2 表示用法、环境、工作树或快照异常。均须先停。修复前先核对索引与实际 HEAD，不能靠改回执数字消除问题。
4. `planned` 是按文件选择的范围，`scope` 是实际范围。布尔量 `executed` 和 `reused` 只描述 `checks`，回执每次重验。耗时以毫秒计，`totalMs` 还包括 Git 快照和证据处理。

## 哪些检查可以复用

| 候选树相对父提交的全部变化 | 检查 | 提交后 |
| --- | --- | --- |
| 只新增或改动普通 README.md、IDEAS.md、STATE.md、docs/specs 或 docs/reviews 下的 R-数字.md（至少三位） | docs，检查差异空白、UTF-8、非空、NUL、冲突标记。读取候选树 blob，不判内容正确性 | 证据匹配可复用 |
| 只改 tools/docs.mjs | doctor，docs 与 tool-reads 测试使用独立夹具 | 证据匹配可复用 |
| 只改 tools/diagram.mjs 或 tools/lib/diagrams.mjs 或两者 | diagram，diagram、flow-diagrams 和 tool-reads | 前两者读取真仓库，匹配也重跑整组 |
| 规则、公共层、测试、删除、特殊文件、混合、未知、无唯一父提交 | full，整个 tools/test | 必须重跑 |

```mermaid
flowchart TD
  A[暂存后 pre] --> B{按树差异分类}
  B --> C[文档检查或模块测试]
  B --> F[全量实跑]
  C --> D[全历史回执与快照复核]
  F --> D
  D -->|pre 成功| E[用实际读数提交]
  E --> G{post 与证据一致}
  G -->|审计证据缺失或不符| J
  G -->|审计一致但复用缓存失效或全量| F
  G -->|图导| C
  G -->|文档或 doctor| H[复用检查结果]
  H --> D
  D -->|post 成功| I[本批结束]
  D -->|红黄或快照改变| J[停止]
```

## 证据边界

每个工作树的实际 Git 目录中有两类记录。

- 必需的审计证据保存在 `roadbook-2g/audit/<tree>.json`。pre 先比较索引候选树与 HEAD 树。相等时保留既成提交的证据和复用缓存，空暂存误跑不影响首次或再次 post。不同则在检查工作树状态前清除该候选树的旧证据，即使因 DIRTY 退出，恢复干净后也要重新 pre。检查通过后用同目录临时文件原子改名发布，返回 evidence 路径。记录父提交、候选树、范围、检查结果、历史回执计数、退出码、receipt 与校验和。full 还实查需求卡，用真实读数、仓库名与父提交短哈希生成完整 gate 格式文本。批次回执仍以 batch=full 开头。post 先用唯一父提交、提交树、重算范围与唯一 Roadbook-Gate 对账，按原始计数重建 receipt。缺失报 EVIDENCE_MISSING，损坏或不一致报 EVIDENCE_MISMATCH，均退出 1。不得用复跑补领证据。
- 可选复用缓存仅保留一份 `roadbook-batch-v1.json`，待提交树与 HEAD 树不同时 pre 先清旧缓存，校验成功后才原子写入非全量证据。无暂存、存在未暂存修改或未忽略的新文件、检查期间首尾快照不同均拒绝出证。使用 Git 可见状态，忽略文件、临时改动后恢复以及外部环境相同与否无法由树哈希证明。

审计一致后，post 再判断是否可复用，核对工作树、分支、唯一父提交、树、环境摘要（含 Node、Git、配置和进程环境）、检查清单与 Roadbook-Gate。复用缓存超过一小时、校验和不符、缺失或不匹配时跑全量。摘要用于发现意外变化，本机文件可被改写，不能证明来源。批次工具不代替历史回执真实性审查。新增白名单项前，先检查测试是否依赖真实历史、索引、外部文件或其他未绑定的状态，补反例后单独改判据。

## R-014.2 判据证据

在 72614b3 先加入测试，再加入实现。命令均为 `node --test tools/test/batch.test.mjs`，以下节选原始输出（北京时间）。临时 Git 仓库设置一条必失败的全量测试，另用可切换的失败夹具区分专项实跑与复用。可在临时副本中将本批测试单独放回 72614b3 复现改前结果。

改前，2026-12-26 11:44:18，退出 1，策略和入口均缺失。

```text
ℹ tests 4
ℹ suites 0
ℹ pass 0
ℹ fail 4
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 578.3062
  Error [ERR_MODULE_NOT_FOUND]: Cannot find module 'D:\Code\RoadBook_2G-R014\tools\lib\batch.mjs' imported from D:\Code\RoadBook_2G-R014\tools\test\batch.test.mjs
  Error: ENOENT: no such file or directory, open 'D:\Code\RoadBook_2G-R014\tools\batch.mjs'
```

改后，2026-12-26 11:45:00，退出 0。

```text
✔ 范围白名单：规则、公共层、混合、删除、未知一律全量，读真仓库的图导不可复用 (1.4518ms)
✔ 证据限时、校验完整性，绑定父提交、树、环境、分支、检查范围和回执 (0.73ms)
✔ 文档前后核验新回执；脏树、坏文档拒绝出证，损坏或缺失时实跑全量 (16673.525ms)
✔ 专项按模块选择，历史相关实跑，失败清空旧证据；默认 gate 始终全量 (17300.9978ms)
ℹ tests 4
ℹ suites 0
ℹ pass 4
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 34065.9619
```
