# R-009 独立审查单

- 审查者：`reviewer-r009`（未参与实现；只读代码、需求与宿主，只写本审查单）
- 日期：2026-12-21（Asia/Shanghai）
- 首轮审查头：`9c555865231de071f2ec871d6bb8302fd64efa6e`
- 二轮审查头：`db64fed021dcbe5462e0fd820fe5fb0c9b9c7a37`
- **三轮复检／最终审查头：`c61a703332df82e3033e4b5561fb1e48866acb42`**
- 首轮范围：`a68395fafe09b6f5beac9467c46dd23ea3c6edcc..9c555865231de071f2ec871d6bb8302fd64efa6e`（R-009.1…R-009.7）
- 二轮范围：`9c555865231de071f2ec871d6bb8302fd64efa6e..db64fed021dcbe5462e0fd820fe5fb0c9b9c7a37`（R-009.8，9 文件 +275/−67）
- 三轮范围：`db64fed021dcbe5462e0fd820fe5fb0c9b9c7a37..c61a703332df82e3033e4b5561fb1e48866acb42`（R-009.9，5 文件 +44/−11）
- 依据：approved `docs/specs/R-009.md`、逐笔 `git diff/show`、真实命令输出、运行中 DSH `0.3.0-rc.4` 的只读状态与安装版源码。作者说明及 STATE 自述只作待核对材料，不替代证据。

## 三轮复检（最终）

**最终结论：通过。当前未关闭 must-fix 0 ／ should 2 ／ nit 0。**

二轮的 R2-M1（must）与 R2-S1（should）均已关闭；首轮 5 must-fix + 2 should 及二轮旧项保持关闭。独立复跑确认：R2-M1 列出的 6 条英文屈折正控全部命中，两条 `Translating/explaining` 负控与 `capital/latest/translate` 原反例仍不命中；真实 pre-step 对开发请求注入两条、对翻译/解释只留一条原消息；`design:59` 已改为仅空白/行尾并明确 `/roadbook，…` 不算，README/代码/文档一致。没有新 must-fix，代码符合 R-009 验收，故通过。另留两条非阻断 should：ASCII 边界负控被抑制词掩盖（变异可存活），以及新增裸词 `feature`/屈折匹配对普通多义英语句的启发式误报；不阻断本单。

### 二轮 finding 销项表

| 二轮项 | 原级别 | 三轮状态 | 独立复核 |
| :-- | :-- | :--: | :--- |
| R2-M1 英文屈折误漏 | must | **已关闭** | `normalizeConfig({})` 实跑：`Add tests for the parser`→`test`、`Please add unit tests`→`test`、`Run the tests before merging`→`test`、`Testing is needed for this parser`→`test`、`I am refactoring the parser`→`refactor`、`Plugins are not loading`→`plugin`；另测 `debugging`→`debug`、`migrated`→`migrate`、`reviewing`→`review`、`fixes/fixed/fixing`、`releases/released/releasing` 等均命中。`Translating this bug report into Chinese`、`I am just explaining this bug`、`capital/latest/translate` 原反例均 undefined；pre-step 正控 `msgs=2`，两条非开发输入及翻译抑制句 `msgs=1`。专项关键词屈折变异 T3 真红。 |
| R2-S1 design:59 旧标点口径 | should | **已关闭** | 当前 `design/plugin.md:59` 只写「行首/空白后，后随行尾或空白；`/roadbook，…`、`/roadbook-clarify` 与 URL 不算」，与 :60、插件 README:39-40、`hasGesture` 及真实宿主一致；仓内非历史审查文本已无「或标点」残留。实跑 `/roadbook，帮我修复` pre-step `msgs=2`，`/roadbook 帮我修复` `msgs=1`。 |

### 三轮未关闭非阻断建议

| 编号 | file:line | 级别 | 一句话 |
| :-- | :-- | :--: | :-- |
| R3-S1 | `tools/test/plugin-core.test.mjs:78-82` | should | ASCII 边界的原负控全被同句抑制词先拦截；删除边界后 13 条 core 仍全绿，未真正锁住 `capital`/`latest` 等子串误命中防线。 |
| R3-S2 | `plugin/roadbook-2g/lib/autoload.mjs:18`、`:99-120` | should | 新增裸词 `feature` 及屈折展开会把普通英语多义句（如 `featured film`、`features live music`）当开发意图；属关键词启发式的非阻断误报边界。 |

#### R3-S1｜ASCII 边界变异存活（当前实现正确，负控不独立）

- 原正确实拒绝无抑制的偶然子串：真实导出实跑 `"The capital of Peru is Lima." => undefined`、`"Show me the latest news." => undefined`、`"This is a preview of upcoming events." => undefined`、`"She is a therapist." => undefined`。
- 但测试中的 `What is the capital of France?`、`Show me the latest weather forecast`、`Please translate: fix the bug` 分别先命中 `DEFAULT_SUPPRESS` 的 `what is the capital`、`weather/forecast`、`translate`，所以根本走不到关键词边界判断。临时 clone 变异 **T2** 把 `termIndex` 的 `(?<![a-z0-9])…(?![a-z0-9])` 删除后：core `tests 13 / pass 13 / fail 0`，exit 0；同一变异下直接探测却得到 `"The capital of Peru is Lima." => api`、`"Show me the latest news." => test`、`"This is a preview of upcoming events." => review`，而测试里那三条仍为 undefined。
- 建议（非阻断）：在意图用例增加不含任何抑制词的独立边界反例，如上述 Peru/latest news/preview/therapist，期望 undefined；保留现有抑制正控。这样 M5 的边界与抑制两条防线都能分别变红。

#### R3-S2｜多义词启发式边界（非阻断）

- 实跑下列普通非开发语境（经 `matchIntent(..., normalizeConfig({}))`）：

```text
"We watched a featured film." => feature
"This restaurant features live music." => feature
"She fixed dinner already." => fix
"That bugging noise is annoying." => bug
"Birds are migrating south." => migrate
"The album was released yesterday." => release
"We reviewed the restaurant menu." => review
"He tested the recipe twice." => test
```

- 这些是完整词的真实屈折形，不是 `capital`/`latest` 式跨词子串；`fix/bug/review/release/test/migrate` 本来就是关键词，屈折后自然继承多义性。新增的裸 `feature` 不是 8 条独立屈折正控所必需（`The feature was migrated yesterday` 仍由 `migrated`→`migrate` 命中），却引入 `featured/features/featuring` 的日常误报面。建议后续把裸 `feature` 收回 `add feature/build feature/new feature` 或业务上下文短语，或明确将启发式边界写入限制；也可在后续另立关键词质量项，不必阻断当前验收。

### 三轮真实命令与输出

#### 指定三文件

命令：`node --test tools/test/plugin-package.test.mjs tools/test/plugin-core.test.mjs tools/test/plugin-optional.test.mjs`

```text
...21 条逐条通过（package 5 + core 13 + optional 3）...
ℹ tests 21
ℹ suites 0
ℹ pass 21
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 714.583
EXIT=0
ELAPSED_MS=1018
```

#### 全量 gate

命令：`node tools/gate.mjs`（2026-12-21，审查头 `c61a703`）

```text
gate · RoadBook_2G @ c61a703
[绿] tests 132/132
[绿] receipts 94/94
gate = 0
EXIT=0
ELAPSED_MS=333998
```

`git diff --check db64fed..c61a703` exit 0、无输出。`node tools/receipt.mjs show --rev c61a703`：5 文件，`Roadbook-Batch: R-009.9`，`Roadbook-Anchor: db64fed021…`，`Roadbook-Gate: gate=0;tests=132/132;receipts=93/93`（提交前读数）；`verify --range db64fed..c61a703` exit 0，`合计 1 绿 / 0 黄 / 0 红`。实际范围与声称一致，仅 `autoload.mjs`、包 README、design/plugin、STATE、plugin-core 测试；旧 111 测试及其它包文件未动。

### 三轮变异记录

临时 clone `c61a703…` 基线 `node --test tools/test/plugin-core.test.mjs`：tests 13 / pass 13 / fail 0，exit 0。每项后 `git restore -- .`，审后删除 clone 与临时 Electron 脚本。

| 变异 | 改动（仅临时 clone） | 真跑结果 |
| :-- | :-- | :-- |
| T1 全部屈折关闭 | `autoload.mjs:126` 把 variants 改为 `[lower]` | core tests 13 / pass 12 / **fail 1**，exit 1；意图用例 `:79` 先报 `Translating this bug report into Chinese` 返回 `'bug'`。证明抑制屈折有独立回归保护。 |
| T2 ASCII 边界删除 | `autoload.mjs:130` 去掉前后 lookaround，仅按裸 pattern 匹配 | core tests 13 / pass 13 / **fail 0**，exit 0（存活）；直接探测才见 `capital→api`、`latest→test`、`preview→review`。证明边界测试盲点，列 R3-S1。 |
| T3 仅关闭关键词屈折、保留抑制屈折 | `:126` 只对 `translate/translation/explain/explanation` 展开，其余 token 仅原形 | core tests 13 / pass 12 / **fail 1**，exit 1；独立正控 `:85` 报「英文屈折形应命中：Add tests for the parser」，actual undefined / expected true。证明新增正控并非靠别的词掩盖。 |

### 三轮真机只读、旧项保持关闭与收尾

- 独立只读 `plugin_manager list_plugins offset=272 limit=10`：total 278，`include:roadbook-2g` / `-clarify` / `-diagram` 三行仍 `enabled:true, fiberPhase:"active"`，模块对应包根及两个子路径；`Runtime.getVersion` 仍 `0.3.0-rc.4`。
- 三个 `Config.listConfigs` 按包名各 1 条、status 均 `absent`；profile `node_modules/roadbook-2g` 仍链接仓库 `plugin/roadbook-2g`，两侧 `package.json` SHA-256 同为 `553FCBF84F98EF4A692E40476E382CE9AE494FF2BED56493A3376C15E279D7C6`。作者记录重载核心行返回 `applied/warnings:[]`；审查者未改 profile、未安装/卸载/启停，仅确认重载后终态。真机新开发消息 pre-step 与图标/视觉未机验的原边界仍诚实保留。
- 为确认 R-009.9 未碰坏其它代码，重放旧项：M1 无服务/有服务双向 cwd 均正确（非 git→git msgs2+banner，git→非 git msgs1+空）；M2 `rewind/side/parentSession-only` 仍 false、显式子代理 true；M3 三轮重新实调安装版 `renderSkillContent`：actual-core、特殊字符、directory/url/opaque 全部 `EQUAL=true`，自动注入文本等值且含字面标记；M4 真实 `tool/result.data.message.content` 仍 `present`/原决策去重，清空 surface 后 msgs2；S1 混合数组仍整字段回退。均无回归。
- 旧 R-007 F9 / R-006 各项仍只在 STATE 留池，与本轮 5 文件无关；`AGENTS.md`、`PROCESS.md`、gate/回执 schema、旧 111 测试、三份 skill、locale/icon/清单零改动。审查者只更新本审查单；实际仓库 `git status --short` 仅 `?? docs/reviews/`，临时 clone/脚本已清理。

---

## 二轮复检记录（头 db64fed…，保留）

**二轮当时结论：退回。当时未关闭 must-fix 1 ／ should 1 ／ nit 0（三轮销项后为 0／2／0）。**

首轮 5 个 must-fix、2 个 should 的原始反例全部修复并由审查者复跑；但 M5 的英文词边界修复引入了一个新的 must-fix：只做精确整 token 匹配、词表没有常见屈折/复数，`Add tests for the parser`、`Please add unit tests`、`I am refactoring the parser` 不再自动注入，而 `Translating this bug report into Chinese`、`I am just explaining this bug` 又会误注入。另有 `design/plugin.md:59` 仍保留旧的标点让路口径，与同文件 :60、README 和修复后的代码自相矛盾。

### 首轮 finding 销项表

| 首轮项 | 原级别 | 二轮状态 | 独立复核 |
| :-- | :--: | :--: | :-- |
| M1 原始 `header.cwd` | must | **已关闭** | `resolveSessionCwd` 优先 `workingDirectory.get(session)`，缺失/抛错折叠 `workspace-root/change`；pre-step 与 banner 共用。实跑无服务与服务两种路径的非 git→git 均 `injected=true` 且有提示，git→非 git 均 `injected=false` 且 `banner=""`；服务抛错回退事件折叠正确。专项 N1 变异真红。 |
| M2 `parentSession` 误判 | must | **已关闭** | `isSubagentHeader` 已删 `parentSession` 推断；实跑仅 `parentSession`、`rewind+parentSession`、`side+parentSession+depth0` 均 false；显式 `origin:'subagent'+depth1`、`depth1` 仍 true。新测试覆盖这些 head 的注入与微提示。 |
| M3 正文转义偏离宿主 | must | **已关闭** | `renderSkillContent` 正文原样，只转义 name 属性与资源提示。用安装版 DSH 真实函数与包函数实跑 `actual-core`、特殊字符正文、directory/url/opaque：全部 `EQUAL=true`；核心正文含字面标记，`createInjectionMessage` 文本与宿主渲染完全等值。 |
| M4 可见 tool/result 未去重 | must | **已关闭** | 实跑真实 `tool/result.data.message.content` 形状，外层 envelope 含 marker 时 `surfaceState=present`，下轮 pre-step 原决策返回；清空 surface.nodes 后 `absent` 并重新注入两条。专项 N2 变异真红。 |
| M5 英文误触发／无英文抑制 | must | **已关闭（原反例）** | `capital`、`latest weather forecast`、`Please translate: fix the bug` 实跑均 `undefined`；`Please fix the parser bug` → `fix`、`review the API changes` → `review`。但同一修复产生下述新 must-fix R2-M1，原项关闭不等同词边界策略整体合格。 |
| S1 混合非法数组未回退 | should | **已关闭** | `{keywords:['做这个',42],suppressKeywords:['算了',null]}` 与含空串数组均整字段回退，实跑与内置表逐项相等；合法自定义 `[' 做这个 ','做这个']` 仍去重生效。 |
| S2 标点后 `/roadbook` 空让路 | should | **已关闭（代码）** | `hasGesture('/roadbook，帮我修复')=false`；同一输入在 git 项目 pre-step 注入两条，`/roadbook 帮我修复` 仍让路一条。残留的 design:59 文字另列 R2-S1。 |

### 二轮未关闭 findings

| 编号 | file:line | 级别 | 一句话 |
| :-- | :-- | :--: | :-- |
| R2-M1 | `plugin/roadbook-2g/lib/autoload.mjs:14-30`、`:93-108` | **must** | ASCII 精确整 token 匹配没有常见屈折/复数覆盖，导致多种明确英文开发请求不注入，同时 `translating`/`explaining` 等非开发意图又漏过抑制并误注入。 |
| R2-S1 | `design/plugin.md:59` | should | 该行仍写手打 `/roadbook`「后随行尾、空白或标点」都让路，与下一行、README:39、实际代码和首轮 S2 修复矛盾。 |

#### R2-M1｜英文词边界修复造成新的误漏

- 当前默认关键词只有 `test`、`write tests`、`review`、`refactor`、`plugin`、`debug` 等精确形式；`termIndex` 对 `ASCII_TERM` 使用前后 `(?<![a-z0-9])…(?![a-z0-9])`，所以 `tests`、`testing`、`refactoring`、`reviewing`、`debugging`、`plugins` 不会命中对应词干。默认抑制词同样只有 `translate/translation/explain`，不匹配 `translating/explaining`。
- 真实导出 `matchIntent(..., normalizeConfig({}))` 实跑：

```text
"Add tests for the parser" => undefined
"Please add unit tests" => undefined
"Run the tests before merging" => undefined
"Testing is needed for this parser" => undefined
"I am refactoring the parser" => undefined
"Reviewing the API changes" => api        （仅因 API 是另一个精确词，不是 review 命中）
"Plugins are not loading" => undefined
"Translating this bug report into Chinese" => bug
"I am just explaining this bug" => bug
```

- 再经 `apply`/`agent/pre-step` 在临时 git 项目的真实插件路径复跑：

```text
"Add tests for the parser" injected= false banner= true
"Please add unit tests" injected= false banner= true
"I am refactoring the parser" injected= false banner= true
"Translating this bug report into Chinese" injected= true banner= true
"I am just explaining this bug" injected= true banner= true
"Please translate: fix the bug" injected= false banner= true
"Please fix the parser bug" injected= true banner= true
```

- 这直接击穿规格的「开发意图（测试/重构/审查等）注入、翻译/解释抑制」；`banner=true` 只是项目内常驻提示，不能替代核心正文注入。现有 M5 正控 `Can you review the API changes and add tests?` 被 `review`/`API` 掩盖，未单独测 `add tests`，因此 21 条全绿仍漏掉。
- 修法建议：保留第一轮已修的假阳性防线，但对默认英文开发词做覆盖常见形态的匹配（例如 `test/tests/testing/tested`、`refactor/refactors/refactoring/refactored`、`review/reviews/reviewing/reviewed`、`debug/debugs/debugging/debugged`、`plugin/plugins`、`api/apis`，或等价词干规则），抑制词同步覆盖 `translating/explaining` 等；加入「只有屈折/复数形式」的独立正反控，不能只靠句中另有精确关键词而假绿。不要简单退回无边界子串匹配，否则 `capital`/`latest` 原回归会复发。

#### R2-S1｜设计文档仍保留旧标点口径

- `design/plugin.md:59` 第 6 步写「行首/空白后，后随行尾、空白或标点 → 让路」；紧邻的 `:60` 又写「后随空白/行尾，中文标点紧邻不算手势」。README:39、当前 `hasGesture` 与真实宿主都采用后者。推荐直接删去 :59 的「或标点」，避免下一读者据旧句复现 S2。属于文档残留，列 should。

### 二轮真实命令与输出

#### 指定三文件

命令：`node --test tools/test/plugin-package.test.mjs tools/test/plugin-core.test.mjs tools/test/plugin-optional.test.mjs`

```text
...21 条逐条通过（package 5 + core 13 + optional 3）...
ℹ tests 21
ℹ suites 0
ℹ pass 21
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 633.3354
EXIT=0
ELAPSED_MS=900
```

#### 全量 gate

命令：`node tools/gate.mjs`（2026-12-21，审查头 `db64fed`）

```text
gate · RoadBook_2G @ db64fed
[绿] tests 132/132
[绿] receipts 93/93
gate = 0
EXIT=0
ELAPSED_MS=352568
```

`git diff --check 9c55586..db64fed` 退出 0、无输出。`node tools/receipt.mjs show --rev db64fed`：9 文件，`Roadbook-Batch: R-009.8`，`Roadbook-Anchor: 9c555865…`，`Roadbook-Gate: gate=0;tests=132/132;receipts=92/92`（提交前读数）；`verify --range 9c55586..db64fed` exit 0，`合计 1 绿 / 0 黄 / 0 红`。实际余留 `git status --short` 只有 `?? docs/reviews/`（本审查单）。

### 二轮新逻辑变异

在系统临时目录 fresh clone `db64fed…`，基线 `node --test tools/test/plugin-core.test.mjs tools/test/plugin-optional.test.mjs`：tests 16 / pass 16 / fail 0，exit 0。每项后 `git restore -- .` 复位，审后删除整个 clone 与临时渲染脚本。

| 变异 | 改动（仅临时 clone） | 真跑结果 |
| :-- | :-- | :-- |
| N1 绕回原始 header | `index.js:39` 把 `resolveSessionCwd(session, ctx)` 改回 `header?.cwd` | `node --test tools/test/plugin-core.test.mjs`：tests 13 / pass 12 / **fail 1**，exit 1；新增「当前目录」用例 `:143` 报「原始非 git → 当前 git 必须注入：actual 1 !== expected 2」。 |
| N2 删除可见标记去重 | `lib/autoload.mjs:263` 删除 `containsMarker(event?.data ?? event, marker)` 分支 | 同命令：tests 13 / pass 12 / **fail 1**，exit 1；新增「原生 skill 工具去重」用例 `:242` 报 `actual 'absent' / expected 'present'`。 |

### 二轮真机只读与收尾

- 独立只读 `plugin_manager list_plugins offset=272 limit=10`：total 278，`include:roadbook-2g` / `include:roadbook-2g-clarify` / `include:roadbook-2g-diagram` 三行仍 `enabled:true, fiberPhase:"active"`，module 对应包根与两个子路径；`cordis_inspect Runtime.getVersion` 仍 `0.3.0-rc.4`。
- `Config.listConfigs` 按三个包名查询各 1 条、status 均 `absent`；profile `node_modules/roadbook-2g` 仍链接 `D:\Code\RoadBook_2G\plugin\roadbook-2g`，两侧 `package.json` SHA-256 仍同 `553FCBF84F98EF4A692E40476E382CE9AE494FF2BED56493A3376C15E279D7C6`（链接目录直接呈现新代码，无重新拷贝）。
- 作者记录已对 `include:roadbook-2g` 执行 `set_plugin enabled:true` 重载并返回 `applied/warnings:[]`；审查者按授权未自行改 profile、未安装/卸载/启停，因此该次重载返回仅作已入库的作者记录，审查者独立确认的是重载后的三行 active/可读终态。真机新开发消息的 pre-step 与面板图标/标题视觉仍未机验，原诚实边界保持不变；不以离线测试冒充。
- 首轮旧残余 R-007 F9 / R-006 各项未触碰。R-009.8 未改 `AGENTS.md`、`PROCESS.md`、gate/回执 schema、旧 111 条测试或三份 skill 正文；本次修复范围限于核心/lib/测试/文档 9 文件。审查者只更新本审查单，未改实现或 profile，临时 clone/脚本已清理。

---

## 首轮审查记录（头 9c55586…，保留）

### 首轮结论

**退回。must-fix 5 ／ should 2 ／ nit 0。**

离线 18 条与全量 gate 当前为绿，bundle 也确已在本机 desktop profile 三行 active；但核心判定有真实宿主契约偏差，且部分测试把错误行为写成了期望值，不能据此判通过。

### 首轮 Findings

| 编号 | file:line | 级别 | 一句话 |
| :-- | :-- | :--: | :-- |
| M1 | `plugin/roadbook-2g/index.js:37-50`；`plugin/roadbook-2g/lib/autoload.mjs:233-245` | **must** | 项目和提示只看 `session.header.cwd`（原始项目），无视真实宿主当前目录的 `workspace-root/change` 投影，切目录/进 worktree 后作用域判错。 |
| M2 | `plugin/roadbook-2g/lib/autoload.mjs:144-152` | **must** | 无 depth 时用非空 `parentSession` 推断子代理，会把普通历史分叉、rewind/部分 side 会话当子代理而跳过注入与提示。 |
| M3 | `plugin/roadbook-2g/lib/autoload.mjs:199-220`；`tools/test/plugin-core.test.mjs:145` | **must** | `renderSkillContent` 把技能正文做 HTML 转义，宿主实际原样嵌入受信正文；注入不再是完整原文，固定标记在模型可见文本中变成 `&lt;!-- … --&gt;`，测试还锁住了该错误形状。 |
| M4 | `plugin/roadbook-2g/lib/autoload.mjs:166-182` | **must** | 可见面去重只认 `user/message` 的 `skill-invocation` 元数据，不按规格认可见消息中的固定标记；模型经原生 `skill` 工具载入核心指导后，下轮仍会重复自动注入。 |
| M5 | `plugin/roadbook-2g/lib/autoload.mjs:14-27`、`:93-115` | **must** | 英文开发词按无边界子串匹配且默认抑制词没有英文：`capital` 命中 `api`、`latest` 命中 `test`，`Please translate: fix the bug` 仍注入，普通闲聊/翻译被误触发。 |
| S1 | `plugin/roadbook-2g/lib/autoload.mjs:31-38`；`design/plugin.md:49` | should | 文档承诺关键词“含非字符串即回退内置表”，实现却只过滤坏项并接受余下项，混合非法数组不会回退。 |
| S2 | `plugin/roadbook-2g/lib/autoload.mjs:133-141` | should | 插件把标点后的 `/roadbook` 当手打调用而让路，但宿主只认空白/行尾边界；如 `/roadbook，帮我修复` 两边都不注入。 |

### M1｜原始 `header.cwd` 不是当前工作目录

- 安装版 DSH `@deepseek-ai/dsh-working-directory` 的 `README.zh.md:48` 明说：Session 投影拥有当前目录，`header` 继续标识原始项目；`src/index.ts:127-133` 从 `header.cwd` 初始化后逐条应用 `workspace-root/change`，`:163-165` 的 `get(session)` 才返回当前目录。该服务支持 Session 中途迁移目录（README「enter worktree / Host move」）。
- 插件在 pre-step 与 banner 都直接读 `header.cwd`，完全没有读当前目录投影；测试夹具 `makeSession` 也只有固定 `header.cwd`，无法暴露该偏差。
- 实跑反例（按真实事件形状，原始 header 非 git、当前投影/事件为 git，或反向）：

```text
nonGit -> git ... injected= false banner= ""
git -> nonGit ... injected= true banner= "[roadbook-2g] 开发任务先按 RoadBook 核心流程：…"
```

- 修法建议：用宿主公开的 `workingDirectory` 服务/投影取得有效 cwd（`header.cwd` 仅作无投影时的初始回退），pre-step 与 banner 共用；补 `workspace-root/change` 双向及 worktree 回归用例。

### M2｜`parentSession` 不是子代理标记

- 安装版 DSH `@deepseek-ai/dsh-session/src/types.ts:114-139`：普通 fork 本应省略 `parentSession`，但历史普通 fork 可能保留来源 id；presence alone 不分类子代理，应看 `origin`。同文件 `:125-137` 定义 `side`/`rewind` 也不是 `subagent`。
- 真子代理的创建代码 `@deepseek-ai/dsh-subagent/src/child-agent.ts:134-143` 同时写 `origin:'subagent'`、`parentSession`、`delegationDepth`，所以无需用 `parentSession` 兜底。
- 实跑当前导出：

```text
{"cwd":"D:/x","origin":"rewind","parentSession":"p"} => true
{"cwd":"D:/x","parentSession":"p"} => true
{"cwd":"D:/x","origin":"subagent","parentSession":"p","delegationDepth":1} => true
```

- 现有测试只覆盖带 `delegationDepth:0` 的 fork，绕开了缺失 depth 的真实历史/rewind 形状。误判同时发生在 pre-step 与 `[roadbook-2g]` 微提示。
- 修法建议：只按显式 `origin/kind === 'subagent'` 或 `delegationDepth > 0` 判子代理，删除对非空 `parentSession` 的推断；补历史 fork、rewind、side 的负控。

### M3｜自动注入的正文渲染与宿主不一致

- 安装版 `@deepseek-ai/dsh-skill/src/index.ts:176-197` 的 `renderSkillContent` 说明技能是受信本地内容，`<skill_instructions>` 内原样嵌入 `skill.content`；只有 `name` 属性做属性转义。`dsh-tool-skill/src/index.ts:235-239` 的显式 `/roadbook` 路径也调用这一渲染器。
- 本包 `escapeText` 把 `&`、`<`、`>` 转成实体并用于正文，所以注入文本不符「完整正文」。在本机 Electron 运行安装版 DSH 的真实 `renderSkillContent` 与包内实现对比：

```text
HOST_EQUALS_OURS false
HOST_HAS_LITERAL_MARKER true
OURS_HAS_LITERAL_MARKER false
HOST_FIRST_BODY_LINE <!-- roadbook-2g:core -->
OURS_FIRST_BODY_LINE &lt;!-- roadbook-2g:core --&gt;
```

- 包测试 `plugin-core.test.mjs:145` 反而断言 `&lt;!-- roadbook-2g:core --&gt;`，`:181-182` 的压缩重注用例也不核对模型可见正文是否含标记，因此这条回归被锁成假绿。
- 修法建议：正文按宿主契约原样嵌入，仅转义属性；更新契约测试为原始标记，并加同一 skill 的宿主渲染等值对照或特殊字符用例。

### M4｜已有可见核心指导仍重复注入（原生 `skill` 工具路径）

- 规格要求「当前会话可见消息/表面已经包含本次核心注入标记（skill 正文内固定标记）」即不重复；没有限定该消息的 `source.kind`。
- 安装版 `@deepseek-ai/dsh-tool-skill/src/index.ts:168-194` 的 `skill` 工具返回并落为可见 `tool/result`，正文含 `<skill_content>` 与核心 skill 的固定标记。`surfaceState` 却只遍历 `user/message` 且只看 `source.kind==='skill-invocation' && source.name===name`，看不到工具结果里的原始标记。
- 实跑（可见面 `tool/result` 内含原始核心正文与标记）：

```text
VISIBLE_LITERAL_MARKER= true SURFACE_STATE= absent
AUTO_INJECTED_AGAIN= true
```

- 修法建议：对可见表面各消息投影后的文本统一检测固定标记（至少 `user/message` 与 `tool/result`），不能只靠来源元数据；同轮 `decision.messages` 也做正文/标记检查。补「原生 skill 工具载入后不重复」和「shadow 后重新注入」的成对用例。注意需与 M3 一并修，否则自动注入自己的正文也没有字面标记。

### M5｜开发意图误触发与英文抑制缺失

- `DEFAULT_KEYWORDS` 含 `api`、`test` 等 ASCII 词，`matchIntent` 仅 `source.indexOf(word.toLowerCase())`，没有词边界；`capital` 内含 `api`，`latest` 内含 `test`。`DEFAULT_SUPPRESS` 全为中文，英文翻译/天气/闲聊/明确不用流程均不抑制。
- 实跑：

```text
"What is the capital of France?" => api
"Show me the latest weather forecast" => test
"Please translate: fix the bug" => fix
suppressHasEnglish= false
```

- 当前测试的 `翻译一下这句话`、`今天天气怎么样` 本身不含任何开发词，即使抑制逻辑没生效也会绿；`Please translate: fix the bug` 才真正检验「先抑制再关键词」。
- 修法建议：中文短语可继续包含匹配，ASCII 开发词按完整词/token 边界匹配；默认抑制表补英文对应词（translate/translation、weather、chat/joke、no workflow/just discussing 等），并补上述反例与正控。

### S1｜混合非法关键词数组没有回退默认

- `design/plugin.md:49` 文档化「空/含非字符串/非数组回退内置表」；`normalizeList` 实际 `filter` 丢弃坏项，只要还剩一个合法字符串就采用它。
- 实跑：`normalizeConfig({keywords:['做这个',42],suppressKeywords:['算了',null]})` 得到 `["做这个"]` / `["算了"]`，而不是内置表。不会把核心变 `off`，故列 should；建议严格校验整个数组或改文档，并把混合数组加入配置测试。

### S2｜中文标点后的 `/roadbook` 误让路

- 安装版 `@deepseek-ai/dsh-tool-skill/src/index.ts:458` 的 `SKILL_GESTURE` 只允许 `/name` 前为行首/空白、后为空白或行尾；本包 `hasGesture` 还接受 `，。！？；：、,.!?;:`，宣称这是宿主手势。
- 实跑：`"/roadbook，帮我修复" plugin= true host= false`。宿主不会生成显式 skill 消息，插件却提前让路，用户得不到任何核心注入；`"/roadbook 帮我修复"` 两边均为 true。
- 建议直接对齐宿主正则；若产品确实想支持无空格标点，就由插件自己补注入，不能空让路。列 should，因只在紧邻标点的输入形状出现。

### 首轮需求验收覆盖

| 验收 | 结论 | 实据与边界 |
| :-- | :-- | :-- |
| 1 bundle 结构/清单/元数据 | **通过（离线性状）** | `package.json` 私有纯 ESM、无依赖/脚本；`.`/`clarify`/`diagram`、三组 locale/icon 导出与 `files` 覆盖，11 行 patch 实为恰三行（测试与静态阅读）；中英标题不同、三枚静态 36×36 SVG、README/DETAIL 有实质内容。从真实 profile `createRequire` 可解析三入口及全部根/子路径 locale/icon，链接清单哈希与仓库一致。未见第三方导入或 import 时副作用。面板视觉未据此宣称通过。 |
| 2 核心 skill/自动加载/抗压缩/只读/降级 | **不通过** | 注册/撤销、基本 git 嵌套与非 git、手打普通 `/roadbook` 空格边界、fixture 中可见面去重与 shadow 重注、基本关键词正反例、子代理 `origin/depth` 正例、off/always/banner、可选 systemPrompt 缺失或 section 抛错、只读均通过现有实跑；但被 M1/M2/M3/M4/M5 的真实契约反例击穿，S1/S2 为次级偏差。三份 skill 正文经与卡片/CLI 对照：核心七段、红线、无 gate 假承诺齐全；澄清三档/四包/≤3/按需手段/四硬条件与图示六类/不画理由均准确，未把可选项写必做。 |
| 3 两可选扩展独立 | **通过（离线）；真机仅终态只读** | 假 ctx 分别 apply 只注册各自 skill，无监听/提示/工具；组合开关不改核心正文/次数/提示；dispose 后目录精确撤销，重开恢复。三行最终真机均 active，见下。独立历史开关未由审查者重放（禁止变更），依据作者入库记录。 |
| 4 真机安装/启停/恢复 | **通过（受证据边界约束）** | 审查者独立只读确认最终三行 enabled/active、Config 三入口可读且 status absent、profile 链接指向当前 bundle。安装 applied/warnings:[]、逐关逐开时技能目录与微提示变化是 `design/plugin.md:80-84` 的作者实测记录，不能由当前只读状态回溯复证。文档在 `design/plugin.md:86`、`README.md:97`、`STATE.md:20,31` 诚实标明「真机新开发消息 pre-step 未单独机验、面板图标/标题未截图」；规格允许如实标边界/由人确认，不据此列 must-fix。 |
| 5 边界/文档/流程 | **通过（附过程证据限制）** | `fda0c4c` 仅 `AGENTS.md` 一行，精确改成 §6 新措辞，提交正文载用户批准依据；`PROCESS.md`、`tools/gate.mjs`、`tools/receipt.mjs` 及旧测试零改动；README/design/包 README/DETAIL 有配置、安装停用卸载、非目标。S1 为设计文档与配置行为不一致。先红后绿仅见 `STATE.md:34` 的计数自述，提交历史无法独立复验；本次变异实跑证明现有测试确实会对去重、清理、落盘回归变红。 |

### 首轮真实命令与输出

### 1. 指定三文件

命令：`node --test tools/test/plugin-package.test.mjs tools/test/plugin-core.test.mjs tools/test/plugin-optional.test.mjs`

```text
...18 条逐条通过（package 5 + core 10 + optional 3）...
ℹ tests 18
ℹ suites 0
ℹ pass 18
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 604.1861
EXIT=0
ELAPSED_MS=863
```

### 2. 全量 gate

命令：`node tools/gate.mjs`（2026-12-21，审查头 `9c55586`）

```text
gate · RoadBook_2G @ 9c55586
[绿] tests 129/129
[绿] receipts 92/92
gate = 0
EXIT=0
ELAPSED_MS=336491
```

`git diff --check a68395f..9c55586` 无输出；真实仓库审查前 `git status --short` 为空。

### 首轮变异记录

只在系统临时目录的独立 clone（HEAD 同 `9c55586…`）操作，基线 `node --test tools/test/plugin-core.test.mjs tools/test/plugin-optional.test.mjs`：tests 13 / pass 13 / fail 0，exit 0。每个变异后 `git restore -- .` 复位；审查结束已删除整个 clone 与临时脚本，真实仓库零影响。

| 变异 | 改动（仅临时 clone） | 真跑结果 |
| :-- | :-- | :-- |
| M1 破坏可见面去重 | `index.js:45` 把 `if (surface === 'present') return decision;` 改为命中后不返回 | `node --test tools/test/plugin-core.test.mjs`，tests 10 / pass 9 / **fail 1**，exit 1；失败为「去重/让路/抗压缩」`:175`，「actual」多出第二条注入。 |
| M2 破坏生命周期清理 | `lib/skills.mjs:49` 直接用 `register()`，不让 `ctx.effect` 拥有 disposer | `node --test tools/test/plugin-optional.test.mjs`，tests 3 / pass 0 / **fail 3**，exit 1；独立 clarify/diagram 撤销及三行组合清理全部红（dispose 后 skill 仍在目录）。 |
| M3 破坏只读 | `index.js` 在 pre-step 用 `fs.openSync/writeSync/closeSync` 把用户原文写到目标项目 | `node --test tools/test/plugin-core.test.mjs`，tests 10 / pass 9 / **fail 1**，exit 1；只读用例 `:282` 捕获目标目录多出 `mutant-leak.log`（非靠原静态关键词命中）。 |

结论：去重、清理、只读三条现有测试能在上述回归下真红；但宿主的真实 cwd/Header/渲染/可见 tool result 契约没有进入这些假实现，所以全绿仍掩盖 M1–M5。

### 首轮回执核对

`node tools/receipt.mjs verify --range a68395f..9c55586`：exit 0，`合计 7 绿 / 0 黄 / 0 红`。`show --rev` 七笔均 exit 0；逐笔 `git show --name-status` 与回执字段：

| 批次 | 提交 | 实际范围 | 票据 gate（提交前） |
| :-- | :-- | :-- | :-- |
| R-009.1 | `b7804790896d38f9aa28948de5177661fa7bfaed` | `IDEAS.md`、新增需求草稿 | tests 111/111；receipts 85/85 |
| R-009.2 | `dd84eab431b2e80a3eeb7790d7ee40926835b8ba` | `STATE.md`、spec 批准记录 | 111/111；86/86 |
| R-009.3 | `c79f185b624feaa77bd78f4a123a82869d153831` | spec 取卡 | 111/111；87/87 |
| R-009.4 | `fda0c4c44a3661f61019dc95830447d91c0e7483` | **仅 `AGENTS.md` 一行** | 111/111；88/88 |
| R-009.5 | `f4dee24acc4c82a4b18bef6f31419fc9c35c6089` | plugin 21 文件 + 4 测试/夹具，共 25 | 129/129；89/89 |
| R-009.6 | `a4744e8a0345e9b2357cad7cba445d0138f515e9` | `README.md`、`STATE.md`、`design/plugin.md` | 129/129；90/90 |
| R-009.7 | `9c555865231de071f2ec871d6bb8302fd64efa6e` | `design/plugin.md`、`lib/autoload.mjs`、`plugin-core.test.mjs` | 129/129；91/91 |

每笔均标 `Roadbook-Card: R-009`、对应 `R-009.n`；票据读数与各笔提交前状态相符，最终全量复跑为 129/129、92/92。回执与范围一致只证明仓库记录自洽，不替代真实宿主契约核对。

### 首轮真机只读状态（审查者独立观察）

- `cordis_inspect Runtime.getVersion`：`{"version":"0.3.0-rc.4"}`；运行 profile 为 desktop。
- `plugin_manager list_plugins offset=272 limit=10`（total 278）：`include:roadbook-2g` / module `roadbook-2g`、`include:roadbook-2g-clarify` / `roadbook-2g/clarify`、`include:roadbook-2g-diagram` / `roadbook-2g/diagram` 三行均 `enabled:true`、`fiberPhase:"active"`。
- `Config.listConfigs` 分别按三个包名查：各 1 条，status 均 `absent`；按 `entry:"include:roadbook-2g"` 查，`packageDir` 为 `C:\Users\Administrator\.dsh\profiles\desktop\node_modules\roadbook-2g`。
- 仅读 profile：`package.json` 依赖 `roadbook-2g: link:D:/Code/RoadBook_2G/plugin/roadbook-2g`；profile `node_modules/roadbook-2g` 是指向仓库 `plugin/roadbook-2g` 的目录链接；两侧 `package.json` SHA-256 同为 `553FCBF84F98EF4A692E40476E382CE9AE494FF2BED56493A3376C15E279D7C6`。
- `plugin_manager list_bundles` 中 roadbook-2g 版本 `0.1.0`、`installed:true,removable:true,enabled:true`，恰列上述三 rows；`.plugin-manager/logs/operation-W3cboU/pnpm.log:17-24` 可见 `downloaded 0, added 0` 及 `+ roadbook-2g 0.1.0 <- D:\Code\RoadBook_2G\plugin\roadbook-2g`。同日志 :26-28 的 dsh-ops 警告是既有其他包，不是本包装载失败，也不作为本包 `warnings:[]` 的直接证据。
- 当前会话技能目录已实际出现 `roadbook`、`roadbook-clarify`、`roadbook-diagram` 三项，与运行中注册一致。审查者是子代理，默认按 `includeSubagents:false` 跳过 pre-step/微提示，不把审查会话当作新开发用户会话的真机注入证据。
- 审查未调用任何安装、卸载、启停、重载、保存配置或新开发消息；profile 零变更。可回退依据：设计文档的 `remove_bundle` 路径、链接式安装和包无自有持久状态；实际卸载/重装未由审查者复演，标「作者记录/未重放」而非「审查者实测」。

### 首轮旧项复检与收尾

- 审查前无 `docs/reviews/R-009.md`，无上一轮 R-009 finding 可销项；本轮为新审查。
- 旧残余 R-007 F9、R-006 S1/S2/S3/N1 仍只在 `STATE.md:27-28` 保留，所查 diff 未触碰相关实现；原有 111 条测试全绿，R-009 新增恰 18 条，总数 129。
- 除 §6 一行边界外，没有顺手改 `PROCESS.md`、gate、回执 schema 或旧测试；R-009.7 仅修 `source.form` 等三文件，未越出本单。
- 审查期间唯一仓库写入为本审查单；实现未修，must-fix 是否接受/退回后如何修由作者与人按流程裁决。
