import { useState } from 'react';
import { markLabComplete } from '../../lib/progress';
import { useReveals } from '../../lib/useReveals';
import { study } from '../../lib/trend';

export default function ValidationLab() {
  const [fast, setFast] = useState(2);
  const [slow, setSlow] = useState(5);
  const [revealed, setRevealed] = useState(false);
  const { count, reveal, scope } = useReveals('trend.csv v1（24 日）');
  const fixed = study(2, 5, 10, 1, undefined, !revealed);
  const cand = study(fast, slow, 10, 1, undefined, true);
  const devPoints = cand.log;
  const allVals = [...fixed.log.map((r) => r.equity), ...devPoints.map((r) => r.equity), 1000];
  const lo = Math.min(...allVals) - 2;
  const hi = Math.max(...allVals) + 2;
  const toX = (idx: number) => 28 + (idx / 23) * 324;
  const toY = (v: number) => 80 - ((v - lo) / Math.max(2, hi - lo)) * 64;
  const devPath = devPoints.map((r, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(r.equity).toFixed(1)}`).join(' ');
  const fixedDevPath = fixed.log.slice(0, 12).map((r, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(r.equity).toFixed(1)}`).join(' ');
  const oosPath = fixed.log.slice(11).map((r, i) => `${i === 0 ? 'M' : 'L'} ${toX(i + 11).toFixed(1)} ${toY(r.equity).toFixed(1)}`).join(' ');
  const splitX = toX(11);

  return <section className="my-7 grid gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm text-sm">
    <div>
      <span className="inline-block rounded-md bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/25 px-2 py-0.5 text-[11px] font-semibold mb-1">
        毕业项目 4/6 · 冻结验证台
      </span>
      <h3 className="text-base font-bold text-slate-900 dark:text-white m-0!">开发段参数敏感性比较与一次性样本外揭晓</h3>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4">
      <label className="text-xs">快线 {fast} 日 <input type="range" className="mt-2 w-full accent-teal-600 cursor-pointer" min="1" max="3" value={fast} disabled={revealed} onChange={e => setFast(+e.target.value)} /></label>
      <label className="text-xs">慢线 {slow} 日 <input type="range" className="mt-2 w-full accent-teal-600 cursor-pointer" min="4" max="6" value={slow} disabled={revealed} onChange={e => setSlow(+e.target.value)} /></label>
    </div>
    <output className="rounded-xl border border-teal-500/25 bg-teal-500/8 p-3.5 tabular-nums">
      候选 ({fast}/{slow}) 开发段末值 {cand.split.toFixed(3)} · 事前登记 2/5 基准开发末值 {fixed.split.toFixed(3)}
    </output>
    <svg viewBox="0 0 370 98" className="w-full max-w-lg h-24 rounded-lg bg-slate-50/70 dark:bg-[#0b1017] border border-slate-200 dark:border-slate-800 select-none" aria-label="开发段与保留验证段净值曲线">
      <line x1="28" y1={toY(1000)} x2="352" y2={toY(1000)} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth="1" />
      <line x1={splitX} y1="10" x2={splitX} y2="82" stroke="#f59e0b" strokeDasharray="4 3" strokeWidth="1.2" />
      {!revealed && <rect x={splitX} y="10" width={352 - splitX} height="72" fill="#94a3b8" fillOpacity="0.18" />}
      <path d={fixedDevPath} fill="none" stroke="#0d9488" strokeWidth="2.2" />
      {(fast !== 2 || slow !== 5) && <path d={devPath} fill="none" stroke="#6366f1" strokeDasharray="4 2" strokeWidth="1.8" />}
      {revealed ? (
        <path d={oosPath} fill="none" stroke="#f43f5e" strokeWidth="2.4" />
      ) : (
        <text x={(splitX + 352) / 2} y="48" textAnchor="middle" className="fill-slate-500 text-[9px] font-mono">第 13–24 日保留验证段（已锁定）</text>
      )}
      <text x="24" y={toY(1000) + 3} textAnchor="end" className="fill-slate-400 text-[8px] font-mono">1000</text>
      <text x={splitX} y="93" textAnchor="middle" className="fill-amber-600 text-[8px] font-mono">切分 D12</text>
    </svg>
    <button type="button" disabled={revealed} className="cursor-pointer rounded-lg bg-teal-700 hover:bg-teal-600 p-2 text-white font-semibold disabled:opacity-60"
      onClick={() => { reveal(); setRevealed(true); markLabComplete('project-25'); }}>按登记的 2/5 规则揭晓验证结果</button>
    <p>{scope}已揭晓 {count} 次。{count > (revealed ? 1 : 0) && '已见样本，再测仅作探索。'}刷新、清除记录或更换设备不会恢复样本独立性。</p>
    {revealed && <output className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 tabular-nums">基准末值 {fixed.end.toFixed(3)} · 验证收益 {((fixed.end / fixed.split - 1) * 100).toFixed(2)}% · 现金基准 0%</output>}
  </section>;
}
