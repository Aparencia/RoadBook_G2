# R-019 · 本机实验性 Sync

仅 Windows 本机、可信安装和一次性 profile。没有常驻、自动同步、插件入口、云端或旧线程追加。沿用批准单的图示取舍，以命令、字节快照和逐条校验说明事务。

## 支持矩阵

| 端 | 版本与能力 | 边界 |
| --- | --- | --- |
| Node | 26，实测 26.13.0 | 无第三方依赖 |
| DSH | 预研产品 0.4.0.0，按应用包 0.4.0-rc.1 匹配，Electron 内检查导入器及五个存储符号 | 0.4.1-alpha.1 只做隔离实验。v4 双帧 zstd、严格扫描器，未登记桌面索引 |
| Codex | codex-cli 0.180.0-alpha.5.1，诊断检查二进制 RPC 名，apply 实际握手 | 读 session_meta 与 response_item，核对并行 event_msg。仅支持已识别的纯文本 rollout 子集 |

doctor 默认从 ROADBOOK_DSH 或 `D:\Program Files\AICode\DSH\DeepSeek Harness.exe`、ROADBOOK_CODEX 或 PATH / WindowsApps 解析，可传绝对路径 `--dsh`、`--codex`。默认根是 DSH_HOME 和 CODEX_HOME 下的 sessions，未设置则用用户目录下 .dsh 和 .codex。doctor 支持 --dsh-profile / --codex-profile，方向对应的 --source-profile / --target-profile 优先。只报告路径，不枚举默认会话。迁移必须显式给两个已存在、互不嵌套的目录。--allow-version 要求两者都在系统临时目录的 rb019-标识 子目录内，输出和 manifest 标 experimental。不得将真实配置映射进来。

只接受 user / assistant 非空 UTF-8 文本。拒绝额外系统内容、工具、附件、图片、推理、编辑、分支、合并、未知事件、坏编码和不一致的 cwd。最多 1000 条，消息数组 JSON 512 KiB，文件及 v4 解压各 8 MiB，查找限 6 层、20000 项。常规宿主生成的复杂日志很可能被拒绝。预演只验证源格式及目标状态，导入器若改变文本，apply 仍会拒绝。

## 一次性离线演练

在仓库根 PowerShell 执行。使用无网络的测试环境，子进程使用临时 HOME、USERPROFILE、DSH_HOME、CODEX_HOME、空凭据环境和回环拒绝代理。工具不发起模型轮次，代理无法保证第三方进程绝不自行尝试联网。

```powershell
node tools/sync.mjs doctor --json
# 版本在矩阵内用 --local。本机 0.4.1-alpha.1 使用以下显式隔离例外
$rows = node tools/sync-local.mjs --allow-version
if ($LASTEXITCODE) { throw '停止，保存输出' }
$rows | Set-Content -Encoding utf8 "$env:TEMP\R019-local.jsonl"
$root = ($rows[0] | ConvertFrom-Json).root
$a,$b,$c = $rows[1..3] | ForEach-Object { $_ | ConvertFrom-Json }
$flags = @('--direction','dsh-to-codex','--session',$a.file,'--source-profile',$a.target,
  '--target-profile',$b.target,'--cwd',"$root\work",'--allow-version','--json')
node tools/sync.mjs doctor @flags
node tools/sync.mjs plan @flags
node tools/sync.mjs apply @flags
node tools/sync.mjs rollback --run $c.runId --target-profile $c.target --json
```

脚本保留临时目录。首行给出 root 和随机标记，随后三行分别为合成 rollout → dsh、dsh → cx、cx → back。每步先 plan 后 apply，再验证重复 NOOP。上面额外两步预期 NOOP，最后只回滚未使用的 back 副本。反方向换为 codex-to-dsh，源 profile 用 $b.target，会话用 $b.file，目标用 $c.target。--session 接受源内绝对路径、相对路径或 sessions 下唯一 UUID。--cwd 可省略，指定时须与记录一致。默认缩进 JSON，--json 单行。成功退出 0，失败退出 1，查看 code、源目标与 hint。DEPENDENCY_MISSING 检查程序路径，UNSUPPORTED_VERSION 核对矩阵，FORMAT_CHANGED / UNSUPPORTED_CONTENT / VERIFY_FAILED 保留原件停止，LOCKED 先核查是否有活跃进程，CONFLICT / BAD_BACKUP / UNSAFE_PATH 不强行覆盖或删除。

## 文件与恢复

plan 返回候选路径、角色、逐条 SHA-256、源摘要和写入列表。runId 和时间为预览值，以 apply 输出为准。apply 在目标 .roadbook-sync.lock 互斥下重算计划。DSH 方向以固定三项 ZIP 调内部导入器，拦截注册与代理启动，独立进程重读。Codex 方向仅向隔离 app-server 交付临时 Claude JSONL，detect/import 后重启 list/resume，按源 ID 和方向重写目标元数据 ID，再用空白 profile 冷读最终文件。只去掉多出的末尾导入标记。目标不复制临时索引或数据库。

只新增，原文件不存在，故备份为 `.roadbook-sync/<runId>/manifest.json` 的 original=null，无旧字节可复制。先落 manifest 再落会话，同目录独占临时文件、刷盘、硬链接原子新建，再移除临时名。要求文件系统支持硬链接，无替换式降级。重复以方向、源 ID、cwd 与消息摘要、目标 profile 判断，原件或目标变化拒绝。rollback 也可用位置参数 runId，核对清单校验和、派生路径和文件摘要后移除新增文件与清单，可能留空目录。明文会话、路径及摘要视为私密数据。仅信任本机受控目录，清单校验和不防人为重签，锁只协调 Sync，操作时关闭宿主。不能抵御恶意并发换目录、断电或强杀，出现残锁或半成品先保全目录与日志再人工核查。

目标链接创建或隔离文件删除是业务提交点。成功后解锁失败仍退出 0，返回 LOCK_RETAINED 和锁路径。临时名清理失败报告 TEMP_RETAINED。停止后续操作并核实锁归属及文件身份，不自动抢锁。回滚把目标改名为同目录随机 .held 文件，在移除清单前后复核文件身份、内容和原路径。变化时恢复清单，原位置空闲才以硬链接恢复文件。原位置被重建时保留两份并报 CONFLICT，恢复受阻时保留隔离文件供人工处理。保全目标目录、.held 和清单，禁止直接清理。仅协调遵守锁约定的进程，不保证消除最后一次检查后恶意写入的竞争窗口。

## 人验门槛（未通过前不可称为可用）

2026-12-30 已用上述新版隔离参数验证四条合成消息双向严格重读和 NOOP。默认测试 `node --test tools/test/sync*.test.mjs` 只用临时夹具和假宿主。

1. 经人同意在独立 Windows 测试账号或虚拟机执行上述演练，保存版本、命令、退出码和日志。确认宿主均已退出，测试账号无真实聊天。仅在可确认 profile 隔离时继续。
2. 在同一 PowerShell 设置 `$env:DSH_HOME=$a.target`、`$env:CODEX_HOME=$b.target`，执行 `& $a.dsh`，在 DSH 打开 $root\work。另在相同环境执行 `& $b.codex resume $b.targetId -C "$root\work"`，并检查 Codex 会话列表。两端各应只有一条对应会话，核对四条内容、随机标记、代码块、工作目录。不得用手补注册掩盖不可见。
3. 仅由人开启测试账号的真实续聊，分别问“我让你记住的标记是什么？”，确认两端收到正确回复。退出并重开两端，再核对可见性、回复和 cwd。续聊后文件已变，回滚应拒绝，恢复演练使用上面未续聊的 back。任一端不可见、无法续聊或原数据受损即停止并记未通过，留存脱敏证据，不合并发布。
