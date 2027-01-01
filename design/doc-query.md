# 文档查询与接管指南

从仓库根运行。只需 Git 与 Node，直扫不依赖数据库。试点对象是 [A1 原文](a1.md) 和 [定位表](a1.rb-doc.json)。普通阅读直接打开原文即可。出错时保留现场，按输出的版本和路径回查，不能把当前工作树的结果代替旧版本。

## 从任务找到依据

```powershell
node tools/docs.mjs doctor
node tools/docs.mjs doctor --off lesson,process --json
node tools/doc-query.mjs scan
node tools/doc-query.mjs find task modify-recovery
node tools/doc-query.mjs find id "module.a1#stopped"
node tools/doc-query.mjs find tag 自治 --expand
node tools/doc-query.mjs find depth L2
node tools/doc-query.mjs find text export-review
node tools/doc-query.mjs find to module.gate
node tools/doc-query.mjs find from "module.a1#recovery"
node tools/doc-query.mjs impact module.gate
node tools/doc-query.mjs view
```

体检按 Git 跟踪清单识别槽位，路径先于名称，最后用 Markdown 一级标题的明确关键词。五行文本只提示必需缺口。JSON 的 `missing` 为启用但空的槽位，`disabled` 表示本次明确关闭的可选槽位，`suggestions` 只含必需项，`unmatched` 待人认领。关闭不会隐去已有文件和积压统计。无计数不能当作零。路径未跟踪的 planned、deprecated 及不合法的行计入 dangling，retired 免查路径。

查询限定单个 `--cwd` 工作树，默认当前目录。每次读取 Git 跟踪及未忽略的新文件中声明的文档包。全文范围是已登记的原文及路径。命令返回 JSON，`view` 向标准输出生成以项目根为基准的 Markdown，行号指向原文。不会覆盖项目内页面。退出 0 表示拿到结果，1 表示无命中或存在结构问题，2 表示命令、版本或环境错误。试点以 `scan` 查看问题，以 `find` 阅读命中全文。测试文件命中只提供位置，实跑结果仍须核对。

修改恢复行为先读 L3，再沿 requires 核对开始前的授权和 L4 测试。重新接手时核对工作树、提交、授权与过期时间。恢复逻辑变更要对照原始测试。旧 accept 不改变 stopped，candidate 仍需真人验收。查到交接节后若仍有疑问，回到 [停止情形表](a1.md#运行停止后还能导出哪份报告) 和表后限制。

## 如何维护原文

1. 按对象、读者任务、适用范围找已有说明。命令使用方式在 A1 交接节修改，单次证据按运行保留。不要合并独立报告。没有唯一来源时列候选。
2. 文件包使用 `*.rb-doc.json` 声明 `objects` 数组。每项有唯一 id，source 相对元数据目录，repoSource 相对仓库根，二选一。可指向整篇、唯一 Markdown 标题或 `#L4-L12`。移动时改位置、保留 ID。调整 parent 只改变导航。正文可以拆成多文件。示例见定位表。
3. 对象 kind 可为 package、document、section、item、implementation、evidence。depth 使用 L0 至 L4。tags、read_when、watch、requires、aliases 各为字符串数组。顶层 tags 用 ID 映射本地别名。tags 的授权和认证分别定义，标签与任意许可字段均不能授予操作权限。拆分歧义可在顶层 aliases 为旧 ID 列多个候选，须人判。
4. links 维护正向 type 和 target。支持 depends_on、implements、verifies、constrained_by、requires、supersedes、references。参考关系不传播影响。推断项标 inferred，只作候选。Markdown 链接可派生 references，声明与提取不符时查两份证据。混合关系闭环列为候选，同类依赖环要复查。别名与替代分开，旧判断只标替代，不删除。完全重复段落报告位置和 canonic 字段，由人区分提醒、独立证据与可合并说明。
5. 可选 summary 写 text、risk、sources（仓库相对定位数组）。正文中独立摘要用 `<!-- summary -->` 和 `<!-- /summary -->` 包围。核对来源、摘要和版本后，由复核者把 digest 记入 reviewed，随元数据提交复核依据。high 始终回读原文，来源缺失标 unknown。摘要或来源变动后重新复核，摘要指纹不能证明审批身份。
6. 变更后重新生成导航，核对前提、例外、停止和恢复步骤。查看 `problems` 与 `candidates` 两栏。删除手写原件、覆盖表和历史均不属于该命令权限。

## 版本、复核与归档

```powershell
node tools/doc-query.mjs find task modify-recovery --ref HEAD
node tools/doc-query.mjs diff HEAD
node tools/doc-query.mjs diff HEAD~1 HEAD
node tools/doc-query.mjs release v0.18.0
node tools/doc-query.mjs release v0.9.0
```

对照首端为提交，末端缺省为当前工作树。paths 是 Git 原始范围，changes 记录对象定位、内容及复核键，review 按两端 Link 和 watch 反查。examples 只提示当前示例中的旧连字符命令。facts 列变化范围中的新路径、常见 JS 导出和路由、JSON 顶层键及 SQL 文件。正则候选不能替代 AST 或行为测试。仅改注释可保留原说明，权限和过期行为变化即使参数相同也要测试。验证前重读验收，审查绑定新提交和复核键。

| 时点 | 操作 | 停止条件 |
| --- | --- | --- |
| 日常 | 保留过程材料，更新原节和引用。普通问题记录影响、责任人与复核节点 | 触及红线立即停。关键规则冲突解决前不交付 |
| 交付 | 决策与教训上移，否决方案写理由及复活条件，历史只增 | 触发器 4–6 人判，裁掉不适用项要写明理由 |
| 发布 | 按 [发布清点](../PROCESS.md) 先归档，再随发布提交清空 specs 和 reviews，注解 tag 绑定该提交及归档，核验全量备份 | 原文、归档或核验缺失时保留材料，披露未验项。禁止自动发布 |

无 tag 项目若有过程材料，核对整合点日期不早于最早残留、可恢复副本、历史行、结论去向，缺一项就保留原件。没有过程材料可省整合点。单独运行 `node tools/deletions.mjs --from HEAD~1 --to HEAD` 核对删除登记。plans 纳入扫描且删除需登记，合规 handoffs 可免登记，两者均无需随发布清空。

## 条件能力与恢复

- `plan` 从 stdin 接受 `{"annotations":[{"file":"README.md","slot":"fact"}]}`。项目身份取 origin URL 或根提交，输出仅含其摘要。旧计划作为 previous，旧路径缺失且标题唯一匹配时，须人工确认后才以 confirmed 重算迁移建议。仅输出计划，不落盘。真实项目的生成副本、标注、台账和归档写入仍需另批。
- `reminders` 接受 `{"process":{"unintegrated":21,"oldestDays":30},"counts":[{"id":1,"zeroBatches":21,"false":2,"miss":1}]}`。省略 counts 即 n/a。超过 20 份或 30 天提示整合，连续超过 20 批无命中、两次误报、一次漏报只提案，不排名。阈值变更另请人裁。
- `node tools/doc-trial.mjs` 对比九组直扫与 SQLite 结果、版本、耗时及空间。只有显式 `--sqlite` 或试跑才使用本地 Git 工作树专属目录的 roadbook-docs-v1.sqlite。当前为整批重建的目录缓存，查询仍在内存中执行。每次核对来源，损坏或刷新失败回退直扫。无需索引即可维护，默认不开。
- `node tools/doc-query.mjs snapshot a1.rbk --ref HEAD` 仅向不存在的新文件导出固定提交的已登记正文、元数据关系、版本和缺口。快照可能包含项目源码，限本机使用。离线通过 `node tools/doc-query.mjs find task modify-recovery --offline a1.rbk` 查阅。不要用私有资料作为公开来源。快照不替代发布归档。
- 丢失缓存或导航时，先用 `git show HEAD:design/a1.md`、`git grep -n resume -- tools/lib/a1.mjs` 定位，再重跑 scan、view 和目标查询。来源不完整时标明判不了。人工复核以原文、测试和 Git 为依据。
