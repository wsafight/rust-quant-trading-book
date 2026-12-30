import { useState } from 'react';
import { markLabComplete } from '../../lib/progress';
import { study } from '../../lib/trend';

export default function PaperMonitorLab() {
  const [cost, setCost] = useState(25);
  const [limit, setLimit] = useState(2);
  const paper = study(2, 5, cost);
  const alarm = paper.log.find(row => row.drawdown * 100 >= limit);
  return <section className="my-6 grid gap-4 rounded-xl border border-teal-500/40 p-5">
    <label>执行成本 {cost} bps <input type="range" min="10" max="60" value={cost} onChange={e => setCost(+e.target.value)} /></label>
    <label>回撤阈值 {limit}% <input type="range" min="0.5" max="5" step="0.5" value={limit}
      onChange={e => { setLimit(+e.target.value); if (+e.target.value >= 4) markLabComplete('project-26'); }} /></label>
    <output>额外费用 {(paper.fees - study().fees).toFixed(4)} · 最大回撤 {(100 * paper.maxDrawdown).toFixed(3)}% · {alarm ? `第 ${alarm.day} 日首次触线：暂停增险，核对成交` : '未触线，继续监控'}</output>
    <small>任务：提高至 4% 对比首次告警。这里只标注风险，不改变持仓。</small>
  </section>;
}
