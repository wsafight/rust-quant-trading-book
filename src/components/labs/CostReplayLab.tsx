import { useState } from 'react';
import { markLabComplete } from '../../lib/progress';
import { study } from '../../lib/trend';

export default function CostReplayLab() {
  const [day, setDay] = useState(6);
  const [bps, setBps] = useState(10);
  const row = study(2, 5, bps).log[day - 1];
  return <section className="my-6 grid gap-4 rounded-xl border border-teal-500/40 p-5">
    <label>交易日 {day}<input type="range" className="w-full" min="1" max="12" value={day}
      onChange={e => { setDay(+e.target.value); if (+e.target.value >= 10 && !bps) markLabComplete('project-24'); }} /></label>
    <label>单边费用 {bps} bps<input type="range" min="0" max="30" className="w-full" value={bps}
      onChange={e => { setBps(+e.target.value); if (day >= 10 && !+e.target.value) markLabComplete('project-24'); }} /></label>
    <output>收盘 {row.close} · {row.change > 0 ? '买入' : row.change < 0 ? '卖出' : '无交易'} · 当日费用 {row.fee.toFixed(3)} · 权益 {row.equity.toFixed(3)}</output>
    <small>任务：回放到第 10 日，将费率调到零并比较。</small>
  </section>;
}
