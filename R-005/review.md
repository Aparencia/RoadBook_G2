# R-005 独立审查

- 审查者：独立子代理（reviewer，新上下文、非作者、只读；只按仓库证据判）
- 范围：`25055cb..HEAD`（HEAD `cb278dc`，R-005.2–R-005.7）；另查 `1d766f0..HEAD` 覆盖 R-005.1（`25055cb` 本身即 R-005.1，故 `25055cb..HEAD` 实际不含 R-005.1）
- 审查日期：2026-12-14（Asia/Shanghai）
- 需求单：`docs/specs/R-005.md`（approved，5 条验收）
- 方法：读 `AGENTS.md`、`PROCESS.md`「审查清单」、需求单、`git diff 25055cb..HEAD` 与 `1d766f0..HEAD`；跑 gate、`node --test tools/test/trace.test.mjs`、`trace --json --cycle R-004/R-005`、`verify`、tag/worktree 核对；在 `%TEMP%` 独立 clone 做改前复现与三组变异（旧 lib、部分命中、去掉引号归一），并在同一 clone 造 R-007–R-011 探测规格外来源写法。真仓库零改动；审查者唯一写入是本审查单。

## 一、范围

`git diff --stat 1d766f0..HEAD`：

```
 IDEAS.md                  |  1 +
 STATE.md                  |  5 ++--
 docs/specs/R-005.md       | 31 ++++++++++++++++++++++
 tools/lib/trace.mjs       | 67 ++++++++++++++++++++++++++++++++++++++---------
 tools/test/trace.test.mjs | 47 ++++++++++++++++++++++++++++++++-
 5 files changed, 135 insertions(+), 16 deletions(-)
```

- 全部落在 R-005（想法池行、需求单、trace 实现、测试、STATE 记录）；代码只在 R-005.6 `tools/lib/trace.mjs` 与 `tools/test/trace.test.mjs`。
- `AGENTS.md`、`PROCESS.md`、`tools/gate.mjs`、`tools/lib/receipts.mjs` 零改动，骨架改动 0；无越界项。
- 既有测试只改一处：`tools/test/trace.test.mjs:477` 的 fallback 期望 `R-004` → `R-006`（因夹具新增 R-005/R-006，最新一圈变了）；不属于「单来源/无来源」用例。

## 二、验收逐条

| # | 验收 | 结论 | 命令与真实证据 |
| :-: | :-- | :-- | :-- |
| 1 | 新增「来源引两行」夹具，① artifact 且含两行；改前红 | 通过 | `node --test tools/test/trace.test.mjs`：12/12 pass，exit 0（2026-12-14T13:15:33–13:17:39）。夹具 `tools/test/trace.test.mjs:418-424` 断言 `state='artifact'` 且 artifact 含「发布检查」「审查头守卫」。改前复现：临时 clone 用 `25055cb` 版 `tools/lib/trace.mjs` 跑同一测试 → `pass 11 / fail 1`，失败项正是该夹具，`actual 'missing' / expected 'artifact'`。 |
| 2 | 负控「两行中一行未命中」→ missing，不部分命中 | 通过 | 夹具 `tools/test/trace.test.mjs:426-431`，`--cycle R-006`。改前同一次运行中该负控绿（11/1 的 1 红是正向夹具），与 R-005.7 修正后的口径一致。变异：把 `tools/lib/trace.mjs:250` 的 `return null` 改成 `continue`（部分命中）→ `pass 11 / fail 1`，失败项是该负控，`actual 'artifact' / expected 'missing'`。 |
| 3 | `--cycle R-004`：① artifact 且含两行；改前 missing | 通过 | 真仓库：`{"key":"idea","state":"artifact","artifact":"IDEAS.md「发布检查：只读核对 tag 树 process 空、CHANGELOG 与回滚…」「审查头守卫：发布检查验证 reviewed-head..tag 之间除整合文档…」@2c66865","at":"2c66865","order":1}`。改前（临时 clone 旧 lib）：`{"key":"idea","state":"missing","artifact":null,"at":"2c66865","order":1}`。 |
| 4 | `node tools/gate.mjs` exit 0；tests 0 失败且总数 >73；既有单来源/无来源用例不改仍绿 | 通过 | 2026-12-14T12:56:09 起跑：`gate · RoadBook_2G @ cb278dc` / `[绿] tests 75/75` / `[绿] receipts 48/48` / `gate = 0`，exit 0。trace 测试文件 10→12 条（+2），全库 73→75。R-001–R-004（含单来源 `第 N 条`、自由文本、无来源）断言未改，12/12 绿。 |
| 5 | 引号差异不阻断：R-005 ① 为 artifact | 通过（测试覆盖有缺口，见 S2） | 真仓库：`{"key":"idea","state":"artifact","artifact":"IDEAS.md「圈迹①「想法」误报缺失：需求单来源引多行 IDEAS 时整串匹配不到任何一行」@25055cb","at":"25055cb","order":1}`。trace 读的是需求单 **add 提交** `25055cb` 的 spec 与 IDEAS 快照；该快照里想法行带内层「想法」、来源不带，故命中确实依赖引号归一。反证：临时 clone 删掉 `normalizeIdeaText` 的引号归一后，`--cycle R-005` ① 变为 `missing`，但 trace 单测仍 12/12 绿（见 S2）。 |

## 三、红绿（变异）

临时目录：`C:\Users\Administrator\AppData\Local\Temp\rb-r005-mut-f9e6797d`（`git clone` 真仓库，2026-12-14 13:05–13:16 之间运行；真仓库未改）。

| 变异 | 目标 | 结果 | 结论 |
| :-- | :-- | :-- | :-- |
| 改前：用 `25055cb` 版 `tools/lib/trace.mjs` 跑新测试 | 正向 R-005 | 12 tests / 11 pass / 1 fail，exit 1；缺 `artifact`（actual `missing`） | 改前真红 |
| `tools/lib/trace.mjs:250` `if (!row) return null;` → `if (!row) continue;` | 负控 R-005 | 12 / 11 / 1，exit 1；actual `artifact` expected `missing` | 负控真红，非假绿 |
| 删 `normalizeIdeaText` 的 `[「」“”"`]` 去引号行 | 验收 #5 | trace 单测 12/12 绿，exit 0；`--cycle R-005` ① `missing` | 单测未覆盖 #5（S2） |

结论：验收 #1/#2 的正/负控都在独立副本里真红；#5 的行为可复现，但没有入库测试负控。

## 四、规格外来源写法探测（临时 clone 合成 R-007–R-011）

| 来源写法 | ① 实测 | 判断 |
| :-- | :-- | :-- |
| `` `IDEAS.md` 第 11 条「不存在的想法」 `` | missing | 引号分支优先，可解析的「第 11 条」被忽略；不猜，但也没用条号兜底（N1） |
| `` `IDEAS.md` 2026-12-14「发布检查」「审查头守卫 两行 `` | artifact，仅「发布检查：…」 | 第二条未闭合被静默丢弃，属部分命中（S3） |
| `` `IDEAS.md` 「圈迹」 `` | artifact，取第 6 条「圈迹：每圈七段…」 | 同一引文命中第 6、11 条，只取首行，第 11 条被静默丢弃（N1） |
| `` `IDEAS.md` 「圈迹①想法误报缺失 done」 `` | missing | 引号内含状态词不命中；不猜，符合预期，不计 finding |
| `` `IDEAS.md` 「发布检查」" 两行 `` | artifact，「发布检查」 | 开闭引号类型混配仍按成对处理（N1） |

以上均属规格外（需求单只承诺 `第 N 条` 与成对引号「…」），不影响 5 条验收；S3 是其中唯一会静默少报一条的形态。

## 五、审查清单六项

1. **范围**：见上；5 文件全部属于 R-005，骨架/门禁/回执 schema 零改动，无越界。任务给的 `25055cb..HEAD` 实际是 R-005.2–R-005.7（`25055cb` 即 R-005.1）；已另查 `1d766f0..HEAD` 覆盖 R-005.1。
2. **验收**：5 条均有可复跑命令与真实输出，机器侧通过；#5 只有手工命令证据、单测无引号差异夹具（S2），属测试覆盖缺口，不改变行为验收。
3. **红绿**：正向 #1 与负控 #2 均经独立变异验证真红；#5 的引号归一删掉后单测仍全绿，只有命令会红（S2）。
4. **证据**：7 笔回执五字段齐全；Card 均 `R-005`，Batch `R-005.1`–`R-005.7`；Anchor 指父提交；Scope-Sha 经 `verify --rev 25055cb`（1 绿）与 `--range 25055cb..HEAD`（6 绿）核验；Gate 计数除 R-005.5 外均等于父提交数+1 的提交前读数（S1）。当前 gate 48/48。
5. **状态**：审查开始前 `git status --porcelain` 空；`v0.4.0` 为 annotated tag，peeled `5976010`，与 STATE 版本/锚点一致；无 R-005 tag，符合本圈仍 building。裁决区「下一步」仍「R-005 建设」，记录区仍写 R-004 released / 下一圈待意图（S4，红线内审查者未改）。
6. **承诺**：需求单说多行来源逐条匹配并显示全部被引用文本 → 代码 `findIdea` 逐 token 匹配、任一未命中返回 null，R-004 命令同时显示两行；单来源（`第 N 条`/自由文本）与无来源路径的既有测试未改仍绿；无来源/空来源返回 null 不猜。未发现「文档说 A、代码做 B」的 must 级差异；规格外写法未定义（N1/S3）。

## 六、findings

| file:line | 级别 | 一句话 |
| :-- | :-: | :-- |
| `ddd4a63`「Roadbook-Gate」 | should | R-005.5 回执写 `receipts=44/44`，但该笔父提交计数为 45/45（与 R-005.4 同值），不是本笔提交前读数；五字段齐全、Card/Batch 正确，当前 HEAD gate 48/48 仍绿——若按每笔 Gate 严格口径可由人升为 must 并补记。 |
| `tools/test/trace.test.mjs:418-431` | should | 两条新夹具的 source 与 IDEAS 行都没有引号差异；删掉 `normalizeIdeaText` 的引号归一后 trace 单测仍 12/12 绿，只有手跑 `--cycle R-005` 变 missing——验收 #5 的归一分支没有测试负控。 |
| `tools/lib/trace.mjs:242-254` | should | 引号只按最近闭合配对：`「发布检查」「审查头守卫 两行` 的第二条未闭合被静默丢弃，artifact 只含第一行（非 missing），畸形来源下没有做到「任一引用未命中不猜」；建议引号不配对/残留开头引号时整段缺失。 |
| `STATE.md:14`（记录区 `:20`、`:26`、`:31`） | should | 裁决区下一步仍「R-005 建设」，而 HEAD 已有 R-005.6 建设提交、已进入审查；记录区仍 R-004 released / 下一圈待意图 / 圈迹 R-004 ① 未识别。按红线审查者未代改，发布审批或收尾时由人裁并回写。 |
| `tools/lib/trace.mjs:249` | nit | 规格外写法未定义：同一引文命中多行只取首行、`第 N 条` 与引号并存时忽略条号、开闭引号类型可混配（实测见第四节）；均不影响 5 条验收。 |
| `tools/lib/trace.mjs:271-277` | nit | 多行 artifact 每行截 40 字、两段「」直接相连、无「共 N 条」标记；R-004 两行都在字符串里，但长想法只剩前缀；DSH 页面是否折行/再截断判不了（插件不在仓库，需求单列为非目标）。 |

> S1 的定位是提交 `ddd4a63` 的 `Roadbook-Gate` trailer（无文件行号）；其余为仓库文件行。

## 七、复检命令与真实读数

### `node tools/gate.mjs`（2026-12-14T12:56:09+08:00 起）

```
gate · RoadBook_2G @ cb278dc
[绿] tests 75/75
[绿] receipts 48/48
gate = 0
[exit] 0
```

本审查单落盘后（2026-12-14T13:19:31–13:22:16+08:00）复跑同一命令：

```
gate · RoadBook_2G @ cb278dc
[绿] tests 75/75
[绿] receipts 48/48
gate = 0
[exit] 0
```

与本单落盘前读数一致。

### `node --test tools/test/trace.test.mjs`（2026-12-14T13:15:33–13:17:39+08:00）

```
✔ R-001：七段齐、实际顺序 ⑥ 在 ⑤ 前、只读契约
✔ R-002：缺 review、仅声明上线、状态行历史
✔ R-003：缺 tag 时 version/release 缺失，不画成产物
✔ R-004：缺状态行与来源写「未识别」，不猜
✔ R-005：来源引两行想法，① 记产物并列出两条
✔ R-005 负控：两行中一行未命中，不部分命中
✔ --all：跨圈摘要、tag、骨架 diff
✔ 无参取 STATE 当前需求；--json 一行
✔ 无参：STATE 当前需求取不到时取最新一圈
✔ 未知圈退出 1；运行前后工作树不变
✔ 只读：全新仓库 + 独立 cwd，双快照都不变
✔ 不是仓库退出 2；没有 R 圈时 round 为 null
ℹ tests 12 / pass 12 / fail 0
[exit] 0
```

### `node tools/trace.mjs --json --cycle R-004` / `--cycle R-005`（2026-12-14T13:18+08:00）

```
R-004 idea: {"key":"idea","state":"artifact","artifact":"IDEAS.md「发布检查：只读核对 tag 树 process 空、CHANGELOG 与回滚…」「审查头守卫：发布检查验证 reviewed-head..tag 之间除整合文档…」@2c66865","at":"2c66865","order":1}
R-005 idea: {"key":"idea","state":"artifact","artifact":"IDEAS.md「圈迹①「想法」误报缺失：需求单来源引多行 IDEAS 时整串匹配不到任何一行」@25055cb","at":"25055cb","order":1}
```

### 回执核对

| rev | 文件 | Card / Batch | Anchor（父提交） | Gate（提交前） | 父提交数 / 结论 |
| :-- | :-: | :-- | :-- | :-- | :-- |
| `25055cb` | 2 | R-005 / R-005.1 | `1d766f0…` | `gate=0;tests=73/73;receipts=41/41` | 41 ✓ |
| `99d4cf5` | 1 | R-005 / R-005.2 | `25055cb…` | `gate=0;tests=73/73;receipts=42/42` | 42 ✓ |
| `4f5fc50` | 1 | R-005 / R-005.3 | `99d4cf5…` | `gate=0;tests=73/73;receipts=43/43` | 43 ✓ |
| `9196acb` | 1 | R-005 / R-005.4 | `4f5fc50…` | `gate=0;tests=73/73;receipts=44/44` | 44 ✓ |
| `ddd4a63` | 2 | R-005 / R-005.5 | `9196acb…` | `gate=0;tests=73/73;receipts=44/44` | 45 ✗（S1） |
| `68981cc` | 2 | R-005 / R-005.6 | `ddd4a63…` | `gate=0;tests=75/75;receipts=46/46` | 46 ✓ |
| `cb278dc` | 1 | R-005 / R-005.7 | `68981cc…` | `gate=0;tests=75/75;receipts=47/47` | 47 ✓ |

`node tools/verify.mjs --rev 25055cb`：`1 绿 / 0 黄 / 0 红`，exit 0。`node tools/verify.mjs --range 25055cb..HEAD`：`合计 6 绿 / 0 黄 / 0 红`，exit 0。R-005.6 的 `tests=75/75` 是工作树已含新测试、该笔尚未提交时取的读数，与「本笔提交前」口径一致（同 R-004 审查的说明）。

### 状态与 tag

```
$ git status --porcelain
（审查开始前为空）
$ git rev-parse v0.4.0^{commit}
5976010f3b557d4b2907aeb54fead6724821cd6a
$ git cat-file -t v0.4.0
tag
```

### 变异与探测

见第三节、第四节；均只改 `%TEMP%` clone，真仓库 `git status --porcelain` 审查开始前为空。

## 八、结论

- **must-fix：0**。
- **should：4**（S1 R-005.5 Gate 提交前计数、S2 验收 #5 无测试负控、S3 未闭合引号静默部分命中、S4 STATE 下一步/记录区滞后）。**nit：2**（N1 规格外写法未定义、N2 多行 artifact 截断无标记）。
- 5 条验收：1–5 均有命令与真实读数，机器侧通过；#5 的测试覆盖缺口见 S2，不改变行为验收。
- **审查结论：通过（must-fix 0）**，可进入上线/发布段。S1 建议发布审批人裁：若要求每笔回执 Gate 严格等于提交前真实读数，可按 must 处理并补记；S2 可在下一圈补引号差异夹具；S3/N1/N2 按规格外/展示精度处理，不阻塞本轮。
- 只读属实：审查期间未改代码、需求单、STATE、IDEAS；真仓库唯一写入是本审查单 `docs/reviews/R-005.md`（未提交、未打 tag）。落盘后 `git status --porcelain` 为 `?? docs/reviews/`（新增目录，内含本单）。
