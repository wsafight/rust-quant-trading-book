import StudyLab from '../ui/StudyLab';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function MomentumRankingLab() {
  const complete = useLabCompletion('18e-momentum-ranking');
  return (
    <StudyLab title="动量排名对比（基准三股：A −4%、B −8%、C −12%）" onComplete={complete}
      controls={[
        ['整体市场平移 (百分点)', -10, 20, 0],
        ['资产 B 额外变化 (百分点)', -8, 12, 0],
      ]}>
      {([a, b]) => {
        const r = [a - 4, a - 8 + b, a - 12];
        const names = ['A', 'B', 'C'];
        const bestIdx = r.indexOf(Math.max(...r));
        const positive = r.flatMap((x, i) => x > 0 ? [names[i]] : []);
        const maxAbs = Math.max(15, ...r.map((v) => Math.abs(v)));
        const zeroY = 48;
        return (
          <>
            A/B/C：{r.join('%、')}% · 横截面第一：{names[bestIdx]}<br />时间序列正动量：{positive.join('、') || '无，持现金'}
            <svg viewBox="0 0 320 96" className="mt-3 w-full max-w-sm h-24 rounded-lg bg-slate-50/70 dark:bg-[#0b1017] border border-slate-200 dark:border-slate-800 select-none" aria-label="三资产收益率与零轴对比">
              <line x1="24" y1={zeroY} x2="296" y2={zeroY} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth="1" />
              {r.map((val, i) => {
                const cx = 75 + i * 85;
                const h = Math.max(2, (Math.abs(val) / maxAbs) * 34);
                const y = val >= 0 ? zeroY - h : zeroY;
                const fill = val > 0 ? '#10b981' : i === bestIdx ? '#f59e0b' : '#f43f5e';
                return (
                  <g key={names[i]}>
                    <rect x={cx - 18} y={y} width="36" height={h} rx="4" fill={fill} fillOpacity="0.85" />
                    <text x={cx} y={val >= 0 ? y - 4 : y + h + 10} textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-[9px] font-mono">
                      {names[i]} {val >= 0 ? '+' : ''}{val}%
                    </text>
                  </g>
                );
              })}
              <text x="18" y={zeroY + 3} textAnchor="end" className="fill-slate-400 text-[8px] font-mono">0%</text>
            </svg>
          </>
        );
      }}
    </StudyLab>
  );
}
