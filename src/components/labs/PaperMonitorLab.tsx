import { useState } from 'react';
import { markLabComplete } from '../../lib/progress';
import { study } from '../../lib/trend';

export default function PaperMonitorLab() {
  const [cost, setCost] = useState(35);
  const [limit, setLimit] = useState(2.1);
  const [touchedCost, setTouchedCost] = useState(false);
  const [touchedLimit, setTouchedLimit] = useState(false);
  const base = study();
  const paper = study(2, 5, cost);
  const baseAlarm = base.log.find(row => row.drawdown * 100 >= limit);
  const alarm = paper.log.find(row => row.drawdown * 100 >= limit);
  const extraFees = paper.fees - base.fees;
  const maxDdPct = Math.max(limit + 0.5, paper.maxDrawdown * 100 + 0.5, 4);
  const toX = (i: number) => 30 + (i / (paper.log.length - 1)) * 330;
  const toY = (ddPct: number) => 12 + (ddPct / maxDdPct) * 68;
  const basePath = base.log.map((r, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(r.drawdown * 100).toFixed(1)}`).join(' ');
  const paperPath = paper.log.map((r, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(r.drawdown * 100).toFixed(1)}`).join(' ');
  const done = (touchedCost && touchedLimit) || limit >= 4;

  return <section className="my-6 grid gap-4 rounded-xl border border-teal-500/40 p-5 text-sm">
    <div className="grid gap-3 sm:grid-cols-2">
      <label>执行成本 {cost} bps {touchedCost && '✓'}<input type="range" className="mt-1 w-full accent-teal-600" min="10" max="60" value={cost}
        onChange={e => { setCost(+e.target.value); setTouchedCost(true); if (touchedLimit) markLabComplete('project-26'); }} /></label>
      <label>回撤阈值 {limit.toFixed(1)}% {touchedLimit && '✓'}<input type="range" className="mt-1 w-full accent-rose-500" min="0.5" max="5" step="0.1" value={limit}
        onChange={e => { const v = +e.target.value; setLimit(v); setTouchedLimit(true); if (touchedCost || v >= 4) markLabComplete('project-26'); }} /></label>
    </div>
    <output className="rounded-lg bg-teal-500/10 p-3.5 tabular-nums leading-7">
      基准账本（10 bps）期末 {base.end.toFixed(3)}（{baseAlarm ? `第 ${baseAlarm.day} 日触线` : '未触线'}）｜ 当前账本（{cost} bps）期末 {paper.end.toFixed(3)}（权益差 = 617 × {cost - 10} bps = {extraFees.toFixed(4)}）
      <br />
      额外费用 {extraFees.toFixed(4)} · 最大回撤 {(100 * paper.maxDrawdown).toFixed(3)}% · {alarm ? `第 ${alarm.day} 日首次触线：暂停增险，核对成交` : '未触线，继续监控'}
    </output>
    <svg viewBox="0 0 380 96" className="w-full max-w-lg h-24 rounded-lg bg-slate-50/70 dark:bg-[#0b1017] border border-slate-200 dark:border-slate-800 select-none" aria-label="基准与恶化成本双账本回撤监控图">
      <line x1="30" y1={toY(limit)} x2="360" y2={toY(limit)} stroke="#f43f5e" strokeDasharray="4 3" strokeWidth="1.2" />
      <path d={basePath} fill="none" stroke="#94a3b8" strokeDasharray="3 3" strokeWidth="1.5" />
      <path d={paperPath} fill="none" stroke="#0d9488" strokeWidth="2.2" />
      {alarm && <circle cx={toX(alarm.day - 1)} cy={toY(alarm.drawdown * 100)} r="4" fill="#f43f5e" stroke="#fff" strokeWidth="1.5" />}
      <text x="26" y={toY(limit) + 3} textAnchor="end" className="fill-rose-500 text-[8px] font-mono">-{limit}%</text>
      <text x="30" y="91" className="fill-slate-400 text-[8px] font-mono">灰虚线=10 bps 基准 ｜ 绿实线={cost} bps 监控回撤 ｜ 红线=告警阈值</text>
    </svg>
    <small>{done ? '✓ 已完成双账本成本漂移与告警阈值对比！' : '任务：调节执行成本与回撤阈值（如提高至 4%），对比首次告警与两条账本权益差。这里只标注风险，不改变持仓。'}</small>
  </section>;
}
