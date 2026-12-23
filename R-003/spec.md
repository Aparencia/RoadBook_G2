# R-003 圈迹数据层

状态：approved（2026-12-13 用户回复「继续」；8 条验收已逐条展示）
来源：`IDEAS.md` 2026-12-13「圈迹」行
档位：M

批准记录：2026-12-13 用户回复「继续」，紧接 8 条验收清单；视为对 8 条验收的批准，进入建设。

## 现象

DSH 左栏「圈迹」页已装好（`@dsh-local/view-fd73c2d8…`），但它只读 `node tools/trace.mjs --json`；该工具不存在，页面只能显示「暂无圈迹数据」。一圈走完的证据散在 25 笔回执、2 个 tag、`CHANGELOG.md`、`STATE.md` 与已删的 `docs/specs` / `docs/reviews` 里，没有一条只读命令能一次讲清七段。

## 目标

`node tools/trace.mjs` 只读派生当前圈 / 指定圈 / 全部圈的七段状态（产物 / 仅声明 / 缺失）、门禁读数与历史圈；`--json` 给页面同一份数据，终端路线作兜底。不改仓库、不改历史、不新增状态。

## 验收

1. `node tools/trace.mjs --cycle R-002` 退出 0：七段各有 `state`（`artifact` / `declared` / `missing`）与证据指针（提交短哈希或 `文件:行`）；终端按实际顺序输出（R-002 的 ⑥ 版本在 ⑤ 上线之前），`--json` 的 `order` / `at` 与之一致。
2. `node tools/trace.mjs`（无参数）取 STATE 裁决区「当前需求」的 `R-xxx`；没有则取最新一圈；`--all` 列出 R-001 / R-002，每圈含批次数、时长、gate 起止、tag、骨架改动（与上一 tag 的 `AGENTS.md` / `PROCESS.md` / `tools/gate.mjs` / `tools/lib/receipts.mjs` diff）。
3. `--json` 输出页面契约：`round{id,title,status,version}`、`segments[{key,state,artifact,at,order}]`、`gate{exitCode,tests{passed,failed,total},receipts{ok,warn,red,total}}`、`history[{id,title,status,version,date}]`；与终端同数据。
4. 第 5 段「上线」如实标 `declared`：证据只有 `STATE.md`「最近完成」里的一句话，没有独立产物；不得标成 `artifact`。
5. 第 2 段能读需求单 `状态：` 行历史（R-002：`approved("继续") @4079c7f → draft @ebf84f6 → approved("批") @271e4dc`）；第 4 段原样引用审查单章节标题；认不出写「未识别」，不猜。
6. 只读：运行前后 `git status --porcelain` 不变；不写仓库内文件；不联网。
7. 夹具测试覆盖：七段齐、缺 review、缺 tag、仅声明、状态行历史、实际顺序、未识别字段、只读；`node --test tools/test/` 全绿。
8. 真仓库 R-001 / R-002 都能出；R-003 发布报告贴本圈圈迹。

## 数据契约（`--json`）

```json
{
  "ok": true,
  "round": { "id": "R-002", "title": "docs doctor", "status": "released", "version": "v0.2.0" },
  "segments": [
    { "key": "idea", "state": "artifact", "artifact": "IDEAS.md @4079c7f", "at": "4079c7f", "order": 1 }
  ],
  "gate": { "exitCode": 0, "tests": { "passed": 46, "failed": 0, "total": 46 }, "receipts": { "ok": 24, "warn": 0, "red": 0, "total": 24 } },
  "history": [ { "id": "R-001", "title": "七段骨架", "status": "released", "version": "v0.1.0", "date": "2026-12-13" } ]
}
```

`ok:false` 时给 `code` / `message`，页面按空状态显示。`gate` 取本圈末笔提交的 `Roadbook-Gate`（提交前读数）；末笔自身回执不计入，所以 R-002 是 24/24 而不是 25/25。

## 非目标

- 不改回执 schema、不加 phase trailer、不改 `gate` 判据。
- 不解析审查轮次 / must-fix 计数（只引原文）。
- 不做圈中导航；不把 `trace` 写进 PROCESS 发布清点（等稳定后另立）。
- 本圈不改 DSH 页面源码；页面消费 `order` / 实际顺序是 page 侧后续一小步。
- 不做 target 项目、不接 v1 卡片。
