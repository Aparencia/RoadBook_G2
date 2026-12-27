// node plugin/roadbook-2g-preview/demo.cjs <new-file.html>
const fs = require('node:fs');
const path = require('node:path');
const target = process.argv[2];
if (!target?.endsWith('.html')) throw Error('Provide a new .html file outside the project');
const script = fs.readFileSync(path.join(__dirname,'client.js'),'utf8');
const sample = [
  '# 一次提交，如何验证？',
  '从暂存到回读，**文档和图放在同一份 Markdown 里**。选择本地文件即可预览，内容仅在当前窗口中处理。',
  '## 01　选取范围',
  '先核对文件清单，再决定要跑哪些检查。修改公共层时，运行全量门禁。',
  '```mermaid', 'flowchart LR', 'A[候选树] --> B{影响范围}', 'B -->|文档| C[检查正文]', 'B -->|公共层| D[全量测试]', 'C --> E[核验回执]', 'D --> E', '```',
  '## 02　复核提交',
  '提交后重新核对历史，失败即停。下图展示如何绑定候选树与回执。',
  '```mermaid','sequenceDiagram','participant U as 开发者','participant R as RoadBook','participant G as Git',
  'U->>R: 暂存清单','R->>G: 生成候选树','G-->>R: 返回树哈希','R-->>U: 验证读数','U->>R: 提交并复跑','```',
  '## 03　错误隔离','下一段故意保留语法错误，用于检查源码回退。','```mermaid','flowchart LR','A -->','```',
].join('\n');
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>RoadBook · 图文预览</title>
<style>
*{box-sizing:border-box}body{background:#edf3f4;color:#213549;font:15px/1.6 system-ui,"Microsoft YaHei",sans-serif;margin:0}
main{max-width:960px;margin:32px auto;padding:24px clamp(18px,4vw,46px);background:white;border-radius:16px;box-shadow:0 6px 30px #2744620d}
header{display:flex;align-items:center;gap:10px;justify-content:space-between;flex-wrap:wrap;color:#166c66;letter-spacing:.02em}
label{cursor:pointer;background:#146960;color:white;padding:7px 14px;border-radius:7px}label:focus-within{outline:3px solid #629dca}
input{width:1px;position:absolute;opacity:0}h2{color:#156e69}summary{color:#285f80}
@media(max-width:700px){main{margin:0;border-radius:0}}
</style>
<main><header><b>RoadBook　/　图文预览</b><label>打开本地 Markdown<input type="file" accept=".md,.markdown"></label></header><section></section></main>
<script>
${script}
const host = document.querySelector('section');
let active = 0;
async function display(file) {
  const token = ++active;
  host.replaceChildren();
  try {
    if (file && (!/\\.(md|markdown)$/i.test(file.name) || file.size > 2000000)) throw Error('请选择小于 2 MB 的 Markdown 文件');
    const body = file ? await file.text() : ${JSON.stringify(sample)};
    if (token === active) window.roadbookPreview.mount(host, file?.name || '示例 / 验证流程.md', body);
  } catch (err) { if (token === active) host.textContent = err.message; }
}
document.querySelector('input').onchange = e => { const file = e.target.files[0]; if (file) display(file); e.target.value = ''; };
display();
</script></html>`;
fs.writeFileSync(target, html, { flag: 'wx' });
