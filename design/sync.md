# R-019 · 本机实验性 Sync

仅 Windows 本机、可信安装和一次性 profile。没有常驻、自动同步、插件入口、云端或旧线程追加。沿用批准单的图示取舍，以命令、字节快照和逐条校验说明事务。

## 支持矩阵

| 端 | 版本与能力 | 边界 |
| --- | --- | --- |
| Node | 26，实测 26.13.0 | 无第三方依赖 |
| DSH | 预研产品 0.4.0.0，按应用包 0.4.0-rc.1 匹配，Electron 内检查导入器及七个存储符号（含 scanZstdFrames 和 assertIndependentHeaderFrame） | 0.4.1-alpha.1 只做隔离实验。v4 双帧 zstd、严格扫描器，未登记桌面索引 |
| Codex | codex-cli 0.180.0-alpha.5.1，诊断检查二进制 RPC 名，apply 实际握手 | 读 session_meta 与 response_item，核对并行 event_msg。仅支持已识别的纯文本 rollout 子集 |

doctor 默认从 ROADBOOK_DSH 或 `D:\Program Files\AICode\DSH\DeepSeek Harness.exe`、ROADBOOK_CODEX 或 PATH / WindowsApps 解析，可传绝对路径 `--dsh`、`--codex`。默认根是 DSH_HOME 和 CODEX_HOME 下的 sessions，未设置则用用户目录下 .dsh 和 .codex。doctor 支持 --dsh-profile / --codex-profile，方向对应的 --source-profile / --target-profile 优先。只报告路径，不枚举默认会话。迁移必须显式给两个已存在、互不嵌套的目录。--allow-version 要求两者都在系统临时目录的 rb019-标识 子目录内，输出和 manifest 标 experimental。同时拒绝与 DSH_HOME、CODEX_HOME 和默认 .dsh、.codex 相同或互相包含的路径。同时比较原始路径与双方的物理路径，尚未创建的默认目录由最近存在的父目录解析，断链或解析异常拒绝。仅查询配置目录元数据，不扫描活跃会话。目录名不能证明隔离，需在独立测试账号确认无活跃宿主及目录映射。doctor 的 rootsConfirmed=false 表示根路径依据配置推算，无法确认桌面后端是 SQLite 还是 JSONL。dshSymbols=loaded 表示已加载函数，codexRpc=static-only 仅确认接口名称存在。实际 RPC 通过下方独立演练验证。

doctor 接收版本、程序及 profile 选项和方向，不接收 --session 或 --cwd。plan、apply 必须给方向、源和目标 profile 及会话。rollback 只接受目标 profile、运行号和 --json。源文件在转换期间改变会报 SOURCE_CHANGED，应关闭宿主后重新预演。

只接受 user / assistant 非空 UTF-8 文本。拒绝额外系统内容、工具、附件、图片、推理、编辑、分支、合并、未知事件、坏编码和不一致的 cwd。最多 1000 条，消息数组 JSON 512 KiB，文件及 v4 解压各 8 MiB，查找限 6 层、20000 项。消息 phase 仅支持缺失、null、commentary 或 final_answer，响应、事件回显和冷读使用相同检查。`thread_settings_applied` 的 `permission_profile`、`active_permission_profile`、`runtime_workspace_roots`、`collaboration_mode`、`disabled_plugin_ids`、`guardian_retention` 按本机 Codex 0.180.0-alpha.5.1 真实 rollout 样本和本地生成的 app-server schema 校验类型、元素类型与允许值：权限配置仅收 disabled 或 managed（restricted/unrestricted 文件系统、read/write/deny 条目及已确认的 special 根）、restricted/enabled 网络；active 配置只收 id/extends；工作区根为绝对路径数组；协作模式为 default/plan 与 model/reasoning_effort/developer_instructions；插件 ID 为字符串数组；guardian_retention 为两个非负字节整数。无法确认的嵌套形状（external 权限配置、missing_path_behavior、未知 special kind 等）一律拒绝，不静默丢弃。`session_meta.payload.source` 只接受协议已知的非空来源字符串（cli、vscode、exec、appServer、app_server、unknown、memory_consolidation），false、0、空串、null 与对象拒绝。作者隔离演练的 4 份真实 rollout 与合法 phase 均通过。两次冷启动都要求列表含当前目标 ID，且假 RPC 记录首次与重写 ID 后冷读的调用序列为 thread/list 先于 thread/resume。允许仅由元数据与消息构成的简化 rollout，出现 task 事件则要求唯一且配对的开始与完成。DSH 仅收独立单行头帧和一个完整事件帧，含 turn/step 时要求按序配对。常规宿主生成的复杂日志很可能被拒绝。预演只验证源格式及目标状态，导入器若改变文本，apply 仍会拒绝。

## 一次性离线演练

在仓库根 PowerShell 执行。使用无网络的测试环境，子进程使用临时 HOME、USERPROFILE、DSH_HOME、CODEX_HOME、空凭据环境和回环拒绝代理。工具不发起模型轮次，代理无法保证第三方进程绝不自行尝试联网。

```powershell
node tools/sync.mjs doctor --json
# 版本在矩阵内用 --local。本机 0.4.1-alpha.1 使用以下显式隔离例外
$rows = node tools/sync-local.mjs --allow-version
if ($LASTEXITCODE) { throw '停止，保存输出' }
$rows | Set-Content -Encoding utf8 "$env:TEMP\R019-local.jsonl"
$root = ($rows[0] | ConvertFrom-Json).root
$a,$b,$c = $rows[2,5,8] | ForEach-Object { $_ | ConvertFrom-Json }
$flags = @('--direction','dsh-to-codex','--session',$a.file,'--source-profile',$a.target,
  '--target-profile',$b.target,'--cwd',"$root\work",'--allow-version','--json')
node tools/sync.mjs doctor --source-profile $a.target --target-profile $b.target --allow-version --json
node tools/sync.mjs plan @flags
node tools/sync.mjs apply @flags
$rows[-1] | ConvertFrom-Json  # 已执行 rollback，核对 runId 和 ROLLED_BACK
```

脚本保留临时目录。首行给出 root 和随机标记，随后三组分别为合成 rollout → dsh、dsh → cx、cx → back。每步先 plan 后 apply，再验证重复 NOOP。上面额外两步预期 NOOP，脚本最后自动回滚未使用的 back 副本并检查会话及清单均已移除。逐步 JSONL 的 exit 表示同进程命令返回状态，另记整个脚本的 $LASTEXITCODE。单独回滚命令为 `node tools/sync.mjs rollback --run <runId> --target-profile <dir> --json`。反方向换为 codex-to-dsh，源 profile 用 $b.target，会话用 $b.file，目标用 $c.target。--session 接受源内绝对路径、相对路径或 sessions 下唯一 UUID。--cwd 可省略，指定时须与记录一致。默认缩进 JSON，--json 单行。成功退出 0，失败退出 1，查看 code、源目标与 hint。失败信封同样输出 warnings、warning 与 note 写入的 hint，并保留 cleanup 条目；未写 note 时回退到错误码对应 hint。DEPENDENCY_MISSING 检查程序路径，UNSUPPORTED_VERSION 核对矩阵，FORMAT_CHANGED / UNSUPPORTED_CONTENT / VERIFY_FAILED 保留原件停止，LOCKED 先核查是否有活跃进程，CONFLICT / BAD_BACKUP / UNSAFE_PATH 不强行覆盖或删除。

## 文件与恢复

plan 返回候选路径、角色、逐条 SHA-256、源摘要和写入列表。runId 和时间为预览值，以 apply 输出为准。apply 在目标 .roadbook-sync.lock 互斥下重算计划。DSH 方向以固定三项 ZIP 调内部导入器，拦截注册与代理启动，独立进程重读。Codex 方向仅向隔离 app-server 交付临时 Claude JSONL，detect/import 后重启 list/resume，按源 ID 和方向重写目标元数据 ID，再用空白 profile 冷读最终文件。只去掉多出的末尾导入标记。目标不复制临时索引或数据库。

只新增，原文件不存在，故备份为 `.roadbook-sync/<runId>/manifest.json` 的 original=null，无旧字节可复制。先落 manifest 再落会话，同目录独占临时文件、刷盘、硬链接原子新建，再移除临时名。要求文件系统支持硬链接，无替换式降级。重复以方向、源 ID、cwd 与消息摘要、目标 profile 判断，原件或目标变化拒绝。rollback 也可用位置参数 runId，核对清单校验和、派生路径和文件摘要后移除新增文件与清单，可能留空目录。明文会话、路径及摘要视为私密数据。仅信任本机受控目录，清单校验和不防人为重签，锁只协调 Sync，操作时关闭宿主。不能抵御恶意并发换目录、断电或强杀，出现残锁或半成品先保全目录与日志再人工核查。

目标链接创建后两个方向都确认文件身份，并核对 `matching(target,targetId,...)` 恰好只含本次文件；DSH 方向另查本地会话目录只含本次文件或本次已知临时名。出现同 ID 代际时只补偿本次文件、保留第三方并报 CONFLICT，不留下成功 manifest。确认通过或隔离文件删除是业务提交点。成功后解锁失败仍退出 0，返回 LOCK_RETAINED 和锁路径。临时名清理失败报告 TEMP_RETAINED。补偿或恢复重放遇到自身文件 nlink>1 时，先按同目录、同 inode 和发布临时名格式清理已知临时名；持久失败时保留现场，在 RECOVERY_REQUIRED 中给出原始错误码、temp、manifest、recovery（补偿无法隔离时 held=null）及 cleanup 真实路径。恢复重放清单的临时名清理失败不再被忽略：可重试则继续完成，否则聚合 TEMP_RETAINED 与真实路径后报告。停止后续操作并核实锁归属及文件身份，不自动抢锁。回滚把目标改名为同目录随机 .held 文件，在移除清单前后复核文件身份、内容和原路径。变化时恢复清单，原位置空闲才以硬链接恢复文件。恢复清单重放失败保留原始错误码与目标路径，只有业务目标发布冲突才映射为 CONFLICT。原位置被重建时保留两份并报 CONFLICT，恢复受阻时保留隔离文件供人工处理。保全目标目录、.held 和清单，禁止直接清理。仅协调遵守锁约定的进程，不保证消除最后一次检查后恶意写入的竞争窗口。

### 第二轮事务修复

Windows 回滚使用系统 Windows PowerShell 的 .NET FileStream，以 Read 访问和 Read | Delete 共享打开隔离文件。已有写句柄时拒绝，新写句柄在保护期间无法打开。子进程经管道确认持有句柄，父进程在保护期内复核、移除清单、复核并删除隔离文件，再通知释放。未获得保护拒绝删除；SystemRoot 缺失或非法也返回 PROTECTION_UNAVAILABLE，回滚恢复路径保持该稳定码。依赖 Windows 文件共享语义，未覆盖外部强杀保护进程、内存映射写入或恶意替换隔离路径。两个方向发布后发现同 ID 冲突代际时都只补偿身份相符的本次文件。

清单删除前刷盘保留 manifest.json.recovery，恢复清单受阻时保留副本。发布中止且清单删除受阻时以 manifest.json.aborted 记录清单摘要。RECOVERY_REQUIRED 时保全整个目标目录，依据 primary、cleanup、runId、manifest、recovery、held、temp 排查权限和文件身份。解除故障后用原 runId 重试 rollback，可重建清单、清理已知临时硬链接或清理已中止且目标不存在的记录。若隔离文件未恢复或路径被占用，须先人工核实两处字节。成功结果可同时包含多个 warnings，cleanup 除残留文件外还包含 `{directory:true}` 的 runId 目录项；按 cleanup 先核查并移除列出的残留文件和空目录，再执行 plan/rollback，禁止盲删锁或临时名。清理失败后会尽量移除空 runId 目录；plan 跳过空的、只含 recovery/aborted/已确认临时名残留的事务目录，不再把这些残留误报为 BAD_BACKUP。清单和副本均无来源认证。磁盘彻底不可写时恢复标记可能无法建立，保全现场后人工处理。

## 人验门槛（未通过前不可称为可用）

2026-12-30 已用上述新版隔离参数验证四条合成消息双向严格重读和 NOOP。默认测试 `node --test tools/test/sync*.test.mjs` 只用临时夹具和假宿主。

1. 经人同意在独立 Windows 测试账号或虚拟机执行上述演练，保存版本、命令、退出码和日志。确认宿主均已退出，测试账号无真实聊天。仅在可确认 profile 隔离时继续。
2. 在同一 PowerShell 设置 `$env:DSH_HOME=$a.target`、`$env:CODEX_HOME=$b.target`，执行 `& $a.dsh`，在 DSH 打开 $root\work。另在相同环境执行 `& $b.codex resume $b.targetId -C "$root\work"`，并检查 Codex 会话列表。两端各应只有一条对应会话，核对四条内容、随机标记、代码块、工作目录。不得用手补注册掩盖不可见。
3. 仅由人开启测试账号的真实续聊，分别问“我让你记住的标记是什么？”，确认两端收到正确回复。退出并重开两端，再核对可见性、回复和 cwd。续聊后文件已变，回滚应拒绝，恢复演练使用上面未续聊的 back。任一端不可见、无法续聊或原数据受损即停止并记未通过，留存脱敏证据，不合并发布。



每端分别留一条验收记录，包含时间、账号隔离方式、版本、实际配置或宿主日志显示的存储根与后端、cwd、targetId、列表匹配数、问答原文、重启后匹配数及截图路径。先核对宿主诊断或日志中的实际路径与候选目录一致，再查列表中对应 ID 恰为一条。无法核实即记未确认并停止。附演练 JSONL、进程退出码、重复 apply 前后 ID 和数量、独立 back 副本 runId、回滚前后文件与清单存在性。证据留本机，分享前脱敏。
