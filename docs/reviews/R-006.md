# R-006 独立审查单

- 审查者：独立审查子代理 `reviewer`（未参与 R-006 实现；只读需求单、仓库规则、diff、git 历史与实跑输出，不看作者自评）。
- 日期：2026-12-16（Asia/Shanghai）。
- 结论：**通过**；must-fix **0** / should **3** / nit **1**。

## 1. 范围与基线

- 基线：`eb4eb7c9952b343c3ee35ed2190d57ca297d135a`（R-005.10）。
- 审查头：`dc508545a75fd267d9c3f9ea7ea18f9a7ca8a598`（`main`，R-006.5）。
- 范围：`git diff eb4eb7c..HEAD`，13 个文件，+858 / -7；审查前 `git status --porcelain=v1 --untracked-files=all` 为空。
- 文件：`IDEAS.md`、`STATE.md`、`docs/specs/R-006.md`、`cards/` 四张新卡、`tools/flow.mjs`、`tools/lib/flow.mjs`、`tools/lib/trace.mjs`（仅导出）、`tools/test/flow.test.mjs`、`README.md`、`PROCESS.md`。
- 规则与需求依据：`AGENTS.md`、`PROCESS.md`（含审查清单与发布清点）、`docs/specs/R-006.md`。
- 运行环境：Node `v26.13.0`，Windows。审查只写了本文件，未改代码、状态、索引、HEAD 或分支；变异与基线对照均在系统临时目录的克隆里进行，用后删除。
- 未到期不判：R-006 尚未发布，发布清点六条不在本轮判定；R-007 竖切验收（取卡记录、卡改变行为的证据）尚未发生，待发布后验证。

## 2. 验收逐条判定

| # | 验收项 | 结论 | 命令 / 退出码 / 关键输出 |
| :-: | :-- | :-: | :-- |
| 1 | 四张卡入库、五字段、出处、2G 中文重写、改前无 `cards/` | **通过** | `git ls-tree -r --name-only eb4eb7c -- cards` → 无输出，exit 0（改前不存在）。`git diff --name-status eb4eb7c..HEAD -- cards` → 四个 `A`，文件名逐字匹配。四张卡 `cards/2-2-需求范围.md:3-7`、`cards/4-1-分批编码.md:3-7`、`cards/4-2-代码审查.md:3-7`、`cards/5-1-归档.md:3-7` 均含阶段/触发/产物/出口/出处；`出处` 均指向 `D:/Code/RoadBook/playbook/<同名卡>.md`，四个 v1 文件实际存在且主题对应。通读四张卡：内容为 2G 口径的中文重写，未含 `_qc/`、`check.ps1`、PowerShell 或 v1 的行数倍率阈值。`node --test tools/test/flow.test.mjs` 的「首批卡」用例 pass（13/13，exit 0）。 |
| 2 | 只读入口：文本/JSON 字段、R-005 不报缺失、未知 R 号 exit 1 | **通过** | `node tools/flow.mjs --card R-006` → exit 0：`flow · R-006 · 阶段：建设`；已有两项（需求单已批准、取卡记录）；缺失两项（独立审查单、已发布版本）；下一步「按卡分批建设，每笔经 gate 与回执提交；完成后请独立审查」；`卡：4-1 分批编码 cards/4-1-分批编码.md`（卡号+标题+路径）。`--card R-006 --json` → exit 0，单行 JSON，键含 `ok,card,stage,have,missing,next,cards`，`cards[0]` 含 `id,title,path,stage`。`node tools/flow.mjs --card R-005` → exit 0：`阶段：已交付`、`缺失：无`、`卡：无`；`--json` 同判 `stage:"已交付", missing:[]`。`node tools/flow.mjs --card R-999 --json` → exit 1，`{"ok":false,"code":"CARD_NOT_FOUND","message":"没有找到需求 R-999；不代拟新需求"}`；R-014、R-0060 同为 exit 1；非法格式 `abc` exit 2。只读实测：真实仓库连跑 R-005、R-006 各一次，exit 0/0；运行前后对仓库全部 484 个文件（含 `.git/` 内全部文件）逐一 SHA-256，排序后 `Compare-Object` 差异数 0。 |
| 3 | 阶段派生与负控夹具 `tools/test/flow.test.mjs` 退出 0 | **通过** | `node --test tools/test/flow.test.mjs`，时间 2026-12-16 02:01:39–02:02:17 +08:00，exit 0：`tests 13 / pass 13 / fail 0 / skipped 0`，`duration_ms 37942.7463`。分支覆盖与空记录负控见下表；只读用例与独立的 484 文件哈希互相印证。 |
| 4 | 用法可发现：README 增 flow 与卡片用法；PROCESS/AGENTS 只加入口指引、不改判据、单独一笔 | **通过** | `README.md:54-63` 新增「流程入口（G2）」：阶段含义、只读/非门禁、两条示例命令、四张卡来源与头部字段；`README.md:33` 的 88 条与实际 gate 一致。`PROCESS.md:10` 仅一段「入口（只指路，不是新判据）」，并明写完成判据仍是 `AGENTS.md` §1 与发布清点。`AGENTS.md`、`tools/gate.mjs`、`tools/lib/receipts.mjs`、`tools/lib/release.mjs` 在 `eb4eb7c..HEAD` 无改动。提交 `dc50854`（R-006.5）只含 `PROCESS.md`、`README.md`；实现提交 `742e3f9`（R-006.4）在它之前，判据改动未与受保护实现同批。 |
| 5 | 每笔经 receipt、gate exit 0、原 75 条不改仍绿、测试总数增加、发布时按清点 | **通过（发布清点未到期）** | `git log eb4eb7c..HEAD --format=...` 得 R-006.1–R-006.5 五笔；逐笔 `node tools/receipt.mjs show --rev <sha>` exit 0，五个回执字段齐全且为 `R-006` / `R-006.1`…`R-006.5`（详见 §4.4）。完整 `node tools/gate.mjs`，时间 02:03:24–02:06:15 +08:00，exit 0：<br>`gate · RoadBook_2G @ dc50854`<br>`[绿] tests 88/88`<br>`[绿] receipts 56/56`<br>`gate = 0`。基线对照：临时克隆检出 `eb4eb7c` 后 `node --test tools/test/` exit 0，`tests 75 / pass 75 / fail 0`。`git diff --name-status eb4eb7c..HEAD -- tools/test` 只有 `A tools/test/flow.test.mjs`，原测试文件零改动；总数 88 = 原 75 + 新 13。发布清点留待发布段。 |

### 2.1 R-006.3 阶段分支逐项

| 需求单分支 | 夹具/实际观察 | 结论 |
| :-- | :-- | :-: |
| 无需求单但已在 STATE/IDEAS 出现 | 用例「需求：无需求单但已在 STATE/IDEAS 出现」→ `stage:"需求"`，missing 含需求单与批准，候卡 `['2-2']`，exit 0 | 通过 |
| 状态 draft | 用例「需求：draft 不得报已批准」→ `stage:"需求"`，missing 含「获批」，have 不含「已批准」，`next` 匹配 `/批/`，exit 0 | 通过 |
| approved 无取卡记录 | 用例「取卡：approved 无取卡记录」→ `stage:"取卡"`，missing 含取卡记录，候卡 `['2-2','4-1','4-2','5-1']`；写入非空 `## 取卡` 后同一入口 → `stage:"建设"`，have 含取卡记录，候卡 `['4-1']` | 通过 |
| 空的 `## 取卡`（只有 HTML 注释） | 负控用例 → `stage:"取卡"`，仍报缺失取卡记录 | 通过 |
| 建设阶段无审查单 | 用例「建设：无审查单」→ `stage:"建设"`，不等于审查/已交付，missing 含审查单与已发布版本，候卡 `['4-1']` | 通过 |
| 有审查单、无对应已发布 tag | 用例「审查：有审查单、无 tag」→ `stage:"审查"`，不等于已交付，have 含审查单，missing 含已发布版本，候卡 `['4-2','5-1']` | 通过 |
| 已发布 tag、过程文档已删 | 夹具用例与真仓库 R-005 用例均 `stage:"已交付"`、`missing:[]`；夹具 `have` 含 v0.9.0 且 `cards:[]`；真仓库 `--card R-005` exit 0 | 通过 |
| 有 tag 但 CHANGELOG 缺本节 | 负控用例 → 不报已交付，missing 指明 `CHANGELOG` 缺本节 | 通过 |
| 未知 R 号 | 夹具 R-999 → exit 1、`CARD_NOT_FOUND`、不生成 `docs/specs/R-999.md` | 通过 |
| 只读：工作树、索引、HEAD、文件清单 | 测试在夹具与临时 cwd 三跑前后比较 head/status/ls-files --stage/递归文件清单/scratch 目录，deepEqual 通过；真实仓库另做 484 文件全量哈希无变化 | 通过 |

## 3. 红绿负控检查

### 3.1 绿与已有负控

- 未变异真实仓库：`node --test tools/test/flow.test.mjs` exit 0，13/13 pass（02:01:39–02:02:17）；完整 gate exit 0，88/88 + 56/56（02:03:24–02:06:15）。
- 基线绿：临时克隆 `eb4eb7c` 跑 `node --test tools/test/` exit 0，75/75 pass。
- 内置负控确实存在且断言到阶段：空 `## 取卡` 仍停「取卡」；有 tag 但 CHANGELOG 缺节不得报「已交付」；draft 不得进 have 的「已批准」；建设无审查单不得报审查/已交付。未知 R 号另断言不落盘需求单。
- 非目标对照：`node tools/trace.mjs --cycle R-005 --json` 在真实 HEAD 与临时基线 `eb4eb7c` 均 exit 0，两份输出文本一致（2261 字符），`tools/lib/trace.mjs` 只增 `export`，既有输出契约未被改动。

### 3.2 变异负控（临时克隆 HEAD，逐项只改 `tools/lib/flow.mjs`，退出码均为 `node --test tools/test/flow.test.mjs` 的退出码）

| 变异 | 改法 | 退出码 / 通过数 | 真红的关键输出 |
| :-- | :-- | :-- | :-- |
| M1 批准门被绕过 | `const approved = status === 'approved';` → `const approved = true;` | exit 1，11 pass / 2 fail | 「无需求单」与「draft」两用例失败：`actual: '取卡'`，`expected: '需求'` |
| M2 取卡门被绕过 | `const took = spec ? hasTakeCards(spec.text) : false;` → `const took = true;` | exit 1，11 pass / 2 fail | 「取卡：approved 无取卡记录…」与「负控：空的 ## 取卡 不算记录」失败：`actual: '建设'`，`expected: '取卡'` |
| M3 有审查单误当已交付 | 阶段入口 `if (release.delivered)` → `if (release.delivered \|\| reviewed)` | exit 1，11 pass / 2 fail | 「审查：有审查单、无 tag」失败：`actual: '已交付'`，应「审查」；CHANGELOG 缺节负控也失败：`actual: '已交付'` |
| M4 只读入口写缓存 | `buildFlow` 开头 `fs.writeFileSync(path.join(root, '.flow-cache'), 'x');` | exit 1，12 pass / 1 fail | 「只读：连跑前后…」失败：`status: '?? .flow-cache\n'`，`files` 多出 `.flow-cache` |
| M5 缺 CHANGELOG 节也算已交付 | `delivered: version.state === 'artifact',` → `delivered: version.state !== 'missing',` | exit 1，12 pass / 1 fail | 「负控：有 tag 但 CHANGELOG 缺本节 → 不报已交付」失败：`actual: '已交付'` |

五项变异均使对应判据由绿转红，失败原因与变异语义一致；未变异的仓库/克隆为绿，说明这些判据不是空断言。M4 只写文件，索引与 HEAD 的只读断言在既有只读用例中通过 `ls-files --stage` / `rev-parse HEAD` 直接比较；本次未另造写索引或改 HEAD 的变异。

## 4. 审查清单六项

1. **范围：通过（无明显越界）。** 13 个变更文件都能对回 R-006：想法激活与需求单（.1）、批准记录与 STATE（.2）、四卡与取卡记录（.3）、flow 只读入口/复用导出/13 条测试（.4）、README 与 PROCESS 入口（.5）。非目标中的 gate、回执 schema、release 检查、AGENTS、STATE 裁决区写入逻辑均未被改；`trace` 只增导出且 R-005 输出逐字一致。需求单 approved 与 STATE 裁决区落笔的授权原话只能按仓库记录采信，是否确为用户本意属人判，本次未发现反证。
2. **验收：通过。** 5 条逐条有实跑命令、退出码与关键输出（§2）；R-006.3 的六个分支及额外负控都有对应用例，13/13 绿；真实 R-005 与未知 R 号均已实跑。发布清点与 R-007 竖切证据未到期。
3. **红绿：通过。** 新增判据有内置负控；审查另做 M1–M5 五项变异均真红（§3.2），基线 75/75、当前 13/13 与 88/88 均为绿。边界健壮性缺口见 findings（S1–S3、N1），不推翻本次验收夹具的覆盖。
4. **证据：通过；工具调用本身属人判。** 五笔回执的五个字段均齐全且自洽，Card 全为 `R-006`，Batch 为 `R-006.1`…`R-006.5` 连续无重复；Anchor 逐笔指向前一笔，Scope-Sha 经 gate 的 `verify` 校验与每笔实际改动路径一致（gate receipts 56/56 全绿，含 Range 校验）。Roadbook-Gate 记录为 75/75、75/75、75/75、88/88、88/88，最后两笔在新增测试已入工作树后读得 88/88，与提交前读数口径不矛盾。回执字段自洽不能证明实际调用过 `receipt.mjs`，只列可疑项：本轮无能判的可疑项。R-005 历史遗留的 receipts 读数差已在 STATE 记录，不属于 R-006 diff。
5. **状态：通过。** `HEAD=dc50854`；`v0.5.0^{commit}=aec8b6e`，为注解 tag，与 `STATE.md:15-16` 的版本/锚点一致；`STATE.md:13-14` 当前需求 R-006、下一步 R-006 建设，仍是进行中的需求。README 写「R-006 建设中，已将卡片与入口落地，待独立审查与发布」，完整 gate 的 HEAD `dc50854` 与其一致。审查前工作树干净；写本审查单后仅此文件为新增未跟踪，未见其他改动。记录区仍是上一圈 R-005 released，属收尾前正常状态；STATE 裁决区仍写「R-006 建设」而 README:3 写「下一步 R-006 审查交付」，两者都指向 R-006，且无审查单时 flow 也派生「建设」，未作为 finding。
6. **承诺：基本一致，边界缺口见 findings。** README 所称只读、非门禁、未知 R 号 exit 1、88 条测试均已实跑吻合；PROCESS 入口自限为「只指路，不是新判据」，实际未改完成判据；四张卡的五字段、中文 2G 口径与出处属实。文档/代码不一致的边界：状态 `building/review/released` 被当未批准（S1）；证据文案要求「注解 tag」，实现接受轻量 tag（S2）；`releaseOf` 注释称 tag「覆盖」需求提交，实现只认 tag 提交本身属于该卡（S3）；「非空取卡」把空代码围栏计为记录（N1）。

## 5. Findings

- `tools/lib/flow.mjs:158-169 | should | 需求单状态只认精确的 approved：按 PROCESS 模板把状态推进为 building/review/released 后，flow 反向报「需求」并要求重新报批。`
  - 可复现依据：临时夹具仓库的 STATE 提及 R-007，需求单头部 `状态：building`（或 `review`、`released`）且已写非空 `## 取卡`；`node tools/flow.mjs --card R-007 --cwd <tmp> --json` → exit 0、`stage:"需求"`、`next:"请用户批需求单；批准后把状态改为 approved 并落裁决区"`、missing 含 `需求单获批（当前状态：building）`。同一夹具仅把状态改为 `approved` 的对照 → `stage:"建设"`。PROCESS.md:38 模板列出这五个状态值，且 `git log --all -p -- docs/specs` 中 R-001 的需求单实际用过 `状态：review（首圈 bootstrap…）`。影响：合法状态一旦推进，导航会把已批准在建的需求打回「待批」。
- `tools/lib/flow.mjs:120-124 | should | 复用 trace.findVersion 时未核 tag 类型，轻量 tag 也被报成「已交付」，与 flow 自己要求的「注解 tag」证据及 PROCESS 发布清点第 5 条不一致。`
  - 可复现依据：临时夹具含 approved+取卡需求单、审查单、带 `[0.9.0]` 节的 CHANGELOG，release 提交删除过程文档并带 R-007 回执，仅用 `git tag v0.9.0`（非 `-a`）打 tag；`git cat-file -t v0.9.0` → `commit`；`node tools/flow.mjs --card R-007 --json` → exit 0、`stage:"已交付"`、`missing:[]`、have 含 `已发布版本 v0.9.0（tag + CHANGELOG 本节）`。根因是 `tools/lib/trace.mjs:51-68` 的 `readTags` 读取了 `objecttype` 却只保留 peeled/object commit，未区分 annotated 与 lightweight。影响：发布证据不合规时入口仍给终点状态。
- `tools/lib/flow.mjs:110-120 | should | 注释承诺「需求的提交被某个版本 tag 覆盖」才算已交付，实现只检查 tag 指向的提交本身是否在该 card 的提交组里：tag 打在覆盖该需求的后续整合提交上时，已发布需求会被报「审查」并称缺已发布版本。`
  - 可复现依据：临时夹具中 R-007 的 approved+取卡需求单与审查单先入库，随后一笔带 `Roadbook-Card: R-008` 的提交删除过程文档并把 CHANGELOG 补出 `[0.9.0]`，再对该提交打注解 tag `v0.9.0`；`node tools/flow.mjs --card R-007 --json` → exit 0、`stage:"审查"`、missing 含 `已发布版本（注解 tag + CHANGELOG 本节）`；同一个 tag 下 `--card R-008 --json` → `stage:"已交付"`。原因是 `findVersion`（`tools/lib/trace.mjs:367-371`）要求 `tag.commit` 属于 `repo.groups.get(card)`，而非判断 tag 是否覆盖该组提交。影响：整合提交/合并提交承载 tag 的发布方式下产生假阴性；本仓库现行「发布提交带本卡回执」惯例下暂不触发。
- `tools/lib/flow.mjs:107 | nit | 「## 取卡 非空」只剥 HTML 注释后看长度，空的代码围栏也算取卡记录，阶段直接进入「建设」。`
  - 可复现依据：把夹具需求单的取卡正文换成两行 ``` 的空围栏；`node tools/flow.mjs --card R-007 --json` → exit 0、`stage:"建设"`、have 含 `取卡记录（需求单 ## 取卡）`。影响：占位空块可绕过「非空」负控；按需求单字面（非空文本）仍判通过，故仅 nit。

## 6. 结论

**通过：must-fix 0，should 3，nit 1。** 五条验收在本次审查头 `dc50854` 上均有可复跑的绿证据；新增的阶段/只读判据经空记录内置负控与五项临时变异验证为真红。三条 should 是阶段状态口径与发布 tag 判定的边界缺口，建议在后续小批修正（不阻塞本轮验收）；must-fix 的最终裁决与是否发布由人决定。审查者未修改任何代码、回执或 STATE，仅新增本审查单。
