# R-008 追加审查单 · R-008.8 发布清点兼容

- 审查者：`reviewer-r008`（独立子代理，未参与 R-008 实现；继续以只读方式补审）
- 日期：2026-12-21（Asia/Shanghai）
- 性质：对已两轮通过审查单 `docs/reviews/R-008.md`（上一轮头 `819f0ad`，must-fix 0／should 0／nit 0）的**增量补审**；不重写、不改动原审查单，也不替代对其它提交的审查。
- 补审起点：`819f0adf8b7e3bd72de8b2edc33b5d6af8dad683`（R-008.6）
- **补审头：`e34fd7e2626832e1a8d5ffcb39f6f769b2807d8d`（R-008.8）**
- 差异范围：`git diff 819f0ad..e34fd7e` 为 2 个提交、2 个文件（+160/-1）：`cb0808e`（R-008.7）只新增 `docs/reviews/R-008.md`；`e34fd7e`（R-008.8）只改 `tools/test/requirements.test.mjs` 1 个文件（+2/-1）。待审代码改动只有后者。
- 只读声明：真实仓库只新增本追加审查单；其余只读。复跑与变异均在系统临时目录的独立 clone 中做，已全部删除。开始补审时观察到真实仓库 `main` 已到 `75bb49cbcaeb3485b6eed2bdc90b10ffb1a6ee0d`（`v0.8.0` 整合提交，父提交即 `e34fd7e`，按发布清点删除了过程单／原审查单，工作树干净）；因此按要求在临时 clone 检出并审查 `e34fd7e` 本身，不把后续发布整合内容混入本次判定。

## 结论

**通过。must-fix 0／should 0／nit 0。未发现未关闭项。**

R-008.8 仅修复发布清点删除 `docs/specs/R-008.md` 后新链接测试硬读不存在文件造成的 ENOENT；永久文档的相对链接仍始终检查，坏链仍真红；过程单存在时仍会检查其链接。未改生产代码、规则、门禁或回执，没有越界或假绿。

## 一、补丁逐行核对

`git show --format= e34fd7e -- tools/test/requirements.test.mjs` 的实质改动只在链接测试：

- 从 `files` 的固定清单删除 `'docs/specs/R-008.md'`；
- 新增：`if (fs.existsSync(path.join(ROOT, 'docs/specs/R-008.md'))) files.push('docs/specs/R-008.md');`（当前行 `158-159`，注释说明过程单发布清点会删除）；
- 永久文档清单保持不动且无条件读取：`README.md`、`cards/2-1-需求澄清.md`、`cards/2-2-需求范围.md`、`design/requirements/README.md`、`design/requirements/{universal,ui-visual,plugin-integration,cli-workflow}.md`；
- 链接解析、目标存在断言、`checked >= 25` 保护全部未改；测试数不变。过程单不存在时只不再读该文件，不是跳过整个链接测试，也不是对永久文档增加例外。

## 二、R-008.8 回执与实跑

| 项目 | 独立结果 |
| :-- | :-- |
| `node tools/receipt.mjs show --rev e34fd7e` | 退出 0；`1 文件`；`Roadbook-Card: R-008`；`Roadbook-Batch: R-008.8`；`Roadbook-Anchor: cb0808eb26df924db0869f047c67586287d1d1b6`（真实唯一父）；`Roadbook-Scope-Sha: ab31637defb2`；`Roadbook-Gate: gate=0;tests=111/111;receipts=80/80` |
| `node tools/receipt.mjs verify --range 819f0ad..e34fd7e` | 退出 0：`cb0808e`、`e34fd7e` 均绿；`合计 2 绿 / 0 黄 / 0 红` |
| `node tools/receipt.mjs verify --range a2fb2d5..e34fd7e` | 退出 0：自起点至补审头 8 提交全绿（`合计 8 绿 / 0 黄 / 0 红`）；Scope-Sha 按真实改动路径重算相符 |
| 干净临时 clone，detached `e34fd7e`，`node tools/gate.mjs` | 退出 0：`gate · head @ e34fd7e`；`[绿] tests 111/111`；`[绿] receipts 81/81`；`gate = 0` |
| 同一 `e34fd7e` 的临时 clone 再删除 `docs/specs/R-008.md`、`docs/reviews/R-008.md`（模拟发布整合工作树），`node tools/gate.mjs` | 退出 0：`gate · mut @ e34fd7e`；`[绿] tests 111/111`；`[绿] receipts 81/81`；`gate = 0` |
| `node --test tools/test/requirements.test.mjs`（临时 clone，干净 R-008.8） | 退出 0：tests 6／pass 6／fail 0 |
| `node --test tools/test/flow-clarification.test.mjs`（临时 clone，干净 R-008.8） | 退出 0：tests 6／pass 6／fail 0 |

**回执对账：** 父 `cb0808e` 时历史回执为 80；`e34fd7e` 提交前在带新测试的工作树实跑，声明 `tests=111/111;receipts=80/80`；提交只加 1 回执、未加减测试，故提交后为 tests111／receipts81。独立干净 e34 gate 与模拟删除过程单 gate 均为 111/111、81/81，完全自洽。`cb0808e` 仅审查单入库，无代码；`e34fd7e` 仅测试文件，无越界；Scope/Anchor/Card/Batch 均相符，没有可疑项。工具是否实际由 `stage/commit` 生成仍属 git 对象不可证明项，只列自洽、不猜。

## 三、临时变异：无假绿、无越界

只在临时 clone 的 `e34fd7e` 工作树变异；每次恢复，未动真实仓库。用与测试相同的相对链接统计口径核对，永久文档集合本身提供 35 个被解析的相对链接（无过程单时仍 35，测试下限 25 有裕量）。

| 变异 | 命令、退出码与真实输出 | 判读 |
| :-- | :-- | :-- |
| A. 删除 `docs/specs/R-008.md`，保留永久文档与其余文件，全部健康 | `node --test tools/test/requirements.test.mjs` → **0**；tests 6／pass 6／fail 0，链接测试通过 | 过程单缺席的正常发布态不再 ENOENT，且未绕过链接测试 |
| B. 在 A 基础上把 `README.md` 的 `[CHANGELOG.md](<CHANGELOG.md>)` 改为不存在的 `CHANGELOG-missing-addendum.md` | 同命令 → **1**；5 pass／1 fail；`AssertionError: README.md 坏链：CHANGELOG-missing-addendum.md`（链接测试 `150:1`，断言 `172:14`） | 过程单不在时永久文档坏链仍真红，无假绿 |
| C. 恢复过程单，在 `docs/specs/R-008.md` 末尾追加一个不存在的相对链接 `[补审变异坏链](missing-addendum-probe.md)` | 同命令 → **1**；5 pass／1 fail；`AssertionError: docs/specs/R-008.md 坏链：missing-addendum-probe.md`（同一断言 `172:14`） | 过程单存在时确实被纳入链接检查；不是只保留文件名形式 |
| D. 恢复全部变异文件 | `git status --porcelain=v1` 为空 | 临时 clone 已恢复并删除 |

说明：真实 R-008 需求单本身没有 Markdown 相对链接，所以「存在时仍检查它」的证伪用 C 的合成坏链完成；B 的永久文档坏链在无过程单状态仍红，排除了把整个链接测试降级的可能。

## 四、范围、承诺与机器边界

- R-008.8 修改仅 1 个测试文件 2 行逻辑（另 1 行注释），不触及 `tools/lib/flow.mjs`、`tools/flow.mjs`、`tools/gate.mjs`、回执、发布检查、卡片、问卷、README、STATE、CHANGELOG、AGENTS、PROCESS 或任何第三方依赖。没有新增门禁判据、没有放宽永久文档链接断言、没有新增跳过条件或自动评分。
- README 在 `e34fd7e` 的 111 条测试与实际一致；删除两份过程单后的全量 gate 仍 111/111、81/81，说明这次条件化只解决发布清点的过程文件依赖，不改变生产行为、不隐藏永久文档回归，也不影响此前两轮对 R-008.6 功能与边界结论。
- 本追加单只补审 `e34fd7e` 相对 `819f0ad` 的测试兼容改动；后续 `75bb49c` 发布整合与新状态不由本单另行背书。无新 findings，最终计数 **must-fix 0／should 0／nit 0**。
