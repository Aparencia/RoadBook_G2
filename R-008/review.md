# R-008 独立审查单

- 审查者：`reviewer-r008`（独立子代理；未参与 R-008 实现，只按给定需求单、diff、规则与实跑输出审查）
- 日期：首轮 2026-12-21；第二轮独立复检 2026-12-21（Asia/Shanghai）
- 仓库／分支：`D:\Code\RoadBook_2G`／`main`
- 起点：`a2fb2d532053765e8af3857e404d215dae59290f`（R-007.14）
- 首轮审查头：`eb76561cdb27596bd7fa7dbcd3b052cff3d7544b`（R-008.5）；首轮 diff `a2fb2d5..eb76561`，5 笔提交、15 个文件、+949/-19。
- **最终复检头：`819f0adf8b7e3bd72de8b2edc33b5d6af8dad683`（R-008.6，R-008.6 修复提交）**；增量 `eb76561..819f0ad`，1 笔提交、7 个文件、+199/-41；最终完整范围 `a2fb2d5..819f0ad`，6 笔提交、15 个文件、+1138/-50。两段 diff 的 `git diff --check` 均退出 0。
- 只读声明：除本审查单外未修改真实仓库；变异、完整 gate 和临时夹具均在系统临时目录的独立 clone 中做，第二轮结束后已删除整个临时目录。首轮写单前真实工作树为空；第二轮审前 `git status --porcelain=v1 --untracked-files=all` 仅 `?? docs/reviews/R-008.md`。

## 最终结论（第二轮）

**通过。最终 must-fix 0／should 0／nit 0。** 首轮 1 must-fix／4 should／1 nit 已逐条核实关闭，未发现新开项。R-008 仍处于审查态，尚未发布、无 `v0.8.0`；发布后竖切、清点、tag 与归档未到期，不据此扣分；本审查单待 lead 入库。

## 第二轮独立复检（最终）

### 1. 增量范围与 R-008.6 回执

- 新头 `819f0ad…` 比首轮头只多 1 笔：`R-008.6 fix(flow): 审查修复：章节扫描忽略注释/围栏假标题；强化问卷测试与文档口径`。仅改 7 文件：`tools/lib/flow.mjs`、`tools/test/flow-clarification.test.mjs`、`tools/test/requirements.test.mjs`、`docs/specs/R-008.md`、`cards/2-2-需求范围.md`、`design/requirements/README.md`、`README.md`；逐文件通读增量，全部对应 F1–F6，没有越界。相对起点的 15 文件范围仍只含 R-008 的卡片、问卷、文档、flow 接入、测试及批准／状态记录；此增量未改 `STATE.md`、首轮交付的卡片／四包、`tools/flow.mjs` 及受保护文件，全量中 `STATE.md` 仅在 .2 落批准记录，`AGENTS.md`、`PROCESS.md`、`tools/gate.mjs`、回执与发布检查、`CHANGELOG.md` 零改动。
- `node tools/receipt.mjs show --rev 819f0ad` 退出 0：7 文件；`Roadbook-Card: R-008`；`Roadbook-Batch: R-008.6`；`Roadbook-Anchor: eb76561cdb27596bd7fa7dbcd3b052cff3d7544b` 等于唯一父；`Roadbook-Scope-Sha: 820b30a827bc`；`Roadbook-Gate: gate=0;tests=111/111;receipts=78/78`。
- `node tools/receipt.mjs verify --range eb76561..HEAD` 退出 0：`1 绿 / 0 黄 / 0 红`；`--range a2fb2d5..HEAD` 退出 0：`6 绿 / 0 黄 / 0 红`。Scope-Sha 由工具按真实改动路径重算相符；仍不证明是否用 `stage`／手写与否，未发现可疑项。
- 提交前读数对账：父 `eb76561` 的历史回执数是 78；R-008.6 提交时工作树已含新增 2 条结构测试，所以声明 `tests=111/111;receipts=78/78`。提交后新增本笔回执为 79，测试仍 111。独立全量 gate（临时 clone，2026-12-21 Asia/Shanghai）退出 0：`gate · head @ 819f0ad`、`[绿] tests 111/111`、`[绿] receipts 79/79`、`gate = 0`；与 README `3,33` 的 111 条一致，也衔接首轮 .5 的 109 条测试／78 回执。前五笔回执、Card/Batch/Scope/Gate 及首轮旧结论保留有效；本次新增测试后 .6 的声明不是「父提交历史回执 78 与 HEAD79 混用」。

### 2. 首轮 findings 逐条核销

| 首轮项 | 原严重度 | 修复与独立验证 | 二轮状态 |
| :-- | :-- | :-- | :--: |
| F1 `tools/lib/flow.mjs` 注释／围栏假标题 | must | 新 `scanMarkdown`（`189-238`）状态化处理注释、未闭合注释和围栏，`sectionHasSubstance`（`241-279`）只认 `kind:'text'` 的标题／章界。直接探测整节仅在注释中、仅在反引号／波浪围栏模板中均 `false`；新测试增加 `commentedSection`、`fencedTemplate` 负例，目标测试绿。 | 已关闭 |
| F2 `tools/lib/flow.mjs` 未闭合注释、普通格式标签 | should | `scanMarkdown:206-227` 未闭合注释吞到文末；`SECTION_LABELS:131-165` 覆盖已知事实／待决／类型／模式／启用等及中英括号、空格归一，标题／加粗／列表／引用行沿用过滤。直接探测未闭合注释、普通标签、冒号空标签、列表／引用／加粗标签全部 `false`。 | 已关闭 |
| F3 `tools/test/requirements.test.mjs` 只查列名，M2 假绿 | should | `tablesOf`／`substantive` 及逐行断言（约 `18-42,78-107`）检查每问四列均非空非占位；新增树矩阵逐行建议（`137-148`）与相对链接解析（`150-174`）。临时 clone 重做首轮 M2：清空十行推荐默认／跳过 → 退出 1、5 pass／1 fail、`ui-visual.md 第 1 行 推荐默认 为空/占位`；另把树矩阵首行改 `默认不做` → 退出 1、`文件树矩阵第 1 行缺首版建议档位`；把 README 一个链接改坏 → 退出 1、`README.md 坏链：CHANGELOG-missing.md`。三个负控均真红。 | 已关闭 |
| F4 `docs/specs/R-008.md:100`「五条」与四条 | should | 当前 `docs/specs/R-008.md:100` 已改「四条硬条件」；第 5 节 `81-86` 与 `cards/2-1:71-78` 仍为四条编号条件，实质无缺漏；指定文档搜索已无「五条硬条件」。 | 已关闭 |
| F5 `cards/2-2-需求范围.md:13`「最多五个」预算歧义 | should | 当前 `cards/2-2-需求范围.md:13` 改为「预算按 2-1：每轮默认最多 3 个影响决策的问题，答完先更新需求单再决定下一轮」，与 `2-1:22`、`design/requirements/README.md:23` 同口径；相关文档已无「最多五个」。 | 已关闭 |
| F6 两处 Mermaid「只报 missing」 | nit | `docs/specs/R-008.md:172` 与 `design/requirements/README.md:19` 均改为「缺 ## 澄清：missing / next 提示」；需求单 `207` 同步为「只在 missing 与 draft 的 next 提示」。实际 `buildFlow` 仍只在未 approved 的 draft 分支改 next，阶段／gate 分支未变。 | 已关闭 |

### 3. 新扫描器专项探测（无新误判／无回归）

- 用 `node --input-type=module -` 直接导入新头 `hasClarification`，对 18 个应 `false` 形态全部返回 `false`：无章节、空节、成对注释、空反引号围栏、空波浪围栏、纯标题、加粗标签、F1 整节在注释／围栏模板、F2 未闭合注释、普通标签（裸行／冒号／列表／引用／加粗）、仅行内注释行、注释包住围栏、围栏假标题在真节前但真节为空。对 9 个应 `true` 形态全部返回 `true`：真实直通短记录、真实标准记录、注释模板后接真实章节、真节内成对行内注释、真节内多行注释夹假标题、真节内非空代码、真节内数据表、含 `<!--` 字样的真实正文、真实 R-008 需求单；汇总 `MISMATCHES=0`。`hasDiagramDecision` 对真实 R-008 图示及既有「不画：理由」正例仍为 `true`。
- 既有 `node tools/test/flow-clarification.test.mjs`（新头临时 clone）退出 0、6/6；`requirements.test.mjs` 退出 0、6/6；全量 gate 111/111 还覆盖旧图示、阶段、只读与历史交付回归。未发现新扫描器引入的阶段误判或只读回归；围栏内非空文本按结构算正文、机器不评其语义，与「只判结构」边界一致。

### 4. 当前 flow、机器边界与最终计数

- 新头实跑 `node tools/flow.mjs --card R-008 --json` 退出 0：因真实工作树已有本审查单（未跟踪），`stage:"审查"`，`have` 含需求单已批准、图示取舍、需求澄清、取卡记录、独立审查单，`missing` 只余已发布版本；git 头自身没有审查单，所以入库前仍由人裁后走发布，不把审查者文件当成已批准。`git tag --list 'v0.8*'` 为空，`v0.7.0`／STATE／锚点未变；`STATE.md` 裁决区仍与批准记录一致，记录区收尾未到期。
- 全量 diff 未增独立 LLM 服务、插件、侧栏、爬虫、原型平台、依赖或 gate 判据；新扫描器只判 Markdown 结构，不评澄清质量、问题通俗度、假设成立或探索手段是否使用；`README.md:86-87`、`design/requirements/README.md:66` 的机器／人边界仍成立。
- **最终计数：must-fix 0／should 0／nit 0。仍未关闭的 R-008 findings：无。** 不属于 R-008 findings、但未到期的发布后竖切／清点／tag／归档仍不判；R-007 已接受 F9 等旧残余继续留在 IDEAS／STATE，不混入本轮计数。审查单未提交是正常的，交 lead 入库。

## 首轮审查记录（eb76561；原始结论与 findings 保留）

### 首轮结论先行（当时：退回）

**退回建设。must-fix 1／should 4／nit 1。** 正常路径、内容型交付、提交回执和边界总体成立；阻断项是新增的 `## 澄清` 空壳判定仍把「整节只在 HTML 注释或代码围栏模板中」误判为已有实际澄清，直接违反验收 4 的注释空壳负例。

### 一、范围（首轮）

**结论：只做 R-008 内的事，未发现越界。**

- R-008.1–.3 只改 `IDEAS.md`、`STATE.md`、`docs/specs/R-008.md`：需求单草稿、人批后的 approved／裁决区落笔、取卡记录，均在本单取卡与澄清记录内。
- R-008.4 新增 `cards/2-1-需求澄清.md`、`design/requirements/` 五份文档与 4 条结构契约测试。
- R-008.5 新增 6 条 flow 澄清测试，并把 `## 澄清` 接进 `tools/lib/flow.mjs`、`tools/flow.mjs` 帮助文本、`2-2` 和 README；属于验收 4、5。
- 未改 `AGENTS.md`、`PROCESS.md`、`tools/gate.mjs`、回执实现／schema、发布检查、`tools/release.mjs`、`tools/lib/release.mjs`；未加依赖、插件、服务或新顶层阶段。`CHANGELOG.md`、版本 tag 未动是发布未到期。

### 二、六项清单／验收逐条表（首轮）

| 验收 | 结论 | 独立复核、命令／退出码与关键输出 |
| :-- | :-- | :-- |
| 1. 澄清卡与三档 | 通过（正文）；静态测试缺口见 F3 | 通读 `cards/2-1-需求澄清.md:1-87`：头部五字段齐、阶段为「需求」；三档的表都有触发／最少动作／明确可不用，六类分类与四包选择、规则／LLM／人边界、每轮默认 ≤3 且附影响、四类探索手段、硬条件与「用户明确批准」出口均在。`node --test tools/test/requirements.test.mjs`（临时 clone，绿基线）退出 0，4/4；其中 `loadCards` 在真实仓库根读到 `2-1`，flow 夹具的需求阶段候选卡为 `2-1,2-2`。 |
| 2. README 与四份包 | 通过（内容）；测试缺口见 F3 | 通读 `design/requirements/README.md` 与四包。分类、三档、按需、四问格式齐；实际问题表共 10（通用）＋10（界面）＋12（插件）＋12（CLI）行，另界面有 12 行文件树交互矩阵；所有问题表均为非空四列（通俗问法／原因后果／推荐默认／何时跳过），每行可照做，没有「必须全答」。独立脚本核对本次改动文档 30 个相对链接全部存在、0 个坏链。`requirements.test.mjs` 退出 0（4/4）。 |
| 3. 四类可选工程手段 | 通过 | 通读卡 `33-45`、需求 README `55-60`、界面／插件／CLI 包相关段：合法借鉴给触发、2–4 候选、来源／许可证／限制／可借模式／不可照搬／适配成本／推荐、许可与外部内容边界；可视化给矩阵／示例／线框与逐项取舍；头脑风暴给 3–5 候选、收敛、不阻塞审批；原型限新界面／新项目低成本、不建平台。每种都写何时不用，直通／标准可全部不用，未设机器报缺或评分。 |
| 4. `## 澄清` 接入 flow／2-2 | **不通过（F1；另有 F2、F6）** | `2-2` 正文已接上；新测试绿基线 `node --test tools/test/flow-clarification.test.mjs` 退出 0、6/6；真实 `node tools/flow.mjs --card R-008 --json` 退出 0，阶段「建设」，`have` 含「需求澄清」，`missing` 为审查单与已发布版本；真实 R-007 退出 0，阶段「已交付」、`missing=[]`。放宽／收紧判据和注入写盘三个变异均真红（见红绿）。但只含注释或围栏模板的整节会被误判为已有，见 F1；未闭合注释／普通标签空壳见 F2。 |
| 5. R-008 自用、README、竖切 | 当前范围通过；发布后动作未到期 | `docs/specs/R-008.md:180-213` 的 `## 澄清` 有类型、探索模式、启用／未启用、已知事实、7 条已问已答、5 条采用假设和「待决：无」；所记未知与真实交付物可相互核对。README `81-87` 增入口、三档、可选／按需、流只判结构边界；真实 flow 把 R-008 派为「建设」。需求单 `215-217` 的「发布后用四包澄清下一项并留一条真实改动证据」尚未到执行时点，**未到期不判**。 |
| 6. 工程与边界 | 当前范围通过；发布后动作未到期 | 临时 clone 的 HEAD 实跑 `node tools/gate.mjs` 退出 0：`[绿] tests 109/109`、`[绿] receipts 78/78`、`gate = 0`；`node tools/receipt.mjs verify --range a2fb2d5..HEAD` 退出 0：5 绿／0 黄／0 红。原测试文件零改，仅新增 4＋6＝10 条，99＋10＝109。受保护文件 diff 为空。独立审查、清 must-fix、人放行、v0.8.0／tag／归档／竖切尚未到期，不因未做判失败。 |

### 独立实跑命令与关键输出

| 命令 | 退出码 | 关键输出／时间 |
| :-- | :--: | :-- |
| `git rev-parse HEAD`；`git branch --show-current`；`git status --porcelain=v1` | 0 | `eb76561cdb27596bd7fa7dbcd3b052cff3d7544b`；`main`；写入本审查单前输出为空 |
| `node tools/gate.mjs`（从真实仓库克隆到系统临时目录的 HEAD） | 0 | 2026-12-21 Asia/Shanghai；`gate · head @ eb76561`；`[绿] tests 109/109`；`[绿] receipts 78/78`；`gate = 0` |
| `node tools/receipt.mjs verify --range a2fb2d5..HEAD` | 0 | `合计 5 绿 / 0 黄 / 0 红` |
| `node --test tools/test/requirements.test.mjs`（临时 clone 绿基线） | 0 | tests 4／pass 4／fail 0 |
| `node --test tools/test/flow-clarification.test.mjs`（临时 clone 绿基线） | 0 | tests 6／pass 6／fail 0 |
| `node tools/flow.mjs --card R-008 --json` | 0 | `stage:"建设"`；`have` 含需求单已批准、图示取舍、需求澄清、取卡记录；`missing` 为独立审查单、已发布版本 |
| `node tools/flow.mjs --card R-007` | 0 | `阶段：已交付`；`缺失：无` |
| `node tools/diagram.mjs --stage 需求` | 0 | 正常输出需求阶段选图目录；卡片要求的命令可跑 |
| 相对链接只读脚本（扫描本次改动的 Markdown） | 0 | `relative links checked 30 broken 0` |

### 三、红绿检查（首轮，只在临时 clone 变异，已恢复并删除）

| 编号 | 变异（把判据改坏／放松） | 命令、退出码与真实红／绿 | 判读 |
| :-- | :-- | :-- | :-- |
| M1 | `design/requirements/ui-visual.md` 的问题表删掉「何时跳过」列头 | `node --test tools/test/requirements.test.mjs` → **1**；3 pass／1 fail；`AssertionError: ui-visual.md 缺列/约定：何时跳过`（测试 `52:1`，断言 `61:14`） | 真实负控：删必需结构列会红 |
| M2 | `ui-visual.md:13-22` 十行的「推荐默认」「何时跳过」两列全部填 `—`，保留列头及其余内容 | 同命令 → **0**；4 pass／0 fail | **假绿**：真正逐项指导被清空仍全绿，见 F3 |
| M3 | `tools/lib/flow.mjs:232-234` 把 `hasClarification` 放宽为 `return true` | `node --test tools/test/flow-clarification.test.mjs` → **1**；4 pass／2 fail；`none 不应算已有`（`168:1`／`175:12`）；`取卡 应报缺口`（`200:1`／`214:14`） | 真实负控：缺／空壳和 approved／building／review 缺口都能抓 |
| M4 | 同处收紧为 `return false` | 同命令 → **1**；5 pass／1 fail；`direct 应算已有`（`187:1`／`194:12`） | 真实负控：正控直通短记录会红 |
| M5 | `buildFlow` 开头注入 `fs.writeFileSync(path.join(root,'.flow-readonly-probe'),'mutation')` | 同命令 → **1**；5 pass／1 fail；只读测试 `226:1`／`250:10` 报快照差异，实际多出 `.flow-readonly-probe`，`status:'?? .flow-readonly-probe\n'` | 真实负控：只读承诺破坏会被抓到；测试后恢复代码并删探针 |
| M6 | 只删 `2-1` 正文 `## 何时算问清（硬条件）` 到文件尾 | `requirements.test.mjs` → **0**（4/4） | 头部「出口」仍保有全部硬条件，不能当作核心内容已缺；但也显示测试只做关键词扫描，见 F3 |

**结论：** `hasClarification` 的正负控、draft 的 next／missing、只读快照都有真实变异红灯；但文档契约测试停留在列名／关键词层，存在已实证的假绿；而且现有 flow 负控没有覆盖 F1／F2 的空壳形态。

### 四、证据：逐笔回执、Card／Batch、Scope-Sha 与 Gate（首轮）

| 提交 | Batch／文件数 | 五字段 | Scope-Sha（`verify` 实算相符） | 提交前 `Roadbook-Gate` | 自洽核对 |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `d28f689` | R-008.1／2 | Card `R-008`；Anchor 起点 `a2fb2d5…` | `a1c36d6e08d6` | `gate=0;tests=99/99;receipts=73/73` | 父提交仅 99 测试；含根 73 回执 |
| `e241305` | R-008.2／2 | Card `R-008`；Anchor `d28f689…` | `029d370b6400` | `gate=0;tests=99/99;receipts=74/74` | 上一笔只加 1 回执，未改测试 |
| `b155817` | R-008.3／1 | Card `R-008`；Anchor `e241305…` | `d18ef8e7fc38` | `gate=0;tests=99/99;receipts=75/75` | 只追加取卡文档；＋1 回执 |
| `acb4d30` | R-008.4／7 | Card `R-008`；Anchor `b155817…` | `997e978cef3a` | `gate=0;tests=103/103;receipts=76/76` | 新增 4 条测试，99→103；＋1 回执 |
| `eb76561` | R-008.5／5 | Card `R-008`；Anchor `acb4d30…` | `b2fd89293cea` | `gate=0;tests=109/109;receipts=77/77` | 新增 6 条测试，103→109；＋1 回执 |

- `node tools/receipt.mjs show --rev <五笔>` 均退出 0，五字段齐、Card 全为 `R-008`、Batch 连续 `R-008.1…R-008.5`、Anchor 均等于真实第一父提交，无重复批号。
- `Scope-Sha` 由 `receipt verify` 对每笔真实 changed-path 集合重算均为绿；它只证明范围相符，不证明用过 `stage`。未发现范围异常。
- 起点 `a2fb2d5` 的 `verify --range e1f39e8..a2fb2d5` 输出 72 绿（不含根提交），根提交另由 gate 单独校验，所以 .1 提交前总回执 73；HEAD 实跑为 78，逐笔 ＋1 对得上。基线测试 99，由既有历史读数与「旧测试零改＋新增 10 条」和 HEAD109 对账一致。
- **判不了／可疑项：** 工具调用自身、作者是否在每笔提交前真的实跑过该读数、是否用 `receipt.mjs stage/commit` 生成，git 对象均不可机器证明；只发现作者填数与最终仓库计数／测试变化完全自洽，**未发现可疑项**。实际历史「先失败测试再实现」的先后也没有原始失败日志，判不了，不把声明当证明。

### 五、状态（首轮）

- 实际 `HEAD=eb76561…` 在 `main`；无 `v0.8.0`，`v0.7.0` 解引用为 `76fc3ce3a7f5c5da81081ab50dbd2baa6089866c`。真实工作树在审前干净；`docs/specs/` 只有 R-008，`docs/reviews/` 原不存在，本次写入审查单后仅新增本文件，属正常未入库。
- `STATE.md` 裁决区：当前需求 R-008、下一步 R-008 建设、版本／锚点 v0.7.0→`76fc3ce`，与需求单 `状态：approved（…用户选择「批准 R-008，按单建设」）`、提交 .2 的落笔及 README「建设中」一致。裁决区改动有批准记录并在 `最近完成` 留 R-008.2；实际人是否说过该原话只凭给定批准记录，聊天本体判不了。
- `STATE.md` 记录区的「圈状态：R-007 released」仍是上一个已收圈，尚无 R-008 released／审查／发布收尾；按「每圈收尾回写」不是本轮已到期缺口，但发布清点时须更新，不能把该行误读为当前建设状态。
- `CHANGELOG.md` 最新仍 `[0.7.0]`，`node tools/flow.mjs --card R-008` 为「建设」，release 未到期，不判失败。

### 六、承诺逐条与实际对照（首轮）

- **一致：** README `3,33` 的 109 条测试与 gate 的 109/109 一致；`README:83-87` 的三档、四包、按需、人判语义与卡片／代码总体一致；`README:113` 和 `cards/` 目录确为五张卡；`README:119-121`「无独立 LLM 服务／原型平台」与 diff 一致。
- **一致：** `design/requirements/README.md:22-35` 三档与六类分类、四份包入口和实际文件吻合；实际问答行数 10／10／12／12（另 12 行树矩阵），每行四列非空；30 个相对链接全部可解析；公式化的「每项有推荐默认和跳过条件」当前内容成立，只是测试没守住（F3）。
- **一致：** `2-1:14,18-22`、`requirements/README:23` 与需求单的每轮默认 ≤3、候选不逐题强答、当前 LLM 追问且不新增服务一致；`2-1:71-80` 四条编号条件把需求单第 5 节四个编号项全部覆盖，但需求单自称「五条」见 F4。
- **边界有歧义：** `cards/2-2-需求范围.md:13` 仍是旧口径「问人，最多五个」，没有说明与 `2-1:22`／`requirements/README:23`「每轮默认 ≤3，答完可再决定下一轮」是总量还是轮次关系，见 F5。
- **不一致：** `README:86`、`2-1:69`、`2-2:24`、`requirements/README:66` 与需求单 `88,127-128` 承诺「仅 HTML 注释／空壳不算」，但整节位于注释或围栏模板时实判已有（F1）；未闭合注释、普通标签也漏（F2）。
- **图示措辞不一致：** `README:19` 与需求单 `172` 的 Mermaid 写「缺 `## 澄清` 只报 missing」，最终 flow 在 draft 同时把 next 改为先澄清（F6）；阶段／gate 不变、只读仍真。

### 七、图示与机器边界专项（首轮）

- 通读需求单 `## 图示` 的 Mermaid 与 `design/requirements/README.md:7-20` 的同一流程图：起点分类三档→需求单 `## 澄清`→硬条件＋人批→取卡／建设，与 `2-1` 三档文字一致；未把探索手段画成必跑或机器门禁。唯一措辞偏差是 flow 虚线只写「只报 missing」，实际 draft 也改 next（F6）。
- 实际 `buildFlow` 只算 `clarified` 布尔（`tools/lib/flow.mjs:287`），仅在 `have/missing`（约 `317-329`）和未 approved 的 `next`（`295-303`）使用；已交付仍清空 missing，没改阶段分支条件。未解析类型／模式／假设是否成立，未评估验收语义，未判断用了哪些探索手段，未评分，未自动批准。
- 真实 diff 没有独立 LLM 服务／客户端、插件、侧栏、爬虫、自动复制、原型平台、图渲染器或新依赖；`tools/flow.mjs` 只改帮助文案，`tools/lib/flow.mjs` 复用旧 section 解析并新导出 `hasClarification`。`AGENTS.md`、`PROCESS.md`、gate、回执／发布检查零改动，`gate` 仍只有 tests 与 receipts 两条。

### Findings（首轮，按 eb76561 行号；第二轮均已关闭）

`tools/lib/flow.mjs:184 | must | 标题定位在去注释和识别代码围栏之前，整节只在 HTML 注释或围栏模板中时仍被判为有实际澄清。`
- 触发与可验证依据：以 `node --input-type=module -` 导入 `hasClarification` 实测，`<!--\n## 澄清\n\n这是注释中的模板示例\n-->` → `true`；` ```md\n## 澄清\n\n类型：模板示例，不是本节内容\n``` ` → `true`。`buildFlow` 随后把「需求澄清」放进 `have`，draft 的 next 走到「请用户批」而非先澄清，违反需求单 `126-128` 的注释／空壳负例和 README `86` 的承诺。需要在标题扫描前同样跳过注释与围栏，并补这两种负控。

`tools/lib/flow.mjs:191 | should | 未闭合 HTML 注释和仅普通文本标签的空壳仍算实文，弱化了“仅注释／标签空壳不算”。`
- 触发与可验证依据：同一导出函数实测 `## 澄清\n\n<!-- 待补` → `true`（`191` 的正则只清成对 `<!-- … -->`）；`## 澄清\n\n已知事实\n待决` → `true`（`147-161` 只排加粗等整行与图示专用标签，不排澄清标签）。两种情况都没有可用回答／事实，却会入 `have` 并让 draft next 指向报批。

`tools/test/requirements.test.mjs:57 | should | 问卷包契约只检查列名和少数关键词，逐行清空推荐默认与跳过条件仍 4/4 绿，不能守住可照做的内容。`
- 触发与可验证依据：临时 clone 把 `ui-visual.md:13-22` 全部十行的第 3、4 列改成 `—`、保留表头，`node --test tools/test/requirements.test.mjs` 仍退出 0、tests 4／pass 4／fail 0。测试名声称验证「问题带默认与跳过条件」，实际只查表头字符串；也不自动验证相对链接（本次人工核对 30 个全通）。应至少逐行断言每问有非空推荐默认或跳过条件，并增加上述清空会红的负控。

`docs/specs/R-008.md:100 | should | 验收 1 写“五条硬条件”，而同一需求单第 5 节与 2-1 卡实际只列四条编号条件，数字不一致。`
- 触发与可验证依据：需求单 `81-86` 的编号只有 1–4（第 3 条内含「待决」与「假设默认值」两个约束），`cards/2-1-需求澄清.md:73-78` 亦为 1–4。四条的实质要求都在，卡片未漏项；应改成「四条」或把第 3 条拆成两条，避免审阅者去找不存在的第五条。

`cards/2-2-需求范围.md:13 | should | 保留旧上限“问人最多五个”，未说明与 2-1／README“每轮默认 ≤3、可再问下一轮”的关系，多轮时可超过五而两卡给出不同预算。`
- 触发与可验证依据：`2-1:22`、`design/requirements/README.md:23` 允许答完一轮后再问，每轮默认最多 3 个决策问题；若需澄清的默认假设跨两轮，按新卡可到 6 个，而 `2-2:13` 仍绝对写「最多五个」。两处没有标明一个是总量硬上限、一个是每轮指导，执行者无法判断冲突时听哪张；应在 2-2 明说总预算或改为引用 2-1 的轮次预算。

`docs/specs/R-008.md:172 | nit | Mermaid 把 flow 写成“缺 ## 澄清只报 missing”，实际 draft 同时改写 next 为先澄清；应补该分支或去掉“只”。`
- 触发与可验证依据：同名标签也在 `design/requirements/README.md:19`。`tools/lib/flow.mjs:295-303` 对缺／空壳的 draft 把 next 改为读 2-1、写 `## 澄清` 再报批，新测试 `168-179` 也断言 next 含「澄清」「批」；因此不是“只报 missing”。它仍只读、仍不改阶段／gate，影响限图示与文字精确性。

### 首轮结论（当时：退回；第二轮已核销）

**退回。must-fix 1／should 4／nit 1。** must-fix 为 F1：修复 `## 澄清` 的注释／围栏标题误判并补相应负控后，在修复后的 diff 上复检；其余 should／nit 建议一并收敛。R-008 发布后的竖切与归档清点未到期，本单不据此判失败。
