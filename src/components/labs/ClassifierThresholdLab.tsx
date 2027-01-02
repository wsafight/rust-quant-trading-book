import { linearScale } from '../../lib/chart';
import StudyLab from '../ui/StudyLab';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function ClassifierThresholdLab() {
  const complete = useLabCompletion('18f-classifier-threshold');
  return (
    <StudyLab title="分类决策阈值（固定判对盈利 1 元）" onComplete={complete}
      controls={[
        ['校准后胜率 (%)', 0, 100, 65],
        ['错判损失 (元)', 0.5, 5, 2, 0.5],
        ['每次成本 (元)', 0, 1, 0.1, 0.05],
      ]}>
      {([a, b, c]) => {
        const p = a / 100;
        const net = p * 1 - (1 - p) * b - c;
        const threshold = ((b + c) / (1 + b)) * 100;
        const minE = -b - c;
        const maxE = 1 - c;
        const toX = linearScale(0, 100, 28, 348);
        const toY = linearScale(minE, maxE, 76, 14, 0.5);
        const zeroY = Math.max(12, Math.min(78, toY(0)));
        return (
          <>
            平衡阈值 {threshold > 100 ? '超过 100%（不可达）' : `${threshold.toFixed(2)}%`} · 单笔期望 {net.toFixed(2)} 元 ·{' '}
            {net > 1e-10 ? '模型期望为正' : '模型期望非正'}
            <svg viewBox="0 0 370 92" className="mt-3 w-full max-w-md h-24 rounded-lg bg-slate-50/70 dark:bg-[#0b1017] border border-slate-200 dark:border-slate-800 select-none" aria-label="校准概率与期望收益线">
              <line x1="28" y1={zeroY} x2="348" y2={zeroY} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth="1" />
              <line x1={toX(0)} y1={toY(minE)} x2={toX(100)} y2={toY(maxE)} stroke="#6366f1" strokeWidth="2.2" />
              {threshold <= 100 && <line x1={toX(threshold)} y1="12" x2={toX(threshold)} y2="78" stroke="#f59e0b" strokeDasharray="3 3" strokeWidth="1.2" />}
              <circle cx={toX(a)} cy={toY(net)} r="4.5" fill={net > 1e-10 ? '#10b981' : '#f43f5e'} stroke="#fff" strokeWidth="1.5" />
              <text x="24" y={zeroY + 3} textAnchor="end" className="fill-slate-400 text-[8px] font-mono">0</text>
              <text x="188" y="88" textAnchor="middle" className="fill-slate-400 text-[8px] font-mono">校准概率 {a}%（黄虚线=开仓盈亏平衡阈值）</text>
            </svg>
          </>
        );
      }}
    </StudyLab>
  );
}
