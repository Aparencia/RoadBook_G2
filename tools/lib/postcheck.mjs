import { git, gitZ, resolveCommit } from './git.mjs';

export const isHead = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
const fields = ['card', 'review', 'claim', 'refs', 'phase', 'timing'];

export function validSummary(data) {
  return data && typeof data === 'object' && !Array.isArray(data)
    && Object.keys(data).every(key => fields.includes(key))
    && typeof data.card === 'string' && /^R-\d{3}$/.test(data.card)
    && (data.review === undefined || isHead(data.review))
    && (data.phase === undefined || data.phase === 'candidate')
    && (data.claim === undefined || data.claim === 'accepted')
    && (data.refs === undefined || (Array.isArray(data.refs)
      && data.refs.every(ref => typeof ref === 'string' && ref.trim())));
}

function timingFact({ card, timing }) {
  const runs = timing?.runs;
  if (timing?.card !== card || !Array.isArray(runs) || !runs.length || timing.attempts !== runs.length
    || !runs.every(r => Number.isSafeInteger(r?.elapsedMs) && r.elapsedMs >= 0
      && Number.isInteger(r.exitCode))) return '计时未知';
  const basis = runs.some(r => r.elapsedMs > 0) ? 'measured' : 'zero';
  if (timing.summary?.toolBasis !== basis) return '计时未知';
  return '查询调用 ' + runs.map(r => r.elapsedMs + ' ms（退出 ' + r.exitCode + '）').join('、');
}

function registration(cwd, head, card) {
  const file = 'docs/specs/' + card + '.md';
  const diff = gitZ(['diff-tree', '--no-commit-id', '--name-only', '-r', '-z', head], { cwd });
  if (diff.code || diff.parts.length !== 2 || !diff.parts.includes(file) || !diff.parts.includes('STATE.md')) return false;
  const read = name => {
    const result = git(['cat-file', 'blob', head + ':' + name], { cwd });
    return result.code === 0 ? result.out : '';
  };
  const spec = read(file).trim().split(/\r?\n/).filter(line => line.trim());
  const status = read('STATE.md').split(/\r?\n/).filter(line => line.startsWith('- 圈状态：'));
  return spec[0]?.startsWith('# ' + card + ' ') && /^状态：approved(?:$|[ （])/.test(spec[1])
    && status.length === 1 && status[0].startsWith('- 圈状态：' + card + ' 已批准');
}

export function postcheck(cwd, head, data) {
  const { card, review, claim, refs, phase } = data;
  const row = (fact, impact, next, retest) => ({
    source: card + '@' + head, fact: fact + '。' + timingFact(data), impact, next, retest,
  });
  const available = resolveCommit(cwd, head) === head;
  if (review && review !== head) {
    const mismatch = '被审头 ' + review + ' 与试用头不同';
    if (!available) {
      return row(mismatch + '，本地无法确认试用提交，内容未知', '未知', '暂停沿用旧审查',
        '逐位比对双头，在含试用提交的仓库重跑');
    }
    return row(mismatch, '头不一致', '暂停沿用旧审查', '逐位比对试用头和被审头');
  }
  if (!available) {
    return row('本地无法确认指定提交', '未知', '核对仓库和提交号', '在含该提交的仓库重跑');
  }
  if (!review) {
    if (!claim && !phase && !refs && registration(cwd, head, card)) {
      return row('已批准，仅变更需求单和状态', '在途', '等待交付', '固定交付提交后重跑');
    }
    return row('未提供被审头', '未知', '补充审查记录', '补齐双头后重跑');
  }
  if (claim && refs?.length === 0) {
    return row('声称已验收，引用清单为空', '缺证', '索取同头验收原件', '核对原件、卡号和试用头');
  }
  if (claim) {
    return row(refs ? '验收引用未经核实' : '未提供验收引用清单', '未知', '请人核对', '逐项核对原始记录');
  }
  if (phase === 'candidate') {
    return row('仅见候选资格，未确认最终验收', '待人验', '请真人试用', '核对同头试用反馈');
  }
  if (refs?.length) {
    return row('双头相同，摘要列出 ' + refs.length + ' 条引用', '未见冲突', '保留原始记录', '换版后复核引用与双头');
  }
  return row('仅能确认双头相同', '未知', '补充证据摘要', '核对原始引用');
}
