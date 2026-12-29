# RoadBook v1 工具层（R-012 / R-017）

机器定义见 [roadbook.v1.json](../tools/contracts/roadbook.v1.json)。CLI 运行 `node tools/roadbook.mjs describe`，或以 `call --input -` 读取一条 JSON。必须指定 contractVersion、action、params。读可省略 requestId。写必须同时给出 `--enable-writes` 和 1 到 128 位 ASCII 字母、数字、点、下划线、冒号或连字符组成的 requestId。禁止在此入口调用 timing.exec。

```mermaid
flowchart TD
  PTC[DSH run_code] --> Q[roadbook_query]
  PTC -->|allowWrites 为 true| W[roadbook_write]
  Q --> C[当前会话 cwd 与契约检查]
  W --> C
  C --> CLI[可信安装目录的 roadbook.mjs]
  CLI -->|读或未授权写| V[tool-layer.mjs 校验 v1 契约]
  V -->|读| Legacy[旧 CLI --json]
  CLI -->|显式写| Writer[前台等待写子进程，异常退出后扫描死票据]
  Writer --> V
  V -->|显式写和 requestId| Bind[调用方 git-dir 绑定目标]
  Bind --> Lock[目标仓库写锁]
  Lock --> Journal{请求记录}
  Journal -->|新请求| Prepare[写 prepared]
  Journal -->|prepared| Recover[对账]
  Recover -->|无效果| Apply[执行写动作]
  Recover -->|归档补做需更新基线或补 owner| Refresh[原子写回 prepared]
  Refresh --> Apply
  Prepare --> Apply
  Apply --> Done[原子发布 done]
  Recover -->|核验已生效| Done
  Recover -->|清单不匹配| Failed[业务失败，清理 prepared]
  Recover -->|冲突| Error[拒绝重做]
  Journal -->|done| Replay[重放已存响应]
```

## 幂等范围

在已有仓库发起 CLI 调用时，以调用方实际 git-dir 下的 `roadbook-2g/bindings` 保存 requestId 摘要到目标 git-dir 摘要的绑定。首次合法写请求在业务操作前占用绑定。同一调用方换 --cwd 到另一仓库会返回 IDEMPOTENCY_CONFLICT，不触碰第二个仓库。调用方在 Git 外时，以目标自身为范围。互不相识的独立调用方没有共享全机索引。

目标的 `roadbook-2g/requests` 位于其实际 git-dir 内。绑定和请求账均长期保留，不进提交或 bundle。调用方绑定锁先释放，随后再取目标锁，避免跨仓库锁互等。读动作、无效请求、写未开启都不创建这些状态。

## DSH 本机边界

统一包 `roadbook-2g` 的 `roadbook-2g-tools` 行（[说明](../plugin/roadbook-2g/tools/README.md)），随根包安装，可单独启停或移除；不再单独安装 `plugin/roadbook-2g-tools`。配置 `roadbookRoot` 缺省为本 bundle 所在 RoadBook checkout 根，可显式改为本机可信实现的绝对路径；`allowWrites` 缺省 false，开启后仅多注册一个工具。模型不能指定 cwd。宿主用会话工作目录投影检查本机执行与项目契约，子进程调用安装端 CLI。两工具按契约生成动作枚举、字段和说明，DSH 支持的 schema 子集只描述外层类型，动作必填、长度和正则等细节由同一个 v1 入口校验。成功返回 JSON，失败抛出带 code 的错误。PTC 下 gate.check 的自定义测试目录只能指向安装端 tools/test。

离线命令为 `node --test tools/test/plugin-tool-layer.test.mjs` 与 `tools/test/plugin-unified.test.mjs`。宿主装载、七行状态与工具可见性以 R-014 审查单和 `STATE.md` 为准；完整 PTC SDK 可见性、幂等写与复原仍待[真机验收](../plugin/roadbook-2g/tools/ACCEPTANCE.md)。

## 动作与错误

| v1 | 旧入口 | 行为 |
| --- | --- | --- |
| gate.check | gate | skipTests 仅审计回执，不能用作完成证据。testDir 指定实际执行的可信测试目录 |
| docs.doctor | docs doctor | 文档健康 |
| flow.get | flow | 按卡派生阶段 |
| trace.get | trace | 当前圈、cycle 或 all |
| diagram.get | diagram | 按 phase 或 stage 取图 |
| release.check | release check | tag、reviewedHead 与可选 bundle |
| receipt.verify | receipt verify / verify | rev 或 range |
| receipt.show | receipt show | 单笔回执 |
| receipt.stagePreview | receipt stage --dry-run | 文本清单预演 |
| archive.list | archive list | 归档索引 |
| archive.show | archive show | 卡或文件 |
| archive.verify | archive verify | tag 或 all |
| timing.report | timing report | 单卡计时 |
| receipt.stage | receipt stage / stage | 实际暂存 |
| receipt.commit | receipt commit / commit | 绑定 expectTree 提交 |
| archive.export | archive export | 只追加归档 |
| timing.start | timing start | 打开阶段 |
| timing.stop | timing stop | 关闭阶段 |
| timing.log | timing log | 记区间 |

读动作保留旧 JSON，写动作将旧工具状态移至外层 ok。下表描述 CLI 信封，插件将失败转换为异常。

| 旧 CLI 或入口条件 | v1 数据或 error.code | 退出码 |
| --- | --- | --- |
| 读成功，旧退出 0、ok:true | data 为原 JSON，通过结果校验 | 0 |
| 读失败，旧退出 1、ok:false | 原字符串 code（如 LEDGER_CORRUPT），否则取字符串 fatal，再否则 TOOL_FAILED | 1 |
| 读失败，旧退出 2、ok:false | 同上，如 RANGE_INVALID | 2 |
| 无有效结果信封，如 diagram 未知图类、receipt show 无效修订 | 旧退出 2 用 TOOL_USAGE_ERROR，其他用 TOOL_FAILED | 2 或 1 |
| 写业务失败，如重复开窗、区间冲突、提交拒绝 | PHASE_ALREADY_OPEN、ID_CONFLICT、COMMIT_REJECTED 等原码 | 1 |
| 写参数通过 schema 后的计时格式错误 | TIMESTAMP_INVALID、LABEL_INVALID、SOURCE_INVALID 等 | 2 |
| v1 请求格式、参数组合、版本、动作或工作树错误 | INVALID_REQUEST、UNSUPPORTED_CONTRACT_VERSION、UNKNOWN_ACTION、NOT_ROADBOOK_REPO | 2 |
| 写未启用、缺写请求号、请求号非法、成功结果不合契约 | WRITES_DISABLED、REQUEST_ID_REQUIRED、INVALID_REQUEST_ID、RESULT_INVALID | 1 |

契约 errors 收录入口直接生成的码。源码测试只检查当前直接字面量错误码，包括 new ToolError 和 fail 的首参数、其中的条件分支与回退值、错误信封的 code。扫描按当前写法匹配，不能证明动态拼接、变量透传或新写法的覆盖率。旧工具透传码是开放集合，例如 ARCHIVE_CONFLICT、ARCHIVE_SOURCE_INCOMPLETE、STAGE_MISMATCH。读失败的原始错误 JSON 保存在 error.details。参数先过 schema，因此某些计时参数会先返回 INVALID_REQUEST。

## 六写恢复

参数指纹按对象键排序，数组顺序保留。请求账文件名为 requestId 的 SHA-256，内容使用 SHA-256 校验意外损坏，并核对所属 git-dir。校验不提供对抗主动重算的防篡改保证。账本缺失与新请求无法区分，禁止手工删除状态。进程写临时文件、fsync 后 rename 发布 prepared 或 done。重试核对指纹，冲突不执行。重放和恢复前按动作检查 intent 与请求匹配，损坏返回 STATE_CORRUPT。写锁复用 R-011 的 PID 与唯一票据队列，等待超时返回 IDEMPOTENCY_IN_PROGRESS，不按年龄夺锁。CLI 同步等待写子进程，写进程无响应异常退出时，前台进程用零等待锁扫描回收死票据。若前台进程也被杀，或直接调用库时进程退出，仍由下一位写者接管。默认等待 35 秒，短超时只从库调用选项注入。

- timing.start、timing.stop、timing.log 使用 `api-` 加 requestId SHA-256 前 32 位作为记录 id。log 显式 id 优先，不同请求使用同一业务 id 时相同内容 NOOP，不同内容 ID_CONFLICT。stop 记录 closes。重试先找同 id 的完整记录，再核对开窗状态。账本保留原始前缀，追加后整本原子替换；整本替换的临时文件写在目标实际 git-dir 的 `roadbook-2g/tmp/`（不进入工作树），每次计时写持锁只清理该私有目录中 `ledger-*.tmp` 残留，不按名字删除工作树文件。git-dir 与工作树跨卷导致 rename 失败时失败关闭为 `LEDGER_WRITE_FAILED`，不写账本也不在工作树落临时文件。
- receipt.stage 保存基线、清单、预演树和变更明细。预演、实际暂存、恢复与旧账重放均按路径排序 changes，保留状态和条目数量，忽略 diff.orderFile 的显示顺序。树与非空基线使用同一对象格式（40 或 64 位十六进制）。真实索引等于目标时，从索引读回路径、状态与 blob，按正常暂存的清单判据核验。全部或部分路径无变化均返回 STAGE_MISMATCH。仅基线干净且重新预演仍匹配时允许补做。恢复时预演明细须与实际索引或重新预演的完整变更一致，重放时须与已存结果一致，否则返回 STATE_CORRUPT。
- receipt.commit 调用原 commitBatch。正常提交、崩溃恢复和旧账重放返回的 changes 均按路径的 UTF-16 码元升序排列，与 receipt.stage 一致，不受 Git 默认路径顺序或 diff.orderFile 影响。NOOP 仍不返回 changes。若分支前移，核对父提交、树、标题、正文和五项回执。对象已写但 ref 未更新时，仍须原分支与原索引才能重试。Git hook 拒绝仍有效。
- archive.export 将源版本固定到完整 SHA。对账以旧归档头、增加该卡时的提交及旧工具的 manifest 同一性为据。恢复返回新增该卡时的 docsCommit。若归档头在意图创建后前移，恢复先验证从旧头到当前头的每个提交都是正常追加（单父、只新增一张卡的目录、index.json 等于各 manifest 的规范索引、既有归档文件逐字节保持，且新增卡的实际文件树、mode、文件集合、字节数与 SHA-256 都与 manifest 一致，100644 blob），再按情况对账：prepared 尚未生效且当前没有该卡时，把基线推进到当前头并持久化后重试；卡已存在时仍需核对 manifest 与意图一致。不同版本或内容、非追加改写、索引或新增卡文件树不合法均返回 RECOVERY_CONFLICT 并保留 prepared。
  - 目标在原基线已存在时返回 NOOP。基线之后新增的目标，按新增提交查本机 reflog 的唯一更新记录。新意图的 owner 是小写 UUID v4 字符串，只写入请求账和 reflog。标识相同恢复 CREATED 和实际父提交，另一合法标识或旧 CLI 直接追加的空消息记录确认对端写入，返回当前头 NOOP。
  - 空消息记录与缺少记录有别。记录过期、缺失、歧义、不可读或消息无法识别时，返回 RECOVERY_CONFLICT，保留 prepared。旧版缺 owner 的 done 仍可重放。旧版 prepared 获准补做时，先生成 owner，连同当前基线和重算的校验和原子写回 prepared，再执行导出。补做生效后再次崩溃时，按同一 owner 核对 reflog。若基线后出现同目标而旧意图无法区分归属，保留 prepared 并报冲突，不补写 owner。
- 依赖事实变化时返回 RECOVERY_CONFLICT。直接执行旧 CLI 不受调用级请求账保护。保证范围为本机进程崩溃与重试，不含掉电、手工清理 .git、外部 hook 的任意副作用或其他机器。

## 可复跑验证

`node --test tools/test/tool-*.test.mjs` 使用独立临时仓库。读测试逐项比较旧工具与磁盘快照，忽略 Git 对象缓存。写测试在 after-prepare、after-effect、after-done 终止子进程，逐项检查隔离临时目录、工作树和账本目录，插入不同请求后重试，与固定 Git 时间的正常仓库全字段对照。另覆盖新旧 CLI 计时互操作、同号异参并发、活锁超时和死锁接管、业务失败再试、损坏意图、账本替换、外部索引冲突与记录损坏；另测计时 rename 前硬杀不留工作树临时文件（换 requestId 先写也不残留、同名用户文件不被清理）、归档 prepared 未生效时对端正常追加后可推进基线恢复、已生效结果不被对端改写、推进基线后二次硬杀仍从持久化 intent 恢复、外部后代改写删除既有记录时拒绝并保留 prepared、同卡不同版本冲突保留 prepared、伪造新增卡（mode/内容/哈希/未登记文件与 manifest 不符）被拒绝并保留 prepared。commit-before-ref 用临时 reference-transaction hook 在对象已存在时拒绝更新，让 Git 释放锁，结束调用进程后检查不可达对象和重试后的历史。
