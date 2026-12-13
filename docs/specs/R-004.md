# R-004 发布证据链

状态：approved（2026-12-14 用户回复「继续」；10 条验收已批）
来源：`IDEAS.md` 2026-12-14「发布检查」「审查头守卫」两行
档位：M

批准记录：2026-12-14 用户回复「继续」，紧接 10 条验收清单；视为对 10 条验收的批准，进入建设。

## 现象

PROCESS 的发布清点六条目前靠人逐条看。R-003 发布时，tag 树 process 为空、CHANGELOG 有 0.3.0 与回滚命令、审查覆盖的代码头 `bb2c6c0` 到发布提交 `1cd6511` 之间只动了整合文档（审查单在 `061af8a` 定稿）、bundle 可验——这些事实分别由 `git ls-tree`、`git show`、`git diff`、`git bundle verify` 给出，没有一条命令一次讲清。下一次发布仍要人重看，漏一条也不会有红。

## 目标

新增只读 `tools/release.mjs check`：给定 tag 与被审头，逐条核对发布证据，终端与 `--json` 同一份结果；退出 0 只表示事实齐全，不表示发布获批。不改 gate、PROCESS、AGENTS 或回执 schema。

## 验收

1. `node tools/release.mjs check --tag v0.3.0 --reviewed-head bb2c6c0` 退出 0；终端逐条出 `[绿]`（tag / process / changelog / review-head / state），bundle 未给时 `[跳过]`；支持 `--cwd <dir>`、`--json`、`--help`；用法错误退出 2。
2. `--json` 一行：`{ok,tag,releaseCommit,card,checks:[{key,state,detail}]}`；`state ∈ pass|fail|skip`；`ok` 与退出码一致；`ok:false` 时给 `code` / `message`。
3. tag：注解 tag 存在且 peeled = 发布提交；tag 注解首行含 `R-xxx`、含发布提交全哈希与 `git revert`；轻量 tag / 缺 Card / 缺哈希判红。
4. process：`git ls-tree -r --name-only <tag> -- docs/specs docs/reviews` 为空；非空判红并列出文件。
5. changelog：tag 树 `CHANGELOG.md` 有 `## [<version>]` 节，节内有 `### 回滚` 与 `git revert`；缺一判红。
6. review-head：`reviewed-head` 可解析且是 tag 祖先；`git diff --name-only --no-renames <reviewed-head>..<tag>` 去掉 `docs/`、`CHANGELOG.md`、`STATE.md`、`README.md`、`IDEAS.md` 后为空；越界路径逐条列出并判红；不可解析/非祖先判红。
7. state：tag 树 `STATE.md` 的「下一步」为 `R-xxx` 或「待意图」；「版本」「锚点」含 `<version>`；不满足判红。
8. bundle：`--bundle <path>` 时 `git bundle verify` 退出 0 且 `git bundle list-heads` 含 `refs/tags/<tag>`；缺文件/验不过/不含 tag 判红；未给时 `[跳过]`，不影响退出码。
9. 只读：运行前后 `git status --porcelain` 不变；不写仓库、不建 worktree、不联网；夹具用「注入一次写盘」证明会红。
10. 夹具与真仓库：覆盖绿、轻量 tag、process 非空、changelog 缺节/回滚、review-head 后改代码、state 下一步非法、bundle 缺失、只读；`node --test tools/test/` 全绿（56 → ≥64）；真仓库 `--tag v0.3.0 --reviewed-head bb2c6c0` 绿，发布报告贴输出。

## 数据契约（`--json`）

```json
{
  "ok": true,
  "tag": "v0.3.0",
  "releaseCommit": "1cd651174e3df97555fe28f5839868675cea9a2c",
  "card": "R-003",
  "checks": [
    { "key": "tag", "state": "pass", "detail": "annotated; R-003; 1cd6511" },
    { "key": "review-head", "state": "pass", "detail": "bb2c6c0..v0.3.0: 0 code paths" },
    { "key": "bundle", "state": "skip", "detail": "未给 --bundle" }
  ]
}
```

## 非目标

- 不改 AGENTS / PROCESS / gate / 回执 schema；不把 `release check` 写进发布清点（等跑过一圈再议）。
- 不做自动发布、打 tag、删文档、写 CHANGELOG；只读。
- 不解析审查单正文的 must-fix 计数；只认 `--reviewed-head`。
- 不把 `reviewed-head` 自动写进审查单（审查模板变更留给下一圈）。
- 不做 target 项目、不做 DSH 页面、不联网。
- 不校验 bundle 的异地性；只校验可验与含 tag。
