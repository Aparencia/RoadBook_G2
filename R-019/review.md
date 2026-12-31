## R-019 独立审查（2026-12-30）

**结论：不通过，建议退回建设。**

审查范围为 `feature/R-019-sync` 的 `f458aaf..aab8f27`，共三笔提交。独立审查上下文未参与需求撰写、实现或修复。当前会话无法独立核实实际模型标识及推理强度，故不对 `gpt-6.3-astra / medium` 作已验证声明。

| 严重度 | 数量 |
|---|---:|
| must-fix | 7 |
| should | 5 |
| nit | 1 |

另有 **验收 5 真实宿主可用性与续聊尚未关闭**，独立于上述代码 findings，即使全部修复，仍须人验通过才具备交付条件。

三笔回执自洽，作者全量 gate 日志与批次证据可以对账，独立定向测试 8/8。独立负控复现了目标覆盖、回滚误删、失败后仍有写入、已有会话冲突漏检和格式校验遗漏。另在临时副本中移除两项关键校验后，全部新增测试仍然通过。

### 一、Findings

以下 `store.mjs`、`model.mjs`、`native.mjs`、`dsh.mjs` 均位于 `tools/lib/sync/`。独立探针 P1、P2、P3 的路径、命令和输出见后文。

| 编号 | 严重度 | 文件:行号 | 问题 | 复现/证据 | 期望修复 |
|---|---|---|---|---|---|
| M1 | must-fix | `store.mjs:137–145,154–177` | 发布前检查目标不存在，随后使用允许替换已有文件的 `renameSync`。检查和改名之间出现的第三方文件会被覆盖，清单仍记 `original=null`。 | P1 在真实 `renameSync` 调用前独占创建目标，得到 `late APPLIED ours`，第三方字节消失。 | 使用具备原子不覆盖语义的发布机制。目标抢先出现必须拒绝，原文件字节保持不变。补独立竞争负控。 |
| M2 | must-fix | `store.mjs:181–190` | 回滚对目标做摘要检查后，先删除 manifest，再按路径删除目标。此间目标被修改仍会被删除。 | P1 在删除 manifest 时追加目标内容，得到 `changed after hash ROLLED_BACK`，递归文件快照为 `[]`。 | 将校验与删除绑定到同一受保护文件身份，或采用可恢复的隔离、复核和恢复协议。遇到变化必须保留目标和可用清单。 |
| M3 | must-fix | `store.mjs:131–145,165–177,181–192` | 锁清理异常能在业务写入已经成功后把整个操作变成失败，导致非零退出与目标实际状态矛盾。 | P1 仅在释放 `.roadbook-sync.lock` 时注入 `EPERM`，调用拒绝，目标仍有 lock、manifest、会话三个文件。 | 明确事务提交点和清理失败语义，避免返回普通失败却留下已提交写入。按验收 4 补失败路径快照，覆盖 apply、rollback 和清理补偿再次失败。 |
| M4 | must-fix | `store.mjs:40–55,101–123` | DSH 冲突检测只识别精确文件名 `session.v4.jsonl.zstd`，遗漏同 ID 的其他原生代际或压缩格式。 | P1 在目标 ID 目录预置 `session.v4.jsonl`，仍得到 `generation APPLIED`。本机 DSH 存储实现先检查相反压缩格式，存在时会拒绝读取。 | 按宿主会话身份检查现有会话目录与已提交代际。遇到同 ID 的未管理、不同压缩、未知代际会话应拒绝，不能创建并存冲突。 |
| M5 | must-fix | `store.mjs:73–76,83–94,181–189` | 清单重算路径时允许 `workspace='..'`，`path.join` 先折叠再交给 `safe`，导致回滚可以删除 `sessions` 之外的文件。 | P1 在受控夹具中修改清单的 workspace、file、digest 并重算 checksum，得到 `recomputed ROLLED_BACK`、`unrelated exists false original exists true`。 | 在拼接前拒绝 `.`、`..` 等非法工作区段，并将派生路径严格限定在预期 sessions 层级。增加重算校验和后的越界负控。无需把普通 checksum 宣称为防人为篡改的认证机制。 |
| M6 | must-fix | `model.mjs:34–44,84–130`，`dsh.mjs:28–37` | 对损坏格式的拒绝不完整。`text_elements` / `textElements` 仅检查 `.length`，畸形对象会被忽略。DSH 解压后直接按首个换行切割，未验证原生独立头帧。 | P1 畸形元素被解析为 `[['user','ok']]`。P2 真实 CLI 对畸形 rollout 以及重新压成单帧的 DSH 文件均返回 `CREATE`、退出 0。DSH 本机原生存储另有独立头帧约束。 | 对可选字段检查类型和允许值，拒绝无法解释的内容。按原生物理格式检查头帧与事件帧，或调用完整的原生读取路径。补损坏输入负控，验证拒绝后零写入。 |
| M7 | must-fix | `tools/test/sync5.test.mjs:48–51,72–95`，`tools/sync.mjs:78–83` | 关键转换负控存在假阳性。坏转换只返回 `restored`，没有合法 `bytes`，且断言只要求任意拒绝。即使移除逐条核对和目标 ID 校验，仍会由后面的 `LIMIT` 拒绝。 | P3 临时副本移除 `verify(source,restored)` 与 `restored.id` 校验后，定向套件仍为 `pass 8 / fail 0`。 | 每个负控返回合法、非空、尺寸合规的 bytes。分别构造错误消息、错误 cwd、错误 ID，断言精确错误码和目标快照。移除对应校验后测试必须失败。 |
| S1 | should | `tools/sync.mjs:25–28,38–53`，`design/sync.md:13` | `--allow-version` 将临时路径命名约定作为隔离判断，未区分正在使用的配置目录与一次性目录。 | P1 将临时夹具设置成当前 `DSH_HOME`、`CODEX_HOME`，漂移假宿主仍返回 `configured homes APPLIED`。静态 junction 会被 `safe` 拒绝，未证明普通真实默认目录可直接绕过。 | 明确隔离的信任边界，考虑受控创建的一次性 profile 标记、实际路径和活跃配置检查。文档不应将目录名称当作隔离证明。 |
| S2 | should | `tools/sync.mjs:38–45,55–60`，`native.mjs:35–52` | doctor 的根路径为推算值，Codex 接口能力为二进制字符串命中。未验证实际生效的存储后端、根目录及 RPC 可调用性。 | 本机 DSH 应用包包含 JSONL 和 SQLite 持久化组件，JSONL 组件使用 `config.root`。当前 doctor 直接拼接 `sessions`。四个字符串存在也不能保证握手和参数协议有效。 | 区分配置推算、静态符号检查和已实测能力。能只读查明的根目录应报告实际值，无法查明时明确标为未确认，提供独立隔离能力探测。 |
| S3 | should | `model.mjs:47–81,111–129,133–146` | 对事件生命周期、嵌套字段和冷读结果的结构约束不足。 | P1 仅有 `task_started` 和一个响应、没有完成事件仍被接受。`turn/end.reason`、`system/message`、`resumed` 项等也没有完整结构限制。 | 明确允许的无生命周期简化格式与含生命周期原生格式，后者检查配对、完成状态及嵌套内容。补多父、重复结束、未知嵌套内容、真实末尾标记等负控。 |
| S4 | should | `tools/test/sync4.test.mjs:18–20,62–64`，`tools/test/sync5.test.mjs:72–95` | 测试遗漏和证据粒度不足。缺失 manifest 的 `refused()` 没有 `await`，快照只覆盖文件，假 RPC 未驱动完整 `toCodex` 导入流程。 | 代码检查。假 server 接收参数后原样保存、返回，未覆盖 detect、completed、列表、重写 ID 后冷读，以及 DSH 内部适配器错误。 | 补 `await`。增加端到端受控假适配器、异常退出、提前通知、锁释放失败、文件身份变化和目录残留检查。 |
| S5 | should | `tools/sync-local.mjs:21–36`，`design/sync.md:21–37,49–51` | 演练输出没有逐次打印 NOOP、回滚和退出码。手册中回滚是额外命令，现存 JSONL 不能单独证明第三副本回滚成功。人验也缺少实际 profile 生效和唯一性检查的具体证据格式。 | 作者 JSONL 共四行，第一行为 root/token，后三行为 `APPLIED`。第三副本目前文件及清单均不存在。 | 演练或验收记录分别保留 plan、apply、NOOP、rollback、版本、退出码及重启可见性证据，并明确如何确认两端确实使用指定隔离目录。 |
| N1 | nit | `tools/sync.mjs:32–34,46–49,95–99` | 命令参数约束较松，部分不适用选项被接受或忽略，失败提示统一，难以直接定位原因。 | rollback 提前返回，未使用的迁移选项不会统一拒绝。所有 CLI 错误共享同一条 hint。 | 按子命令限制允许选项，保留稳定错误码并提供对应的操作提示。 |

**关于 M1、M2、M5 的边界。** M1、M2 使用确定性注入复现文件竞争窗口，没有声称在正常演练中已发生真实数据损坏。M5 要求清单被修改并重新计算校验和。设计说明已披露不防人为重签，但路径范围检查仍应成立。上述三项分别涉及验收 4 明确要求的拒绝覆盖、已改目标保护及不得跨目录误删。

### 二、验收 1–7 核对

| 验收 | 审查结论 | 独立核对结果 |
|---|---|---|
| 1．入口、诊断与路径边界 | 部分满足 | CLI、JSON、环境变量、显式 profile 和版本拒绝存在。本机 doctor 实跑得到 `UNSUPPORTED_VERSION`。实际存储根和可调用能力未完整证明，见 S1、S2、N1。 |
| 2．只读预演与支持范围 | 未通过 | plan 正常样本能返回方向、cwd、角色、摘要、写入清单和冲突状态。独立预演未改变临时目标。畸形内容和部分损坏格式仍被接受，见 M6、S3。 |
| 3．双向格式转换 | 部分满足 | 主路径沿用预研的原生导入、独立进程重读及逐条比较。作者隔离样本三次迁移各四条，摘要一致。完整物理格式校验与默认负控不足，见 M6、M7、S4。 |
| 4．事务、备份、幂等与回滚 | 未通过 | 正常 CREATE、NOOP、已有目标修改拒绝、坏清单拒绝、普通回滚及锁竞争均有覆盖。独立探针复现覆盖、误删、失败残留和漏检，见 M1–M5。 |
| 5．真实宿主可用性与人验 | **未关闭，交付阻断** | 未证明 DSH 桌面发现、工作区登记、真实 Codex 列表、双方真实续聊、重启可见与真实宿主条件下的恢复。作者已披露这一边界。 |
| 6．版本漂移与错误边界 | 未通过 | 已知矩阵外默认拒绝正确，显式实验模式会标记 `experimental`。隔离识别、损坏格式和异常清理仍有缺口，见 M3、M5、M6、S1、S2。 |
| 7．测试、文档与边界 | 未通过 | 默认新增 8 项，原有测试未删改，作者 gate 记录共 329 项。README 和设计说明已补。默认套件无法发现关键校验被移除，见 M7、S4、S5。 |

### 三、事务、备份及安全边界专项判断

#### 1．`original=null` 是否满足备份要求

**仅创建新会话的取舍可以接受，前提是严格保证不覆盖任何既有目标。**

`store.mjs:123–128,161–170` 保存运行 ID、方向、源 ID、源摘要、目标路径、目标摘要、时间、工具与依赖版本。对于原先不存在的目标，无旧文件字节可复制，`original=null` 能准确描述原状态。正常回滚删除新增文件符合这一语义。

当前 M1 和 M4 破坏了这一前提。若发布时已有文件被覆盖，`original=null` 无法恢复被覆盖的原字节。修复应优先保证新建语义，无需为 MVP 增加覆盖或旧线程追加能力。

#### 2．路径和文件身份

- `safe()` 逐段检查现存路径，拒绝普通符号链接、junction、硬链接文件、UNC 根、保留设备名和部分非法 Windows 路径。独立硬链接、源外路径探针均返回 `UNSAFE_PATH`。
- `locate()` 支持源 profile 内绝对路径、相对路径以及唯一 UUID 查找。UUID 匹配依赖文件名和目录结构，未实现完整宿主索引查询。
- `targetId()` 将方向纳入派生输入。不同目标 profile 使用独立状态目录，同源重复调用具备正常幂等基础。
- `sourceDigest` 由 cwd 与消息计算，转换后另以原始字节复读检测源变化。此检查仍有检查后变化窗口。
- 静态路径检查不能保证后续文件操作仍指向最初检查的对象。Windows 目录别名、挂载点、恶意并发替换祖先目录等完整防护，本轮判不了。
- `publish()` 使用独占临时文件、同目录写入和 `fsyncSync`。失败时通常会清理临时文件，但可能留下新建空目录。文档已经说明空目录可能保留。
- `locked()` 使用 `wx` 实现协作互斥，没有自动抢占陈旧锁。保留残锁待人工核查符合失败即停，异常释放问题见 M3。
- 文件创建指定 `0600`、目录指定 `0700`。未验证 Windows 实际 ACL，不能据此保证仅当前账户可读。会话明文、路径及摘要均应按私密数据处理。

#### 3．清单与回滚

现有清单会检查 checksum、运行 ID、目标 profile、派生目标 ID、摘要格式、时间和版本字段。直接破坏或删除清单的正常拒绝路径存在。

校验和能够识别普通损坏，不能证明清单来源。M5 说明重新计算校验和后，路径约束仍有必须修补的缺口。错误清单不得取得删除其他路径文件的权限。

### 四、格式与原生适配器专项判断

| 项目 | 核对结果 |
|---|---|
| 文本保真 | `validate` / `verify` 逐条比较角色、顺序、文本、cwd，支持中文、代码块和随机标记。非法 UTF-8 使用 fatal 解码。 |
| 支持上限 | 1000 条、消息 JSON 512 KiB、文件及 DSH 解压 8 MiB，查找深度 6、条目 20000。存在显式限制，完整边界组合没有全部实测。 |
| 不支持类型 | 明确拒绝多类工具、推理、图片、编辑、分支和未知事件，DSH 继承计数、多父字段也有负控。嵌套元数据与损坏结构仍有遗漏。 |
| Codex 重复回显 | `codexLog` 在存在回显时比较整个回显序列。独立错误回显得到 `VERIFY_FAILED`。允许无回显的简化记录。 |
| 导入标记 | rollout 针对已识别外部导入事件移除额外末尾回显，resume 依据期望消息数量与末尾标记处理。未发现全局替换用户正文。建议补真实正文恰为标记的负控。 |
| DSH 内部模块 | `registerHooks` 在独立 Electron-as-Node 进程中临时导出内部符号，随后注销。未观察到安装文件修改。 |
| DSH 目标路径 | 使用 `sessionDir` 推导工作区目录，再组合 `sessions/<workspace>/<id>/session.v4.jsonl.zstd`。本机模块中 UUID 无需额外转义，目录算法与预研方向一致。实际后端根与桌面发现机制仍需验证。 |
| DSH 注册 | `workspaceRegistered:()=>true`、`attachSession(){}` 及代理创建 stub 仍存在。只证明转换能力，不能证明真实桌面已登记。 |
| Codex RPC | 有 initialize、initialized、detect、import、按 importId 等待 completed、退出检查、新进程 list/resume，以及额外的重写后空白 profile 冷读。与预研主要协议一致。 |
| Codex ID 重写 | 只修改首记录 ID、session_id 及匹配的 thread_id，随后重新解析和冷读。未发现对消息正文进行字符串替换。 |
| 子进程隔离 | HOME、USERPROFILE、APPDATA、LOCALAPPDATA、CODEX_HOME、DSH_HOME、临时目录等均显式设置，未直接透传完整父进程凭据环境。仍继承 PATH 等，拒绝代理和环境变量无法独立证明宿主完全无网络行为。 |
| ZIP | 手工生成三个固定条目，包含 CRC、长度、中央目录和结束记录。条目名称不由用户文本控制，未发现 ZIP 路径注入。 |
| 模型调用 | 迁移代码未发现发起模型轮次的 RPC。没有网络抓包或系统级隔离证明，第三方宿主启动行为判不了。 |

与预研相比，当前实现增加了事务、幂等、版本检查、稳定目标 ID 及最终文件冷读。预研原有的桌面注册和真实续聊边界仍然存在。

### 五、独立执行证据

以下时间为本机 `2026-12-30`，时区 `+08:00`。全部夹具置于 `%TEMP%`。没有向仓库写入文件。

#### E1．起始状态

```powershell
git status --short --branch
git rev-parse HEAD
git log --oneline -8
```

退出码均为 0，真实输出如下。

```text
## feature/R-019-sync
aab8f2753aedef99840c6aac9e56f77eeb92a2d6
aab8f27 R-019.5 feat(sync): 接入本地迁移 CLI、隔离宿主转换与人验演练
65e73f5 R-019.4 feat(sync): 锁内新建会话，校验备份并按摘要回滚
aa258e9 R-019.3 feat(sync): 严格解析 v4 与 rollout 并逐条核对冷读消息
f458aaf R-019.2 docs(loop): 批准 R-019 本地实验性 RoadBook Sync，进入 Codex 建设
e25ca6e R-019.1 docs(spec): 新增 R-019 本地实验性 RoadBook Sync 需求单草稿（发布 v0.17.0 后重放）
7ee556e R-018.21 docs(state): 发布后证据：v0.17.0 干净副本与发布头 gate、回滚树、七项发布检查与 16 条归档全绿
f113d9b R-018.20 chore(release): 发布 v0.17.0：R-018 流程小项与证据对账，随版发布 R-017 并归档 R-018
795d4e4 R-018.19 docs(state): 回写 S2/N1 修复、第四轮复审通过、R4-S1/R4-N1 待裁与最终门禁
```

#### E2．独立定向测试

时间 `17:17:13`，Node `v26.13.0`。

```powershell
node --test tools/test/sync*.test.mjs
```

退出码 0，真实输出如下。

```text
✔ Sync · v4 / rollout / resume preserve text, only remove extra import marker (1.4321ms)
✔ Sync · unsupported content, ancestry, bad bytes, cwd and bounds fail closed (2.8896ms)
✔ Sync · plan, locked atomic create, manifest, NOOP and byte rollback (36.7641ms)
✔ Sync · changed target, corrupt backup, unmanaged file and escape refused without mutation (28.3914ms)
✔ Sync · lock contention, failed conversion, rename failure, junction and file limit (19.0728ms)
✔ Sync CLI · JSON missing dependency without host startup (81.1052ms)
✔ Sync CLI · isolated plans, versions, refusal snapshots and both directions (84.8048ms)
✔ Sync · cold fake RPC, isolated home and native rollout / ZIP boundaries (169.0555ms)
ℹ tests 8
ℹ suites 0
ℹ pass 8
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 487.8196
```

默认新增套件使用临时夹具、替代 host 和本地 Node 假 RPC 进程。第一项 CLI 测试实际启动 `tools/sync.mjs` 并显式指定缺失依赖。其余主要 CLI 正负控直接调用 `execute()`。

未发现默认新增套件启动真实 DSH、Codex app-server、模型请求或读取真实聊天记录。

#### P1．独立事务与解析探针

时间 `17:18:36`。探针文件和当次夹具如下。

```text
%TEMP%\R019-review-aab8f27.mjs
%TEMP%\rb019-review-4HePNZ
```

仓库根目录执行。

```powershell
node "$env:TEMP\R019-review-aab8f27.mjs"
```

退出码 0。该探针输出观测结果，退出 0 表示探针运行结束。它不将缺陷表现自动转换成失败退出码。

真实输出如下。

```text
C:\Users\Administrator\AppData\Local\Temp\rb019-review-4HePNZ
[ 'session.v4.jsonl:afafb16a' ]
generation APPLIED
[
  'manifest.json:f91202a4',
  'session.v4.jsonl:afafb16a',
  'session.v4.jsonl.zstd:ae0bec9e'
]
late APPLIED ours
changed after hash ROLLED_BACK
[]
unlock EPERM
[
  '.roadbook-sync.lock:e3b0c442',
  'manifest.json:1a7b1fb5',
  'session.v4.jsonl.zstd:ae0bec9e'
]
recomputed ROLLED_BACK
unrelated exists false original exists true
bad elements [ [ 'user', 'ok' ] ]
unfinished [ [ 'user', 'ok' ] ]
wrong echo VERIFY_FAILED
configured homes APPLIED
hard UNSAFE_PATH
escape UNSAFE_PATH
```

探针使用真实 store 函数，通过进程内文件系统调用包装确定性安排竞争时机或异常。转换字节来自假转换器，测试目标全部为独立临时文件。最后从作者明确提供的合成演练副本生成 DSH 单帧及原始多帧对照夹具。

#### P2．真实 CLI 只读诊断与损坏格式预演

时间 `17:18:45–17:18:48`、`17:19:26`。使用本机已安装 DSH 和 Codex 的只读诊断、DSH 编解码 helper。未启动真实桌面、未发送模型请求、未执行真实宿主 apply。

```powershell
$root = "$env:TEMP\rb019-review-4HePNZ"
$env:HOME = $root
$env:USERPROFILE = $root
$env:APPDATA = $root
$env:LOCALAPPDATA = $root
$env:DSH_HOME = "$root\src"
$env:CODEX_HOME = "$root\empty"

node tools/sync.mjs doctor --json

foreach ($name in 'single','multiple') {
  node tools/sync.mjs plan --json --allow-version `
    --direction dsh-to-codex `
    --source-profile "$root\src" `
    --target-profile "$root\empty" `
    --session $name
}

node tools/sync.mjs plan --json --allow-version `
  --direction codex-to-dsh `
  --source-profile "$root\src" `
  --target-profile "$root\empty" `
  --session bad
```

`single` 为作者合成 v4 文件解压后整体重新压成单帧，`multiple` 为原双帧文件。`bad` 为作者合成 rollout 的复制件，仅将一条 `input_text` 的 `text_elements` 设为 `{attachment:'x'}`。

| 命令 | 退出码 | 真实输出摘录 |
|---|---:|---|
| doctor | 1 | `UNSUPPORTED_VERSION` |
| plan single | 0 | `CREATE`，`count=4` |
| plan multiple | 0 | `CREATE`，`count=4` |
| plan bad | 0 | `CREATE`，`count=4` |

doctor 返回版本如下。

```json
{"node":"26","dsh":"0.4.1-alpha.1","codex":"0.180.0-alpha.5.1"}
```

三个 plan 得到相同的摘要。

```text
71e4b80c32bb6191bffde986bddb50b0e2d04d89f58718e03d1e21e1e897368e
```

DSH 对照预演后临时目标目录枚举结果为 `Count : 0`。

另以 Node 只读查看本机 `resources/app.asar` 中与当前适配器直接相关的 `dsh-session-persistence-jsonl/lib/index.js`，确认存在独立头帧检查、相反压缩格式冲突检查、按代际选取会话文件以及配置化根目录。没有修改安装包。该结果仅适用于本机实际安装版本。

#### P3．测试变异负控

时间 `17:19:13`。临时副本如下。

```text
%TEMP%\R019-mut-7e3d2e219eeb4975a05b44d878227a7d
```

仅在临时目录复制 Sync 模块和测试，并从副本 `tools/sync.mjs` 移除以下两条语句。

```js
verify(source,restored);
check(restored.id === p.targetId,'VERIFY_FAILED');
```

执行。

```powershell
Set-Location "$env:TEMP\R019-mut-7e3d2e219eeb4975a05b44d878227a7d"
node --test tools/test/sync*.test.mjs
```

退出码 0，真实输出摘要如下。

```text
ℹ tests 8
ℹ suites 0
ℹ pass 8
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 541.4288
```

该变异直接证明新增套件未有效约束 CLI 最后的逐条核对及目标 ID 检查。`model.mjs` 的纯函数负控仍然有价值，不能据此推断 CLI 接线也已得到保护。

### 六、回执、红绿及范围核对

#### 1．独立回执验证

```powershell
node tools/receipt.mjs verify --range f458aaf..HEAD --json
```

退出码 0，真实 JSON 摘要如下。

```json
{"ok":3,"warn":0,"red":0,"total":3}
```

三笔均为 `level:"ok"`、`problems:[]`，`Roadbook-Card` 均为 `R-019`。

| 批号 | 提交 | 父提交 / Anchor | Tree 前缀 | Scope-Sha | 提交前 Roadbook-Gate |
|---|---|---|---|---|---|
| R-019.3 | `aa258e9` | `f458aaf` | `4026f050ab69` | `30df4751e666` | `batch=full;tests=323/323;receipts=177/177` |
| R-019.4 | `65e73f5` | `aa258e9` | `f7d76a7c1bf8` | `776433bfb714` | `batch=full;tests=326/326;receipts=178/178` |
| R-019.5 | `aab8f27` | `65e73f5` | `5c015dbe105a` | `db02ea5a8a4b` | `batch=full;tests=329/329;receipts=179/179` |

独立读取 `%TEMP%\R019-{3,4,5}-stage.json`、`-pre.json`、`-post.json` 和 pre 指向的 Git 私有 audit 文件，对账 stage/pre/post/audit 树、audit 父提交和 receipt，输出如下。

```text
3 true true true
4 true true true
5 true true true
```

五个回执字段齐全，批号连续，父提交和实际树一致。工具是否确实生成每一笔提交属于人判，Git 对象和上述文件无法单独证明。

#### 2．作者红绿原件

读取 `%TEMP%\R019-3.txt`、`R019-4.txt`、`R019-5.txt` 并与对应提交正文比较。规范化换行后，三份原件均完整包含在提交正文中。

| 批号 | 红灯原件 | 后续原件 | 审查判断 |
|---|---|---|---|
| .3 | 模块不存在，exit 1 | 2/2，exit 0 | 能证明实现从缺失到可运行，不能单独证明全部格式拒绝条件。 |
| .4 | 模块不存在，exit 1 | 3/3，exit 0 | 正常事务负控存在，未覆盖本轮竞争与补偿缺陷。 |
| .5 | 模块不存在，exit 1，另有缺失版本拒绝断言失败 | 3/3 及最终 8/8，exit 0 | 存在具体行为红灯。最终 8/8 仍有 P3 揭示的假阳性。 |

作者最终定向测试 `479.6733ms` 与提交正文一致。新增测试分布为 2 + 3 + 3，共 8 项。原有 321 项没有在本 diff 中删除或改写。

#### 3．作者批次与全量 gate

| 批号 | pre 测试 | post 测试 | pre/post 回执 | pre/post 总耗时 |
|---|---:|---:|---|---|
| .3 | 323/323 | 323/323 | 177/177 → 178/178 | 449.349s / 444.721s |
| .4 | 326/326 | 326/326 | 178/178 → 179/179 | 430.578s / 301.082s |
| .5 | 329/329 | 329/329 | 179/179 → 180/180 | 336.568s / 342.025s |

六份记录均为 `executed=true`、`reused=false`、`scope=full`，cards 18/18。以上为批次读数。

作者于 2026-12-30 在 `aab8f27` 执行的独立全量命令为：

```powershell
node tools/gate.mjs
```

作者报告退出码 0，耗时 343.623s。读取 `%TEMP%\R019-aab8f27-gate.log` 得到原文如下。

```text
gate · RoadBook_2G @ aab8f27
[绿] tests 329/329
[绿] receipts 180/180
[绿] cards 18/18
gate = 0
```

该日志可核对提交、三项读数和 gate 结果。日志本身没有记录精确开始时间或耗时，343.623s 为作者报告值。本轮未独立复跑全量 gate。

#### 4．变更范围与状态

```powershell
git diff --stat f458aaf..HEAD
git diff --check f458aaf..HEAD
git branch --contains aa258e9
git tag --contains aa258e9
git rev-parse main
git rev-parse 'v0.17.0^{}'
```

退出码均为 0。关键输出如下。

```text
12 files changed, 1023 insertions(+)
* feature/R-019-sync
7ee556eb224a7fc78ea4168e48913cd730e9e727
f113d9b0b4fd32aea4d2927afe523129032fbdf8
```

`git diff --check`、`git tag --contains aa258e9` 无输出。

核对结果：

- 变更仅涉及 `README.md`、`design/sync.md`、七个 Sync 工具或模块及三个新增测试文件。
- 未改变 `AGENTS.md`、`PROCESS.md`、`STATE.md`、`IDEAS.md`、需求单、审查单、gate、batch、回执 schema、七行插件及预研文件。
- `STATE.md` 当前需求和下一步均指向 R-019，版本与锚点仍为 v0.17.0。记录区停留在批准阶段，尚未回写本次建设和审查结果。
- `IDEAS.md` 中 Sync 为已直接立项的 active 想法，与批准单一致。
- 本地 main 未包含三笔建设提交，没有包含这些提交的新 tag。未发现本次发布或合入 main 的证据。远程状态未查询。
- 需求单已明确本次不新增图示，设计说明采用命令与事务验证说明，未发现图文失真问题。

### 七、真实宿主演练与人验边界

#### 作者隔离演练原件

读取 `%TEMP%\R019-local-run.jsonl`，得到一次性目录 `%TEMP%\rb019-f1BBkN`。实际版本为 Node 26.13.0、DSH 0.4.1-alpha.1、Codex 0.180.0-alpha.5.1。

| 顺序 | 迁移 | 输出 | 条数 | 文件现状 |
|---|---|---|---:|---|
| 1 | seed → DSH | `APPLIED` | 4 | 会话及 manifest 均存在 |
| 2 | DSH → Codex | `APPLIED` | 4 | 会话及 manifest 均存在 |
| 3 | Codex → back | `APPLIED` | 4 | 会话及 manifest 均不存在 |

三次 `sourceDigest`、逐条 checksum、角色顺序相同。实际 rollout 中存在原生 `session_meta`、user/agent 回显、response_item、额外导入标记及 thread_settings 等记录，与转换代码相符。

`sync-local.mjs:25–29` 确实在每次打印结果前检查重复 apply 为 `NOOP`。现存输出可支持这些检查当时已通过的判断。

`sync-local.mjs:32–36` 到第三次迁移结束，没有执行 rollback。设计说明第 34 行另行执行回滚。第三副本现状与作者报告一致，但现存 JSONL 没有 `ROLLED_BACK` 原文及对应退出码，故该步骤的独立证据不完整。

本轮未重新执行 `sync-local --allow-version`，没有独立真实宿主 apply 或回滚耗时可报告。

#### 人验是否具备条件

当前代码能够生成供人验使用的隔离候选文件。以下事项仍没有真实桌面证据：

1. DSH 是否实际选用候选 JSONL 根及压缩格式，打开工作区后能否发现未登记的会话。
2. Codex 在指定 profile 中能否通过真实列表发现迁移会话，实际续聊是否使用预期 cwd。
3. DSH 和 Codex 各自能否在真实问答中恢复随机标记及前文语义。
4. 重启应用后会话及新增答复能否持续可见。
5. 重复 apply 在宿主打开、关闭、重建索引等实际情况下的行为。
6. 未续聊副本能否恢复，续聊后的目标能否稳定拒绝回滚。

DSH `0.4.1-alpha.1` 默认被拒绝符合批准单的版本漂移要求。使用 `--allow-version` 在经人同意的隔离测试账号或虚拟机内运行，也与批准单一致。该例外不能推导出真实用户 profile 已受支持。

设计说明的人验步骤已有基本可执行性。应先修复阻断项，再由人使用独立测试账号或虚拟机，确认实际生效的 profile，保留宿主版本、工作区、候选 ID、列表、真实问答、重启、幂等与独立回滚证据。发现会话不可见、无法续聊或原数据受损时，按验收 5 判未通过并停止，不手工补登记来替代实现。

### 八、非目标与未验边界

| 非目标 | 核对结果 |
|---|---|
| 后台常驻、监听、定时、自动同步、云同步、跨机器共享 | 未发现新增实现。 |
| 默认真实会话读写、导入聊天样本、调用模型补全 | 默认新增测试未发现。真实宿主自动联网行为未独立证明。 |
| 附件、图片、工具、推理、编辑、分支和合并保真 | 未新增这些功能，拒绝完整性仍有 M6、S3。 |
| 插件新增行、修改安装文件、安装第三方依赖 | Diff 未发现。内部模块通过临时进程 hook 使用。 |
| 自动删除源会话、历史清理或旧线程追加 | 未发现。回滚路径约束另见 M5。 |
| 跨平台与跨版本兼容承诺 | 文档明确 Windows 优先及实验版本风险。 |
| 修改预研、旧草案、gate 和回执 schema | 未发现。 |
| 发布、分发、推送 | 本地未见本批发布或合并，远程未验。 |

本轮未验证断电、进程强杀、磁盘耗尽、真实 Windows ACL、所有重解析点及目录别名、全部宿主版本、真实网络流量和真实模型续聊。不能将这些边界记为通过。

### 九、收尾与建议

审查结束再次执行：

```powershell
git status --short --branch
git diff --check f458aaf..HEAD
git rev-parse HEAD
```

时间 `17:19:26`，退出码均为 0，真实输出如下。

```text
## feature/R-019-sync
aab8f2753aedef99840c6aac9e56f77eeb92a2d6
```

工作树保持干净，未修改仓库文件，未暂存、提交、合并、发布或打 tag。独立探针及变异副本保留在 `%TEMP%`，便于复核。

**最终建议：退回建设，先处理 M1–M7，再对修复后的 diff 逐条复审。**

建议优先修复目标发布与回滚的数据保护问题，其次修复已有会话识别、清单范围、损坏格式拒绝和测试假阳性。修复后应重新执行定向负控、批次取证以及提交后完整 gate。

must-fix 是否清零由人裁定。**验收 5 必须由人独立关闭并保留真实宿主证据，方可判定 R-019 达到批准单的完成门槛。** 当前不建议交付、合并或发布。

---

## R-019 第二轮独立复审（2026-12-30）

### 一、结论

**不通过，建议退回建设。must-fix 尚未清零。**

本轮使用全新上下文独立复审，未参与需求撰写、实现、首轮审查或修复。按用户指定的 `gpt-6.3-astra / medium` 会话配置执行，不另行证明模型标识。

| 项目 | 结果 |
|---|---|
| 分支 | `feature/R-019-sync` |
| 待审 HEAD | `c04399f91a1baab75be1e78bca5c6c815b01cc56` |
| 修复范围 | `01730f6..c04399f`，两笔提交 |
| 完整审查范围 | `f458aaf..c04399f` |
| 首轮 13 项 | 关闭 7 项，部分关闭 6 项 |
| 本轮 findings | must-fix 5，should 2，nit 0 |
| 独立定向测试 | 25/25，exit 0 |
| 独立回执验证 | 6/6，warn 0，red 0 |
| 作者完整 gate | 日志、时间及当前提交可对账，exit 0，359.008s |
| 验收 5 | **未关闭，须人验** |

本轮确认原子新建、清单路径约束、DSH 物理帧拒绝、转换负控和演练留证均有实质改进。

独立探针仍复现了回滚删除已修改内容、恢复清单失败、活跃 profile 别名绕过、畸形嵌套内容被接受、同 ID 不同代际竞争写入五项阻断问题。另有清理异常报告和假 RPC 负控覆盖不足。

以下 `store.mjs`、`model.mjs`、`native.mjs`、`dsh.mjs` 均位于 `tools/lib/sync/`。时间均为北京时间。

### 二、首轮 findings 逐项核销

独立证据编号如下，具体命令、夹具目录及输出见第四节。

- T：独立执行的 Sync 定向测试。
- P：独立文件事务、路径、格式和 CLI 探针。
- Q：独立变异、恢复失败和真实隔离转换探针。
- D：真实 `doctor` 的隔离路径别名探针。
- A：作者原始日志、提交及批次记录对账。

| 编号 | 核销 | 实现及测试位置 | 独立证据与判断 |
|---|---|---|---|
| M1 | 关闭 | `store.mjs:150–171`，`tools/test/sync4.test.mjs:101–117` | P 在 `linkSync` 前独占创建目标，得到 `late CONFLICT third`，第三方字节保留。T 同时覆盖会话和 manifest 两个发布点。Windows 本机硬链接原子新建行为符合本项期望。 |
| M2 | 部分关闭 | `store.mjs:209–244`，`sync4.test.mjs:118–144` | P 在隔离前修改目标，得到 `early CONFLICT ours! true`。原路径被重建时保留新文件、`.held` 和清单。但已有写句柄仍可在最后一次复核后写入并被删除，另有恢复清单失败，见 R2-M1、R2-M2。 |
| M3 | 部分关闭 | `store.mjs:133–148,165–171,191–205`，`sync4.test.mjs:145–161` | P 得到 `APPLIED/LOCK_RETAINED`、`ROLLED_BACK/LOCK_RETAINED`，提交成功语义已修复。未提交且解锁失败、补偿再次失败以及两个清理警告同时出现时，错误信息和残留处理仍不完整，见 R2-M2、R2-S1。 |
| M4 | 部分关闭 | `store.mjs:40–55,119–124,186–197`，`sync4.test.mjs:162–174` | P 对预置 `session.v4.jsonl`、未知文件均返回 `CONFLICT`，原文件保留。最后一次 plan 后抢先出现的其他代际仍可与新会话并存，见 R2-M5。 |
| M5 | 关闭 | `store.mjs:74–82,85–101`，`sync4.test.mjs:175–190` | P 重签 `workspace='..'`、越界 file 及对应 digest，返回 `UNSAFE_PATH`，正常目标仍为 `ours`，越界文件仍为 `third`。T 另覆盖点段、分隔符、设备名、尾空格及非法字符。 |
| M6 | 关闭 | `model.mjs:38–46,131–136`，`dsh.mjs:28–44`，`sync3.test.mjs:50–56` | P 使用真实 DSH 双帧样本，合法 plan 返回 `CREATE`、exit 0。单帧、截断、多余帧 apply 均 `FORMAT_CHANGED`、exit 1，畸形 `textElements` 为 `UNSUPPORTED_CONTENT`、exit 1，目标递归快照均为空。其他嵌套字段遗漏另列 R2-M4。 |
| M7 | 关闭 | `tools/sync.mjs:88–94`，`sync5.test.mjs:48–60` | 坏转换返回非空合规 Buffer，分别核对消息、cwd、ID 的精确错误码及空目标目录。Q 分别删除逐条核对、目标 ID 核对，两个副本均 `pass 7 / fail 1`、exit 1，错误为 `Missing expected rejection`。 |
| S1 | 部分关闭 | `tools/sync.mjs:25–30,57–60`，`sync5.test.mjs:107–118`，`design/sync.md:13` | P 对直接配置的 `DSH_HOME`、`CODEX_HOME`、默认 `.codex` 均拒绝。活跃配置指向 junction 别名而传入实际目录时，P 返回 `APPLIED`，D 真实 doctor 亦退出 0，见 R2-M3。 |
| S2 | 关闭 | `tools/sync.mjs:62–70`，`native.mjs:35–52`，`design/sync.md:10–13` | P、D 均观察到 `rootsConfirmed=false`、`codexRpc=static-only`、`dshSymbols=loaded`、`dshBackend=unconfirmed`。已区分推算、静态和实测能力，实际桌面后端及存储根仍须人验。 |
| S3 | 部分关闭 | `model.mjs:49–97,116–173,176–195`，`sync3.test.mjs:57–77` | T 覆盖缺失完成、重复结束、多父、嵌套 reason 及真实末尾标记。P 的未完成任务被拒，真实标记正文保留，多父被拒。但嵌套 `phase` 对象仍可通过 rollout 和 resume，Q 真实 apply 成功，见 R2-M4。 |
| S4 | 部分关闭 | `sync4.test.mjs:52–64,72–95,118–161`，`sync5.test.mjs:138–174` | 缺失清单已补 `await`，发布失败增加根目录残留检查，假 RPC 已驱动实际 `toCodex`、提前通知、重写 ID、冷读和异常退出。Q 删除 `thread/list` 整项检查仍 8/8，另缺补偿再次失败的完整快照，见 R2-S1、R2-S2。 |
| S5 | 关闭 | `tools/sync-local.mjs:22–54`，`sync5.test.mjs:128–135`，`design/sync.md:23–39,49–59` | A、P 对账三组 `CREATE/APPLIED/NOOP` 和一次 `ROLLED_BACK`，十步 exit 均为 0，第三副本 runId 一致，文件及清单均不存在。文档已要求实际根、唯一性、真实问答、重启和截图。 |
| N1 | 关闭 | `tools/sync.mjs:34–43,53–56,106–126`，`sync5.test.mjs:124–127` | P 对 rollback 夹带 `--cwd`、doctor 夹带 `--session` 均获得 `USAGE`、exit 1。缺依赖获得 `DEPENDENCY_MISSING`、exit 1，操作提示与参数错误不同。 |

核销统计为 M1、M5、M6、M7、S2、S5、N1 关闭，M2、M3、M4、S1、S3、S4 部分关闭。

### 三、本轮新增及残余 findings

以下编号同时承接首轮尚未完全关闭的问题，避免对同一风险重复计数。

| 编号 | 严重度 | 文件:行号 | 问题 | 复现/证据 | 期望修复 |
|---|---|---|---|---|---|
| R2-M1 | must-fix | `store.mjs:212–228` | 回滚最后一次摘要检查与删除仍分离。隔离改名无法阻止原有写句柄继续修改同一文件。 | P 先以追加模式打开目标，在 `unlinkSync(held)` 前通过原句柄写入 `!`、刷盘并关闭。删除前读到 `ours!`，结果 `lateFd ROLLED_BACK false false []`，修改内容、目标及清单全部消失。 | 将最终删除与可证明的写入排他性绑定。无法取得相应保护时拒绝，或采用可恢复的保留协议。补原有写句柄负控，要求修改后的字节可恢复且不得错误报告回滚成功。 |
| R2-M2 | must-fix | `store.mjs:191–203,225–241` | 补偿再次失败时，回滚可以丢失唯一 manifest，返回普通冲突，原 runId 已不可重试。apply 发布失败亦可遗留孤立清单。 | Q 仅第一次删除 `.held` 时注入 `EPERM`，恢复 manifest 的 `linkSync` 再注入 `EPERM`。得到 `restore CONFLICT ours false BAD_BACKUP`。P 在目标发布和清单补偿删除同时失败时得到 `compensate EPERM false ['manifest.json']`。 | 保留可持久恢复的清单副本直至事务完成。补偿失败统一进入明确的恢复状态，输出原始错误、runId、相关路径及恢复指引。增加双重故障快照及重试验证。 |
| R2-M3 | must-fix | `tools/sync.mjs:25–30,57–60`，`store.mjs:15–29` | `--allow-version` 仅按字符串比较活跃配置路径。活跃配置本身为 junction 别名时，传入同一物理目录的普通路径可通过隔离检查。 | P 在临时夹具创建 `alias → dst`，设置 `CODEX_HOME=alias`，显式传入 `dst`，漂移假宿主返回 `APPLIED`。D 使用真实依赖执行 doctor，同样得到 `experimental=true`、exit 0。整个复现未使用真实用户 profile。 | 对候选和活跃目录同时进行物理路径或文件身份核对，覆盖相同、祖先和后代关系。无法可靠解析时拒绝实验例外。补活跃侧 junction、目录别名及反向映射负控。 |
| R2-M4 | must-fix | `model.mjs:123–136,183–190` | 仅检查部分对象的键名，允许本应为标量的 `phase` 携带未知嵌套内容，随后转换时丢弃。损坏会话仍可成功写入。 | P 用 `phase:{attachment:'x'}` 构造 rollout，真实 plan 返回 `CREATE`、exit 0。`resumed()` 同样接受该对象。Q 在四条合成消息的 assistant 响应中插入该字段，真实 Codex → DSH apply 返回 `APPLIED`、exit 0、count 4，目标文件存在。 | 对已允许的可选字段验证类型和支持值，统一检查 rollout、回显和 resume 中的同类字段。增加嵌套对象负控，确保 plan、apply 均拒绝且目标快照不变。 |
| R2-M5 | must-fix | `store.mjs:40–55,119–124,186–197` | 同 ID 其他代际的检查在发布前结束。硬链接只保护精确目标名，无法防止不同文件名的同身份会话在此后出现。 | P 在发布 `.zstd` 的真实 `linkSync` 调用前创建同目录 `session.v4.jsonl`。结果 `racingGeneration APPLIED ours`，目录同时存在 `session.v4.jsonl` 和 `session.v4.jsonl.zstd`，另有成功 manifest。 | 把目标会话身份纳入发布和提交确认，避免将同 ID 的冲突代际报告为成功。发生竞争时保全第三方文件，实施可恢复的自身写入补偿，补对应注册窗口负控。 |
| R2-S1 | should | `store.mjs:133–148,165–171,197–203`，`tools/sync.mjs:104–126` | 多个清理错误不能完整传递。未提交操作的解锁异常覆盖原始错误，成功后的临时文件警告也会被锁警告覆盖。 | P 转换抛错并使解锁失败，得到 `abort EPERM false ['.roadbook-sync.lock']`。同时拒绝目标临时名和锁清理，得到 `APPLIED/LOCK_RETAINED`，磁盘仍有 `.tmp`、锁、清单及目标。`warning` 已丢失 `TEMP_RETAINED`。 | 保留主错误及全部清理错误，组合报告锁和临时文件路径。补 CLI JSON、退出码、残留和恢复后的重试断言，区分已提交、未提交及需要人工恢复。 |
| R2-S2 | should | `native.mjs:97–104`，`tools/test/sync5.test.mjs:138–174` | 端到端假 RPC 能执行列表查询，但测试未证明列表查询及其拒绝条件不可绕过。 | Q 在临时副本删除完整 `thread/list` 核对语句，重新执行 `sync5.test.mjs`，仍 `pass 8 / fail 0`、exit 0。 | 增加列表缺失目标 ID、错误列表或调用顺序断言，覆盖首次冷读和重写 ID 后冷读。删除列表检查时测试必须失败。 |

#### 严重度说明

R2-M1 的注入使用隔离前已经打开的文件句柄。写入者无需知道随机 `.held` 文件名，也无需替换目录或篡改清单。现有设计说明第 47 行已披露最后检查后的竞争窗口，但批准单验收 4 仍要求保护被他人修改的目标。本轮建议保留阻断等级，由人裁决。

R2-M2 依赖两个文件系统异常接连发生。首轮 M3 已明确要求覆盖补偿再次失败，且实际结果导致 runId 不再具有恢复能力。

R2-M3 使用静态 junction，没有并发替换目录。候选路径自身完全普通，因此现有 `safe()` 的逐段检查无法识别活跃配置一侧的别名。

R2-M4 证明损坏字段经真实转换被接受。未声称本机宿主会正常产生这种畸形字段。

R2-M5 涉及不遵守 Sync 锁的另一写入者。普通 Sync 两进程之间已有锁互斥。当前实现仍会将已出现的同身份冲突报告为成功，故按验收 4 的冲突拒绝要求列为阻断项。

### 四、独立复现与证据

#### 1．起始状态

2026-12-30 18:14:47，执行以下命令，退出码均为 0。

```powershell
git status --short --branch
git rev-parse HEAD
git log --oneline -8
```

真实输出如下。

```text
## feature/R-019-sync
c04399f91a1baab75be1e78bca5c6c815b01cc56
c04399f R-019.8 fix(sync): 严查物理帧与生命周期，补强隔离、冷读负控和演练证据
ff4bf8f R-019.7 fix(sync): 原子拒绝覆盖、隔离复核回滚并约束清单和会话身份
01730f6 R-019.6 docs(review): 独立审查 R-019：must-fix 7 / should 5 / nit 1，退回修复
aab8f27 R-019.5 feat(sync): 接入本地迁移 CLI、隔离宿主转换与人验演练
65e73f5 R-019.4 feat(sync): 锁内新建会话，校验备份并按摘要回滚
aa258e9 R-019.3 feat(sync): 严格解析 v4 与 rollout 并逐条核对冷读消息
f458aaf R-019.2 docs(loop): 批准 R-019 本地实验性 RoadBook Sync，进入 Codex 建设
e25ca6e R-019.1 docs(spec): 新增 R-019 本地实验性 RoadBook Sync 需求单草稿（发布 v0.17.0 后重放）
```

Node 实际版本为 `v26.13.0`。

#### 2．T：独立定向测试

2026-12-30 18:15:17 前执行结束。

```powershell
node --test tools/test/sync*.test.mjs
```

退出码 0，真实输出末段如下。

```text
ℹ tests 25
ℹ suites 0
ℹ pass 25
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 923.5727
```

本次实际执行 `sync3` 5 项、`sync4` 12 项、`sync5` 8 项。所有测试使用临时夹具或受控假宿主。

#### 3．P：独立事务、路径和格式探针

探针保留于 `%TEMP%\R019-r2-c04399f.mjs`，从仓库根执行。

```powershell
node "$env:TEMP\R019-r2-c04399f.mjs"
```

- 时间为 18:16:14.870 至 18:16:22.358。
- 探针进程退出码 0，墙钟约 7.49s。
- 本次目录为 `%TEMP%\rb019-r2-Xz1wh3`。
- 探针使用实际 Sync 模块，在指定文件操作前注入竞争或故障，调用原始文件系统方法完成真实操作。
- 格式探针只读取作者一次性合成演练中的双帧样本和程序路径，将变体写入本轮临时目录。拒绝测试调用真实 CLI，目标统一为本轮空目录。

探针负责打印观测结果，探针自身 exit 0 表示执行完成，各受测命令和业务结果分别判断。

**事务关键输出原文节选**

```text
late CONFLICT third [ 'session.v4.jsonl.zstd' ]
generation CONFLICT false [ 'session.v4.jsonl' ]
unknown CONFLICT false [ 'odd' ]
racingGeneration APPLIED ours [ 'manifest.json', 'session.v4.jsonl', 'session.v4.jsonl.zstd' ]
unlock APPLIED/LOCK_RETAINED ours [ '.roadbook-sync.lock', 'manifest.json', 'session.v4.jsonl.zstd' ]
back ROLLED_BACK/LOCK_RETAINED false false
abort EPERM false [ '.roadbook-sync.lock' ]
compensate EPERM false [ 'manifest.json' ]
```

```text
both APPLIED/LOCK_RETAINED ours [
  '.roadbook-sync.lock',
  'manifest.json',
  'session.v4.jsonl.zstd',
  'session.v4.jsonl.zstd.59b38d9b-9168-4e3c-9c5d-4cf7e391868a.tmp'
]
early CONFLICT ours! true [ 'manifest.json', 'session.v4.jsonl.zstd' ]
retry CONFLICT
recreate CONFLICT new true [
  'manifest.json',
  'session.v4.jsonl.zstd',
  'session.v4.jsonl.zstd.a1c015e7-7f9e-4557-b6de-c7669cfbd7b1.held'
]
before delete ours!
lateFd ROLLED_BACK false false []
resign UNSAFE_PATH ours false [ 'manifest.json', 'session.v4.jsonl.zstd', 'session.v4.jsonl.zstd' ]
outside third
```

`early` 的 `true` 表示 manifest 与回滚前原文一致。再次回滚仍为 `CONFLICT`，说明该清单尚能读取和核对。

`resign` 的 `false` 表示重签清单与重签前原文不同，符合夹具构造。拒绝后正常目标与越界文件均存在。

`lateFd` 的两个 `false` 分别表示目标和 manifest 均已不存在，最后的 `[]` 表示未找到任何剩余文件。

R2-M1 的核心注入逻辑如下。

```js
const fd = fs.openSync(r.file, 'a');
const unlink = fs.unlinkSync;

fs.unlinkSync = file => {
  if (file.endsWith('.held')) {
    fs.writeSync(fd, '!');
    fs.fsyncSync(fd);
    console.log('before delete', fs.readFileSync(file, 'utf8'));
    fs.closeSync(fd);
  }
  return unlink(file);
};

await rollback(target, r.runId);
```

原句柄在调用 rollback 前打开。程序已经完成第二次 `unchanged()` 后才发生追加写入。

**隔离及结构检查输出节选**

```text
false static-only loaded unconfirmed
DSH_HOME C:\Users\Administrator\AppData\Local\Temp\rb019-r2-Xz1wh3\src ISOLATION_REQUIRED
CODEX_HOME C:\Users\Administrator\AppData\Local\Temp\rb019-r2-Xz1wh3\dst ISOLATION_REQUIRED
HOME C:\Users\Administrator\AppData\Local\Temp\rb019-r2-Xz1wh3 ISOLATION_REQUIRED
CODEX_HOME C:\Users\Administrator\AppData\Local\Temp\rb019-r2-Xz1wh3\alias APPLIED
[ [ 'assistant', '<EXTERNAL SESSION IMPORTED>' ] ]
resume {} accepted
resume { parents: [ 1, 2 ] } UNSUPPORTED_CONTENT
[ [ 'assistant', '<EXTERNAL SESSION IMPORTED>' ] ]
resume { phase: { attachment: 1 } } accepted
```

**真实 CLI 物理帧及内容负控**

```text
valid 0 CREATE []
single 1 FORMAT_CHANGED []
truncated 1 FORMAT_CHANGED []
extra 1 FORMAT_CHANGED []
elements 1 UNSUPPORTED_CONTENT []
nested 0 CREATE []
incomplete 1 UNSUPPORTED_CONTENT []
```

每行依次记录样本、实际 CLI 退出码、状态或错误码、目标递归快照。

| 样本 | 构造及操作 |
|---|---|
| valid | 作者合成的原生双帧文件，执行 plan |
| single | 完整解压后重新压为一个 zstd 帧，执行 apply |
| truncated | 去除原文件最后一个字节，执行 apply |
| extra | 原双帧文件后追加一个 zstd 帧，执行 apply |
| elements | `textElements` 设置为包含附件字段的对象，执行 apply |
| nested | `phase` 设置为包含附件字段的对象，执行 plan |
| incomplete | `task_started` 后有消息但没有完成事件，执行 apply |

本次单帧、截断、多余帧和畸形元素均实际走到 CLI 拒绝路径，目标目录无文件或目录残留。

**CLI 选项及提示**

```text
rollback 1 USAGE 检查子命令参数，迁移须指定 --direction --session --source-profile --target-profile，回滚只接收运行号、目标和 --json
doctor 1 USAGE 检查子命令参数，迁移须指定 --direction --session --source-profile --target-profile，回滚只接收运行号、目标和 --json
doctor 1 DEPENDENCY_MISSING 用 --dsh 和 --codex 指定可信程序绝对路径
```

#### 4．Q：独立变异、恢复及真实隔离转换探针

```powershell
node "$env:TEMP\R019-r2-more-c04399f.mjs"
```

- 时间为 18:16:48.422 至 18:16:53.043。
- 探针进程退出码 0，墙钟约 4.62s。
- 本次目录为 `%TEMP%\rb019-r2-mOmT8t`。
- 变异仅发生在该目录内的 `verify`、`id`、`list` 三个副本中。
- 每个副本复制本次 HEAD 的 Sync 模块、CLI、演练脚本及 `sync5.test.mjs`。

三个副本分别删除以下单条语句。

```js
verify(source,restored);
```

```js
check(restored.id === p.targetId,'VERIFY_FAILED');
```

```js
check((await call('thread/list',{})).data.some(t=>t.id === id),'NOT_LISTED');
```

在各副本根目录执行。

```powershell
node --test tools/test/sync5.test.mjs
```

| 变异 | exit | pass | fail | 判断 |
|---|---:|---:|---:|---|
| 删除 CLI 消息及 cwd 核对 | 1 | 7 | 1 | 有效检出 |
| 删除 CLI 目标 ID 核对 | 1 | 7 | 1 | 有效检出 |
| 删除原生冷读列表核对 | 0 | 8 | 0 | 未检出 |

真实关键输出如下。

```text
verify 1 [
  '✖ Sync CLI · isolated plans, versions, refusal snapshots and both directions (40.4158ms)',
  'ℹ pass 7',
  'ℹ fail 1',
  '✖ failing tests:',
  '✖ Sync CLI · isolated plans, versions, refusal snapshots and both directions (40.4158ms)',
  '  AssertionError [ERR_ASSERTION]: Missing expected rejection.'
]
id 1 [
  '✖ Sync CLI · isolated plans, versions, refusal snapshots and both directions (54.8249ms)',
  'ℹ pass 7',
  'ℹ fail 1',
  '✖ failing tests:',
  '✖ Sync CLI · isolated plans, versions, refusal snapshots and both directions (54.8249ms)',
  '  AssertionError [ERR_ASSERTION]: Missing expected rejection.'
]
list 0 [ 'ℹ pass 8', 'ℹ fail 0' ]
restore CONFLICT ours false BAD_BACKUP
nested 0 1656 APPLIED undefined 4 true
```

`restore` 使用独立的双故障夹具。首次删除 `.held` 失败，恢复 manifest 的硬链接也失败，随后允许会话恢复成功。

```js
let once = true;

fs.unlinkSync = file => {
  if (file.endsWith('.held') && once) {
    once = false;
    deny();
  }
  return originalUnlink(file);
};

fs.linkSync = (from, to) => {
  if (to === r.manifest) deny();
  return originalLink(from, to);
};
```

其中 `deny()` 抛出带 `code:'EPERM'` 的异常。

实际观测为第一次回滚返回 `CONFLICT`，会话内容仍为 `ours`，manifest 不存在，再次使用同一 runId 回滚返回 `BAD_BACKUP`。

**真实隔离转换**

Q 从作者合成演练的四消息 seed 读取内容，复制到自己的临时源目录，改用本轮临时 cwd，在第一条 assistant 响应中加入以下字段。

```json
{"phase":{"attachment":"x"}}
```

随后使用作者日志中的真实 DSH、Codex 可执行文件，执行相当于以下命令的调用。

```powershell
$root = "$env:TEMP\rb019-r2-mOmT8t"
$hostInfo = (Get-Content "$env:TEMP\R019-8-local.jsonl")[2] | ConvertFrom-Json

node tools/sync.mjs apply --allow-version --json `
  --direction codex-to-dsh `
  --source-profile "$root\src" `
  --target-profile "$root\dst" `
  --session nested `
  --dsh $hostInfo.dsh `
  --codex $hostInfo.codex
```

首次执行耗时 1656ms，实际 exit 0，状态为 `APPLIED`，消息数 4，目标文件存在。

复现首次写入应重新执行 Q，让探针建立新目录。直接对已经写入的目录重复执行可能得到 `NOOP`。

本次没有运行完整 `sync-local --allow-version`，没有打开真实桌面、真实用户会话或发送模型请求。上述原生调用使用临时 profile 和合成内容。

#### 5．D：真实 doctor 的配置别名复核

在 P 已创建的夹具上独立执行。

```powershell
$base = Join-Path $env:TEMP 'rb019-r2-Xz1wh3'
$old = $env:CODEX_HOME
try {
    $env:CODEX_HOME = Join-Path $base 'alias'
    node tools/sync.mjs doctor --json --allow-version `
      --source-profile "$base\src" `
      --target-profile "$base\dst"
} finally {
    $env:CODEX_HOME = $old
}
```

执行时间为 18:17:03 前，退出码 0。真实 JSON 字段摘录如下。

```json
{
  "ok": true,
  "experimental": true,
  "node": "v26.13.0",
  "rootsConfirmed": false,
  "rootsSource": "profile + sessions (inferred)",
  "codexRpc": "static-only",
  "dshBackend": "unconfirmed",
  "probe": "node tools/sync-local.mjs --local",
  "versions": {
    "node": "26",
    "dsh": "0.4.1-alpha.1",
    "codex": "0.180.0-alpha.5.1"
  },
  "dshSymbols": "loaded"
}
```

`alias` 是指向 `dst` 的临时 junction。实际依赖存在版本漂移，当前活跃配置与候选目标物理相同，检查仍允许实验例外。

### 五、回归与反向检查

#### 1．既有断言与测试覆盖

执行以下检查。

```powershell
git diff 01730f6..HEAD -- tools/test
git diff 01730f6..HEAD -- tools/lib/sync/native.mjs
git diff --stat f458aaf..HEAD
```

核对结论如下。

- 首轮原有 8 项 Sync 测试保留，本轮增加 17 项。
- 原发布失败测试从拦截 `renameSync` 改为拦截 `linkSync`，与实际发布机制一致。仍检查目录同级、拒绝结果及前后文件快照，新增根目录残留断言。
- 缺失 manifest 的拒绝路径增加 `await`。
- doctor 测试改用合法的 doctor 参数。缺版本负控移至 plan，仍断言 `FORMAT_CHANGED`。
- 坏转换负控增加 bytes、精确错误码及目标目录检查。Q 的两项独立变异证明其已能检出首轮 M7 指出的 CLI 接线缺失。
- `native.mjs` 两笔修复范围内的唯一变化为导出 `toCodex` 供测试调用。未发现为测试额外设置生产行为分支。
- S4 假服务实际运行子进程、读取临时 Claude JSONL、提前发 completed、生成 rollout、按 ID 冷读。删除列表检查仍可通过，覆盖缺口见 R2-S2。
- 原有非 Sync 测试、gate、batch 和回执 schema 未在本 diff 中修改。

#### 2．Windows 原子发布及文件系统边界

`store.mjs:150–171` 在同目录独占创建临时文件，写入并 `fsync`，随后通过硬链接原子新建最终名称，最后清理临时名称。

本轮 Windows 临时目录实测目标抢先存在时拒绝覆盖，原字节保留。manifest 和会话均采用该机制。

仍需区分以下边界。

| 边界 | 核对结果 |
|---|---|
| 同目录、同卷 | 临时文件和目标由同一路径派生。本机正常创建及抢先创建已实测。 |
| 跨卷 | 当前发布设计不需要跨卷移动。未执行跨卷文件系统故障实验。 |
| 不支持硬链接的文件系统 | 未发现替换式降级。实际 FAT、网络盘或特定虚拟文件系统行为判不了。 |
| Windows ACL | 本轮使用确定性 `EPERM` 注入。未通过修改真实 ACL 进行系统级验证。 |
| 目标已有多个硬链接 | `safe()` 对普通文件要求 `nlink===1`，检查存在。临时名未清理时也会影响后续操作。 |
| 目录 junction | 显式候选路径含 junction 时有拒绝测试。活跃配置一侧的别名遗漏见 R2-M3。 |
| 回滚隔离 | 改名、身份比较、摘要复核、原路径重建保护均已实现。最终写入窗口和清单恢复失败仍有实证。 |

批准单验收 4 原文指定同目录临时文件加原子改名。当前实现改为硬链接原子新建，设计说明已披露。它在本机解决了替换式改名的覆盖问题。**是否接受这项实现方式变更由人裁决。**

#### 3．CLI 退出码和 JSON

实际 CLI 已观察到以下对应关系。

| 场景 | 退出码 | JSON 状态或错误码 |
|---|---:|---|
| 合法双帧 plan | 0 | `CREATE` |
| 损坏物理帧 apply | 1 | `FORMAT_CHANGED` |
| 畸形文本元素、未完成任务 | 1 | `UNSUPPORTED_CONTENT` |
| 非法子命令参数 | 1 | `USAGE` |
| 缺失依赖 | 1 | `DEPENDENCY_MISSING` |
| 活跃配置别名 doctor | 0 | `ok:true`，存在 R2-M3 |
| 畸形嵌套字段实际 apply | 0 | `APPLIED`，存在 R2-M4 |

锁失败和多故障补偿使用模块级文件系统注入。CLI 的成功打印及失败退出逻辑已静态核对，未对每种注入情形再启动独立 CLI 子进程验证完整 JSON 信封。

#### 4．图示、文档和状态承诺

需求单明确本次不增加图示。README 与设计说明已经更新实验性质、格式矩阵、人工验收及脚本命令，未发现与本次 diff 无关的装饰图或图文失真。

文档明确披露硬链接依赖、只协调 Sync 锁、版本漂移、未登记桌面索引、无法确认实际后端及最后检查后的竞争风险。R2-M1、R2-M3、R2-M5 所涉行为仍需与批准单的数据保护和隔离要求共同裁决。

### 六、验收 1–7 核对

| 验收 | 本轮结论 | 证据及剩余条件 |
|---|---|---|
| 1．入口、诊断与路径边界 | 部分满足 | CLI、参数限制、依赖和版本检测、JSON、错误提示已验证。doctor 明示根路径推算和静态能力，真实桌面后端仍未确认。活跃 profile 物理别名存在 R2-M3。 |
| 2．只读预演与支持范围 | 未通过 | P 验证合法预演、畸形元素、坏帧、未完成任务及拒绝后空快照。畸形嵌套 `phase` 被接受，见 R2-M4。 |
| 3．双向格式转换 | 部分满足 | 作者三向合成演练可对账。本轮验证真实 DSH 格式拒绝、隔离反向转换、假 RPC 完整路径及两项变异。仍有 R2-M4 和列表核对测试缺口 R2-S2。 |
| 4．写入事务、备份、幂等与回滚 | 未通过 | 精确路径原子拒绝覆盖、正常 NOOP、常规隔离复核和重签越界拒绝有效。R2-M1、R2-M2、R2-M5 仍阻断，R2-S1 影响故障诊断。 |
| 5．真实宿主可用性与人验收 | **未关闭** | 真实 DSH 桌面与 Codex 可见性、两端真实续聊、重启、实际 cwd、唯一性、重复 apply 和真实宿主场景回滚均待人验。 |
| 6．版本漂移与错误边界 | 未通过 | 默认版本拒绝、实验标记、物理帧、越界清单等已有覆盖。R2-M3 仍可把活跃目录当作隔离目录，R2-M4 仍接受损坏内容。 |
| 7．测试、文档与边界 | 部分满足 | 独立 25/25，作者 gate 359.008s。README 和设计说明已更新。部分清理、竞争、嵌套字段及列表核对负控仍需补强。未发现修改七行插件或既有门禁。 |

#### 验收 5 的独立门槛

作者的隔离脚本具备生成候选文件、记录幂等结果和验证第三副本回滚的能力。当前没有足以关闭以下事项的真实宿主证据。

1. DSH 桌面实际选用目标 profile、预期后端及压缩格式，能够发现迁移会话。
2. Codex 实际列表能够发现指定 targetId，工作目录正确。
3. 两端各自只有一条匹配会话，内容、角色、随机标记和代码块正确。
4. 两端分别完成至少一次真实问答，能够恢复前文标记或语义。
5. 重启后原会话和新增回复仍可见，cwd 保持正确。
6. 真实宿主打开、关闭及索引重建后重复 apply 不产生重复会话。
7. 未续聊副本能够回滚，已续聊或已修改副本能够稳定拒绝回滚。

以上由人使用明确同意的一次性测试账号或虚拟机执行并留证。无法确认实际 profile 生效时应停止。任一端不可见、无法续聊或原数据受损，按批准单判未通过。

### 七、回执、红绿、门禁及范围核对

#### 1．独立回执验证

2026-12-30 18:15 前后执行。

```powershell
node tools/receipt.mjs verify --range f458aaf..HEAD --json
```

退出码 0，真实 JSON 摘要如下。

```json
{"ok":6,"warn":0,"red":0,"total":6}
```

六笔均为 `level:"ok"`、`problems:[]`，Card 均属 `R-019`，Batch 从 `.3` 至 `.8` 连续。

本轮两笔修复另以 `git log` 核对父提交、提交树及 trailers。

| 批号 | 提交 | 父提交 / Anchor | Tree 前缀 | Scope-Sha | 提交前 Roadbook-Gate |
|---|---|---|---|---|---|
| R-019.7 | `ff4bf8f` | `01730f6` | `fc1f1d30457a` | `d336432136ee` | `batch=full;tests=338/338;receipts=181/181` |
| R-019.8 | `c04399f` | `ff4bf8f` | `71a04ba69f5f` | `302d9e99e433` | `batch=full;tests=346/346;receipts=182/182` |

五个回执字段齐全，Anchor 与实际父提交一致，回执工具未报告范围异常。Git 对象和文件证据无法独立证明每一笔确由指定入口生成，按仓库规则保留人判。

#### 2．作者批次证据

读取 `%TEMP%\R019-{7,8}-{pre,post}.json` 及 pre 指向的 Git 私有 audit 文件。

| 批号 | pre 测试 | post 测试 | pre → post 回执 | cards | pre / post 总耗时 |
|---|---|---|---|---|---|
| .7 | 338/338 | 338/338 | 181/181 → 182/182 | 18/18 | 400.975s / 401.551s |
| .8 | 346/346 | 346/346 | 182/182 → 183/183 | 18/18 | 406.683s / 376.277s |

四份记录均为 `executed=true`、`reused=false`，失败数 0。pre、post 的树与对应提交树一致，私有 audit 中核对的 tree 和 receipt 与 pre 一致。

以上为批次证据，不替代提交后的完整 gate。

#### 3．作者红绿与变异原件

读取以下文件并与对应提交正文比较。

```powershell
Get-Content -Encoding utf8 "$env:TEMP\R019-7.txt"
Get-Content -Encoding utf8 "$env:TEMP\R019-8.txt"
git show -s --format=%B ff4bf8f
git show -s --format=%B c04399f
```

规范化换行后，两份原始记录均完整包含在对应提交正文中，独立比较结果为 `True`、`True`。

- `.7` 原件包含 `sync4` 改前 6 项失败、exit 1，以及改后失败数 0、exit 0。
- `.8` 原件包含改前 17 项通过、7 项失败，以及最终定向测试通过和两项 M7 变异失败。
- 本轮 Q 使用独立创建的临时副本重复两项 M7 变异，结果与作者报告一致。
- 新增的列表检查变异未被检出，详见 R2-S2。

#### 4．作者完整 gate

读取以下原件。

```powershell
Get-Content -Encoding utf8 "$env:TEMP\R019-c04399f-gate.log"
Get-Content -Encoding utf8 "$env:TEMP\R019-c04399f-gate.time"
```

作者执行命令为：

```powershell
node tools/gate.mjs
```

退出码 0。`.time` 原文如下。

```text
2026-12-30T18:07:10.8189128+08:00 2026-12-30T18:13:09.8587825+08:00 node tools/gate.mjs exit=0 elapsedMs=359008
```

完整 gate 日志原文如下。

```text
gate · RoadBook_2G @ c04399f
[绿] tests 346/346
[绿] receipts 183/183
[绿] cards 18/18
gate = 0
```

HEAD、三项读数、退出码与耗时可对账，满足批准单 600s 预算。

**本轮未独立复跑数分钟完整 gate。** 上述为作者原始文件核验。本轮独立执行的是定向测试、回执验证、变异及临时夹具探针。

#### 5．作者隔离演练

读取 `%TEMP%\R019-8-local.jsonl`，演练根目录为 `%TEMP%\rb019-ran43Z`。

版本记录为 Node 26、DSH `0.4.1-alpha.1`、Codex `0.180.0-alpha.5.1`。作者报告的脚本命令为 `node tools/sync-local.mjs --allow-version`，脚本 exit 0。

独立读取 JSONL 并检查文件、manifest 及 runId，结果如下。

| 迁移 | plan | 首次 apply | 重复 apply | 步骤 exit | 当前文件 / 清单 |
|---|---|---|---|---|---|
| seed → dsh | CREATE | APPLIED | NOOP | 0 / 0 / 0 | 存在 / 存在 |
| dsh → cx | CREATE | APPLIED | NOOP | 0 / 0 / 0 | 存在 / 存在 |
| cx → back | CREATE | APPLIED | NOOP | 0 / 0 / 0 | 不存在 / 不存在 |
| back 回滚 | — | ROLLED_BACK | — | 0 | 不存在 / 不存在 |

第三次 apply 的 runId 与最终 rollback 的 runId 相同。

逐步 `exit` 是 `sync-local.mjs:32–41` 对同进程 `execute()` 调用结果的记录。JSONL 能证明调用结果和最终恢复检查，整个脚本进程的退出码仍按作者报告记录。

#### 6．范围及状态

执行以下命令。

```powershell
git diff --stat 01730f6..HEAD
git diff --stat f458aaf..HEAD
git diff --check 01730f6..HEAD
git diff --check f458aaf..HEAD
git branch --contains ff4bf8f
git tag --contains ff4bf8f
git rev-parse 'v0.17.0^{}'
```

退出码均为 0，关键输出如下。

```text
10 files changed, 448 insertions(+), 80 deletions(-)
13 files changed, 1866 insertions(+)
* feature/R-019-sync
f113d9b0b4fd32aea4d2927afe523129032fbdf8
```

两次 `git diff --check` 和 `git tag --contains ff4bf8f` 均无输出。

范围判断如下。

- `.7`、`.8` 仅修改设计说明、Sync 工具和模块及对应测试，共 10 个文件。
- 完整范围另含 README、首轮审查单及原始实现。
- 未发现修改 `AGENTS.md`、`PROCESS.md`、`STATE.md`、`IDEAS.md`、已批准需求单、门禁、回执 schema、七行插件及预研证据。
- `STATE.md` 裁决区当前需求与下一步均指向 R-019，版本和锚点仍为 v0.17.0。记录区仍停留在批准阶段，后续由主控按流程回写。
- `IDEAS.md` 的 Sync 条目为已直接立项的 active 想法，与批准单一致。
- 本地包含本轮修复的分支只有 `feature/R-019-sync`，未见包含修复提交的 tag。远程状态未查询。

### 八、非目标及未验边界

| 项目 | 核对结论 |
|---|---|
| 后台常驻、自动双向同步、监听、远程及云同步 | 本 diff 未发现新增实现。 |
| 自动调用模型生成回答 | 未发现相应调用。本轮未执行真实续聊。 |
| 默认测试读取真实用户会话 | 定向测试和本轮探针使用临时合成夹具。 |
| 附件、工具、推理、分支和编辑历史保真 | 未新增此类支持。对未知嵌套内容的拒绝仍存在 R2-M4。 |
| 七行插件、新依赖及安装文件 | 未发现改动，未安装第三方依赖。 |
| 旧线程追加、自动删除源会话 | 未发现相应实现。 |
| 跨平台、跨宿主版本保证 | 文档明确 Windows 优先和实验风险。 |
| 发布、合并、打 tag、推送 | 本轮未执行。 |

本轮没有验证断电、强杀、磁盘耗尽、真实 Windows ACL、所有目录重解析点、所有文件系统类型、第三方宿主真实网络流量及真实桌面索引重建。这些事项不能记录为已通过。

### 九、收尾与最终建议

2026-12-30 18:17:03，再次核对工作树、提交及 diff。

```powershell
git diff --check 01730f6..HEAD
git diff --check f458aaf..HEAD
git status --short --branch
git rev-parse HEAD
```

退出码均为 0，真实输出如下。

```text
## feature/R-019-sync
c04399f91a1baab75be1e78bca5c6c815b01cc56
```

仓库工作树保持干净。未修改审查单或其他仓库文件，未暂存、提交、合并、发布或打 tag。独立探针、变异副本及合成夹具保留在 `%TEMP%`，供主控复核。

**建议退回建设，优先处理 R2-M1、R2-M2 的数据保护和恢复问题，再处理 R2-M3–R2-M5。** 同批补齐清理异常组合以及列表缺失的负控。修复后对新 diff 逐项复审，并在拟交付 HEAD 重新执行完整 gate。

当前 `c04399f` 已有符合预算的作者完整 gate 证据，但尚不建议将其作为交付 HEAD，也不建议合并或发布。

must-fix 的最终裁决归人。**验收 5 必须继续保持未关闭，直至人完成真实 DSH 桌面及 Codex 可见性、真实续聊、重启、唯一性和回滚验收并留存证据。**

---

## R-019 第三轮独立复审（2026-12-30）

### 一、结论

**不通过，建议退回继续修复。must-fix 尚未清零：新增阻断项 2 项（R3-M1、R3-M2）。**

本轮使用全新上下文独立复审，未参与需求撰写、实现、修复或前两轮审查；审查推理只使用 DeepSeek，未启动 Codex 编码代理或 `run-codex-r017.js`，未请求外部模型。隔离演练仅按批准单以临时 profile 启动本机 DSH/Codex 可执行文件验证格式与 RPC，未发起模型请求或联网。

| 项目 | 结果 |
|---|---|
| 分支 | `feature/R-019-sync` |
| 待审 HEAD | `5ec182b70bb5a918202bd8bdd62b2dcff0624ea9` |
| 本轮修复范围 | `98e5c48..5ec182b`，两笔提交 |
| 完整审查范围 | `f458aaf..5ec182b` |
| 第二轮 findings | 关闭 4 项（R2-M1、R2-M2、R2-M3、R2-S2）；部分关闭 3 项（R2-M4、R2-M5、R2-S1） |
| 首轮残余项 | M2 关闭；M3、M4、S3、S4 部分关闭；S1 关闭 |
| 本轮新增 findings | must-fix 2，should 3，nit 4 |
| 独立定向测试 | 35/35，exit 0，1614.5371ms |
| 独立回执验证 | 9/9 ok，warn 0，red 0 |
| 作者完整 gate | 原始日志、时间、批次可对账，exit 0，356845ms；**本轮未独立重跑全量 gate** |
| 验收 5 | **未关闭，须人验** |

本轮确认：`guard.mjs` 的 Windows FileStream 共享模式保护真实生效，已有写句柄被拒且修改后的字节可恢复；恢复副本 `.recovery` 与 `.aborted` 可重试；活跃配置物理路径核对覆盖 junction 正反向、祖先/后代及解析失败；`phase` 等多数可选标量已在 rollout、回显、resume、plan、apply 中严格拒绝；锁与临时名的清理错误已聚合；删除 `thread/list` 核对语句的变异现在会被测试检出。

但独立探针仍复现：`thread_settings` 的六个可选字段接受任意嵌套对象/数组，其中一部分在真实 CLI `apply` 中仍写入成功（R3-M1，承接 R2-M4）；`dsh-to-codex` 发布后未复核同 ID 其他代际，竞争窗口下仍返回 `APPLIED` 并留下两个同 ID rollout（R3-M2，承接 R2-M5）。另有残留临时名与 `nlink` 导致补偿/恢复重试失败、清理路径不足等 should 项。

以下 `store.mjs`、`model.mjs`、`guard.mjs`、`native.mjs`、`dsh.mjs` 均位于 `tools/lib/sync/`；时间均为北京时间。

### 二、第二轮 findings 逐项核销

独立证据编号如下：

- T：本轮独立执行 `node --test tools/test/sync*.test.mjs`。
- G：独立 `%TEMP%\rb019-ds3-ef0344\probe-guard.mjs`、`probe-guard2.mjs`，真实 Windows PowerShell + 临时假 `SystemRoot` 可执行文件。
- S：独立 `probe-store.mjs`、`probe-cli.mjs`、`probe-residual-dirs.mjs`，对实际 Sync 模块/CLI 注入文件系统故障与发布竞争。
- M：独立 `probe-model.mjs`、`probe-real-m4.mjs`，真实 CLI 与真实宿主可执行文件，临时 profile。
- I：独立 `probe-isolation.mjs`，环境变量指向临时 home/profile，含真实 CLI `doctor`。
- X：独立 `mutate-r2s2.mjs`，在当前 HEAD 的临时副本中删除/重排 `thread/list` 核对。
- D：独立 `node tools/sync-local.mjs --allow-version`，只写 `%TEMP%`，未触碰真实 profile。
- A：作者 gate 日志、批次 JSON、提交正文、回执及审计文件核对。

| 编号 | 核销 | 实现及测试位置 | 独立证据与判断 |
|---|---|---|---|
| R2-M1 | 关闭 | `guard.mjs:8–16,26–50`，`store.mjs:299–310`，`sync4.test.mjs:194–209,301–314` | G：正常回滚 `ROLLED_BACK`，目标、清单、锁、状态目录全部消失；真实 PowerShell 保护期间进程可见 `during count=1 pid=12956`，600ms 后 `count=0`；打开期间字节 `bytesSame true`，新写句柄 `EBUSY`；已有追加句柄回滚得 `CONFLICT`，目标保留 `native`、清单存在、无 `.held`，写入 `!` 后重试仍 `CONFLICT` 且保留 `native!`；关闭句柄未修改时重试 `ROLLED_BACK`；保护期间新写作 `EBUSY` 且正常回滚 `ROLLED_BACK`；路径含中文、引号、`& $ ( ) ! % ^` 等成功。G 的超时、协议失败、缺 exe 均 `PROTECTION_UNAVAILABLE` 且不删除；异常时 `UNSAFE_PATH` 等见 R3-N1。 |
| R2-M2 | 关闭 | `store.mjs:248–263,271–331`，`sync4.test.mjs:210–239` | A 的 CLI 双故障：`rollback` exit 1，JSON `code=RECOVERY_REQUIRED, primary=EPERM, runId, manifest, file, recovery, held, hint`，`cleanup=[{code:"CONFLICT"}]`（路径细节问题见 R3-N2）；磁盘目标恢复为 `native`、`manifest` 不存在、`recovery` 存在且等于原清单、无 `.held`、锁已释放、原 runId 重试 `ROLLED_BACK`、快照回到基线。apply 双故障：CLI exit 1，`RECOVERY_REQUIRED`、`primary=CONFLICT`、`manifest` 与 `.aborted` 均存在，`.aborted` 内容等于清单摘要，重试 `rollback` exit 0 `ROLLED_BACK`，快照回到基线。 |
| R2-M3 | 关闭 | `tools/sync.mjs:25–52`，`sync5.test.mjs:204–219` | I：活跃 `CODEX_HOME=alias→dst`、候选 `dst`；反向；祖先/后代；活跃/候选含 junction；断链 junction；默认 `.codex`、`.dsh`；不存在的盘符全部得到 `ISOLATION_REQUIRED`；有效不相交目录为 `OK experimental=true`；候选 junction 指向无关目录在隔离检查后仍因 `safe()` 得 `UNSAFE_PATH`。真实 CLI `doctor` 活跃 alias exit 1（107ms，`ISOLATION_REQUIRED`）；有效隔离目录 exit 0（934ms，`experimental=true, dshSymbols=loaded`）。 |
| R2-M4 | 部分关闭 | `model.mjs:34–50,120,131–136,145–148,189–208`，`sync3.test.mjs:80–94`，`sync5.test.mjs:220–234` | M：`phase` 的对象/数组/数字/未知字符串/布尔在 response_item、event 回显、resumed 均 `UNSUPPORTED_CONTENT`；合法 `commentary`、`final_answer`、`null` 及作者真实 rollout 样本均通过。meta、event、resumed 的多数标量负控全部拒绝；真实 CLI `phasebad` 的 plan/apply 均 exit 1 `UNSUPPORTED_CONTENT`、目标为空。**但 `thread_settings` 六个可选字段的对象/数组全部 `ACCEPT`；真实 CLI `tsbad` plan exit 0 `CREATE`、apply exit 0 `APPLIED` count=4、目标文件存在**，见 R3-M1。 |
| R2-M5 | 部分关闭 | `store.mjs:229–239`，`sync4.test.mjs:240–249` | S：DSH 目标在 `.zstd` 的 `linkSync` 前及发布后临时名清理前注入同 ID `session.v4.jsonl`，均 `CONFLICT`，第三方文件保留、自身 `.zstd`/manifest 清除、无成功 manifest；`m5replace` 发布后替换自身文件得到 `RECOVERY_REQUIRED`，替换文件保留、清单保留、后续 rollback `CONFLICT`；同 ID 放在其他 workspace 下也 `CONFLICT`。**`dsh-to-codex` 目标注入同 targetId、不同时间戳的 rollout 时 `apply` 返回 `APPLIED`，目录并存两个同 ID rollout 与成功 manifest**，见 R3-M2。 |
| R2-S1 | 部分关闭 | `store.mjs:134–167,184–193,217–260,332–335`，`tools/sync.mjs:122–148`，`sync4.test.mjs:250–300` | S/CLI：失败路径 exit 1，`HOST_PROTOCOL` 保留，`warnings=["LOCK_RETAINED"]`，`cleanup` 与 `lock` 路径存在；成功路径 exit 0，`APPLIED`，`warnings=["TEMP_RETAINED","LOCK_RETAINED"]`，`temp`、`lock`、`cleanup` 真实存在，文件与清单齐全，手动清理后重试 `NOOP` exit 0。但恢复重放残留临时名、`nlink` 阻断补偿、清理后空 runId 目录仍使 `plan` 失败，见 R3-S1、R3-S2、R3-S3。 |
| R2-S2 | 关闭 | `native.mjs:97–105`，`sync5.test.mjs:187–198` | X：当前 HEAD 临时副本 baseline `tests 10 / pass 10 / fail 0`；删除 `check((await call('thread/list',{})).data.some(t=>t.id === id),'NOT_LISTED');` 后 exit 1，`tests 10 / pass 9 / fail 1`，`Missing expected rejection`（期望 `NOT_LISTED`）。首次与重写 ID 后两次冷读均被新用例覆盖。调用顺序未单独断言，见 R3-N3。 |

### 三、首轮仍部分关闭项核销

| 首轮项 | 核销 | 说明与独立证据 |
|---|---|---|
| M2 | 关闭 | 由 R2-M1、R2-M2 的本轮证据关闭：已有写句柄被拒且保留字节、正常回滚可靠，恢复副本与同 runId 重试可用。 |
| M3 | 部分关闭 | 未提交时解锁失败不再覆盖主错误；提交成功且锁/临时名残留均回传；双故障进入 `RECOVERY_REQUIRED`。但清理/恢复的组合故障仍有 R3-S1、R3-S2、R3-S3。 |
| M4 | 部分关闭 | 原有预置代际检查仍有效；DSH 目标发布后同 ID 检查已补；`dsh-to-codex` 方向仍有 R3-M2。 |
| S1 | 关闭 | R2-M3 的活跃配置物理路径核对已覆盖本轮全部正反向、祖先/后代、默认目录与解析失败测试，真实 CLI 亦拒绝。 |
| S3 | 部分关闭 | 生命周期、多父、嵌套 reason 及 `phase` 已关闭；`thread_settings` 可选字段仍接受未知嵌套内容，见 R3-M1；`meta.source` 的 `false/0/""` 也被接受。 |
| S4 | 部分关闭 | `await`、根目录残留断言、假 RPC 实际调用、M7 两项变异已补；R2-S2 已关闭。R2-S1 的清理/恢复组合测试仍缺，见 R3-S1–S3。 |

已关闭的 M1、M5、M6、M7、S2、S5、N1 未发现回退：T 全部 35 项通过，本轮 diff 只新增 Sync 测试与断言，未删除或放宽原有断言；`native.mjs` 在本轮修复中未改动；原有 M1、M5、M6、M7、S2、S5、N1 测试均随 T 通过；D 的端到端结果与 S5 一致。

### 四、本轮新增 findings

| 编号 | 严重度 | 文件:行号 | 问题 | 独立复现/证据 | 期望修复 |
|---|---|---|---|---|---|
| R3-M1 | must-fix（承接 R2-M4） | `model.mjs:40–50,120,174–178` | `thread_settings` 的 `permission_profile`、`active_permission_profile`、`runtime_workspace_roots`、`collaboration_mode`、`disabled_plugin_ids`、`guardian_retention` 只检查键名，不检查值类型/形状；任意对象或数组被接受并在转换时丢弃。`session_meta.payload.source` 为 `false/0/""` 也被接受。 | M：六个字段分别设为对象或数组，全部 `ACCEPT`；其余已覆盖字段拒绝。真实 CLI：合成 rollout 仅加一条 `thread_settings_applied`，`permission_profile:{attachment:"x"}`，`plan` exit 0 `CREATE`，`apply` exit 0 `APPLIED` count=4，目标出现 `session.v4.jsonl.zstd`。真实样本与合法 `phase` 样本均正常通过。 | 按真实协议验证六个字段的类型、元素类型与允许值；无法确认形状时应拒绝该事件或该字段，不得丢弃未知内容。同时收紧 `meta.source` 的非空字符串检查；补 `thread_settings` 在 model、plan、apply 的快照负控。 |
| R3-M2 | must-fix（承接 R2-M5） | `store.mjs:229–239` | 发布后的同 ID 代际复核仅对 `codex-to-dsh` 的目录做 `readdir` 与 `matching` 检查；`dsh-to-codex` 只核对自身文件 `ino/dev`，不检查同 targetId 的其他 rollout 文件。 | S 的 D4：方向 `dsh-to-codex`，在自身 rollout 的 `linkSync` 前创建 `rollout-1999-01-01T00-00-00-<targetId>.jsonl`。`apply` 返回 `APPLIED`，目录同时存在 `third` 代际、`native` 自身 rollout 与成功 manifest。随后 rollback 只移除自身文件，第三方文件保留。 | 对两个方向统一在发布成功后核对 `matching(target,targetId,...)` 恰好只含本次文件；发现同 ID 代际即补偿本次文件、保留第三方、抛 `CONFLICT`，不留下成功 manifest；补 `dsh-to-codex` 发布前/发布后竞争负控。 |
| R3-S1 | should（承接 R2-M2/R2-S1） | `store.mjs:276–280,24` | 恢复重放分支忽略 `publish(manifest,read(recovery))` 返回的 `{tmp,error}`；若重建清单后临时名清理失败，清单因 `nlink=2` 被 `safe()` 拒绝，后续 rollback 抛裸 `UNSAFE_PATH`，丢失 `TEMP_RETAINED` 与临时名路径。 | S 的 E：先制造双故障留下 `recovery`、无 `manifest`；再令重放清单的临时名删除失败一次。重试 rollback 得 `ERR:UNSAFE_PATH`，目标仍为 `native`，状态目录留下 `manifest.json`、`manifest.json.<uuid>.tmp`、`manifest.json.recovery`；随后 `plan` 为 `UNSAFE_PATH`。 | 检查并处理 `publish` 的残留返回值；将 `TEMP_RETAINED` 与真实路径聚合进恢复错误；在 `nlink` 保护与恢复重放之间给出一致处理，使重试可完成或明确报告残余路径。补此组合测试。 |
| R3-S2 | should（承接 R2-M2/R2-S1） | `store.mjs:223–228,240–247,294–298,24` | 发布目标后临时名删除失败会留下硬链接（目标 `nlink=2`）。此后若身份/代际复核失败，补偿路径中的 `unchanged()` 经 `read(held)` 被 `safe()` 以 `nlink!=1` 拒绝，补偿失败；apply 报 `RECOVERY_REQUIRED`、`committed:false`，但本次目标文件仍留在目标目录，错误无 `held`/`recovery`。 | S 的 F：临时名删除失败一次，并在 `linkSync` 时注入第三方 `session.v4.jsonl`。apply 得 `RECOVERY_REQUIRED`、`primary=CONFLICT`，`cleanup` 含 `TEMP_RETAINED` 与 `{code:"UNSAFE_PATH"}`，`temp` 有值而 `held`/`recovery` 未定义；磁盘仍有第三方、`session.v4.jsonl.zstd`（`native`）、其临时名与 manifest；后续 rollback/plan 受 `nlink=2` 阻断。 | 让已知临时名不阻断自身文件补偿（补偿前清理或允许/识别该已知硬链接），或在无法补偿时明确保留并报告全部路径与 `held`/`recovery`；保证第三方不变、失败路径不遗留未说明的已发布目标。补“临时名清理失败 + 发布后冲突”测试。 |
| R3-S3 | should（承接 R2-S1） | `store.mjs:111–115,250–260,332–335`，`design/sync.md:47,53` | cleanup 只列残留文件，不列其所在的空 `.roadbook-sync/<runId>` 目录。按 cleanup 指引只删除列出的文件后，`plan` 会遍历空 runId 目录并 `load(manifest)`，报 `BAD_BACKUP`，无法恢复后续操作。 | S 的 G：成功 `ROLLED_BACK` 但 recovery 删除失败，`warnings=["RECOVERY_RETAINED"]`，cleanup 指向 `.recovery`；只删除该文件后 `plan` 仍 `BAD_BACKUP`，父 runId 目录为空，删除空目录后才 `CREATE`。S 的 H：apply 因 manifest 临时名删除失败报 `TEMP_RETAINED`，只删除 cleanup 文件后同样 `BAD_BACKUP`，删除空 runId 目录后才恢复。 | 清理失败后尽量移除空 runId 目录；`plan`/加载应跳过或明确报告只有 recovery/空目录的事务残留；cleanup 与文档应包含目录级恢复步骤。补“按 cleanup 清理后再 plan/rollback”测试。 |

#### Nits

| 编号 | 文件:行号 | 问题与证据 | 期望 |
|---|---|---|---|
| R3-N1 | `guard.mjs:19` | 环境变量 `SystemRoot` 未设置时 `path.join` 同步抛 `TypeError [ERR_INVALID_ARG_TYPE]`，而非稳定 `PROTECTION_UNAVAILABLE`；G 的 `unset-systemroot ms 0 err TypeError ... removed false exists true`。Windows 正常环境有 `SystemRoot`，影响有限。 | 缺失或非法 `SystemRoot` 也走 `PROTECTION_UNAVAILABLE`，并保证 rollback 恢复路径返回稳定错误码。 |
| R3-N2 | `store.mjs:181,145,328–329` | 恢复清单的 `linkSync` 失败被 `publish` 统一映射为无 `path` 的 `CONFLICT`；A 的 CLI `cleanup` 仅 `[{code:"CONFLICT"}]`，丢失真实失败路径/原始 `EPERM` 细节。顶层 `manifest`、`recovery`、`held` 仍可用。 | 恢复清单重放失败时保留原始错误码与路径；区分目标发布冲突与清单恢复失败。 |
| R3-N3 | `sync5.test.mjs:187–198`，`native.mjs:97–105` | X 的“将 `thread/resume` 移到 `thread/list` 之前”变异仍 `tests 10 / pass 10 / fail 0`；未断言列表查询先于 resume。删除列表检查会被检出，功能覆盖成立。 | 如需覆盖调用顺序，可在假 RPC 记录调用序列并在测试中断言。 |
| R3-N4 | `tools/sync.mjs:144–147` | CLI 失败信封未输出 `note()` 写入的 `warning` 与 `hint`；1 的失败 JSON 只有 `warnings/cleanup` 与代码默认 `hint`。锁残留提示因此不如成功路径明确。 | 失败信封合并 `warnings`、`warning` 与 `e.hint ?? hints[code]`，保留清理提示。 |

### 五、独立复现与证据

#### 1．起始状态与独立定向测试

2026-12-30 19:12 前执行：

```powershell
git status --short --branch
git rev-parse HEAD
git log --oneline -12
```

输出：工作树干净，分支 `feature/R-019-sync`，HEAD `5ec182b70bb5a918202bd8bdd62b2dcff0624ea9`，顶部两笔为 `5ec182b`、`1ea7163`。

T：

```powershell
node --test tools/test/sync*.test.mjs
```

退出码 0，真实输出：

```text
ℹ tests 35
ℹ suites 0
ℹ pass 35
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1614.5371
```

Node 为 `v26.13.0`，Windows PowerShell 为 `5.1.26100.10248`。

#### 2．G：guard 真实子进程与异常路径

探针保留于 `%TEMP%\rb019-ds3-ef0344\probe-guard.mjs`、`probe-guard2.mjs`，各自 exit 0；G 使用真实 `tools/lib/sync/guard.mjs`，仅对 `fs` 做故障注入，或把临时假 `SystemRoot` 下的“powershell.exe”替换为临时编译的挂起/立即退出可执行文件以模拟保护进程异常。关键原文：

```text
normal-rollback ROLLED_BACK file? false manifest? false lock? false stateDir? false
direct bytesSame true newWrite EBUSY existsAfter false during count=1 pid=12956
special-path seenSame true existsAfter false
writer-open code CONFLICT targetExists true content native manifest? true held 0 lock? false
writer-modified code CONFLICT targetExists true content native! manifest? true
writer-close-retry first CONFLICT second ROLLED_BACK file? false manifest? false
newwriter-rollback writeErr EBUSY status ROLLED_BACK file? false manifest? false
reuse g1? false g2? false throwErr EPERM afterThrowWrite c!
procs after 600ms count=0
procs final count=0
```

```text
unset-systemroot ms 0 err {"name":"TypeError","code":"ERR_INVALID_ARG_TYPE",...} removed false exists true
missing-systemroot ms 2 err {"code":"PROTECTION_UNAVAILABLE"} removed false exists true
missing-exe ms 1 err {"code":"PROTECTION_UNAVAILABLE"} removed false exists true
protocol-exit ms 42 err {"code":"PROTECTION_UNAVAILABLE"} removed false exists true
timeout ms 10025 during count=1 pid=13012 after count=0 err {"code":"PROTECTION_UNAVAILABLE"} removed false exists true
```

保护进程打开期间真实存在（`during count=1`），超时后已无残留进程，回调均未执行、隔离文件仍在。

#### 3．S：恢复副本、清理聚合、发布竞争与新问题

探针保留于 `%TEMP%\rb019-ds3-ef0344\probe-store.mjs`、`probe-cli.mjs`、`probe-residual-dirs.mjs`，各自 exit 0。关键原文：

```text
A.rollback-double-fault exit 1 {"ok":false,...,"code":"RECOVERY_REQUIRED","primary":"EPERM","cleanup":[{"code":"CONFLICT"}],"recovery":"...manifest.json.recovery","held":"...held","manifest":"...manifest.json","file":"...session.v4.jsonl.zstd","runId":"...","committed":false,"hint":"保全 .held 和清单，检查原路径及权限后人工恢复"}
A.disk targetContent native manifest? false recovery? true recoveryEqualsManifest true held [] lock? false
A.retry {"status":"ROLLED_BACK",...} baselineRestored true stateDir? false
B.apply-abort error {"code":"RECOVERY_REQUIRED","primary":"CONFLICT",...,"recovery":"...manifest.json.aborted","cleanup":[{"code":"EPERM","file":"...manifest.json"}]}
B.disk manifest? true aborted? true abortedEqualsSha true
B.retry-rollback {"status":"ROLLED_BACK",...} baselineRestored true stateDir? false
C.failure {"code":"HOST_PROTOCOL",...,"warnings":["LOCK_RETAINED"],"cleanup":[{"warning":"LOCK_RETAINED",...}],"lock":"..."} lockExists true
C.success {"status":"APPLIED","warning":"LOCK_RETAINED","warnings":["TEMP_RETAINED","LOCK_RETAINED"],"cleanup":[...,...],"temp":"...","lock":"...","file":"...","manifest":"..."} exists { temp: true, lock: true, file: true, manifest: true }
C.retry NOOP
D1.dsh-before-link ERR:CONFLICT [["session.v4.jsonl","third"],["unrelated","keep"]] manifest? false locks? false
D2.dsh-after-link ERR:CONFLICT [["session.v4.jsonl","third"],["unrelated","keep"]] state? false
D3.replace-after-link ERR:RECOVERY_REQUIRED primary CONFLICT files [["manifest.json",...],["session.v4.jsonl.zstd","replaced"],["unrelated","keep"]]
D3.rollback ERR CONFLICT
D4.codex-sibling-race APPLIED files [["manifest.json",...],["rollout-1999-01-01T00-00-00-<targetId>.jsonl","third"],["rollout-2026-12-30T11-21-02-<targetId>.jsonl","native"],["unrelated","keep"]] manifest? true
D5.dsh-other-workspace ERR:CONFLICT ... otherworkspace\...\session.v4.jsonl.zstd preserved
E.after-double-fault RECOVERY_REQUIRED manifest? false recovery? true target? true state ["manifest.json.recovery"]
E.retry ERR:UNSAFE_PATH stateDir? true stateList ["manifest.json","manifest.json.<uuid>.tmp","manifest.json.recovery"]
E.plan-after ERR UNSAFE_PATH
F.error code RECOVERY_REQUIRED keys code,primary,runId,manifest,file,cleanup,temp,held,recovery cleanup [{"warning":"TEMP_RETAINED",...},{"code":"UNSAFE_PATH"}] temp ... warnings undefined
F.disk files ["session.v4.jsonl","session.v4.jsonl.zstd","session.v4.jsonl.zstd.<uuid>.tmp"] manifestDir? true
G.rollback ROLLED_BACK warnings ["RECOVERY_RETAINED"] cleanup [...] recovery? true state? true target? false
G.plan ERR BAD_BACKUP
G.rollback2 ERR CONFLICT manifest? true recovery? true
H.apply TEMP_RETAINED temp ... cleanup [{"warning":"TEMP_RETAINED",...}]
H.plan ERR BAD_BACKUP
```

`probe-residual-dirs.mjs` 进一步确认：

```text
G.rollback ROLLED_BACK ... cleanupExists [ true ]
G.after-remove-recovery plan ERR BAD_BACKUP
G.parentStillExists true listing []
G.after-remove-empty-dir plan CREATE
H.after-remove-temp plan ERR BAD_BACKUP
H.parentStillExists true listing []
H.after-remove-empty-dir plan CREATE
```

CLI 独立探针关键原文：

```text
1.failure exit 1 {"ok":false,"code":"HOST_PROTOCOL","committed":false,...,"warnings":["LOCK_RETAINED"],"cleanup":[{"warning":"LOCK_RETAINED",...,"code":"EPERM"}],"lock":"..."} lockExists true
1.success exit 0 {"ok":true,"status":"APPLIED","warning":"LOCK_RETAINED","warnings":["TEMP_RETAINED","LOCK_RETAINED"],"cleanup":[...],"temp":"...","lock":"...","file":"...","manifest":"..."} exists { temp: true, lock: true, file: true, manifest: true }
1.noop exit 0 {"ok":true,"status":"NOOP",...}
2.apply-abort exit 1 {"ok":false,"code":"RECOVERY_REQUIRED","primary":"CONFLICT","committed":false,"cleanup":[{"code":"EPERM","file":"...manifest.json"}],"recovery":"...manifest.json.aborted",...}
2.rollback-retry exit 0 {"ok":true,"status":"ROLLED_BACK",...} dstFilesAfter []
```

#### 4．M：模型验证与真实 CLI

`probe-model.mjs` 每行 exit 0，关键原文：

```text
real-sample rollout-2026-12-30T10-40-22-edac56b0-4346-4d26-8c3e-a781c9d9ab47.jsonl edac56b0-4346-4d26-8c3e-a781c9d9ab47 4 [...]
phase {"attachment":"x"} response REJECT:UNSUPPORTED_CONTENT echo REJECT:UNSUPPORTED_CONTENT resumed REJECT:UNSUPPORTED_CONTENT
phase [] ... REJECT:UNSUPPORTED_CONTENT (echo/resumed 同)
phase 42 ... REJECT:UNSUPPORTED_CONTENT
phase "unknown" ... REJECT:UNSUPPORTED_CONTENT
phase true ... REJECT:UNSUPPORTED_CONTENT
phase "commentary" ... ACCEPT (echo/resumed 同)
phase "final_answer" ... ACCEPT
phase null ... ACCEPT
thread_settings-field permission_profile object ACCEPT array ACCEPT
thread_settings-field active_permission_profile object ACCEPT array ACCEPT
thread_settings-field runtime_workspace_roots object ACCEPT array ACCEPT
thread_settings-field collaboration_mode object ACCEPT array ACCEPT
thread_settings-field disabled_plugin_ids object ACCEPT array ACCEPT
thread_settings-field guardian_retention object ACCEPT array ACCEPT
execute bad-phase plan ERR UNSUPPORTED_CONTENT dst= []
execute bad-phase apply ERR UNSUPPORTED_CONTENT dst= []
execute bad-thread-settings plan OK CREATE dst= []
execute bad-thread-settings apply OK APPLIED dst= [".roadbook-sync","sessions",...,"session.v4.jsonl.zstd"]
execute real-sample plan OK CREATE 4 user,assistant,user,assistant
```

`probe-real-m4.mjs` 使用真实 DSH/Codex 可执行文件和临时 profile，关键原文：

```text
valid plan exit 0 ms 1167 ok true status CREATE count 4 dstFiles []
valid apply exit 0 ms 1652 ok true status APPLIED count 4 dstFiles [...,"session.v4.jsonl.zstd"]
phasebad plan exit 1 ms 906 ok false code UNSUPPORTED_CONTENT dstFiles []
phasebad apply exit 1 ms 825 ok false code UNSUPPORTED_CONTENT dstFiles []
tsbad plan exit 0 ms 1107 ok true status CREATE count 4 dstFiles []
tsbad apply exit 0 ms 1640 ok true status APPLIED count 4 dstFiles [...,"session.v4.jsonl.zstd"]
```

另确认 `codexLog` 对 `session_meta.payload.source` 为 `false`、`0`、`""` 的样本均 `ACCEPT`，`{}` 为 `REJECT:UNSUPPORTED_CONTENT`。

#### 5．I：活跃配置物理路径

`probe-isolation.mjs` exit 0，关键原文：

```text
01 baseline active defaults OK experimental=true roots=false
02 active CODEX_HOME alias->dst, target dst ERR ISOLATION_REQUIRED
03 active CODEX_HOME dst, target alias->dst ERR ISOLATION_REQUIRED
04 active CODEX_HOME alias->anc, target desc ERR ISOLATION_REQUIRED
05 active CODEX_HOME anc, target alias->desc ERR ISOLATION_REQUIRED
06 active CODEX_HOME anc/child, target anc ERR ISOLATION_REQUIRED
07 active CODEX_HOME anc, target anc/child ERR ISOLATION_REQUIRED
08 active CODEX_HOME dangling, target dst ERR ISOLATION_REQUIRED
08b candidate dangling, active defaults ERR ISOLATION_REQUIRED
09 active default .codex, target home/.codex/sub ERR ISOLATION_REQUIRED
10 active default .dsh, target home/.dsh ERR ISOLATION_REQUIRED
11 active nonexistent drive path ERR ISOLATION_REQUIRED
12 active CODEX_HOME dst, target dst/child ERR ISOLATION_REQUIRED
13 active CODEX_HOME dst/child, target dst ERR ISOLATION_REQUIRED
14 active DSH_HOME src, target dst ERR ISOLATION_REQUIRED
15 target alias->unrelated other ERR UNSAFE_PATH
16 valid disjoint OK experimental=true roots=false
17 real CLI doctor active alias exit 1 ms 107 code ISOLATION_REQUIRED ok false experimental false
18 real CLI doctor valid disjoint exit 0 ms 934 code undefined ok true experimental true versions {"node":"26","dsh":"0.4.1-alpha.1","codex":"0.180.0-alpha.5.1"} dshSymbols loaded rootsConfirmed false
```

#### 6．X：R2-S2 变异

```powershell
node "$env:TEMP\rb019-ds3-ef0344\mutate-r2s2.mjs"
```

退出码 0，关键原文：

```text
baseline exit 0
ℹ tests 10
ℹ pass 10
ℹ fail 0
stmt occurrences 1
delete-list-check exit 1
✖ S4 actual adapter with early completed, rewritten cold home, helper failures (...)
ℹ tests 10
ℹ pass 9
ℹ fail 1
  AssertionError [ERR_ASSERTION]: Missing expected rejection.
    expected: { code: 'NOT_LISTED' },
pair occurrences 1
reorder-resume-before-list exit 0
ℹ tests 10
ℹ pass 10
ℹ fail 0
```

#### 7．D：独立隔离演练

```powershell
node tools/sync-local.mjs --allow-version > "$env:TEMP\rb019-ds3-ef0344\local-drill.jsonl"
```

退出码 0，墙钟 11332ms；新建隔离根 `%TEMP%\rb019-L5ZbIs`。步骤为三组 `plan CREATE / apply APPLIED / apply NOOP` 加最终 `rollback ROLLED_BACK`，每步 exit 0；最终回滚 runId `09448ce8-2f32-4677-9cbc-85ccf4bb95f7`，回滚后目标文件、manifest、状态目录均不存在（`fileExists=False manifestExists=False stateDirExists=False`）。演练只使用临时目录，未触碰真实 profile，未发起模型请求。

### 六、回归与反向检查

1. **测试与断言未被削弱**：本轮 `98e5c48..HEAD` 的测试改动为新增；35 项 Sync 测试全部通过。`sync5.test.mjs:13–26` 增加临时 home 环境隔离，避免读取真实配置，未删除原有断言；`native.mjs` 在本轮未改。作者 `tools/test` 总计 356 项的证据来自 gate 日志，本轮独立执行的是 35 项 Sync 定向测试。
2. **guard 子进程真实行为**：G 使用真实 `guard.mjs`、真实 Windows PowerShell 与真实文件共享语义；验证已有写句柄拒绝、新写句柄拒绝、保护期间进程存在、正常释放、回调异常释放、超时 10s 杀进程、协议异常/缺 exe 拒绝、无残留进程、特殊路径和字节不变。未验证外部强杀保护进程、内存映射写入、恶意替换隔离路径；设计说明已披露。
3. **新测试的实际负控**：R2-M1 的 `new writer` 测试在真实保护进程中执行 `appendFileSync` 并断言拒绝；删除保护实现会使该测试失败。R2-S2 删除列表检查的变异已在当前 HEAD 副本实测失败。R2-M4 的 `phase` 负控与真实 CLI 拒绝均已重复；`thread_settings` 未被任何现有负控覆盖，因此 R3-M1 漏检。
4. **测试假阳性/绕过**：`sync5` 的假 RPC 测试确实以子进程运行 `app-server`、生成 rollout 并在首次和重写 ID 后冷读；删除列表检查会被 `sync5.test.mjs:187–198` 检出。未发现把真实行为替换为硬编码结果的新测试分支。`thread_settings` 仅有正向样本通过，缺少负控，导致损坏内容被接受。
5. **Windows 平台边界**：硬链接原子发布、文件共享保护、`nlink` 约束均依赖 NTFS/本机 Windows 语义；本轮只实测本机 NTFS 临时目录。非 Windows、FAT/网络文件系统、真实 ACL 注入、断电/强杀、磁盘耗尽、跨卷未验证。新增 R3-S1/R3-S2 正来自 `nlink` 与残留临时名的交互。
6. **文档**：`design/sync.md` 已描述 guard、物理路径核对、`.recovery`、`.aborted` 与清理警告；但第 47 行“目标链接创建后还要确认……同 ID 代际”对 `dsh-to-codex` 并不完整（R3-M2），第 53 行“按 cleanup 列出的路径逐项核查”对空 runId 目录不足（R3-S3）。README 在本轮修复中未改。
7. **既有功能不回退**：35/35 通过，D 的三向迁移与回滚成功；`docs/reviews/R-019.md`、`docs/specs/R-019.md`、`STATE.md`、`IDEAS.md`、gate/回执 schema 未在本轮修复中修改。

### 七、验收 1–7 核对

| 验收 | 结论 | 证据及剩余条件 |
|---|---|---|
| 1．入口、诊断与路径边界 | 部分满足 | CLI 参数、依赖/版本、JSON、能力边界与真实 doctor 已验证；活跃配置物理路径别名已关闭（R2-M3）。真实桌面后端仍未确认，按设计只报告 `rootsConfirmed=false`。 |
| 2．只读预演与支持范围 | **未通过** | 有效样本 `plan`/`apply` 为 `CREATE`/`APPLIED`；`phase` 等负控零写入；但 `thread_settings` 未知嵌套内容仍被接受并可真实写入（R3-M1），违反“不支持内容 fail-closed / 不丢内容”。 |
| 3．双向格式转换 | 部分满足 | D 的三向真实隔离演练成功；假 RPC 两次冷读与删列表变异均已验证；真实合法样本通过。`thread_settings` 残余影响转换严格性（R3-M1）；真实桌面可见性仍属验收 5。 |
| 4．写入事务、备份、幂等与回滚 | **未通过** | R2-M1/R2-M2/R2-M3 关闭；DSH 目标发布后同 ID 竞争已拒绝并补偿（R2-M5 部分）。但 `dsh-to-codex` 仍可报告 `APPLIED` 并并存同 ID 代际（R3-M2），使“不产生重复会话”不成立。 |
| 5．真实宿主可用性与人验收 | **未关闭** | 真实 DSH 桌面与 Codex 可见性、两端真实续聊、重启后可见、实际 cwd、唯一性、真实宿主场景回滚均未执行；本轮不因代码修复关闭。 |
| 6．版本漂移与错误边界 | 部分满足 | `--allow-version` 活跃目录别名、断链、祖先/后代与默认目录拒绝已验证；`phase` 等拒绝已实测。`thread_settings` 仍接受损坏内容（R3-M1），`dsh-to-codex` 同 ID 竞争未拒绝（R3-M2）。 |
| 7．测试、文档与边界 | 部分满足 | 独立 35/35；作者 gate 356/356（原始日志）；测试覆盖明显补强；无 gate/schema/七行插件改动。缺少 R3-M1–R3-M2、R3-S1–R3-S3 的负控，文档对新边界的描述仍不充分。 |

**验收 5 的人验门槛未变**：真实 DSH 桌面能发现并使用目标 profile、Codex 真实列表含 targetId、工作目录正确、两端仅一条匹配会话、两端各完成至少一次真实问答并恢复前文、重启后仍可见、真实宿主打开关闭及索引重建后重复 `apply` 不产生重复、未续聊副本可回滚而已续聊/已修改副本稳定拒绝。以上须由人使用明确同意的一次性测试环境留证；任一端不可见、不能续聊或原数据受损即判未通过。

### 八、回执、范围与作者证据核对

1. **范围**：`git diff --name-status 98e5c48..HEAD` 仅 8 个文件：`design/sync.md`、`tools/lib/sync/guard.mjs`、`model.mjs`、`store.mjs`、`tools/sync.mjs`、`tools/test/sync{3,4,5}.test.mjs`；`git diff --name-status f458aaf..HEAD` 为 14 个文件。`git diff --check` 两次均无输出；工作树干净，HEAD 未变。
2. **独立回执**：`node tools/receipt.mjs verify --range f458aaf..HEAD --json` exit 0，摘要 `{"ok":9,"warn":0,"red":0,"total":9}`；9 笔均为 `level:"ok"`、`problems:[]`，Card 均属 R-019，Batch 从 `.3` 至 `.11` 连续。两笔修复的父提交、Tree、Scope-Sha 与回执字段由 `git log`/`git show` 核对一致。
3. **作者完整 gate**：读取 `%TEMP%\R019-5ec182b-gate.log` 与 `.time`：

```text
gate · RoadBook_2G @ 5ec182b
[绿] tests 356/356
[绿] receipts 186/186
[绿] cards 18/18
gate = 0
```

```text
2026-12-30T18:52:54.0059722+08:00 2026-12-30T18:58:50.8833102+08:00 node tools/gate.mjs exit=0 elapsedMs=356845
```

提交时间分别为 18:33:20、18:46:25，gate 在其后；日志与 `5ec182b` 对账一致，满足 600s 预算。**本轮未独立重跑全量 gate**，上述为作者原件核验。

4. **作者批次 JSON**：`.10` pre/post 为 353/353 测试、回执 184→185、cards 18/18，pre/post tree 均为 `c2d4d8e5…`（等于 `1ea7163` 树）；`.11` pre/post 为 356/356 测试、回执 185→186，tree 均为 `4dffc899…`（等于 `5ec182b` 树）；4 份均 `executed=true`、`reused=false`、失败数 0。私有 audit 文件存在且 `checks.ok=true`、passed 353/356、failed 0。提交回执 trailer 分别为 `batch=full;tests=353/353;receipts=184/184` 与 `batch=full;tests=356/356;receipts=185/185`。
5. **红绿原件**：规范化换行后，`R019-10.txt` 完整包含于 `1ea7163` 提交正文，`R019-11.txt` 完整包含于 `5ec182b` 提交正文。`.11` 正文的红绿记录包含删除列表检查在修复前 `exit=0`、修复后 `exit=1`（`pass 9 / fail 1`），与本轮 X 的独立结果一致。
6. **作者隔离演练**：`%TEMP%\R019-11-local.jsonl` 根 `%TEMP%\rb019-Cze0TA`，十步 exit 均为 0，三组 `CREATE/APPLIED/NOOP` 及最终 `ROLLED_BACK`；`back` 下无文件残留。本轮独立 D 结果一致且回滚后状态目录不存在。

### 九、未验边界

- 未执行真实 DSH 桌面/Codex 可见性、真实续聊、重启后可见、真实宿主索引重建，验收 5 不得记录为通过。
- 未独立重跑 356 项全量 gate；只独立运行 35 项 Sync 定向测试、回执范围验证、隔离演练与探针。
- guard 的超时/协议异常通过临时假 `SystemRoot` 可执行文件模拟，未在真实保护进程运行中外部强杀；未测试内存映射写入、恶意替换隔离路径、FAT/网络文件系统、真实 ACL、断电、磁盘耗尽。
- `thread_settings` 在作者真实 Codex rollout 样本中未出现；R3-M1 证明的是任意嵌套值被接受并丢弃，具体合法形状仍需按真实协议确认后验证，无法确认应 fail-closed。
- `dsh-to-codex` 的同 ID 竞争注入为 store 层临时夹具；未涉及真实 Codex 列表/写入宿主，但触发的是实际事务代码路径。
- 未验证远程状态、合并/发布/标签；未推送。

### 十、最终建议

**建议退回建设，不进入交付 HEAD。** 当前 `5ec182b` 有作者完整 gate 证据（356/356，exit 0），但本轮独立复审仍发现两项 must-fix：

1. **R3-M1**：为 `thread_settings` 六个可选值补上类型/形状校验（无法确认合法形状则拒绝该事件/字段），并收紧 `meta.source`；补 rollout、事件回显、resume、plan、apply 的嵌套负控，确保目标零写入。
2. **R3-M2**：对 `dsh-to-codex` 发布后复核同 targetId 代际，发现竞争时只补偿本次文件、保留第三方、不报告 `APPLIED`、不留下成功 manifest；补发布前后竞争测试。

同批建议处理 R3-S1–R3-S3（临时名与 `nlink`、恢复重放残留、空 runId 目录清理）和 N1–N4，并在新 HEAD 上重新执行完整 gate、由独立上下文复审。修复后再决定是否进入交付；`rollback` 与 `guard` 的正常路径以及 R2-M1/M2/M3/S2 关闭结论可保留，但不得以作者现有 gate 替代新 HEAD 的复跑。

**验收 5 必须继续保持未关闭，直至人完成真实 DSH 桌面及 Codex 可见性、真实续聊、重启、唯一性和真实场景回滚验收并留存命令、版本、日志与证据。** 合并、发布、打 tag、删除数据仍由人裁决。

本轮未修改仓库任何文件，未暂存、提交、合并、发布或打 tag；工作树保持干净。独立探针及临时结果保留在 `%TEMP%\rb019-ds3-ef0344`、`%TEMP%\rb019-ds3-*`、`%TEMP%\rb019-L5ZbIs`，供主控复核。

---

## R-019 第四轮独立复审（2026-12-30）

### 一、结论

**有条件通过；本轮 must-fix 清零，第三轮 findings（R3-M1–M2、S1–S3、N1–N4）全部关闭。** 条件为：验收 5 仍须人验；R4-S1、R4-S2 两项 should 与 R4-N1 一项 nit 请主控/人裁决或修复；如据此再改代码，新 HEAD 须重跑完整 gate（时间预算余量需留意）。

本轮使用全新上下文独立复审，未参与需求撰写、实现、修复或前三轮审查；审查推理只使用 DeepSeek，未启动 Codex 编码代理或 `run-codex-r017.js`，未请求外部模型。为核对协议形状，在 `%TEMP%` 用本机 Codex 0.180.0-alpha.5.1 的 `app-server generate-json-schema --experimental` 生成 JSON Schema（exit 0，501 个文件，仅写临时目录）；隔离演练仅以临时 profile 启动本机 DSH/Codex 可执行文件，未发起模型请求或联网。

| 项目 | 结果 |
|---|---|
| 分支 | `feature/R-019-sync` |
| 待审 HEAD | `25b1eba9e26c4b2f37359ff235098b5e629da327`（R-019.13） |
| 父提交 | `77f2f97216ae5e002d0d5cd815718bc589f182e4`（R-019.12 第三轮审查入库） |
| 本轮修复范围 | `77f2f97..25b1eba`，一笔，9 个文件 |
| 完整审查范围 | `f458aaf..25b1eba` |
| 第三轮 findings | **9/9 关闭**（R3-M1、R3-M2、R3-S1、R3-S2、R3-S3、R3-N1、R3-N2、R3-N3、R3-N4） |
| 本轮新增 findings | must-fix **0**；should **2**（R4-S1、R4-S2）；nit **1**（R4-N1） |
| 独立定向测试 | **49/49，exit 0，1922.9638ms** |
| 独立回执验证 | 11/11 ok，warn 0，red 0（`f458aaf..HEAD`） |
| 作者完整 gate | 原始日志/时间/批次可对账，exit 0，**526225ms**；本轮未独立重跑全量 gate |
| 验收 5 | **未关闭，须人验** |

本轮确认：`thread_settings` 六个可选字段与 `meta.source` 已在 model、事件回显、resumed、plan、apply 中严格校验；独立扫描 9 份真实隔离演练 rollout（**9/9 均含 `thread_settings_applied`**）全部通过，真实 CLI 合法样本 `apply` 成功，畸形样本与畸形 `source` 均 exit 1 `UNSUPPORTED_CONTENT` 且目标零写入。发布后同 ID 代际复核对两个方向统一，`dsh-to-codex` 在发布前、link 后、临时名清理前三个竞争窗口均 `CONFLICT`，第三方保留、自身补偿、无成功 manifest。恢复重放残留、临时名 `nlink` 补偿、清理目录项、`SystemRoot` 稳定码、恢复错误原始码/路径、CLI 失败信封、`thread/list` 先于 `thread/resume` 的断言均已独立复现通过。

仍有两项非阻断 should：极端双重清理故障下 apply 的 `.aborted` 标记仍会被 manifest 临时硬链接的 `nlink=2` 阻断，导致文档所述“重试 rollback 清理中止记录”不可用（R4-S1）；本机 Codex schema 已定义的 `project_roots`/`unknown` 特殊路径及 `SessionSource` 对象形态仍被拒绝（R4-S2，属 fail-closed 兼容性收缩，实际 9 份真实样本未触发）。另见 `plan` 在 `TEMP_RETAINED` 后的错误码一致性 nit（R4-N1）。

以下 `store.mjs`、`model.mjs`、`guard.mjs`、`native.mjs`、`dsh.mjs` 均位于 `tools/lib/sync/`；时间均为北京时间。

### 二、第三轮 findings 逐项核销

独立证据编号如下：

- T：本轮独立执行 `node --test tools/test/sync*.test.mjs`。
- M：独立 `%TEMP%\rb019-ds4-c2af1b\probe-model4.mjs`（真实样本、model 负控、假宿主 execute、真实 CLI）与本机生成的 Codex app-server JSON Schema。
- S：独立 `probe-store4.mjs`、`probe-extra4.mjs`，对实际 Sync 模块/CLI 注入文件系统故障与发布竞争。
- G：独立 `probe-guard4.mjs`，真实 Windows PowerShell 与临时 `SystemRoot` 异常值。
- X：独立 `mutate4.mjs`，在当前 HEAD 的临时副本逐项移除/改写生产代码并运行对应测试。
- D：独立 `node tools/sync-local.mjs --allow-version`，只写 `%TEMP%`，未触碰真实 profile。
- A：作者 gate 日志、批次 JSON、提交正文、回执、审计文件与演练日志核对。

| 编号 | 核销 | 实现及测试位置 | 独立证据与判断 |
|---|---|---|---|
| R3-M1 | 关闭 | `model.mjs:51–138,174–178,209–212,266–270`，`sync3.test.mjs:96–166`，`sync5.test.mjs:240–290` | M：独立扫描 `%TEMP%\rb019-*` 下 9 份真实隔离演练 rollout，**9/9 `codexLog` 通过，且 9/9 含 `thread_settings_applied`**，形状为 `permission_profile.type=managed`、`file_system.type=restricted`、`network=restricted` 等；真实 CLI 合法样本 plan exit 0 `CREATE`、apply exit 0 `APPLIED` count=2，目标出现 `session.v4.jsonl.zstd`。六个字段的非法值（对象、非合法数组、字符串、数字、布尔等）及各类嵌套畸形全部 `UNSUPPORTED_CONTENT`；`meta.source` 的 `false/0/""/null/{}/[]/bogus` 全部拒绝；合法 `cli,vscode,exec,appServer,app_server,unknown,memory_consolidation` 及合法 `phase` 均通过。真实 CLI 畸形 `permission_profile` 与畸形 `source` 的 plan/apply 均 exit 1 `UNSUPPORTED_CONTENT`、目标为空；假宿主 execute 同样零写入。X：移除 `threadSettings(p.thread_settings)` 或 source 检查，`sync3.test.mjs` 均 exit 1（pass 6 / fail 1）。**注：协议合法但未支持的特殊路径/source 形态被拒，另列 R4-S2，不影响本项所要求的畸形拒绝与真实样本通过。** |
| R3-M2 | 关闭 | `store.mjs:41–66,287–299`，`sync4.test.mjs:317–335` | S：`dsh-to-codex` 在发布前、自身 `linkSync` 之后、目标临时名清理前三个窗口注入同 targetId 的 `rollout-1999-01-01T00-00-00-<id>.jsonl`，三者均 `ERR:CONFLICT`；第三方文件内容 `third` 保留、自身 rollout 不存在、目录只余第三方与 `unrelated`、无 `.roadbook-sync`、无锁。DSH 目标同 ID 竞争仍 `CONFLICT` 且第三方保留。X：把发布后 `matching` 检查限回仅 `codex-to-dsh`，`sync4.test.mjs` exit 1（pass 29 / fail 2，两个 R3-M2 用例失败）。 |
| R3-S1 | 关闭 | `store.mjs:350–384,24`，`sync4.test.mjs:340–381` | S：构造仅 `manifest.json.recovery` 的恢复状态；临时名删除失败一次时 rollback `ROLLED_BACK`，目标、清单、状态目录清除、快照回基线；持续失败时 rollback 抛 `RECOVERY_REQUIRED`，`primary=EPERM`、`warnings=["TEMP_RETAINED"]`、`temp` 与 `recovery` 及 cleanup 路径真实存在、`held=null`、manifest 路径存在；解除故障后原 runId 重试 `ROLLED_BACK`，状态目录移除。恢复重放 `linkSync` 原始 `EPERM` 的 cleanup 指向 manifest（N2 证据同见下）。X：移除重放残留处理或 manifest 临时名清理分支，`sync4.test.mjs` exit 1（pass 29 / fail 2）。 |
| R3-S2 | 关闭 | `store.mjs:176–205,299–316,394–405`，`sync4.test.mjs:382–431` | S：临时名删除失败一次 + 发布后出现第三方同 ID 文件时，apply `CONFLICT`，第三方保留、自身文件与清单清除、状态目录不存在；持续失败时 apply `RECOVERY_REQUIRED`，`primary=CONFLICT`、`warnings=["TEMP_RETAINED"]`、`temp`/`recovery` 存在、`held=null`、cleanup 的临时名路径存在；磁盘为目标自身 `.zstd`、第三方、临时名与 manifest；解除故障后原 runId rollback `ROLLED_BACK`，自身与临时名清除、第三方保留、状态目录移除。另验证成功 `APPLIED` 且 `TEMP_RETAINED`（`nlinkFile=2`、`nlinkTemp=2`）后 rollback 可自动清理自身临时名并 `ROLLED_BACK`。X：禁用目标 `nlink>1` 处理，`sync4.test.mjs` exit 1（pass 29 / fail 2）。 |
| R3-S3 | 关闭 | `store.mjs:122–137,170–175,333–334,450–456`，`sync4.test.mjs:433–474` | S：成功 rollback 但 recovery 删除失败：`ROLLED_BACK`、`warnings=["RECOVERY_RETAINED"]`，cleanup 同时含 recovery 文件与 `{directory:true, code:"DIRECTORY_RETAINED"}` 的 runId 目录项；只删 recovery 文件后 `plan` 已 `CREATE`（目录仍在），删除空目录后仍 `CREATE`，对空目录 runId 的 rollback 为 `BAD_BACKUP`。apply 因 manifest 临时名删除失败：`TEMP_RETAINED`，cleanup 含临时名与目录项；只删临时名后 `plan` 已 `CREATE`；空 runId 目录 `plan` 为 `CREATE`，未知残留文件 `plan` 为 `BAD_BACKUP`。X：移除 plan 残留跳过逻辑，`sync4.test.mjs` exit 1（pass 29 / fail 2）。 |
| R3-N1 | 关闭 | `guard.mjs:18–25,33`，`sync4.test.mjs:475–493` | G：`SystemRoot` 为 undefined、空串、相对路径、不存在绝对路径时 `protectedDelete` 均 `PROTECTION_UNAVAILABLE`，文件保留、回调未执行；有效 root 时正常删除。apply 后删除 `SystemRoot`，rollback `PROTECTION_UNAVAILABLE`，目标仍 `native`、manifest 存在、快照不变；恢复 `SystemRoot` 后同 runId rollback `ROLLED_BACK`。X：移除 `powershell()` 校验，`sync4.test.mjs` exit 1（pass 30 / fail 1）。 |
| R3-N2 | 关闭 | `store.mjs:325–327,353–367,430–446`，`sync4.test.mjs:494–530` | S：rollback 中 `.held` 删除与 manifest 重建 `linkSync` 双故障：`RECOVERY_REQUIRED`、`primary=EPERM`、`recovery` 与目标恢复、`cleanup` 含 `{code:"EPERM",file:manifest}`；恢复重放 manifest `linkSync` 失败：`primary=EPERM`、`cleanup` 含 manifest 原始 `EPERM` 路径、`recovery`/manifest 保留、目标仍 `native`；原 runId 重试 `ROLLED_BACK`。X：将恢复重放与补偿中 manifest 发布改回冲突映射，`sync4.test.mjs` exit 1（pass 29 / fail 2）。 |
| R3-N3 | 关闭 | `native.mjs:97–105`，`sync5.test.mjs:156–190` | T：S4 假 RPC 记录首次与重写 ID 后冷读两份 `calls.log`，测试断言均为 `['thread/list','thread/resume']`；基线 11/11 通过。X：独立将 `thread/resume` 移到 `thread/list` 之前，`sync5.test.mjs` exit 1（pass 10 / fail 1，S4 失败）；独立删除列表检查同样 exit 1（pass 10 / fail 1）。 |
| R3-N4 | 关闭 | `tools/sync.mjs:144–147`，`sync4.test.mjs:531–560` | S：CLI 失败（锁删除 `EPERM`）exit 1，JSON `code=HOST_PROTOCOL`、`warning="LOCK_RETAINED"`、`warnings=["LOCK_RETAINED"]`、`hint="停止后续操作，保全清单和残留文件，人工核查路径及锁归属"`、`cleanup` 含锁路径与 `EPERM`、`lock` 存在。X：去掉失败信封的 `warning`/note `hint`，`sync4.test.mjs` exit 1（pass 30 / fail 1）。 |

### 三、已关闭项回归检查

1. **R2-M1**：S `probe-extra4.mjs` 复测：已有追加句柄打开时 rollback `CONFLICT`，目标保持 `native`、manifest 在、无 `.held`；关闭句柄后同 runId rollback `ROLLED_BACK`，目标与 manifest 消失。T 的 R2-M1 两项测试（含真实 guard 进程内新写被拒 `EBUSY`）通过。
2. **R2-M2**：S `probe-extra4.mjs` 复测 `.held` 删除与 manifest 重建双故障：`RECOVERY_REQUIRED`、`primary=EPERM`、`cleanup` 含 manifest `EPERM`、recovery 等于原清单、目标恢复 `native`；解除后同 runId `ROLLED_BACK`、快照基线、状态目录消失。
3. **R2-M3、R2-M5、M1、M5、M6、M7、S2、S5、N1**：T 49/49 全部通过（含活跃 junction/祖先/后代/断链算法、预置/竞争代际、重签清单越界、物理帧、按字节验证、CLI 参数、依赖/doctor 能力声明与演练日志测试）；本轮 `77f2f97..HEAD` 未修改 `tools/sync.mjs` 的 `physical/isolated` 逻辑与 `native.mjs`，未删除或放宽任何既有断言，故无回退迹象。
4. **R2-S2**：X 在当前 HEAD 临时副本删除 `thread/list` 核对语句，`sync5.test.mjs` exit 1（pass 10 / fail 1，S4 `Missing expected rejection`）；顺序变异同样 exit 1。两次冷读与顺序断言均有效。
5. **测试自身**：`sync5` 仍以临时 home 环境隔离真实 profile；S4 假 RPC 仍以子进程运行 `app-server` 并加载实际 rollout；新增 `sync4` 用例使用真实 guard 与真实文件操作，仅对 `fs` 做故障注入；未发现把真实路径替换为硬编码结果的测试分支。`sync4` 仅新增测试，`sync5` 的既有脚本改动为增加调用序列记录和相应断言，没有削弱已有断言；`native.mjs` 未改动。

### 四、本轮新增 findings

| 编号 | 严重度 | 文件:行号 | 问题 | 独立复现/证据 | 期望修复 |
|---|---|---|---|---|---|
| R4-S1 | should | `store.mjs:24,176–199,321–330,385–408` | apply 中止时若 manifest 发布后的临时名删除失败（manifest `nlink=2`），随后 manifest 删除也失败，`.aborted` 分支用 `sha(read(manifest))`（经 `safe()` 要求 `nlink=1`）抛 `UNSAFE_PATH`，`.aborted` 标记无法建立；解除故障后原 runId 重试 rollback 因目标本就不存在且无 `.aborted` 而返回 `CONFLICT`，文档所述“清理已中止且目标不存在的记录”不可用。 | S `probe-extra4.mjs`：同时注入 manifest 临时名删除 `EPERM` 与 manifest 删除 `EPERM`（临时名故障一次/持续均复现），apply 返回 `RECOVERY_REQUIRED`、`primary="TEMP_RETAINED"`、`runId`/`manifest`/`temp` 可用，`recovery` 指向 `manifest.json.aborted`（并不存在），`cleanup` 含 `{file:"...manifest.json.aborted",code:"UNSAFE_PATH"}`；故障解除后 `plan` 为 `UNSAFE_PATH`，按 runId `rollback` 为 `CONFLICT`（无错误细节），状态目录只余 manifest。目标会话文件未写出，无原始数据丢失；先前错误已明确报 `RECOVERY_REQUIRED` 与清理路径。 | 在此分支读取/摘要 manifest 前清理已知临时硬链接（复用 `dropPublishedTemps`）或用不经过 `safe()` 的原始字节计算摘要，确保 `.aborted` 能落盘；或在 rollback 中识别“manifest 在、目标缺失、无 `.aborted`”的可恢复中止状态并明确清理/报错。补该双故障测试。 |
| R4-S2 | should（兼容性边界，fail-closed 或文档已部分披露） | `model.mjs:56–71,73–80,209–212` | `thread_settings` 校验拒绝本机 Codex schema/二进制已定义的部分合法形状：`FileSystemSpecialPath` 的 `project_roots`（可带 `subpath`）与 `unknown`（`path`、可选 `subpath`），以及 `RawFileSystemSandboxEntry` 的 `missing_path_behavior`；`meta.source` 只接受 7 个字符串，拒绝 schema 定义的 `{custom:string}`、`{subAgent:SubAgentSource}` 对象及二进制中出现的 `review`/`compact`/`mcp`/`internal` 等合法来源。 | M：用本机 Codex 0.180.0-alpha.5.1 生成的 `codex_app_server_protocol.schemas.json` 确认 `FileSystemSpecialPath` 含 `project_roots`、`unknown`，`SessionSource` 含 `custom`/`subAgent` 对象分支；`codex.exe` 字符串含 `SessionSourceclivscodeexecappServerunknowncustomsubAgentreviewcompactmemory_consolidation` 等。探针：`special-project_roots`、`special-project_roots-subpath`、`special-unknown`、`entry-missing_path_behavior` 均 `REJECT:UNSUPPORTED_CONTENT`；`source "custom"`、`"review"`、`"compact"`、`"mcp"`、`"internal"`、`{"custom":"x"}`、`{"subAgent":"review"}` 均拒绝。**实际 9 份真实 rollout（均使用 read-only root 配置、`source:"vscode"`）全部通过**，未观察到真实样本被误拒。 | 若目标是支持所有纯文本合法会话，按本机 schema 接受 `project_roots`（含可选 `subpath`）、`unknown`（含 `path`/`subpath`）、`missing_path_behavior` 已确认枚举及 `SessionSource` 合法对象/值，并补正控；若有意拒绝，请在 `README`/`design/sync.md` 明确列出这些限制（当前只泛称“已确认 special 根”“协议已知来源字符串”），并由人裁决是否接受该兼容性收缩。 |
| R4-N1 | nit | `store.mjs:24,51–56,142` | 成功 `APPLIED` 但带 `TEMP_RETAINED` 时，目标文件 `nlink=2`，此时再次 `plan`/`apply` 返回裸 `UNSAFE_PATH`（`matching` 对自身文件未传 `own`，`safe()` 要求 `nlink=1`）；R3-S1 持续失败恢复态若 manifest 带临时硬链接，`plan` 同样返回裸 `UNSAFE_PATH`。rollback 现已能在目标 `nlink>1` 时自动清理自身临时名并成功。 | S `probe-store4.mjs`：`S2 success-temp APPLIED ["TEMP_RETAINED"] temp? true nlinkFile 2 nlinkTemp 2`，随后 `S2 success-temp plan ERR UNSAFE_PATH`，`S2 success-temp rollback ROLLED_BACK`；`S1 persistent plan ERR UNSAFE_PATH`，同 runId rollback 重试 `ROLLED_BACK`。既有告警和 `cleanup` 已给出真实临时名，设计也要求清理后再操作，故降为 nit。 | 如需一致体验，可在 `plan`/目标读取前对已知自身临时名清理，或在 `plan` 返回与 `TEMP_RETAINED`/`RECOVERY_REQUIRED` 对应的稳定错误码/清理提示；补相应用例。 |

### 五、独立复现与证据

#### 1．起始状态与独立定向测试

2026-12-30 20:12 前后执行：

```powershell
git status --short --branch
git rev-parse HEAD
git log --oneline -8
```

输出：工作树干净，分支 `feature/R-019-sync`，HEAD `25b1eba9e26c4b2f37359ff235098b5e629da327`，顶部为 `25b1eba`（R-019.13）与 `77f2f97`（R-019.12）。

T：

```powershell
node --test tools/test/sync*.test.mjs
```

退出码 0，真实输出末段：

```text
ℹ tests 49
ℹ suites 0
ℹ pass 49
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1922.9638
```

Node 为 `v26.13.0`。49 项分布为 `sync3` 7 项、`sync4` 31 项、`sync5` 11 项。

#### 2．M：thread_settings、source 与真实 CLI

`probe-model4.mjs`（`%TEMP%\rb019-ds4-c2af1b\probe-model4.mjs`）exit 0，关键原文：

```text
real-samples total 8 ok 8 fail 0 withThreadSettings 8
base-ts-valid true 2
ts permission_profile-disabled ACCEPT expected ACCEPT
ts permission_profile-managed-unrestricted ACCEPT expected ACCEPT
ts permission_profile-entries-variants ACCEPT expected ACCEPT
ts active-null ACCEPT expected ACCEPT
ts runtime-empty ACCEPT expected ACCEPT
ts disabled-empty ACCEPT expected ACCEPT
ts collab-plan ACCEPT expected ACCEPT
ts guardian-zero ACCEPT expected ACCEPT
ts special-project_roots REJECT:UNSUPPORTED_CONTENT expected SCHEMA-LEGAL
ts special-project_roots-subpath REJECT:UNSUPPORTED_CONTENT expected SCHEMA-LEGAL
ts special-unknown REJECT:UNSUPPORTED_CONTENT expected SCHEMA-LEGAL
ts entry-missing_path_behavior REJECT:UNSUPPORTED_CONTENT expected SCHEMA-FIELD
... 六个字段的 object/array/string/number/bool/非法嵌套均 REJECT:UNSUPPORTED_CONTENT ...
source "cli" ACCEPT
source "vscode" ACCEPT
source "exec" ACCEPT
source "appServer" ACCEPT
source "app_server" ACCEPT
source "unknown" ACCEPT
source "memory_consolidation" ACCEPT
source false/0/""/null/{}/[] REJECT:UNSUPPORTED_CONTENT
source "bogus"/"custom"/"review"/"compact"/"mcp"/"internal" REJECT:UNSUPPORTED_CONTENT
source {"custom":"x"}/{"subAgent":"review"} REJECT:UNSUPPORTED_CONTENT
phase-valid "commentary"/"final_answer"/null ACCEPT ACCEPT
resumed-extra thread_settings/permission_profile REJECT:UNSUPPORTED_CONTENT
echo-extra thread_settings/permission_profile REJECT:UNSUPPORTED_CONTENT
response-extra thread_settings/permission_profile REJECT:UNSUPPORTED_CONTENT
execute valid-ts plan OK CREATE dst []
execute valid-ts apply OK APPLIED dst [...session.v4.jsonl.zstd]
execute bad-permission plan ERR UNSUPPORTED_CONTENT dst []
execute bad-permission apply ERR UNSUPPORTED_CONTENT dst []
execute bad-guardian plan/apply ERR UNSUPPORTED_CONTENT dst []
execute bad-roots plan/apply ERR UNSUPPORTED_CONTENT dst []
execute bad-source plan/apply ERR UNSUPPORTED_CONTENT dst []
real-cli valid-ts plan exit 0 ms 1165 ok true status CREATE count 2 dst []
real-cli valid-ts apply exit 0 ms 1581 ok true status APPLIED count 2 dst [...session.v4.jsonl.zstd]
real-cli bad-permission plan exit 1 ms 836 code UNSUPPORTED_CONTENT dst []
real-cli bad-permission apply exit 1 ms 795 code UNSUPPORTED_CONTENT dst []
real-cli bad-source plan exit 1 ms 804 code UNSUPPORTED_CONTENT dst []
real-cli bad-source apply exit 1 ms 792 code UNSUPPORTED_CONTENT dst []
```

随后重建扫描（含本轮新演练根）确认：

```text
realSamples 9 accepted 9 failed 0 withThreadSettingsApplied 9
```

9 份真实 rollout 的 `thread_settings` 形状一致：`model`、`model_provider_id`、`approval_policy`、`approvals_reviewer`、`requested_approvals_reviewer`、`permission_profile`（managed/restricted，special root read）、`active_permission_profile`（`:read-only`）、`cwd`、`runtime_workspace_roots`、`collaboration_mode`、`disabled_plugin_ids`、`guardian_retention`。`probe-model4.mjs` 输出首行计数 8 是当时的演练根数量，之后新增演练根后为 9。

本机 schema 生成命令（仅写 `%TEMP%`）：

```powershell
codex.exe app-server generate-json-schema --experimental --out "$env:TEMP\rb019-ds3-codex-LxkjT6\schema"
```

exit 0，生成 501 个文件；其中 `FileSystemSpecialPath` 的 `oneOf` 含 `root/minimal/project_roots/tmpdir/slash_tmp/unknown`，`SessionSource` 的 `oneOf` 含 `cli/vscode/exec/appServer/unknown`、`{custom:string}`、`{subAgent:SubAgentSource}`。

#### 3．S：发布竞争、恢复与清理

探针保留于 `%TEMP%\rb019-ds4-c2af1b\probe-store4.mjs`、`probe-extra4.mjs`，各自 exit 0。关键原文：

```text
M2 codex-before ERR:CONFLICT thirdPresent true ownPresent false files [["rollout-1999...<id>.jsonl","third"],["unrelated","keep"]] stateDir? false lock? false
M2 codex-link-after ERR:CONFLICT thirdPresent true ownPresent false files [["rollout-1999...<id>.jsonl","third"],["unrelated","keep"]] stateDir? false lock? false
M2 codex-tmp-after ERR:CONFLICT thirdPresent true ownPresent false files [["rollout-1999...<id>.jsonl","third"],["unrelated","keep"]] stateDir? false lock? false
M2 dsh-race ERR:CONFLICT third true files [["session.v4.jsonl","third"],["unrelated","keep"]] stateDir? false
S1 recovery-only plan ERR CONFLICT
S1 transient ROLLED_BACK file? false stateDir? false baseline true
S1 persistent {"code":"RECOVERY_REQUIRED","primary":"EPERM",...,"recovery":"...manifest.json.recovery","held":null,"temp":"...manifest.json.<uuid>.tmp","warnings":["TEMP_RETAINED"],"cleanup":[{"warning":"TEMP_RETAINED","file":"...tmp","code":"EPERM"}]} tempExists true recoveryExists true target? true state ["manifest.json","manifest.json.<uuid>.tmp","manifest.json.recovery"] cleanupExists [[...tmp,true]]
S1 persistent plan ERR UNSAFE_PATH
S1 retry ROLLED_BACK file? false stateDir? false baseline true
N2 replay {"code":"RECOVERY_REQUIRED","primary":"EPERM",...,"recovery":"...manifest.json.recovery","cleanup":[{"code":"EPERM","file":"...manifest.json"}]} target native cleanupManifest true
N2 replay retry ROLLED_BACK stateDir? false
S2 transient ERR:CONFLICT files [["session.v4.jsonl","third"],["unrelated","keep"]] stateDir? false
S2 persistent {"code":"RECOVERY_REQUIRED","primary":"CONFLICT",...,"recovery":"...manifest.json.recovery","held":null,"temp":"...session.v4.jsonl.zstd.<uuid>.tmp","warnings":["TEMP_RETAINED"],"cleanup":[{"warning":"TEMP_RETAINED","file":"...tmp","code":"EPERM"}]} tempExists true recoveryExists true files [... third ... native .zstd ... temp ... unrelated] cleanupExists [[...tmp,true]]
S2 retry ROLLED_BACK files [["session.v4.jsonl","third"],["unrelated","keep"]] stateDir? false
S2 success-temp APPLIED ["TEMP_RETAINED"] temp? true nlinkFile 2 nlinkTemp 2
S2 success-temp plan ERR UNSAFE_PATH
S2 success-temp rollback ROLLED_BACK file? false temp? false stateDir? false files [["unrelated","keep"]]
S3 rollback ROLLED_BACK ["RECOVERY_RETAINED"] [{"warning":"RECOVERY_RETAINED","file":"...manifest.json.recovery","code":"EPERM"},{"file":"...\\.roadbook-sync\\<runId>","code":"DIRECTORY_RETAINED","directory":true}]
S3 entries recovery true dirEntry true dirExists true files [["manifest.json.recovery",...],["unrelated","keep"]]
S3 after-remove-recovery plan CREATE
S3 after-remove-dir plan CREATE rollbackEmptyRunDir ERR:BAD_BACKUP
S3 apply-temp TEMP_RETAINED [{"warning":"TEMP_RETAINED","file":"...manifest.json.<uuid>.tmp","code":"EPERM"},{"file":"...\\.roadbook-sync\\<runId>","code":"DIRECTORY_RETAINED","directory":true}]
S3 apply-temp after-remove-temp plan CREATE dirList []
S3 apply-temp after-remove-dir plan CREATE
S3 emptyDir plan CREATE
S3 unknownLeftover plan ERR BAD_BACKUP
N4 cli exit 1 {"code":"HOST_PROTOCOL","warning":"LOCK_RETAINED","warnings":["LOCK_RETAINED"],"hint":"停止后续操作，保全清单和残留文件，人工核查路径及锁归属","cleanup":[{"warning":"LOCK_RETAINED","file":"...lock","code":"EPERM"}],"lock":"..."} lockExists true
```

`probe-extra4.mjs` 关键原文：

```text
abort transient-temp {code:'RECOVERY_REQUIRED',primary:'TEMP_RETAINED',recovery:'...manifest.json.aborted',cleanup:[{warning:'TEMP_RETAINED',file:'...tmp',code:'EPERM'},{code:'EPERM',file:'...manifest.json'},{file:'...manifest.json.aborted',code:'UNSAFE_PATH'}],runId:'...'}
abort persistent-temp {同上结构} target [".roadbook-sync","unrelated",".roadbook-sync\\<runId>","...\\manifest.json","...\\manifest.json.<uuid>.tmp"] state [...manifest.json, ...manifest.json.<uuid>.tmp]
abort plan ERR UNSAFE_PATH
abort rollback ERR <runId> CONFLICT undefined cleanup undefined
R2-M2 double {"code":"RECOVERY_REQUIRED","primary":"EPERM","recovery":"...manifest.json.recovery","held":"...held","cleanup":[{"code":"EPERM","file":"...manifest.json"}]} target native manifest? false recoveryEqual true cleanupManifest true
R2-M2 retry ROLLED_BACK baseline true stateDir? false
R2-M1 writer-open CONFLICT native manifest? true held 0
R2-M1 close-retry ROLLED_BACK file? false manifest? false
```

`probe-guard4.mjs` 关键原文：

```text
guard-root undefined code PROTECTION_UNAVAILABLE removed false exists true content guard
guard-root "" code PROTECTION_UNAVAILABLE removed false exists true content guard
guard-root "relative-root" code PROTECTION_UNAVAILABLE removed false exists true content guard
guard-root "Z:\\no-such-root" code PROTECTION_UNAVAILABLE removed false exists true content guard
guard-valid true exists false
rollback-missing-root PROTECTION_UNAVAILABLE fileNative native manifest? true snapshotSame true
rollback-restored ROLLED_BACK file? false manifest? false
```

#### 4．X：独立变异

`node %TEMP%\rb019-ds4-c2af1b\mutate4.mjs` exit 0，关键结果：

```text
baseline-all exit 0 ℹ tests 7 | ℹ pass 7 | ℹ fail 0
M1-remove-threadSettings exit 1 ℹ tests 7 | ℹ pass 6 | ℹ fail 1
M1-remove-source-check exit 1 ℹ tests 7 | ℹ pass 6 | ℹ fail 1
M2-codex-only-matching exit 1 ℹ tests 31 | ℹ pass 29 | ℹ fail 2
S1-no-replay-or-manifest-temp exit 1 ℹ tests 31 | ℹ pass 29 | ℹ fail 2
S2-no-target-temp-drop exit 1 ℹ tests 31 | ℹ pass 29 | ℹ fail 2
S3-no-plan-residual-skip exit 1 ℹ tests 31 | ℹ pass 29 | ℹ fail 2
N1-no-systemroot-check exit 1 ℹ tests 31 | ℹ pass 30 | ℹ fail 1
N2-map-manifest-link-conflict exit 1 ℹ tests 31 | ℹ pass 29 | ℹ fail 2
N3-resume-before-list exit 1 ℹ tests 11 | ℹ pass 10 | ℹ fail 1
R2S2-delete-list-check exit 1 ℹ tests 11 | ℹ pass 10 | ℹ fail 1
```

各失败均定位到对应 R3 用例或 S4，证明新增断言不是假阳性。

#### 5．D：独立隔离演练

```powershell
node tools/sync-local.mjs --allow-version > "$env:TEMP\rb019-ds4-c2af1b\local-drill.jsonl"
```

退出码 0，墙钟 12345ms；新建隔离根 `%TEMP%\rb019-1VXnr2`。三组 `plan CREATE / apply APPLIED / apply NOOP` 加最终 `rollback ROLLED_BACK`，十步 exit 0；最终回滚文件不存在，`back` 下文件数 0。演练只写临时目录，未触碰真实 profile，未发起模型请求。

### 六、验收 1–7 核对

| 验收 | 结论 | 证据及剩余条件 |
|---|---|---|
| 1．入口、诊断与路径边界 | 部分满足 | CLI 参数、依赖/版本、JSON、能力边界与 doctor 保持；R2-M3 活跃配置物理路径核对及本轮无关的既有测试全部通过；真实桌面后端仍只声明未确认（`rootsConfirmed=false`）。 |
| 2．只读预演与支持范围 | 满足 | 真实合法 rollout（9/9，含 `thread_settings_applied`）与合法 phase 通过；畸形六个 `thread_settings` 字段、嵌套结构、`meta.source` 在 model/回显/resume/plan/apply 均拒绝，假宿主与真实 CLI 均零写入；R4-S2 为合法的额外兼容性限制，不影响 fail-closed。 |
| 3．双向格式转换 | 部分满足 | 独立隔离演练与作者演练均为真实 DSH/Codex 临时 profile 十步成功；假 RPC 两次冷读及顺序断言、删列表变异有效；真实桌面可见性与真实续聊仍属验收 5。 |
| 4．写入事务、备份、幂等与回滚 | 部分满足 | R2-M1/M2/M3、R2-M5、R3-M2、R3-S1/S2/S3 均已关闭；双方向发布竞争、恢复副本、临时名补偿、目录清理均独立验证。R4-S1 为多故障下 apply 中止标记的恢复 should，R4-N1 为 `TEMP_RETAINED` 后 plan 错误码 nit，正常路径与已报告路径未见数据丢失。 |
| 5．真实宿主可用性与人验收 | **未关闭** | 真实 DSH 桌面与 Codex 可见性、两端真实续聊、重启后可见、实际 cwd、唯一性、真实宿主场景回滚均未执行；本轮不因代码修复关闭。 |
| 6．版本漂移与错误边界 | 部分满足 | `--allow-version` 活跃目录/物理路径与畸形内容 fail-closed 已实测；R4-S2 显示本机 schema 合法但未支持的 `project_roots`/`unknown` 特殊路径与 `SessionSource` 对象形态会被拒绝，属于兼容性收缩，需人裁或补支持。 |
| 7．测试、文档与边界 | 满足 | 独立 49/49，作者 gate 370/370（exit 0，526225ms < 600s）；无 gate/回执 schema/七行插件改动；README、design 已更新；新增测试经独立变异可检出。gate 余量 73.8s 偏紧，见第七节。 |

**验收 5 的人验门槛未变**：真实 DSH 桌面能发现并使用目标 profile、Codex 真实列表含 targetId、工作目录正确、两端仅一条匹配会话、两端各完成至少一次真实问答并恢复前文、重启后仍可见、真实宿主打开关闭及索引重建后重复 `apply` 不产生重复、未续聊副本可回滚而已续聊/已修改副本稳定拒绝。须由人使用明确同意的一次性测试环境留证；任一端不可见、不能续聊或原数据受损即判未通过。

### 七、回执、范围与作者证据核对

1. **范围**：`git diff --name-status 77f2f97..HEAD` 为 9 个文件：`README.md`、`design/sync.md`、`tools/lib/sync/{guard,model,store}.mjs`、`tools/sync.mjs`、`tools/test/sync{3,4,5}.test.mjs`。`git diff --check` 对 `77f2f97..HEAD` 与 `f458aaf..HEAD` 均无输出；工作树干净，HEAD 未变；未发现修改 `STATE.md`、`IDEAS.md`、需求单、审查单、gate 或回执 schema。
2. **独立回执**：`node tools/receipt.mjs verify --range f458aaf..HEAD --json` exit 0，摘要 `{"ok":11,"warn":0,"red":0,"total":11}`；11 笔均 `level:"ok"`、`problems:[]`，Card 均属 R-019，Batch 从 `.3` 至 `.13` 连续。修复提交的父提交 `77f2f97`、Anchor、Tree `f89068c7…`、Scope-Sha `d06f42b0bf27` 与回执字段一致。
3. **作者完整 gate**：读取 `%TEMP%\R019-25b1eba-gate.log` 与 `.time`：

```text
gate · RoadBook_2G @ 25b1eba
[绿] tests 370/370
[绿] receipts 188/188
[绿] cards 18/18
gate = 0
```

```text
2026-12-30T20:03:02.4364288+08:00 2026-12-30T20:11:48.6614593+08:00 node tools/gate.mjs exit=0 elapsedMs=526225
```

提交时间 `2026-12-30T19:54:22+08:00`，gate 在其后；日志与 `25b1eba`、370/370、188/188、18/18 对账一致。**本轮未独立重跑全量 gate**，上述为作者原件核验。预算分析：600000 − 526225 = **73775ms（约 73.8s、12.3%）余量**，满足批准单 600s，但较上一轮 356845ms 增加约 169.4s，余量已偏紧；批次 `.13` pre `totalMs=546438`（余 53.6s）、post `totalMs=510210`，亦在预算内但更接近上限。当前可接受，建议后续不要显著增加真实 guard/文件系统测试时长，否则应另行调整预算或优化测试。

4. **作者批次 JSON**：`R019-13-pre.json`：head/base `77f2f97`，tree `f89068c7…`，9 个文件，tests 370/370，receipts 187/187，cards 18/18，`executed=true/reused=false`，totalMs 546438；`R019-13-post.json`：head `25b1eba`，base `77f2f97`，tree 同上，tests 370/370，receipts 188/188，cards 18/18，`executed=true/reused=false`，totalMs 510210。两树一致且等于 `25b1eba^{tree}`。私有 audit `f89068c7…json` 存在，`checks.ok=true`、passed=370、failed=0。提交回执 trailer 为 `batch=full;tests=370/370;receipts=187/187`。
5. **红绿原件**：规范化换行后，`R019-13.txt` 完整包含于 `25b1eba` 提交正文（bodyLen 25421，txtLen 25164，`included=true`）；正文红头记录在旧实现副本上 49 项测试 pass 35 / fail 14，实现后绿控 49/49、exit 0，并附 `R019-r3-mutate.mjs` 11 项变异结果与 5 份真实样本/合法 phase 记录；与我的独立 T、X、M 结论一致。
6. **作者隔离演练**：`%TEMP%\R019-13-local.jsonl` 根 `%TEMP%\rb019-x2moPD`，十步 exit 0，三组 `CREATE/APPLIED/NOOP` 及最终 `ROLLED_BACK`；`back` 下无文件。本轮独立 D 结果一致（根 `%TEMP%\rb019-1VXnr2`，exit 0，12345ms，back 文件 0）。

### 八、未验边界

- 未执行真实 DSH 桌面/Codex 可见性、真实续聊、重启后可见、真实宿主索引重建；验收 5 不得记录为通过。
- 未独立重跑 370 项全量 gate；只独立运行 49 项 Sync 定向测试、回执范围验证、隔离演练与探针。
- 未验证非 Windows、FAT/网络文件系统、真实 ACL、断电、强杀、磁盘耗尽、内存映射写入、恶意替换隔离路径；guard 异常路径使用真实 `SystemRoot` 非法值与既有临时假可执行文件结论；本轮未重新运行假挂起 exe 超时（复核程序未改，仍为 10s 超时分支）。
- R4-S2 的 schema 合法形状仅由本机 Codex schema/二进制字符串与 model 级探针确认，未生成实际 `project_roots`/`workspace-write` 或 `{custom:...}`/`mcp` 会话样本；9 份真实 rollout 均使用 `vscode`+read-only root 配置，其他合法来源/权限配置的真实宿主样本未验。
- R4-S1 为文件系统双故障注入；未在真实杀毒软件/ACL 环境下触发 `.aborted` 失败。
- 未验证远程状态、合并/发布/标签、推送；未修改仓库与审查单。

### 九、最终建议

**有条件通过，代码层 must-fix 已清零，建议主控按以下条件推进：**

1. 第三轮 9 项全部关闭，R2-M1/M2/M3/S2 与首轮 M1/M5/M6/M7/S2/S5/N1 无回退；当前 `25b1eba` 具备作者完整 gate（370/370，exit 0，526225ms）与匹配批次证据，可作为交付 HEAD 候选进入最终完整 gate / 人验阶段。是否直接采信已有 gate 由主控/人按流程决定；本轮未独立重跑全量 gate。
2. 建议在交付前处理或由人明确接受 R4-S1（apply 中止 `.aborted` 在 manifest 临时硬链接下无法生成、rollback 重试 `CONFLICT`）与 R4-S2（合法 schema 形状的兼容性收缩）；R4-N1 为提示一致性 nit。若据此再改代码，须对新 HEAD 重新执行完整 gate，并注意 600s 预算仅余约 73.8s（批次 pre 余约 53.6s）。
3. **验收 5 必须保持未关闭**，直至人完成真实 DSH 桌面及 Codex 可见性、真实续聊、重启后可见、唯一性和真实场景回滚验收并留存命令、版本、日志与证据。合并、发布、打 tag、删除数据仍由人裁决。

本轮未修改仓库任何文件，未暂存、提交、合并、发布或打 tag；工作树保持干净。独立探针、Schema、变异副本与演练根保留在 `%TEMP%\rb019-ds4-c2af1b`、`%TEMP%\rb019-ds4-*`、`%TEMP%\rb019-ds3-codex-LxkjT6\schema`、`%TEMP%\rb019-1VXnr2`，供主控复核。
