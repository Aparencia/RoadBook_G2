# R-001 独立审查

- 审查者：独立子代理（新上下文，非作者，只读）
- 范围：`d872496..f71d0e3`（R-001.1–R-001.7 七笔）
- 审查日期：2026-12-13
- 需求单：`docs/specs/R-001.md`
- 首圈 bootstrap：must-fix 由 agent 代裁，发布由人验收（见 PROCESS「首圈 bootstrap」）。

## 首轮：不通过（must-fix 6 条）

通过项：范围干净（R-001.1–.4 共 7 个文件、无越界）；verify 4/4 绿；receipts 两条负控真能红；gate 可复跑为 0。

| # | 位置 | 问题 | 处置 |
| :-: | :-- | :-- | :-- |
| 1 | `STATE.md:15` | 下一步写批号 `R-001.5`，不是需求号 | R-001.6 改为「R-001 审查复检后发布」 |
| 2 | `AGENTS.md:19-21` | 手写禁令、Card/Batch 格式、stage 使用三条无判者 | R-001.6 明确标「人判」，审查清单列可疑项 |
| 3 | `AGENTS.md:26` | 「改 STATE 裁决字段」未定义，且与 agent 回写冲突 | R-001.6 拆裁决区/记录区，定义四字段 |
| 4 | `tools/gate.mjs:57` | 0 测试也绿；tests 判据零负控 | R-001.5 加 `total > 0 && failed === 0`，补空/失败两条负控，黄判红 |
| 5 | `docs/specs/R-001.md:3` | 「用户授权 agent 自判」不可验证 | R-001.6 改为首圈 bootstrap，写进 PROCESS，发布由人验收 |
| 6 | 工作树 | 发布产物在 must-fix 清零前落盘 | 移到 `.git/pending-release/`，发布提交时才恢复 |

假绿实证：`node --test` 空目录 exit 0 / tests 0；手写假回执（Card/Batch 假值）gate 曾绿。后者在 R-001.6 改为「格式人判」，不再声称机器判。

## 次轮：新增 1 条 must（M7）

六条旧 must-fix 清零；但全 `test.skip` 的套件 `passed = 0`、`total > 0`，gate 仍绿。

- M7：`tools/gate.mjs` 只判 `total > 0 && failed === 0`，未判实际执行数。
- 处置（R-001.7，`f71d0e3`）：加 `passed > 0`，全跳过单独判 `TESTS_ALL_SKIPPED`；补「全跳过判红」「merge 回执只报黄也判红」两条负控；`--test-dir` 相对路径按仓库根解析；USAGE 改为「实际执行数（passed）> 0」「五字段自洽」「`--skip-tests` 仅供内部排查」。

复核者读数为准：

```
node tools/gate.mjs                     → tests 40/40 · receipts 13/13 · gate = 0
node --test tools/test/gate.test.mjs    → 7/7
全跳过探针（临时目录）                    → exit 1 · TESTS_ALL_SKIPPED · passed 0
merge 黄探针（真实两父合并）              → exit 1 · warn 1 · red 0
```

## 最终结论

**可进发布段**（复核者 2026-12-13 原话）。M7 清零，未发现新的 gate 假绿路径；工作树干净。

残余 should / nit（不阻塞发布，处置如下）：

- README 与 gate 不同步：R-001.6 已同步。
- PROCESS 删除与 AGENTS 红线冲突：R-001.6 已加例外；设计稿 `design/docs.md` 顶部加日期注记。
- 98 / 49 口径：统一为「49 对（中英 98 份）」。
- STATE 措辞、计数、最近完成：R-001.6 / R-001.8 已改。
- gate 不查工作树：设计如此（跑在提交前），收圈靠 git status 与 STATE，人判。
- `--skip-tests` 可绕过 tests：仅供内部排查，发布读数禁用，已写进 PROCESS。
- 入口判断在 junction / symlink 下有静默风险：判不了，未实测，记录在此。
