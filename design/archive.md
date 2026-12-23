# 归档分支与可追溯发布 · 设计

> 2026-12-23 · R-010 设计留存。实现位于 `tools/archive.mjs` 与 `tools/lib/archive.mjs`；契约在 `tools/test/archive.test.mjs`、`tools/test/archive-integration.test.mjs`。

## 0. 一句话与边界

定稿过程文档从主分支删除前，先把它们的已提交快照写入独立孤儿分支 `docs-archive`；主分支继续精简，运行真值、设计决策与长期知识不搬。新版本的注解 tag 用 `Docs-Commit` 绑定归档提交，`release check` 只读核对 tag、归档提交和源文件。

不做计时、PTC/DSH 插件改动、知识页/向量/RAG、远程托管/服务/UI；不重写已有 tag 或主分支历史，不放宽 `gate`/回执 schema。

## 1. 分支与数据形状

`refs/heads/docs-archive` 是孤儿历史：首个归档提交无父提交，之后每个归档提交只以前一个归档 tip 为父提交。只由 `archive export` 的 `update-ref` 前移；主分支、主索引、工作树都不动。若 `docs-archive` 正被任一工作树（含 linked worktree）检出，export 拒绝。

```text
docs-archive
├─ index.json
├─ R-001/{manifest.json,spec.md,review.md}
├─ …
└─ R-008/{manifest.json,spec.md,review.md,review-addendum.md}
```

每条 `manifest.json`（`format:1`）：

```json
{
  "format": 1,
  "card": "R-008",
  "version": "v0.8.0",
  "sourceCommits": ["<full-sha-1>", "<full-sha-2>"],
  "files": [
    {
      "path": "review.md",
      "sourceCommit": "<full-sha-1>",
      "sourcePath": "docs/reviews/R-008.md",
      "bytes": 1234,
      "sha256": "<64-hex>"
    }
  ]
}
```

- `spec.md` 来自 `docs/specs/R-xxx.md`；`review.md` 来自 `docs/reviews/R-xxx.md`；额外审查材料 `docs/reviews/R-xxx-<后缀>.md` 归档为 `review-<后缀>.md`（如 R-008 的补审单）。必需 `spec.md` 与 `review.md`；同一归档路径从多个源出现不同内容即冲突。
- `sourceCommit` 是文件级来源，因为最终材料可能跨多个提交。R-008 的需求单/主审单最后存在于 `e34fd7e`，补审单最后存在于 `14f64fd`；回填显式传两个 `--source`。普通圈传一个源提交。
- `index.json` 由全部 manifest 派生，记录 `card`、`version`、`manifest` 相对路径与文件数；verify 每次复算，禁止手改。条目只追加：同目录同 manifest 为 `NOOP`，不同则 `ARCHIVE_CONFLICT`；版本号全局唯一，重复属于别的需求为 `ARCHIVE_VERSION_CONFLICT`。

## 2. 写入与失败边界

`exportArchive(root,{card,version,sources})`：

1. 解析每个 `--source` 为完整提交；从提交树读 `docs/specs`、`docs/reviews`，不读工作树。只收匹配该卡的文件；收集/校验/生成 manifest 与下一版 index。
2. 在 `.git` 下建临时索引（`GIT_INDEX_FILE`）：已有归档则 `read-tree <tip>`，否则 `read-tree --empty`；对所有内容 `hash-object -w --stdin`，用 `update-index --add --cacheinfo 100644,<sha>,<path>` 写入；`write-tree` 后 `commit-tree`（首条无父、之后 `-p <oldTip>`）。
3. `update-ref refs/heads/docs-archive <newCommit> <oldTip|000…>` 比较并交换；失败返回 `ARCHIVE_REF_UPDATE_FAILED`，不改 ref。临时索引在 `finally` 清理。成功后返回 `{code:"CREATED"|"NOOP", docsCommit, manifest, …}`。

`export` 不要求主工作树干净，但只归档已提交材料。对象可能已写入但 ref 未动，是安全的“未见光对象”；不会污染主树。归档分支被检出、源缺失/不完整、版本或内容冲突都先拒绝，不改 ref。写入从不在 `main` 做提交，也不调用 `git add`/`git reset` 到主索引。

## 3. 只读核对、定位与发布接入

- `listArchive`：读 archive tip 的 `R-xxx` 目录与 manifest；分支不存在返回 `exists:false, records:[]`。
- `readArchiveRecord` / `readArchiveFile`：只读 tip 的 manifest 与文件；`show --file` 原样输出文件内容，不追加换行，供逐字节比较。
- `verifyArchiveTag(root, tag)`：要求注解 tag；取首行 `R-xxx`，核对 manifest schema、版本等于 tag、`index.json` 复算一致、tip 的归档目录恰好是 manifest 文件且 sha256/bytes 相符；逐文件核对 `sourceCommit` 是 tag 祖先且 `sourceCommit:sourcePath` 字节一致。
  - `v0.10.0` 起（`requiresDocsCommit`）必须有一行 `Docs-Commit: <40hex>`，该提交可解析且是 archive tip 祖先；其树里 `R-xxx/manifest.json` 与 tip manifest 相同，文件经同一规则核对。
  - 回填的旧 tag（`< v0.10.0`）无 `Docs-Commit` 时按 `manifest.version === tag` 对应，不修改旧 tag。单个 `Docs-Commit` 重复、格式错、不可解析、不在归档历史、缺该记录或与 tip 不一致各有稳定错误码。
- `verifyAllArchives`：核对 tip index 后，按每个 manifest 的 version 调 `verifyArchiveTag`；全部通过才退出 0。`archive verify --all` 用它。
- `release check`：仅当 tag 版本 `>= v0.10.0` 且仓库有 `tools/archive.mjs` 时新增 `archive` 检查（旧版本/旧夹具不新增）；tag 不可用时该项 `[跳过]`。带 `--bundle` 时另要求 bundle 的 `refs/heads/docs-archive` 头存在，且 `Docs-Commit` 是该头祖先（bundle 以头为可达根，因此证明其包含归档提交）。
- `flow`：已交付且归档 manifest.version 等于发布 tag 时，附加只读 `archive:{ref:"docs-archive",path, docsCommit, version}`；`docsCommit` 是首次加入该 `R-xxx/manifest.json` 的归档提交（`git log --diff-filter=A`），不是随后前移的 tip。未交付或版本不符为 `null`，文本只给提示，不改阶段、不写入 `missing`。

## 4. 图 1 · 数据流（定稿文档如何进入归档并被核对）

```mermaid
flowchart LR
  M["主分支已提交源<br/>docs/specs + docs/reviews"] -->|hash-object| B["blob 对象"]
  M -->|读并计算 sha256| MF["R-xxx/manifest.json<br/>+ index.json"]
  B --> T["临时索引 write-tree"]
  MF --> T
  T -->|commit-tree 孤儿/追加| A["refs/heads/docs-archive"]
  A -->|verify| V["archive.mjs / release.mjs / flow.mjs"]
  TAG["注解 tag<br/>Docs-Commit"] -->|绑定| A
  TAG -->|核对版本、源祖先、bundle 头| V
```

## 5. 图 2 · 一次新版本发布的时序

```mermaid
sequenceDiagram
  participant Author as 作者/代理
  participant Main as main
  participant Arc as docs-archive
  participant Tag as 注解 tag / bundle
  participant Check as release check
  Author->>Main: 定稿提交（specs/reviews 已提交）
  Author->>Arc: archive export --source <定稿提交>
  Arc-->>Author: Docs-Commit
  Author->>Main: 发布提交（删除过程文档、更新 CHANGELOG/STATE）
  Author->>Tag: 注解 tag（发布提交全哈希 + Docs-Commit + 回滚）
  Author->>Tag: bundle create --all / verify
  Author->>Check: check --tag --reviewed-head --bundle
  Check->>Arc: verify 记录、索引、源文件、Docs-Commit
  Check->>Tag: 核对 bundle 含 docs-archive 头且包含 Docs-Commit
```

## 6. 错误码与证据

| 场景 | 退出码 | 代表错误码 |
|---|---:|---|
| 用法/缺参/非法卡号或版本 | 2 | CLI 用法文本 |
| 源提交不可解析/缺定稿文件/同源文件冲突 | 1 | `ARCHIVE_SOURCE_UNRESOLVED` / `ARCHIVE_SOURCE_INCOMPLETE` / `ARCHIVE_SOURCE_CONFLICT` |
| 归档分支被检出/同需求冲突/版本被占用 | 1 | `ARCHIVE_CHECKED_OUT` / `ARCHIVE_CONFLICT` / `ARCHIVE_VERSION_CONFLICT` |
| 归档或索引/清单被篡改 | 1 | `ARCHIVE_FILE_MISMATCH` / `ARCHIVE_INDEX_MISMATCH` / `ARCHIVE_MANIFEST_INVALID` |
| 新 tag 缺/错 `Docs-Commit`、源不是祖先 | 1 | `DOCS_COMMIT_MISSING` / `DOCS_COMMIT_UNRESOLVED` / `DOCS_COMMIT_NOT_ARCHIVED` / `DOCS_COMMIT_RECORD_MISMATCH` / `SOURCE_NOT_ANCESTOR` |
| tag 版本与记录版本不符 | 1 | `ARCHIVE_VERSION_MISMATCH` |
| 旧 tag | — | 不触发 `archive` 检查，旧发布证据规则原样 |

所有业务失败统一返回 `{ok:false,code,message}`（JSON 模式 stdout 一行；否则 stderr `[红] CODE：message`），退出 1；用法/环境退出 2。新增测试不改既有 132 条；`archive.test.mjs` 13 条覆盖归档核心，`archive-integration.test.mjs` 5 条覆盖发布/bundle/flow 接入；旧 `release.test.mjs`、`flow.test.mjs` 保持原断言。

## 7. 刻意没做的

- 不设归档分支自动 push/自动同步远程；发布 bundle 是本地备份，不是异地备份。
- 不把设计文档、决策、CHANGELOG 或当前过程文档搬入归档；`design/` 与 `docs/decisions/` 长期知识仍在 main。
- 不在 `archive export` 内创建 tag 或移动 `main`；tag 仍由发布步骤在人工放行后生成。`Docs-Commit` 的绑定为格式约定加只读检查，不声称能证明人批准过发布。
- 不实现计时、PTC 工具、知识编译或检索层；这些是 R-011 起另行批准的版本范围。
