# R-002 独立审查

- 审查者：独立子代理（新上下文，非作者，只读）
- 范围：`v0.1.0..ebf84f6`（第二圈 R-002.1–R-002.4；tag 后两笔 R-001.10/.11 属发布记账）
- 审查日期：2026-12-13
- 需求单：`docs/specs/R-002.md`
- 首圈 bootstrap 已结束；本次发布前置的人裁点见文末。

## 首轮：不通过（must-fix 6）

通过项：第二圈闭环判据通过（骨架文件零改动）；gate 45/45 + 20/20；doctor 当前仓库 5/7；5 条夹具全绿；只读属实。

| # | 位置 | 问题 | 处置 |
| :-: | :-- | :-- | :-- |
| M1 | `R-002.md:3` | 只有用户一句「继续」，不足以证明 7 条验收被人审阅 | 状态改 `draft`，批准记录留空，待用户确认 |
| M2 | `STATE.md:11-16` | R-002.1/.3 agent 改了裁决区，缺人裁记录 | R-002.4 记入「最近完成」，仍待用户授权 |
| M3 | `STATE.md:14` | 下一步写批号 `R-002.4` | 改为 `R-002` |
| M4 | `docs.mjs` isDoc | `openapi.yaml` / `*.sql` 等 fact 配置被静默漏扫 | 纳入 `nameMatch`，进入 fact 或 unmatched |
| M5 | `docs.mjs` nameHas | `predict.md` 被大小写不敏感子串判成 fact | 改大小写敏感 token |
| M6 | `docs.mjs` slotOf | 名称先于路径，`docs/specs/SCHEMA.md` 被判 fact | 结构路径优先，名称兜底 |

`design/docs.md:20` 的口径：槽位是生命周期，不是主题；路径前缀必须先于名称关键词。

## 复检：机器侧清零，人裁点未清

读数（2026-12-13，HEAD `ebf84f6`）：

```
node tools/gate.mjs                  → tests 46/46 · receipts 21/21 · gate = 0
node --test tools/test/docs.test.mjs → 6/6
骨架零改动（AGENTS/PROCESS/gate/lib） → 全同
```

- M3–M6 清零（复核者探针：`docs/specs/SCHEMA.md` → process；`predict.md` → unmatched；`openapi.yaml`/`schema.sql`/`data.schema.json` → fact）。
- M1、M2 未清：两者都需要人。

## should / nit 处置（R-002.5）

- 台账状态收窄为 `planned` / `deprecated` / `retired`，`expires` / `replacedBy` 只当字段，本圈不校验内容；需求单与 `design/docs.md` 日期注记同步。
- process 最旧天数改用首次提交（`--diff-filter=A`），编辑过的老 spec 不会显得新；夹具加「先老后编辑」用例。
- lesson 名称改词边界，`coincident.md` 不再误判；夹具覆盖。
- 结构路径扩展（`PROCESS.md` → rule、`IDEAS.md` → state、`docs/postmortems/` → lesson）写进设计注记。

## 发布前置（人）

1. 用户在 `docs/specs/R-002.md` 确认 7 条验收 → 状态转 `approved`。
2. 用户授权 `STATE.md` 裁决区「下一步 = R-002（审查后发布）」，并在「最近完成」留一行。

两件完成后发布 `v0.2.0`；干净副本、bundle、回滚演练随后。
