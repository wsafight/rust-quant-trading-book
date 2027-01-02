import StudyLab from '../ui/StudyLab';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function RankIcLab() {
  const complete = useLabCompletion('17b-signal-validation');
  return (
    <StudyLab title="排名相关实验" onComplete={complete}
      controls={[
        ['对调的第一名次', 1, 5, 1],
        ['对调的第二名次', 1, 5, 5],
      ]}>
      {([a, b]) => {
        const ranks = [1, 2, 3, 4, 5];
        [ranks[a - 1], ranks[b - 1]] = [b, a];
        const sum = ranks.reduce((s, rank, i) => s + (rank - i - 1) ** 2, 0);
        const ic = 1 - sum / 20;
        const xs = [55, 118, 181, 244, 307];
        return (
          <>
            收益排名 {ranks.join('、')} · 平方差和 {sum} · Rank IC {ic.toFixed(2)}
            <svg viewBox="0 0 362 78" className="mt-3 w-full max-w-md h-20 rounded-lg bg-slate-50/70 dark:bg-[#0b1017] border border-slate-200 dark:border-slate-800 select-none" aria-label="预测排名与实际收益排名连线图">
              <text x="12" y="21" className="fill-slate-400 text-[8px] font-mono">预测</text>
              <text x="12" y="61" className="fill-slate-400 text-[8px] font-mono">实际</text>
              {ranks.map((r, i) => {
                const moved = r !== i + 1;
                return (
                  <g key={i}>
                    <line x1={xs[i]} y1="22" x2={xs[r - 1]} y2="54" stroke={moved ? '#f59e0b' : '#10b981'} strokeWidth={moved ? 2 : 1.5} strokeOpacity={moved ? 0.9 : 0.65} />
                    <circle cx={xs[i]} cy="18" r="7" fill="#0f766e" />
                    <text x={xs[i]} y="21" textAnchor="middle" className="fill-white text-[9px] font-mono">{i + 1}</text>
                    <circle cx={xs[i]} cy="58" r="7" fill={ranks[i] !== i + 1 ? '#d97706' : '#0284c7'} />
                    <text x={xs[i]} y="61" textAnchor="middle" className="fill-white text-[9px] font-mono">{i + 1}</text>
                  </g>
                );
              })}
            </svg>
          </>
        );
      }}
    </StudyLab>
  );
}
