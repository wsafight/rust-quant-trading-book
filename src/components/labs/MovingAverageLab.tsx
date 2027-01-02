import { linearScale } from '../../lib/chart';
import StudyLab from '../ui/StudyLab';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function MovingAverageLab() {
  const complete = useLabCompletion('08c-moving-average-signal');
  return (
    <StudyLab title="快慢线决策台（前 4 日收盘固定：100、99、98、101）" onComplete={complete}
      controls={[
        ['第五日收盘', 90, 115, 104],
        ['现有持仓 (手)', 0, 1, 0],
      ]}>
      {([a, b]) => {
        const closes = [100, 99, 98, 101, a];
        const fast = (101 + a) / 2;
        const slow = (398 + a) / 5;
        const target = Number(fast > slow);
        const delta = target - b;
        const lo = Math.min(...closes, fast, slow) - 2;
        const hi = Math.max(...closes, fast, slow) + 2;
        const toX = linearScale(0, 4, 36, 340);
        const toY = linearScale(lo, hi, 76, 16, 2);
        const pts = closes.map((v, i) => `${toX(i)},${toY(v).toFixed(1)}`).join(' ');
        return (
          <>
            快线 {fast.toFixed(2)} · 慢线 {slow.toFixed(2)} · 目标仓位 {target} 手（当前持有 {b} 手） · 次日{delta === 0 ? '不交易' : delta > 0 ? '买入一手' : '卖出一手'}
            <svg viewBox="0 0 370 92" className="mt-3 w-full max-w-md h-24 rounded-lg bg-slate-50/70 dark:bg-[#0b1017] border border-slate-200 dark:border-slate-800 select-none" aria-label="五日收盘与快慢均线对照图">
              <polyline fill="none" stroke="#64748b" strokeWidth="2" points={pts} />
              {closes.map((v, i) => (
                <g key={i}>
                  <circle cx={toX(i)} cy={toY(v)} r="3.5" fill={i === 4 ? '#0d9488' : '#64748b'} />
                  <text x={toX(i)} y="88" textAnchor="middle" className="fill-slate-400 text-[8px] font-mono">D{i + 1}</text>
                </g>
              ))}
              <line x1={toX(3)} y1={toY(fast)} x2={toX(4) + 12} y2={toY(fast)} stroke="#10b981" strokeWidth="2.5" />
              <line x1={toX(0)} y1={toY(slow)} x2={toX(4) + 12} y2={toY(slow)} stroke="#f59e0b" strokeDasharray="4 3" strokeWidth="2" />
              <text x={toX(4) + 14} y={toY(fast) + 3} className="fill-emerald-600 text-[8px] font-mono">快</text>
              <text x={toX(4) + 14} y={toY(slow) + 3} className="fill-amber-600 text-[8px] font-mono">慢</text>
            </svg>
          </>
        );
      }}
    </StudyLab>
  );
}
