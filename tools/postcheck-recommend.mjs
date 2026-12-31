#!/usr/bin/env node
import { runPostcheckCli } from './postcheck.mjs';

function recommend(report) {
  const { source, impact } = report;
  if (impact === '头不一致') {
    return {
      report, reason: '审查与试用指向不同提交，交接时可能沿用旧结论。',
      candidate: {
        source, benefit: '未知',
        action: '下次交接时并列记录试用头和被审头的完整提交号。',
        retest: '逐位比对两头，用新交接摘要复查。仍不一致时暂停沿用旧审查。',
      },
    };
  }
  if (impact === '缺证') {
    return {
      report, reason: '验收声明附带的引用清单为空，接手者无法据此核对原件。',
      candidate: {
        source, benefit: '未知',
        action: '下次交接时随验收声明附上同头验收原件的引用清单。',
        retest: '按卡号和试用头逐项核对原件，再用更新的清单复查。引用真实性仍由人判断。',
      },
    };
  }
  return { report, reason: impact + '，' + report.next + '。', candidate: null };
}

runPostcheckCli('postcheck-recommend', recommend);
