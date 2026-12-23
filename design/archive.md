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

- `spec.md` 来自 `docs/specs/R-xxx.md`；`review.md` 来自 `docs/reviews/R-xxx.md`；额外审查材料 `docs/reviews/R-xxx-<后缀>.md` 归档为 `review-<后缀>.md`（如 R-008 的补审单；后缀只许字母数字与单点/下划线/连字符，不得含 `..`，否则 `ARCHIVE_SOURCE_NAME_INVALID`）。必需 `spec.md` 与 `review.md`；同一归档路径从多个源出现不同内容即冲突。
- `sourceCommit` 是文件级来源，因为最终材料可能跨多个提交。R-008 的需求单/主审单最后存在于 `e34fd7e`，补审单最后存在于 `14f64fd`；回填显式传两个 `--source`。普通圈传一个源提交。
- `index.json` 由全部 manifest 派生，记录 `card`、`version`、`manifest` 相对路径与文件数；verify 每次复算，禁止手改。条目只追加：同目录同 manifest 为 `NOOP`，不同则 `ARCHIVE_CONFLICT`；版本号在归档记录与版本 tag 间全局唯一，重复属于别的需求或已被他卡 tag 占用为 `ARCHIVE_VERSION_CONFLICT`；同卡回填已有 tag 仍允许。
- 归档文件按原始字节读取/写入/校验（Node `Buffer`，不先做 UTF-8 解码）；`bytes`、`sha256` 与 `show --file` 均针对源 blob 原字节，非 UTF-8 材料也不会被静默改写。manifest 与 index 是 UTF-8 JSON。

## 2. 写入与失败边界

`exportArchive(root,{card,version,sources})`：

1. 解析每个 `--source` 为完整提交；从提交树按原始字节读 `docs/specs`、`docs/reviews`，不读工作树。只收匹配该卡的文件；收集/校验/生成 manifest 与下一版 index。写前对生成的 manifest 复用同一 `validateManifest`，不会写入自己随后拒绝的条目。
2. 在 `.git` 下建临时索引（`GIT_INDEX_FILE`）：已有归档则 `read-tree <tip>`，否则 `read-tree --empty`；对所有内容 `hash-object -w --stdin`，用 `update-index --add --cacheinfo 100644,<sha>,<path>` 写入；`write-tree` 后 `commit-tree`（首条无父、之后 `-p <oldTip>`）。
3. `update-ref refs/heads/docs-archive <newCommit> <oldTip|000…>` 比较并交换；失败返回 `ARCHIVE_REF_UPDATE_FAILED`，不改 ref。临时索引在 `finally` 清理。成功后返回 `{code:"CREATED"|"NOOP", docsCommit, manifest, …}`。

`export` 不要求主工作树干净，但只归档已提交材料。对象可能已写入但 ref 未动，是安全的“未见光对象”；不会污染主树。归档分支被检出、源缺失/不完整、后缀非法、版本或内容冲突都先拒绝，不改 ref。写入从不在 `main` 做提交，也不调用 `git add`/`git reset` 到主索引。

## 3. 只读核对、定位与发布接入

- `listArchive`：读 archive tip 的 `R-xxx` 目录与 manifest；分支不存在返回 `exists:false, records:[]`。
- `readArchiveRecord` / `readArchiveFile`：只读 tip 的 manifest 与文件；`show --file` 以 Buffer 原样输出文件字节（含 `manifest.json` 的存档原文），不追加换行；`--json` 模式才按 UTF-8 文本放入 JSON。
- `verifyArchiveTag(root, tag)`：要求注解 tag；取首行 `R-xxx`，核对 manifest schema、版本等于 tag、`index.json` 复算一致；根树只能有 `index.json`（100644 blob）与各记录目录（040000 tree），不得有未登记杂项；每个记录目录必须恰好为 `manifest.json` 与 manifest 列出文件、全部为 100644 blob，无子目录/可执行位/symlink，逐文件按原始字节核对 sha256/bytes；再逐文件核对 `sourceCommit` 是 tag 祖先且 `sourceCommit:sourcePath` 原字节一致。
  - `v0.10.0` 起（`requiresDocsCommit`）必须有一行 `Docs-Commit: <40hex>`，该提交可解析且是 archive tip 祖先；其树里 `R-xxx/manifest.json` 与 tip manifest 相同，文件经同一规则核对。
  - 回填的旧 tag（`< v0.10.0`）无 `Docs-Commit` 时按 `manifest.version === tag` 对应，不修改旧 tag。单个 `Docs-Commit` 重复、格式错、不可解析、不在归档历史、缺该记录或与 tip 不一致各有稳定错误码。
- `verifyAllArchives`：先要求归档非空、版本在所有记录间唯一、tip index 与根树一致；再枚举仓库全部版本 tag（`vX.Y.Z`），要求每个 tag 有对应归档记录且 `verifyArchiveTag` 通过并核对 card 归属，同时每条记录的 version 都有真实 tag。`archive verify --all` 用它；空归档/缺记录/重复版本不会被当成成功。
- `release check`：仅当 tag 版本 `>= v0.10.0` 且仓库有 `tools/archive.mjs` 时新增 `archive` 检查（旧版本/旧夹具不新增）；tag 不可用时该项 `[跳过]`。带 `--bundle` 时先在一个空的临时 bare 仓库里做 `git bundle verify`（带 prerequisite 的 thin bundle 会在这一关失败），再 `list-heads` 与 `bundle unbundle` 到该隔离对象库；要求 `refs/heads/docs-archive` 头存在、`Docs-Commit` 提交对象真实存在于 bundle 数据中，且在该隔离库内是归档头的祖先。这样不以源仓库已有对象为依据误判备份完整。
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
  Check->>Tag: 隔离裸库 verify/unbundle，核对 bundle 内 docs-archive 头与 Docs-Commit 对象
```

## 6. 错误码与证据

| 场景 | 退出码 | 代表错误码 |
|---|---:|---|
| 用法/缺参/非法卡号或版本 | 2 | CLI 用法文本 |
| 源提交不可解析/缺定稿文件/同源文件冲突/后缀非法 | 1 | `ARCHIVE_SOURCE_UNRESOLVED` / `ARCHIVE_SOURCE_INCOMPLETE` / `ARCHIVE_SOURCE_CONFLICT` / `ARCHIVE_SOURCE_NAME_INVALID` |
| 归档分支被检出/同需求冲突/版本或 tag 被占用 | 1 | `ARCHIVE_CHECKED_OUT` / `ARCHIVE_CONFLICT` / `ARCHIVE_VERSION_CONFLICT` |
| 归档或索引/清单被篡改、树模式/根层异常 | 1 | `ARCHIVE_FILE_MISMATCH` / `ARCHIVE_INDEX_MISMATCH` / `ARCHIVE_MANIFEST_INVALID` / `ARCHIVE_MODE_INVALID` / `ARCHIVE_UNEXPECTED_ROOT_ENTRY` / `ARCHIVE_UNEXPECTED_FILE` |
| 全量核对发现空归档/缺记录/重复版本 | 1 | `ARCHIVE_EMPTY` / `ARCHIVE_RECORD_MISSING` / `ARCHIVE_VERSION_DUPLICATE` / `TAG_MISSING` |
| 新 tag 缺/错 `Docs-Commit`、源不是祖先 | 1 | `DOCS_COMMIT_MISSING` / `DOCS_COMMIT_UNRESOLVED` / `DOCS_COMMIT_NOT_ARCHIVED` / `DOCS_COMMIT_RECORD_MISMATCH` / `SOURCE_NOT_ANCESTOR` |
| tag 版本与记录版本不符 | 1 | `ARCHIVE_VERSION_MISMATCH` |
| 旧 tag | — | 不触发 `archive` 检查，旧发布证据规则原样 |

所有业务失败统一返回 `{ok:false,code,message}`（JSON 模式 stdout 一行；否则 stderr `[红] CODE：message`），退出 1；用法/环境退出 2。新增测试不改既有 132 条；`archive.test.mjs` 20 条覆盖归档核心与审查回归（M1–M4、S1–S3），`archive-integration.test.mjs` 7 条覆盖发布/bundle/flow 接入、M5 thin bundle 与系统临时目录不可用的受控失败回归；旧 `release.test.mjs`、`flow.test.mjs` 保持原断言。测试夹具用隔离的全局/系统 git 配置与局部 `gpgsign=false`，不依赖宿主签名设置。

## 7. 刻意没做的

- 不设归档分支自动 push/自动同步远程；发布 bundle 是本地备份，不是异地备份。
- 不把设计文档、决策、CHANGELOG 或当前过程文档搬入归档；`design/` 与 `docs/decisions/` 长期知识仍在 main。
- 不在 `archive export` 内创建 tag 或移动 `main`；tag 仍由发布步骤在人工放行后生成。`Docs-Commit` 的绑定为格式约定加只读检查，不声称能证明人批准过发布。
- 不实现计时、PTC 工具、知识编译或检索层；这些是 R-011 起另行批准的版本范围。
