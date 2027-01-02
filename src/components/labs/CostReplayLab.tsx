import { useState } from 'react';
import { useLabCompletion } from '../../lib/useLabCompletion';
import { study } from '../../lib/trend';

export default function CostReplayLab() {
  const complete = useLabCompletion('project-24');
  const [day, setDay] = useState(6);
  const [bps, setBps] = useState(10);
  const [touchedDay, setTouchedDay] = useState(false);
  const [touchedBps, setTouchedBps] = useState(false);
  const devLog = study(2, 5, bps, 1, undefined, true).log;
  const row = devLog[day - 1];
  const minEq = Math.min(...devLog.map(r => r.equity), 992);
  const maxEq = Math.max(...devLog.map(r => r.equity), 1004);
  const toX = (i: number) => 28 + (i / 11) * 330;
  const toY = (v: number) => 76 - ((v - minEq) / Math.max(1, maxEq - minEq)) * 60;
  const path = devLog.map((r, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(r.equity).toFixed(1)}`).join(' ');
  const done = touchedDay && touchedBps;

  return <section className="my-7 grid gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm text-sm">
    <div>
      <span className="inline-block rounded-md bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/25 px-2 py-0.5 text-[11px] font-semibold mb-1">
        毕业项目 3/6 · 开发段逐日回放台
      </span>
      <h3 className="text-base font-bold text-slate-900 dark:text-white m-0!">逐日核对现金、持仓、费用与资金守恒</h3>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4">
      <label className="text-xs">交易日 {day} {touchedDay && '✓'}<input type="range" className="mt-2 w-full accent-teal-600 cursor-pointer" min="1" max="12" value={day}
        onChange={e => { const v = +e.target.value; setDay(v); setTouchedDay(true); if (touchedBps || (v >= 10 && !bps)) complete(); }} /></label>
      <label className="text-xs">单边费用 {bps} bps {touchedBps && '✓'}<input type="range" min="0" max="30" className="mt-2 w-full accent-teal-600 cursor-pointer" value={bps}
        onChange={e => { const v = +e.target.value; setBps(v); setTouchedBps(true); if (touchedDay || (day >= 10 && !v)) complete(); }} /></label>
    </div>
    <output className="rounded-xl border border-teal-500/25 bg-teal-500/8 p-4 tabular-nums leading-7">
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
    <small className="text-slate-500 dark:text-slate-400">{done ? '✓ 已完成开发段回放与费用对比！可继续核对第 10 日零费权益。' : '任务：拖动交易日（如第 10 日）并调节费率（如调到 0 bps）比较现金、费用与权益变化。'}</small>
  </section>;
}
