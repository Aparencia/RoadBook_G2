// Self-contained DSH client entry. Node's test runner uses the same implementation.
(() => {
'use strict';
const id = 'roadbook-2g-preview';

function relativeFile(root, file) {
  if (typeof root !== 'string' || !root || typeof file !== 'string' || !file) return null;
  const norm = s => s.replaceAll('\\', '/').replace(/\/+$/, '');
  const prefix = norm(root) + '/';
  const path = norm(file);
  const fold = s => /^[A-Za-z]:\//.test(s) ? s.toLowerCase() : s;
  if (!fold(path).startsWith(fold(prefix))) return null;
  const name = path.slice(prefix.length);
  if (!/\.(md|markdown)$/i.test(name) || name.split('/').some(x => !x || x === '.' || x === '..' || /[:\x00-\x1f]/.test(x))) return null;
  return name;
}

function parse(text) {
  const rows = text.split(/\r?\n/);
  const blocks = [];
  let title = '文档', index = 0;
  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i];
    const heading = /^ {0,3}(#{1,6})\s+(.+)$/.exec(raw);
    const fence = /^ {0,3}(\x60{3,}|~{3,})\s*(.*)$/.exec(raw);
    if (heading) {
      title = heading[2].replace(/\s+#+\s*$/, '');
      blocks.push({ kind: 'heading', depth: heading[1].length, text: title });
    } else if (fence) {
      const line = i + 1;
      const ends = new RegExp('^ {0,3}' + fence[1][0] + '{' + fence[1].length + ',}\\s*$');
      while (++i < rows.length && !ends.test(rows[i])) { /* nested examples are literal */ }
      const source = rows.slice(line, i).join('\n');
      if (/^mermaid\s*$/i.test(fence[2])) {
        blocks.push({ kind: 'figure', source, line, title, index: ++index, closed: i < rows.length });
      } else blocks.push({ kind: 'code', source });
    } else blocks.push({ kind: 'text', text: raw });
  }
  return blocks;
}

const escape = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&apos;');
const label = s => s.trim().replace(/^"(.*)"$/, '$1').replace(/<br\s*\/?>/gi, '\n');
function check(value, reason = '该图含未支持的语法或格式错误，已保留源码。') {
  if (!value) throw Error(reason);
}

function model(source) {
  check(source.length < 48000, '图过大，已保留源码。');
  const lines = source.split('\n').map(x => x.trim()).filter(x => x && !/^%%(?!\{)/.test(x));
  const type = lines.shift();
  const sequence = type === 'sequenceDiagram', state = type === 'stateDiagram-v2';
  check(sequence || state || /^(flowchart|graph)\s+(TD|TB|LR)$/.test(type));
  const nodes = new Map(), edges = [];
  function node(key, text, decision = false) {
    if (!nodes.has(key)) nodes.set(key, { key, text: key, decision, rank: 0 });
    check(nodes.size <= 60, '节点过多，已保留源码。');
    const n = nodes.get(key);
    if (text) Object.assign(n, { text: label(text), decision });
    return n;
  }
  function endpoint(token) {
    const m = /^([\w-]+)(?:\[("[^"]+"|[^\]]+)\]|\{("[^"]+"|[^}]+)\}|\(([^)]+)\))?$/.exec(token.trim());
    check(m);
    return node(m[1], m[2] || m[3] || m[4], Boolean(m[3]));
  }
  for (const line of lines) {
    check(line.length < 1000 && edges.length < 100, '图过大，已保留源码。');
    if (sequence) {
      const p = /^participant\s+(\w+)(?:\s+as\s+(.+))?$/.exec(line);
      if (p) { node(p[1], p[2]); continue; }
      const m = /^(\w+)(--?>>)(\w+)\s*:\s*(.+)$/.exec(line);
      check(m);
      edges.push({ a: node(m[1]), b: node(m[3]), text: m[4], dotted: m[2] === '-->>' });
    } else if (state) {
      const alias = /^state "(.+)" as (\w+)$/.exec(line);
      if (alias) { node(alias[2], alias[1]); continue; }
      const m = /^(\w+|\[\*\])\s*-->\s*(\w+|\[\*\])(?:\s*:\s*(.+))?$/.exec(line);
      check(m);
      edges.push({ a: node(m[1] === '[*]' ? '开始' : m[1]), b: node(m[2] === '[*]' ? '结束' : m[2]), text: m[3] || '' });
    } else {
      const m = /^(.+?)\s*(<-->|-->|-\.->)\s*(?:\|([^|]+)\|)?\s*(.+)$/.exec(line);
      check(m);
      edges.push({ a: endpoint(m[1]), b: endpoint(m[4]), text: label(m[3] || ''), dotted: m[2] === '-.->', both: m[2] === '<-->' });
    }
  }
  check(edges.length);
  return { sequence, horizontal: type.endsWith('LR'), nodes: [...nodes.values()], edges };
}

function wrap(text, units) {
  const rows = [];
  for (const paragraph of text.split('\n')) {
    let row = '', used = 0;
    for (const ch of paragraph) {
      const width = ch.codePointAt(0) < 128 ? 0.57 : 1;
      if (used + width > units) { rows.push(row); row = ''; used = 0; }
      row += ch;
      used += width;
    }
    rows.push(row);
  }
  return rows;
}

function render(source) {
  const { sequence, horizontal, nodes, edges } = model(source);
  const shapes = [], labels = [];
  function text(x, y, s, size = 14) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + size + '" fill="#163451">' + escape(s) + '</text>';
  }
  function line(d, edge = {}) {
    shapes.push('<path d="' + d + '" stroke="#58758d" stroke-width="1.7" fill="none"' +
      (edge.dotted ? ' stroke-dasharray="5 4"' : '') + (edge.both ? ' marker-start="url(#tip)"' : '') +
      (edge.a ? ' marker-end="url(#tip)"' : '') + '/>');
  }
  for (const n of nodes) n.rows = wrap(n.text, 12);
  const h = Math.max(2, ...nodes.map(n => n.rows.length)) * 19 + 20;
  const labelRows = Math.max(1, ...edges.map(e => wrap(e.text, 12).length));
  const dy = h + labelRows * 17 + 64;
  let width, height;
  if (sequence) {
    width = nodes.length * 236 + 170;
    nodes.forEach((n, i) => { n.x = i * 236 + 136; n.y = h/2 + 16; });
    height = h + edges.reduce((sum, e) => sum + 54 + 18 * wrap(e.text, 24).length, 40);
    for (const n of nodes) line('M' + n.x + ' ' + h + ' V' + (height - 16), { dotted: true });
    let y = h + 32;
    for (const e of edges) {
      const x = e.a === e.b ? e.a.x + 76 : (e.a.x + e.b.x)/2;
      for (const row of wrap(e.text, 24)) labels.push(text(x, y += 18, row));
      y += 12;
      line('M' + e.a.x + ' ' + y + (e.a === e.b ? ' h70 v22 h-70' : ' H' + e.b.x), e);
      y += 42;
    }
  } else {
    // Assign forward ranks once. Back edges get separate lanes outside the graph.
    const reached = new Set(nodes.filter(n => !edges.some(e => e.b === n)));
    if (!reached.size) reached.add(nodes[0]);
    for (const n of reached) for (const e of edges) if (e.a === n && !reached.has(e.b)) {
      e.b.rank = n.rank + 1;
      reached.add(e.b);
    }
    const layers = [];
    for (const n of nodes) (layers[n.rank] ??= []).push(n);
    const lanes = Math.max(...layers.map(l => l.length));
    const dx = horizontal ? 236 + 14 * Math.max(5, ...edges.map(e => Math.min(12,e.text.length))) : 236;
    width = (horizontal ? (layers.length-1)*dx + 236 : lanes*dx) + 20;
    height = (horizontal ? lanes-1 : layers.length-1) * dy + h + 52;
    for (const layer of layers) layer.forEach((n, i) => {
      const pos = i + (lanes - layer.length)/2;
      n.x = 128 + dx * (horizontal ? n.rank : pos);
      n.y = 26 + h/2 + dy * (horizontal ? pos : n.rank);
    });
    for (const e of edges) {
      const { a, b } = e;
      let x, y;
      if (b.rank <= a.rank) {
        if (horizontal) {
          y = height + 12;
          x = (a.x+b.x)/2;
          line('M'+a.x+' '+(a.y+h/2)+' V'+y+' H'+(b.x-24)+' V'+(b.y+h/2),e);
          height += labelRows*17 + 34;
        } else {
          x = width + 85;
          y = (a.y+b.y)/2;
          line('M'+(a.x+98)+' '+a.y+' H'+x+' V'+(b.y+16)+' H'+(b.x+98),e);
          width += 184;
        }
      } else if (horizontal) {
        x = (a.x+b.x)/2;
        y = (a.y+b.y)/2;
        line('M'+(a.x+98)+' '+a.y+' C'+x+' '+a.y+' '+x+' '+b.y+' '+(b.x-98)+' '+b.y,e);
      } else {
        x = (a.x+b.x)/2;
        y = (a.y+b.y)/2;
        line('M'+a.x+' '+(a.y+h/2)+' C'+a.x+' '+y+' '+b.x+' '+y+' '+b.x+' '+(b.y-h/2),e);
      }
      if (e.text) {
        const rows = wrap(e.text,12);
        rows.forEach((s,i) => labels.push(text(x, y+4+(i-(rows.length-1)/2)*17, s, 13)));
      }
    }
  }
  check(width <= 12000 && height <= 12000 && width*height < 16000000, '图过大，请查看源码。');
  for (const n of nodes) {
    shapes.push('<rect x="'+(n.x-98)+'" y="'+(n.y-h/2)+'" width="196" height="'+h+'" rx="'+(n.decision?h/2:11)+
      '" fill="'+(n.decision?'#fff2d6':'#e5f4f2')+'" stroke="'+(n.decision?'#ca8d20':'#3e9189')+'"/>');
    n.rows.forEach((s,i) => shapes.push(text(n.x, n.y+5+(i-(n.rows.length-1)/2)*19, s)));
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+
    '" width="'+width+'" height="'+height+'" font-family="Segoe UI, Microsoft YaHei, sans-serif" text-anchor="middle">' +
    '<defs><marker id="tip" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto-start-reverse"><path d="M0 0L8 4L0 8Z" fill="#58758d"/></marker></defs>' +
    '<rect width="100%" height="100%" rx="12" fill="#f7fafc"/>'+shapes.join('')+
    '<g stroke="#f7fafc" stroke-width="5" paint-order="stroke">'+labels.join('')+'</g></svg>';
}

function mount(parent, name, source) {
  parent.replaceChildren();
  function el(owner, tag, content, style) {
    const child = owner.ownerDocument.createElement(tag);
    if (content !== undefined) child.textContent = content;
    if (style) child.style.cssText = style;
    owner.append(child);
    return child;
  }
  if (!name) return el(parent, 'p', '无法确认项目路径，或文档不在当前项目内。');
  if (typeof source !== 'string') return el(parent, 'p', '等待宿主提供文档。请检查读取权限或刷新。');
  if (source.length > 2000000) return el(parent, 'p', '文档过大，请切换原生预览。');
  const blocks = parse(source);
  const items = blocks.filter(b => b.kind === 'figure');
  const bar = el(parent, 'nav', undefined, 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:12px 0;border-bottom:1px solid #94a3b855');
  el(bar, 'strong', name, 'overflow-wrap:anywhere;flex:1 0 150px;font-size:13px');
  const select = el(bar, 'select', undefined, 'font:inherit;flex:1 0 200px;min-width:0;max-width:100%;border:1px solid #94a3b877;border-radius:6px;padding:6px;background:Canvas;color:CanvasText');
  select.setAttribute('aria-label', '跳到图示');
  const frames = [];
  select.onchange = () => {
    const frame = frames[select.selectedIndex - 1];
    select.selectedIndex = 0;
    frame?.focus({ preventScroll: true });
    frame?.scrollIntoView({ block: 'start' });
  };
  if (items.length) el(select, 'option', '跳到图示（' + items.length + '）');
  if (items.length === 0) {
    el(select, 'option', '此文档没有 Mermaid 图');
    select.disabled = true;
  }
  const article = el(parent, 'article', undefined, 'overflow-wrap:anywhere;padding-bottom:40px;line-height:1.7');
  const codeStyle = 'white-space:pre-wrap;overflow:auto;font:13px/1.6 Consolas,monospace;border-radius:6px;padding:12px;background:#94a3b81a';
  let table;
  for (const b of blocks) {
    if (b.kind === 'text' && /^\s*\|.*\|\s*$/.test(b.text)) {
      const parts = b.text.trim().slice(1,-1).split('|');
      if (!table) table = el(el(article, 'div', undefined, 'overflow:auto'), 'table', undefined, 'border-collapse:collapse;font-size:13px');
      if (parts.every(x => /^\s*:?-+:?\s*$/.test(x))) continue;
      const header = !table.rows.length;
      const row = el(table, 'tr');
      for (const cell of parts) el(row, header ? 'th' : 'td', cell.trim(), 'text-align:left;padding:5px 9px;border:1px solid #94a3b855');
      continue;
    }
    table = null;
    if (b.kind === 'heading') el(article,'h'+b.depth,b.text,'font-weight:650;line-height:1.35;margin:1.2em 0 .55em;font-size:'+(b.depth===1?24:b.depth===2?19:16)+'px');
    if (b.kind === 'code') el(article, 'pre', b.source, codeStyle);
    if (b.kind === 'text' && b.text.trim()) {
      const paragraph = el(article, 'p', undefined, 'margin:.55em 0;white-space:pre-wrap');
      for (const chunk of b.text.replace(/^\s*[-*]\s+/, '• ').split(/(\*\*[^*]+\*\*|\x60[^\x60]+\x60)/g)) {
        if (chunk.startsWith('**') && chunk.endsWith('**')) el(paragraph,'strong',chunk.slice(2,-2));
        else if (/^\x60.+\x60$/.test(chunk)) el(paragraph,'code',chunk.slice(1,-1),'background:#94a3b826;padding:1px 4px;border-radius:4px');
        else paragraph.append(chunk);
      }
    }
    if (b.kind !== 'figure') continue;
    const caption = '图 ' + b.index + ' · ' + b.title + ' · L' + b.line;
    el(select, 'option', caption);
    const frame = el(article, 'figure', undefined, 'margin:18px 0;padding:12px;border:1px solid #94a3b855;border-radius:10px;scroll-margin:12px');
    frame.tabIndex = -1;
    frames.push(frame);
    const top = el(frame,'figcaption',undefined,'display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px;margin-bottom:10px');
    el(top,'strong',caption);
    const box = el(frame,'div',undefined,'overflow:auto');
    const details = el(frame, 'details', undefined, 'margin-top:8px');
    el(details, 'summary','查看 Mermaid 源码','cursor:pointer;font-size:13px');
    el(details,'pre',b.source,codeStyle);
    try {
      check(b.closed, '代码围栏未闭合');
      const svg = render(b.source);
      const img = el(box, 'img', undefined, 'max-width:100%;display:block;height:auto;margin:auto');
      img.alt = caption;
      img.onerror = () => {
        box.textContent = '宿主无法显示本地 SVG，已展开源码。';
        details.open = true;
      };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      const toggle = el(top, 'button', '原尺寸', 'cursor:pointer;border:1px solid #94a3b877;border-radius:6px;background:transparent;color:inherit;padding:5px 10px;font:inherit;white-space:nowrap');
      toggle.type = 'button';
      toggle.onclick = () => {
        const fit = img.style.maxWidth === '100%';
        img.style.maxWidth = fit ? 'none' : '100%';
        toggle.textContent = fit ? '适应宽度' : '原尺寸';
      };
    } catch (error) {
      box.textContent = error.message;
      details.open = true;
    }
  }
}

function factory(require) {
  const React = require('react');
  function Body(props) {
    const ref = React.useRef(null);
    const sessionRoot = props.useSession(s => s.cwd);
    const remote = props.useProjection('workingDirectoryHost');
    const projection = props.useProjection('workingDirectory');
    const file = props.useResource(props.resourceAddress).value?.absolutePath;
    const root = typeof projection === 'string' ? projection : sessionRoot;
    const name = relativeFile(root, file);
    const { content } = props;
    React.useLayoutEffect(() => {
      const host = ref.current;
      if (remote) {
        host.replaceChildren();
        const message = host.ownerDocument.createElement('p');
        message.textContent = '图文预览仅支持本机项目。';
        host.append(message);
      } else if (content.kind === 'text' && !content.eof) host.textContent = '正在读取完整文档…';
      else mount(host, name, content.kind === 'text' ? content.text : null);
      return () => host.replaceChildren();
    }, [props.sessionId, props.resourceAddress, remote, root, name, content.kind, content.text, content.eof]);
    return React.createElement('section', { ref, style: { padding: '0 16px', fontSize: '14px' } });
  }
  return {
    inject: ['documentPreviews', 'slots'],
    apply(ctx) {
      ctx.effect(() => ctx.documentPreviews.register({
        id, title: () => 'RoadBook · 图文', extensions: ['md','markdown'], loading: 'text-pages', wrap: false,
      }));
      ctx.effect(() => ctx.slots.inject('sidebar.right.tab.document', () =>
        ctx.slots.register({ name: 'sidebar.right.tab.document', key: id }, Body)));
    },
  };
}

if (typeof window !== 'undefined' && window.__ModuleLoader__) {
  window.__ModuleLoader__.load({ id, factory, meta: () => ({ stylesheets: {} }) });
} else if (typeof module !== 'undefined') {
  module.exports = { parse, render, relativeFile, mount, factory };
} else {
  window.roadbookPreview = { mount };
}
})();
