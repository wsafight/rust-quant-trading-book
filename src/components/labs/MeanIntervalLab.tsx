import { linearScale } from '../../lib/chart';
import StudyLab from '../ui/StudyLab';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function MeanIntervalLab() {
  const complete = useLabCompletion('09c-benchmark-uncertainty');
  return (
    <StudyLab title="超额收益区间估算" onComplete={complete}
      controls={[
        ['月均超额 (百分点)', -2, 2, 0.3, 0.05],
        ['月跟踪误差 (百分点)', 0.5, 5, 1.5, 0.1],
        ['月数', 24, 240, 36, 12],
      ]}>
      {([a, b, c]) => {
        const se = b / Math.sqrt(c);
        const band = 1.96 * se;
        const lo = a - band;
        const hi = a + band;
        const tStat = se > 0 ? a / se : 0;
        const annIr = b > 0 ? (a / b) * Math.sqrt(12) : 0;
        const spansZero = Math.abs(a) <= band;
        const scale = Math.max(2.5, Math.abs(lo) + 0.3, Math.abs(hi) + 0.3);
        const toX = linearScale(-scale, scale, 30, 340);
        return (
          <>
            均值区间 [{lo.toFixed(2)}, {hi.toFixed(2)}] 个百分点 · {spansZero ? '包含零' : '不包含零'}（独立样本正态近似）
            <br />
            t 统计量 {tStat.toFixed(2)} · 年化信息比率 IR {annIr.toFixed(2)}
            <svg viewBox="0 0 370 58" className="mt-3 w-full max-w-md h-14 rounded-lg bg-slate-50/70 dark:bg-[#0b1017] border border-slate-200 dark:border-slate-800 select-none" aria-label="95% 置信区间零轴图">
              <line x1="20" y1="28" x2="350" y2="28" stroke="#cbd5e1" strokeWidth="1" />
              <line x1="185" y1="8" x2="185" y2="44" stroke="#f43f5e" strokeDasharray="3 3" strokeWidth="1.3" />
              <line x1={toX(lo)} y1="28" x2={toX(hi)} y2="28" stroke={spansZero ? '#f59e0b' : '#10b981'} strokeWidth="5" strokeLinecap="round" />
              <circle cx={toX(a)} cy="28" r="4.5" fill={spansZero ? '#d97706' : '#059669'} stroke="#fff" strokeWidth="1.5" />
              <text x="185" y="54" textAnchor="middle" className="fill-rose-500 text-[8px] font-mono">0（无超额基准）</text>
              <text x={toX(lo)} y="18" textAnchor="middle" className="fill-slate-500 text-[8px] font-mono">{lo.toFixed(2)}</text>
              <text x={toX(hi)} y="18" textAnchor="middle" className="fill-slate-500 text-[8px] font-mono">{hi.toFixed(2)}</text>
            </svg>
          </>
        );
      }}
    </StudyLab>
  );
}
