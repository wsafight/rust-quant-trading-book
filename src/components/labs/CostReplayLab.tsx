import { useState } from 'react';
import { markLabComplete } from '../../lib/progress';
import { study } from '../../lib/trend';

export default function CostReplayLab() {
  const [day, setDay] = useState(6);
  const [bps, setBps] = useState(10);
  const [touchedDay, setTouchedDay] = useState(false);
  const [touchedBps, setTouchedBps] = useState(false);
  const devLog = study(2, 5, bps).log.slice(0, 12);
  const row = devLog[day - 1];
  const minEq = Math.min(...devLog.map(r => r.equity), 992);
  const maxEq = Math.max(...devLog.map(r => r.equity), 1004);
  const toX = (i: number) => 28 + (i / 11) * 330;
  const toY = (v: number) => 76 - ((v - minEq) / Math.max(1, maxEq - minEq)) * 60;
  const path = devLog.map((r, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(r.equity).toFixed(1)}`).join(' ');
  const done = touchedDay && touchedBps;

  return <section className="my-6 grid gap-4 rounded-xl border border-teal-500/40 p-5 text-sm">
    <label>交易日 {day} {touchedDay && '✓'}<input type="range" className="w-full accent-teal-600" min="1" max="12" value={day}
      onChange={e => { const v = +e.target.value; setDay(v); setTouchedDay(true); if (touchedBps || (v >= 10 && !bps)) markLabComplete('project-24'); }} /></label>
    <label>单边费用 {bps} bps {touchedBps && '✓'}<input type="range" min="0" max="30" className="w-full accent-teal-600" value={bps}
      onChange={e => { const v = +e.target.value; setBps(v); setTouchedBps(true); if (touchedDay || (day >= 10 && !v)) markLabComplete('project-24'); }} /></label>
    <output className="rounded-lg bg-teal-500/10 p-3.5 tabular-nums leading-7">
      收盘 {row.close} · {row.change > 0 ? '买入' : row.change < 0 ? '卖出' : '无交易'} · 持仓 {row.held} 手（市值 {row.held * row.close}）
      <br />
      现金 {row.cash.toFixed(3)} · 当日费用 {row.fee.toFixed(3)} · 权益 {row.equity.toFixed(3)}
    </output>
    <svg viewBox="0 0 380 92" className="w-full max-w-md h-24 select-none" aria-label="开发段 12 日权益曲线">
      <line x1="28" y1={toY(1000)} x2="358" y2={toY(1000)} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth="1" />
      <path d={path} fill="none" stroke="#0d9488" strokeWidth="2.2" strokeLinejoin="round" />
      <circle cx={toX(day - 1)} cy={toY(row.equity)} r="4" fill="#f59e0b" stroke="#fff" strokeWidth="1.5" />
      <text x="24" y={toY(1000) + 3} textAnchor="end" className="fill-slate-400 text-[8px] font-mono">1000</text>
      <text x={toX(0)} y="88" textAnchor="middle" className="fill-slate-400 text-[8px] font-mono">D1</text>
      <text x={toX(day - 1)} y="88" textAnchor="middle" className="fill-amber-600 text-[8px] font-mono">D{day}</text>
      <text x={toX(11)} y="88" textAnchor="middle" className="fill-slate-400 text-[8px] font-mono">D12</text>
    </svg>
    <small>{done ? '✓ 已完成开发段回放与费用对比！可继续核对第 10 日零费权益。' : '任务：拖动交易日（如第 10 日）并调节费率（如调到 0 bps）比较现金、费用与权益变化。'}</small>
  </section>;
}
