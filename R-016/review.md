# R-016 代码审查

## 审查者与范围

- 审查者：`reviewer-r016`（独立子代理，全新上下文，未参与 R-016 的设计、编码、提交或作者自测）。
- 日期：2026-12-27（Asia/Shanghai）。
- 审查范围：`072ea4795aeb644e450bfa03094ffa5a12e31617..e7ea013352dbdfbb4471df98e294703bf0a29705`；分支 `feature/R-016-plugin-meta`；包含 `492b386`（R-016.1 需求）与 `e7ea013`（R-016.2 建设）。
- 基线口径：以 `492b386` 中**已批准**的 `docs/specs/R-016.md` 原文逐条验收，同时对照当前 (HEAD) 文本；R-016.2 对验收口径的改写见 F1。
- 只读边界：本审查仅在仓库外临时副本做了负控/打包检查；仓库内唯一新增文件是本审查单，未改代码、git 历史、分支、tag 或 profile。
- 环境：Windows；已安装 DSH desktop runtime `@deepseek-ai/dsh-desktop-runtime@0.4.0-rc.1`；仓库命令使用 Node `v26.13.0`；Git `2.56.0.windows.4`。

## 验收逐条

| 验收（以批准的 `492b386` 原文为准） | 结论 | 独立核对与证据 |
| :-- | :-- | :-- |
| 1. 单包七行与原行 ID/默认值；Preview/Trace 为裸包名且由根 `dependencies` 解析；`plugin_manager list_bundles` 的 `meta` 给出中英标题、描述和 SVG icon | 结构与机制通过；实时 `row.meta` **判不了** | `plugin-unified` 以 `rootRequire` 实际解析七行 locale/icon（中英各 7 个唯一标题），两子包与规范目录资源逐字节相同；`cordis.patch.yml` 仅两行 `name` 变更，原行 ID/顺序/默认值未变。本机 DSH 源码确认 `readPluginMeta` 只接受裸包名，`mergeBundlePlugins` 按根 `dependencies` 绑定，`clientExportOf` 原样读取并 `path.join`。但 `plugin_manager` 工具在 `dsh-plugin-manager/src/tools.ts:131-136` 剥掉 `meta`；作者记录只有同口径契约复现，没有实时 `row.meta` 或截图，故原批准口径下实时元数据证据不足。 |
| 2. 页加载时注册两槽位；逐行关闭时槽位/路由清理、重开恢复，其他行不受影响；Tools 只读、Review 默认关闭、工具注册同 R-014 | 清理项**未满足/未验**；其余部分通过 | 页加载槽位与 `enabled:false, fiberPhase:null` → `active` 有作者记录；仓库默认 `allowWrites:false`、`review` 四重关闭值与 `dsh-compat`/tool-layer 离线测试通过。但 `design/plugin.md:183` 明确记录关闭 preview/trace 后 `cordis_inspect` 仍读到已注册槽位（槽位未消失），即 R-014 §9.2 曾证的清理本次未复现（F2）。本轮也没有 `Tool.listTools` 读数，且本地 profile 对 Review 有 `disabled:false` 用户覆盖，默认关闭只在仓库配置/离线测试中成立（F4）。 |
| 3. 可复跑契约与打包；新增/更新测试覆盖所列结构，全量 gate exit 0 | 契约与 gate 通过；实际 pack 另有缺口 | 定向 25/25、全量 232/232，gate exit 0。测试覆盖七行、根依赖、转发包、资源一致性与无路径行名；四个关键变异均转红。实际 `npm pack --dry-run` 产物不含 `node_modules` 下的转发子包（F3）。 |
| 4. 宿主 `list_bundles` 行 meta、`Slots`、逐行开关、`Tool.listTools` 分层记录；离线只作契约；界面未截图则留待用户 | 部分通过 | 当前文本已写清插件页视觉未验、工具剥 meta、即时槽位清理未验；`design/plugin.md:181-185` 有行清单/开关/槽位记录，但**没有** `Tool.listTools` 记录，且未将 R-016 的 HMR 后宿主状态与 R-014 旧读数分开列清（F4）。 |
| 5. 归档定稿、CHANGELOG/STATE、注解 tag `v0.16.0`、推送与 Release；bundle `0.3.0` | 未到交付阶段；版本项完成 | 三份规范 `package.json` 均为 `0.3.0`；`STATE.md`/分支/无 `v0.16.0` tag 与尚未发布一致；本轮只读审查不执行合并、打 tag 或发布。 |

## 独立复跑与红绿检查

### 定向测试

命令：

```powershell
node --test tools/test/plugin-unified.test.mjs tools/test/plugin-package.test.mjs tools/test/dsh-compat.test.mjs tools/test/plugin-trace.test.mjs tools/test/preview.test.mjs tools/test/plugin-tool-layer.test.mjs
```

真实结果：退出码 `0`，`25/25` 通过，耗时 `7.2s`（2026-12-27；关键输出 `tests 25 / pass 25 / fail 0`）。

### 全量门禁

命令：

```powershell
node tools/gate.mjs
```

真实结果（HEAD `e7ea013`）：退出码 `0`，`[绿] tests 232/232`、`[绿] receipts 135/135`，耗时 `429.862s`。作者在提交前窗口（父提交 `492b386` + 建设树）记录 `232/232`、`134/134`、`413s`；`492b386` 是第 134 笔、`e7ea013` 是第 135 笔，提交前 134 / 提交后 135 可对账，无异常。

### 负控（仓库外临时副本）

在 `%TEMP%` 复制 `plugin/` 与 `tools/` 后运行 `node --test tools/test/plugin-unified.test.mjs tools/test/plugin-package.test.mjs`，结束后删除临时副本：

| 变异 | 退出码 |
| :-- | --: |
| 基线，不改 | 0 |
| `cordis.patch.yml` 的 preview 行名改回 `./preview/index.js` | 1 |
| 根 `package.json` 删除 `roadbook-2g-preview` 依赖声明 | 1 |
| preview 转发包 `./client` 改为不存在的 `./client.js` | 1 |
| trace 转发包 `index.js` 改为 `export {};` | 1 |

这四条说明测试不是自说自话：核心行名、依赖绑定、客户端路径、入口转发被改坏都会真红。另一方面，在临时副本的转发包内放入 `stray.txt` 并新建 `node_modules/.cache/x` 后，`plugin-unified` 仍退出 `0`（F5）。

### 本机 DSH `0.4.0-rc.1` 源码核对

- `dsh-app-boot/lib/index.js:3462-3489`：`readPluginMeta` 先取 `barePackageName`，`./`、`file:` 等路径式 specifier 返回 `undefined`；对裸包名经活动解析器解析 `${specifier}/locale/en.json`、`${specifier}/icon`，并在包根读 `package.json`。
- `dsh-app-boot/lib/index.js:2766-2792`：`mergeBundlePlugins` 只收集 bundle patch 插入、且该 bundle 自己的 `dependencies`/`optionalDependencies` 声明的裸包名。
- `dsh-app-boot/lib/index.js:2116-2129`：`routeBundlePlugin` 把命中的裸包名从 bundle 目录重新路由，再按 Node 规则解析；因此根 `file:` 依赖键把 `roadbook-2g-preview` / `roadbook-2g-trace` 落到随仓库提交的 `node_modules` 转发包。
- `dsh-client-modules/lib/index.js:551-560,1073-1093,1105-1155`：`clientExportOf` 只读取 `exports["./client"]` 字符串，随后 `join(dirname(pkgPath), clientRel)`；`locatePkgJson` 对裸包名取解析后的宿主入口并向上找同名 manifest。`../../preview/client.js` / `../../trace/client.js` 因此可由 DSH 加载为规范源码的客户端；该路径不经过 Node 对 package exports target 的 `./` 校验。
- `dsh-plugin-manager/src/tools.ts:131-136`：`list_plugins` / `list_bundles` 工具输出显式剔除 `entries[].meta` 与 `rows[].meta`，故文档关于“工具输出不能读回行 meta”的表述属实。
- 实测 `import('.../node_modules/roadbook-2g-preview/index.js')` 暴露 `apply`（CJS 转发），`roadbook-2g-trace/index.js` 暴露 `apply`/`name`/`locateRepo`（ESM 转发）；两套资源 `icon.svg`、`locale/en.json`、`locale/zh.json` 与规范目录的文件字节一致。

## 七项清单

1. **范围**：代码改动集中在 bundle 清单、patch 两行、两转发子包、版本/文档/测试和 `.gitignore`；未见 DSH 安装文件、R-015 预研或无关功能改动。越界/流程问题在 `docs/specs/R-016.md:17-20,35`：建设提交改写了已批准验收与“采用假设”而不只是实现（F1）。
2. **验收**：结构、默认值、裸包名、根依赖、资源一致性、定向测试和全量 gate 有独立证据（见上表/复跑）；实时元数据、关闭槽位清理和 `Tool.listTools` 未闭合（F1/F2/F4），实际打包不包含转发包（F3）。
3. **红绿**：四条代码变异均为先绿后红，临时副本基线为绿，说明关键判据有负控；但转发目录残留检查不完整（F5），且关闭槽位清理/真实 pack 没有自动判据，只能留宿主实测/发布前检查。
4. **证据**：`git show` 两笔回执字段齐全；独立复算 `492b386` 的 Scope-Sha `92e2fdb235c9`/3 文件、`e7ea013` 的 `78b359e7e260`/25 文件，均与 trailer 一致；HEAD 树 `ae80a8ef9f4ebff0854b27a832154c449759bd42` 与提交中记的 stage 树一致；`node tools/receipt.mjs verify --rev HEAD` 及 `--rev 492b386` 均 1 绿 0 黄 0 红。作者提交前 gate `134/134` 与当前 HEAD gate `135/135` 可对账。缺口是 R-016 自己的宿主 `Tool.listTools` 记录缺失，且实时 `row.meta` 只有契约复现；Host 原始日志/截图未留存，审查者无法复现，判不了（缺窗口记录或截图）。
5. **状态**：`HEAD=e7ea013`、分支 `feature/R-016-plugin-meta`、`main=072ea47`（未合并）、无 `v0.16.0` tag、工作树审查前干净；`STATE.md` 记录 R-016.2、待独立审查与合 main/发布 v0.16.0，和 git 一致。本地 profile 的 `roadbook-2g-review` `disabled:false` 覆盖与文档记录一致。没有状态与下一步矛盾。
6. **承诺**：DSH 机制、工具剥 meta、客户端路径和资源一致性等主要技术承诺与源码/实跑相符；但获批验收被改写（F1），`npm pack` 与 `files` 所暗示的打包包含关系不符（F3），`README.md:51`/`trace/README.md:5` 对已验证范围的表述偏满（F6）。
7. **图示**：`docs/specs/R-016.md:46-48` 的“不画新图”有具体理由：变化是清单/依赖边界，七行清单与 `design/plugin.md` §10 的表格/条目足以判定，未拿装饰图凑数；没有需要核对的新留存图。成立。

## Findings

### F1 · must-fix · 建设提交改写了已批准验收

- 位置：`docs/specs/R-016.md:17-20`、`docs/specs/R-016.md:35`。
- 触发条件：按 `492b386` 中用户批准的 R-016 原文验收 R-016.2，或在没有新用户裁决的情况下进入合并/发布。
- 证据：`git diff 492b386..HEAD -- docs/specs/R-016.md` 显示，已将批准验收 #1 的宿主 `list_bundles meta` 改为“契约复现 + 界面留待复核”，将 #2 的“关闭时槽位/路由清理”改为“页加载注册 + 清理留待用户”，将 #3 的“现有 232 条测试/状态清理”删弱，并把澄清中“包目录执行 pnpm install 两条路径均须通过测试与宿主验证”改为“不在包目录执行 pnpm install”。这些都是验收/范围口径变化，不是实现细节；当前 diff 没有新的用户批准记录。
- 可验证的话：`git show 492b386:docs/specs/R-016.md` 与当前文件对照即可见三处验收和采用假设被改写；应恢复原文并在原口径下补证，或先取得用户对修订口径的明确批准并落盘，再按新口径重审。

### F2 · must-fix · 关闭 Preview/Trace 行后的槽位未按已批准口径清理

- 位置：`plugin/roadbook-2g/cordis.patch.yml:16-17,24-25`；证据记录在 `design/plugin.md:183`、`STATE.md:27`、`docs/specs/R-016.md:18`。
- 触发条件：在当前页面关闭 `include:roadbook-2g-preview` 或 `include:roadbook-2g-trace`，不刷新页面。
- 证据：作者自己的 R-016.2 记录明确写“关闭后仍读到两条已注册客户端槽位（两行一致……），当前页面没有热更新槽位；未刷新页面……R-014 §9.2 第 5 条历史记录本轮未能复现”。R-014 当时已验证关闭后槽位消失、重开恢复；本轮改行名/客户端定位后未复现。批准的验收 #2 要求关闭时槽位/路由清理。
- 可验证的话：关闭任一行后，目标 `Slots` 应不再有该已注册槽位（或由用户明确批准把即时清理改为可接受的未验/刷新后生效）；当前记录展示的是关闭后仍可读到该槽位，不能以“页加载注册”代替已批准的清理判据。

### F3 · should · 实际打包产物不含两个转发子包

- 位置：`plugin/roadbook-2g/package.json:34-53`（`files` 列 `node_modules/...`）、`tools/test/plugin-unified.test.mjs:52-54`、`tools/test/plugin-package.test.mjs:36-38`。
- 触发条件：`npm pack` / 从 tarball 重新安装或复制打包产物，而非继续使用当前 `link:` 指向的工作树。
- 证据：在仓库外临时副本对 `plugin/roadbook-2g` 运行 `npm pack --dry-run --json --ignore-scripts`，退出 `0`，产物 48 个文件，其中 `node_modules/*` 0 个，`preview/index.js` 1 个。`files` 只让测试检查字符串列表，没有证明打包器会收进 `node_modules`（npm 默认排除依赖目录，除非 `bundledDependencies` 等）。
- 可验证的话：把 `plugin/roadbook-2g` 复制到临时目录运行 `npm pack --dry-run --json --ignore-scripts`，检查 `files[].path` 中没有 `node_modules/roadbook-2g-preview` 或 `roadbook-2g-trace`；若要维持“打包包含转发子包”的承诺，需调整打包声明/布局并实际验证 pack，若只支持本地 link 安装则应在文档和验收中明确此边界。

### F4 · should · R-016 宿主证据缺少 `Tool.listTools` 读数

- 位置：`docs/specs/R-016.md:18,20`、`design/plugin.md:181-185`。
- 触发条件：以 R-016.2 的 HMR 重载后宿主状态作为“查/写/审查工具注册与 R-014 一致”的验收证据。
- 证据：§10.3 的宿主记录列了 `list_bundles`、`list_plugins`、`Slots`、逐行开关和 profile 覆盖，却没有 `Tool.listTools`；`STATE.md` 的 R-016.2 记录也没有。R-014 的旧读数不能自动覆盖 R-016.2 根包重载后的状态（尤其本需求改了 bundle 依赖和行加载方式）。离线 `plugin-tool-layer`/`dsh-compat` 通过，只能证明契约层。
- 可验证的话：当前 HEAD 下做一次只读 `Tool.listTools` 清点并记录工具名（预期有 `roadbook_query`，无 `roadbook_write`/`roadbook_review_handoff`），或在证据分层中明确该项仅由离线契约覆盖并取得口径认可。

### F5 · nit · 转发目录“无残留”测试有漏口

- 位置：`tools/test/plugin-unified.test.mjs:95-102`（仅检查 `node_modules` 顶层、且过滤隐藏目录）、`tools/test/plugin-unified.test.mjs:121-131`（仅抽查指定资源/入口，不枚举转发目录全部文件）。
- 触发条件：有人在 `node_modules/roadbook-2g-preview/` 内加入额外的 tracked 文件（例如 `stray.txt`），或留下隐藏目录（例如 `.cache/`）。
- 证据：仓库外临时副本加入 `stray.txt` 和 `node_modules/.cache/x` 后，`plugin-unified` 仍退出 `0`；当前 `git check-ignore` 显示两个转发目录下的 `**` 被整体开例外，额外文件不会被 `.gitignore` 兜住。
- 可验证的话：在转发目录添加一个不在预期清单内的文件，现有测试仍绿；建议枚举允许文件集合并拒绝未知项/隐藏目录，以支撑“只含清单、locale、图标、入口转发”的承诺。

### F6 · nit · 个别 README 对当前已验范围的表述偏满

- 位置：`plugin/roadbook-2g/trace/README.md:5`、`README.md:51`。
- 触发条件：读者只看这两处，会把尚未由 R-016.2 复现的界面显示、槽位/工具宿主验证读成已完成。
- 证据：`trace/README.md:5` 直接写“在插件页显示……标题、描述和图标”，而 `design/plugin.md:185`/`STATE.md:27` 明确视觉显示留待用户；`README.md:51` 写“本机 DSH 0.4.0-rc.1 宿主装载、逐行开关、槽位与工具可见性已验证”，紧邻同一段的 R-016/0.3.0 表述，但本轮实际有槽位清理未复现、无 `Tool.listTools` 读数。
- 可验证的话：与 `design/plugin.md:183-185` 对照可见口径差；建议给这两处加“R-014 已验证/ R-016 上述边界待复核”限定，避免局部 README 盖过总证据边界。

## 结论

按获批验收与当前实现/记录核对：**must-fix 2 项、should 2 项、nit 2 项**。核心 DSH 子包机制与关键契约/负控成立且全量 gate 全绿；但 F1/F2 未闭合前不能按 approved 口径判为通过，建议先由建设侧处理并由人裁决是否接受口径修订或补验槽位清理，再进入合并与发布。

---

## 复审（R-016.3）

- 审查者：`reviewer-r016`（同一独立审查者角色，全新复审上下文，未参与编码；只读，唯一改动为本审查单）。
- 时间：2026-12-28 00:58 +08:00。
- 复审范围：`e7ea013352dbdfbb4471df98e294703bf0a29705..a74063502703707b23ff75d3c7b4f981472dc935`（R-016.3，单父提交，10 路径；全需求范围 `072ea47..a740635`）。
- 结论口径：逐条核销首轮 F1–F6，并单独列出本轮新发现 F7–F9。首轮 findings 正文保留作历史记录。

### 逐条核销

| 条目 | 核销 | 独立依据 |
| :-- | :-- | :-- |
| F1 已批验收被无批准改写 | **已关闭**（残留口径另见新 F7） | 独立对照 `git diff 492b386..a740635 -- docs/specs/R-016.md`：最终文本相对已批原文仅改验收 #1/#2/#4、澄清中的证据方式与安装边界；目标、非目标、核心“单包七行/原行 ID/独立开关”未变。`docs/specs/R-016.md:3,34-36` 记录用户「允许你刷新并复测」「批准按实测修订」及原始已批文本位置；`STATE.md:20,44` 同样记录该批准。作者称先恢复原文再修订，git 只有最终树，操作顺序判不了；最终文本是本次核对对象。 |
| F2 关闭后槽位清理未复现 | **已关闭（按用户批准口径）** | `docs/specs/R-016.md:18,34`、`design/plugin.md:185`、`STATE.md:27,44` 如实记录用户手动刷新后停用两行仍可见「圈迹」入口与「RoadBook 图文」预览、重开后恢复；用户已批准把该现象记为 DSH 客户端边界并留待后续/用户验收。功能行为未改变，但原 must-fix 的“无批准口径”缺口已由用户裁决补齐，不再把清理声称为已修。 |
| F3 实际 pack 不含转发子包 | **已关闭**（测试守卫另见新 F9） | `plugin/roadbook-2g/package.json:34-51` 已移除两个 `node_modules/...` 项；`plugin/roadbook-2g/README.md:54`、`design/plugin.md:164,188` 明确仅本地目录/link 安装、不支持 tarball。本人在仓库外临时副本复跑 `npm pack --dry-run --json --ignore-scripts`：exit 0，48 文件，`node_modules/*` 0 个，`preview/index.js` 1 个。`plugin-package`/`plugin-unified` 已同步为不承诺 files 携带。 |
| F4 R-016 缺 `Tool.listTools` 宿主记录 | **已关闭（记录已补齐）** | `design/plugin.md:184` 与 `STATE.md:44` 记录 `cordis_inspect(host, Tool.listTools)`：143 个工具，含 `roadbook_query`，无 `roadbook_write`/`roadbook_review_handoff`。本审查无宿主 inspect 权限，不能独立复采该实时读数；原 finding 是“没有记录”，现记录已落在要求的 §10.3 与 STATE。 |
| F5 转发目录残留漏检 | **已关闭** | `tools/test/plugin-unified.test.mjs:36-45,103-118` 递归枚举目录、隐藏项与文件，期望集为两个转发子包及各自 5 个文件。仓库外临时副本实测：基线 exit 0；在 preview 转发包加 `stray.txt` → exit 1；在 `node_modules` 加 `.cache/x` → exit 1。 |
| F6 README 过度表述 | **已关闭**（新出现的反向/停用矛盾另见新 F8） | `plugin/roadbook-2g/trace/README.md:5` 改为“可解析/资源一致性已验证”；`README.md:51` 不再把界面和槽位清理写成已完成；`design/plugin.md:185` 补记用户确认两行本地化标题/描述/图标显示正常（未附截图）。原“偏满”触发已收窄。 |

### 复跑命令、退出码与关键输出

定向契约测试：

```powershell
node --test tools/test/plugin-unified.test.mjs tools/test/plugin-package.test.mjs tools/test/dsh-compat.test.mjs tools/test/plugin-trace.test.mjs tools/test/preview.test.mjs tools/test/plugin-tool-layer.test.mjs
```

结果：退出码 `0`，`tests 25 / pass 25 / fail 0`，耗时 `6.198s`（Node test `duration_ms 6122.154`）。

全量门禁：

```powershell
node tools/gate.mjs
```

结果（HEAD `a740635`）：退出码 `0`，`[绿] tests 232/232`、`[绿] receipts 136/136`，耗时 `390.678s`。作者提交前窗口在父提交 `e7ea013` + 修复树上记录 `receipts 135/135`、`370.3s`；`e7ea013` 是第 135 笔、`a740635` 是第 136 笔，提交前 135 / 提交后 136 可对账。

回执与树：

- `node tools/receipt.mjs verify --rev HEAD`：1 绿 0 黄 0 红；`verify --range 072ea47..HEAD`：3 绿 0 黄 0 红。
- `Roadbook-Anchor=e7ea013...`、`Roadbook-Scope-Sha=9145d1924bdf`（独立复算 10 路径一致）；HEAD 树 `2913eadb125120054c30c9307870881a25e6c6d2` 与提交正文所记 stage 树一致。
- `git status --short --untracked-files=all` 在复审前为空；无 `v0.16.0` tag；`main` 仍在 `072ea47`、未合并；`STATE.md` 已同步为待复审、待发布 v0.16.0、bundle `0.3.0`。

补充负控（仓库外临时副本，JSON 用 Node 以无 BOM UTF-8 改写）：

- 在 `files` 重新加入 `node_modules/roadbook-2g-preview` 后，`plugin-unified` 仍 exit 0（见新 F9）。

### 新发现

#### F7 · must-fix · 修订后的验收 #2 与 #3 对“清理不回退”互相矛盾

- 位置：`docs/specs/R-016.md:18-19`（并对照 `docs/specs/R-016.md:34-36`、`STATE.md:27,44`）。
- 触发条件：按修订后的 approved 验收 #3 逐字检查“新增/更新测试证明……状态/清理与现有 232 条测试不回退”，或据此进入合并/发布。
- 证据：修订后 #2 已按用户批准记录“关闭行后客户端槽位未随刷新移除……记为 DSH 客户端边界、留待后续或用户验收”；但 #3 仍保留原文“状态/清理与现有 232 条测试不回退”。`git show 492b386:docs/specs/R-016.md` 的 #3 有该短语，R-016.2 最终文本曾删除“状态/清理”，R-016.3 恢复原文后未按新批准口径再处理。字面上同一行为既被 #2 接受为不回退之外的边界，又被 #3 要求不回退；`STATE.md:44` 也只写修订证据/安装边界，没有说明 #3 的“状态/清理”仅指离线 fake disposer 测试。
- 可验证的话：把 #2 的“槽位未随刷新移除”与 #3 的“状态/清理……不回退”并读即可见冲突；应删除 #3 的“状态/清理”或明确限定为离线测试中的客户端卸载/模块 disposer 清理（不是 desktop 槽位），使修订文本与用户批准自洽后再进入交付。

#### F8 · should · 多份 README 仍给出与实际确认相反的停用说明和滞后视觉状态

- 位置：`plugin/roadbook-2g/README.md:19,21,55,69`、`plugin/roadbook-2g/trace/README.md:5,13`、`README.md:51`。
- 触发条件：用户按 README 停用 `-preview`/`-trace` 期望界面入口和预览即时消失，或读者按 README 判断界面确认状态。
- 证据：`plugin/roadbook-2g/README.md:19,55` 仍称关闭 `-preview` “移除扩展”，`:21,55` 与 `trace/README.md:13` 仍称关闭 `-trace` “只移除入口、页面与路由／只移除本行入口、页面与只读路由”；`design/plugin.md:185` 与 `docs/specs/R-016.md:18` 已记录用户停用并刷新后仍能看到「圈迹」入口与 RoadBook 预览。另 `README.md:51`、`trace/README.md:5`、`plugin/roadbook-2g/README.md:69` 仍写插件页实际视觉显示“留待用户复核/验收”，而 `docs/specs/R-016.md:17,20`、`design/plugin.md:185` 已记录用户确认两行显示正常（未附截图）。
- 可验证的话：对比上述行与 `design/plugin.md:185` 即可见“文档承诺移除”和“实测仍可见”相反；应在停用说明旁写明当前 desktop 的 DSH 客户端槽位边界，并把视觉状态改为“用户已确认正常（未附截图）／刷新后槽位清理留待后续”，而非声称已移除或仍待确认。

#### F9 · nit · `files` 不含转发子包的测试守卫只查精确字符串 `'node_modules'`

- 位置：`tools/test/plugin-unified.test.mjs:62`（并对照已更正的 `plugin/roadbook-2g/package.json:34-51`）。
- 触发条件：有人把旧的 `"node_modules/roadbook-2g-preview"` / `"node_modules/roadbook-2g-trace"` 重新加回 `files`。
- 证据：测试只断言 `pkg.files.includes('node_modules') === false`；仓库外临时副本用无 BOM UTF-8 JSON 重新加入 `"node_modules/roadbook-2g-preview"` 后，`plugin-unified` 仍退出 `0`。当前 `package.json` 本身正确，故仅为回归守卫缺口。
- 可验证的话：运行上述无 BOM 变异后测试仍绿；建议改为拒绝所有 `files` 项等于 `node_modules` 或以 `node_modules/` 开头（或精确断言 `files` 数组），避免旧的错误声明能悄悄回来。

### 复审结论

- 首轮 **F1–F6：6/6 已关闭**（F1 批准已落盘但残留验收冲突转为新 F7；F2 按用户批准边界关闭；F4 仅确认记录补齐，未独立复采宿主读数；F6 原过度表述已收窄，新陈旧/相反说明转为 F8）。
- 本轮新增未关闭：**must-fix 1 项（F7）、should 1 项（F8）、nit 1 项（F9）**。
- 关键契约、定向测试 25/25、全量 gate 232/232、136/136 全绿；但 F7 未清前，修订后的 approved 验收仍自相矛盾，不建议进入合 main 或发布。仅修改本审查单，未改其他文件。

---

## 第三轮复审（R-016.4）

- 审查者：`reviewer-r016`（同一独立审查者角色，全新复审上下文，未参与编码；只读，唯一改动为本审查单）。
- 时间：2026-12-28 01:14 +08:00。
- 复审范围：`a74063502703707b23ff75d3c7b4f981472dc935..23b1987ac2ffc876811fd38f67831c3ee04f4cc5`（R-016.4，单父提交，8 路径；全需求范围 `072ea47..23b1987`）。

### F7–F9 核销

| 条目 | 核销 | 独立依据 |
| :-- | :-- | :-- |
| F7 验收 #2 与 #3 对清理互相矛盾 | **已关闭** | `docs/specs/R-016.md:19` 已将 #3 的清理判据限定为“宿主行状态与工具注册及离线测试中的客户端卸载/模块 disposer 清理、现有 232 条测试不回退（desktop 已注册客户端槽位未随刷新移除按验收 #2 的批准边界记录，不属本条的清理判据）”。该限定与 #2（`:18`）及用户批准口径（`:34-36`）自洽，未扩大或改动用户批准范围；`STATE.md:44` 同步记录。 |
| F8 README 仍承诺关闭即移除、视觉状态滞后 | **已关闭** | 逐项核对目标 README：`plugin/roadbook-2g/README.md:19,21,55,69`、`plugin/roadbook-2g/trace/README.md:5,13`、`plugin/roadbook-2g/preview/README.md:40`、`README.md:51` 均已改为“关闭在宿主侧停用；当前 desktop 已注册客户端槽位未随刷新移除（指向 `design/plugin.md` §10.3）”及“用户 2026-12-27 确认刷新后两行本地化标题/描述/图标显示正常（未附截图）”。全仓检索旧表述仅剩历史 STATE R-016.2 记录/旧审查正文与 `plugin-trace` 离线 disposer 测试，不是当前用户说明。 |
| F9 `files` 守卫只查精确 `'node_modules'` | **已关闭** | `tools/test/plugin-unified.test.mjs:62-66` 改为 `pkg.files.some(entry => entry === 'node_modules' || entry.startsWith('node_modules/')) === false`，覆盖旧的两条子包路径。仓库外临时副本用无 BOM UTF-8 JSON 把 `node_modules/roadbook-2g-preview` 加回 `files` 后运行 `plugin-unified`：变异 exit 0、测试 exit 1；未变异基线定向通过。 |

### 复跑命令、退出码与关键输出

定向契约测试：

```powershell
node --test tools/test/plugin-unified.test.mjs tools/test/plugin-package.test.mjs tools/test/dsh-compat.test.mjs tools/test/plugin-trace.test.mjs tools/test/preview.test.mjs tools/test/plugin-tool-layer.test.mjs
```

结果：退出码 `0`，`tests 25 / pass 25 / fail 0`，耗时 `6.656s`（Node test `duration_ms 6560.0102`）。

全量门禁：

```powershell
node tools/gate.mjs
```

结果（HEAD `23b1987`）：退出码 `0`，`[绿] tests 232/232`、`[绿] receipts 137/137`，耗时 `367.178s`。作者提交前窗口在父提交 `a740635` + 修复树记录 `tests 232/232`、`receipts 136/136`、`378.3s`；`a740635` 是第 136 笔、`23b1987` 是第 137 笔，提交前 136 / 提交后 137 可对账。

回执与状态：

- `node tools/receipt.mjs verify --rev HEAD`：1 绿 0 黄 0 红；`verify --range 072ea47..HEAD`：4 绿 0 黄 0 红。
- `Roadbook-Anchor=a740635...`、`Roadbook-Scope-Sha=35b1dd7478dc`（独立复算 8 路径一致）；HEAD 树 `ede16cc1d00aa727721a47082dd354c8aca4392e` 与提交正文所记 stage 树一致。
- `git status --short --untracked-files=all` 在本轮复审修改前为空；`HEAD=23b1987`、分支 `feature/R-016-plugin-meta`、`main` 仍为 `072ea47`（未合并）、无 `v0.16.0` tag；`STATE.md` 已同步为待复审、待发布 v0.16.0、bundle `0.3.0`。

### 第三轮复审结论

- **F7–F9：3/3 已关闭；本轮未发现新 finding。**
- **未关闭计数：must-fix 0 / should 0 / nit 0。**
- 审查侧无阻塞项，可交回人按既有授权进入合 main 与发布 v0.16.0（本审查未执行合并、打 tag 或发布）。仅修改本审查单，未改其他文件或 git 历史。
