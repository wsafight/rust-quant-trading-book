import { useState } from 'react';
import { markLabComplete } from '../../lib/progress';
import { study } from '../../lib/trend';

export default function StudyReportLab() {
  const [note, setNote] = useState('');
  const result = study();
  let pos = 0;
  const rowsWithPos = result.log.map(r => {
    pos += r.change;
    return `|${r.day}|${r.close}|${r.change}|${r.fee}|${r.equity}|${pos}|${r.cash.toFixed(3)}|`;
  });
  const report = [
    '# 双均线研究记录 · trend.csv v1（24 日合成教学数据）',
    '初始 1000 元，快 2 慢 5，严格大于时持有一手，否则空仓。次日收盘成交，单边 10 bps，期末按市值。',
    '样本切分：开发段第 1–12 日 / 保留验证段第 13–24 日（连贯延续持仓与现金，不重新注资）。',
    '资金与仓位口径：最多持 1 手约占初始本金 10%（约 90% 闲置现金），账户级回撤 2.64%（绝对额 26.51 元）折算到峰值部署持仓 110 元实际亏损约 24.1%。',
    `开发末值（第 12 日）${result.split.toFixed(3)}，验证段 ${((result.end / result.split - 1) * 100).toFixed(2)}%，现金基准 0%，本次未支持假设。`,
    `成交 ${result.fills.length} 次，费用 ${result.fees.toFixed(3)}，期末 ${result.end.toFixed(3)}，最大回撤 ${(100 * result.maxDrawdown).toFixed(4)}%。`,
    `局限与下次实验：${note.replace(/[<>]/g, '')}`, '',
    '|日|收盘|交易数量|费用|权益|期末持仓|期末现金|', '|---:|---:|---:|---:|---:|---:|---:|',
    ...rowsWithPos,
  ].join('\n');
  return <section className="my-6 grid gap-4 rounded-xl border border-teal-500/40 p-5">
    <label>写下一个局限和下一步验证方式（仅本页，刷新前请下载）
      <textarea className="mt-2 w-full rounded border bg-transparent p-3" maxLength={500} value={note} onChange={e => setNote(e.target.value)} />
    </label>
    <details><summary className="cursor-pointer">预览逐日记录</summary><pre>{report}</pre></details>
    {note.trim() && <a className="underline" href={`data:text/markdown;charset=utf-8,${encodeURIComponent(report)}`}
      download="trend-report.md" onClick={() => markLabComplete('project-27')}>下载 Markdown 研究报告</a>}
  </section>;
}
