# 交付后证据复查

在仓库根目录打开 PowerShell。将试用版本固定为完整的 40 位小写提交号，再把同一卡的摘要送入标准输入。下面的 R-022 示例只依赖本地已有的提交对象。

```powershell
$head = 'efbc022f87da171d75f115df3836e42d6482606a'
'{"card":"R-022"}' | node tools/postcheck.mjs $head
```

预期为「在途」。未获取该对象的副本会显示「未知」。如果此时 review 与试用头不同，fact 仍明确列出双头不同、试用提交内容未知，next 提醒暂停沿用旧审查。逐位比对双头后，在含试用提交的仓库重跑。只查该提交及其与父提交的差异，不读取活动工作树、运行目录或引用文件。

## 输入

- 必填 card，例如 R-022。review 是被审提交的完整小写哈希。头不同优先停止沿用原审查。
- 可选 phase 只支持 candidate，表示允许试用。claim 只支持 accepted，表示有人声称验收。refs 是非空字符串组成的数组，可以是空数组。缺字段表示没提供资料。引用仅计数，不打印、打开或验证真实性。
- 可选 timing 接收 R-028 一次报告。核对 card、attempts、runs 中的 elapsedMs 与 exitCode、summary.toolBasis。所有调用耗时均为 0 时来源应为 zero，至少一次大于 0 时应为 measured，逐次保留零值。来源与明细矛盾、卡不符、窗口外、缺来源或数据不完整均显示计时未知，不列出耗时和退出码。调用耗时不代表人工等待、项目总耗时或提速。
- 例：把实际试用头和审查记录中的提交号分别填入 $head 和 $review。保持同一份摘要重跑可核对输出。

```powershell
@{card='R-022'; review=$review; phase='candidate'} | ConvertTo-Json -Compress | node tools/postcheck.mjs $head
```

## 读报告

单行 JSON 给出 source（卡号与固定头）、fact（可观察事实）、impact（影响）、next（建议下一步）、retest（复验方法）。退出 0 只表示报告生成。参数或摘要格式错误退出 2。

同头时，验收声明配空清单报缺证。缺清单或引用未经核实的验收声明保留未知。只有候选资格时待人验。仅摘要所述双头相符且有引用、没有验收声明或候选提示时，未见冲突只描述摘要。所有情况都保留人工裁决。

批准登记的识别限定在只改 STATE.md 和对应需求、状态明确为 approved 且圈状态指向该卡已批准的单父提交。无审查或验收输入时才采用这条提示。其他资料不足的情况保留未知。下一次交付后另取新头、审查与真实试用记录复验。

## 为下次交接提出一项改进

需要改进建议时，用下面的入口直接做一次相同的复查。参数和摘要格式沿用上文。标准输入用无 BOM 的 UTF-8 JSON，带 BOM 时会返回 INVALID_JSON。第二条使用模拟的验收声明与空清单，仅演示缺证情形。

```powershell
$head = 'efbc022f87da171d75f115df3836e42d6482606a'
'{"card":"R-022"}' | node tools/postcheck-recommend.mjs $head
@{card='R-022'; review=$head; claim='accepted'; refs=@()} | ConvertTo-Json -Compress | node tools/postcheck-recommend.mjs $head
```

单行 JSON 的 report 是完整原报告，reason 说明筛选理由。candidate 为 null 或一条含来源 source、措施 action、复验方法 retest 和未知收益 benefit 的建议。正常报告均退出 0，参数或摘要错误退出 2。

| report.impact | candidate |
| --- | --- |
| 头不一致 | 下次并列双头，逐位复核。优先于空清单 |
| 缺证 | 随验收声明附同头原件清单，按卡号和试用头核对 |
| 在途 | null，等待交付 |
| 未知 | null，沿用报告中的提醒。缺对象且双头不同时仍要暂停沿用旧审查 |
| 待人验、未见冲突 | null，保留人工验收边界 |

工具只输出建议，不执行、登记或批准。复验时保留原摘要用于对照，使用真实的新交接记录重跑。候选消失不能证明验收通过或改进有效。
