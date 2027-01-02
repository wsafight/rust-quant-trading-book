import StudyLab from '../ui/StudyLab';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function ExpectancyLab() {
  const complete = useLabCompletion('06c-expectancy');
  return (
    <StudyLab title="盈亏平衡胜率（固定单次盈利 G = 1 元）" onComplete={complete}
      controls={[
        ['胜率 (%)', 0, 100, 90],
        ['单次平均亏损 L (元)', 1, 30, 12],
        ['每次成本 (元)', 0, 1.5, 0.1, 0.05],
      ]}>
      {([a, b, c]) => {
        const net = a / 100 - (1 - a / 100) * b - c;
        const threshold = (b + c) / (1 + b);
        const singleLossNet = -(b + c);
        const minE = -b - c;
        const maxE = 1 - c;
        const span = Math.max(1, maxE - minE);
        const toX = (p: number) => 28 + (p / 100) * 320;
        const toY = (ev: number) => 76 - ((ev - minE) / span) * 62;
        const zeroY = Math.max(12, Math.min(78, toY(0)));
        const breakX = threshold <= 1 ? toX(threshold * 100) : null;
        return (
          <>
            单笔净期望 {net.toFixed(3)} 元 · 十笔期望 {(net * 10).toFixed(2)} 元 · 亏损笔含费净亏 {singleLossNet.toFixed(2)} 元（注：实盘极端尾部可能更大）
            <br />
            盈亏平衡胜率 {threshold > 1 ? '超过 100%，不可达' : `${(threshold * 100).toFixed(2)}%`}
            <svg viewBox="0 0 370 92" className="mt-3 w-full max-w-md h-24 rounded-lg bg-slate-50/70 dark:bg-[#0b1017] border border-slate-200 dark:border-slate-800 select-none" aria-label="胜率与单笔期望曲线">
              <line x1="28" y1={zeroY} x2="348" y2={zeroY} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth="1" />
              <line x1={toX(0)} y1={toY(minE)} x2={toX(100)} y2={toY(maxE)} stroke="#14b8a6" strokeWidth="2.2" />
              {breakX !== null && (
                <>
                  <line x1={breakX} y1="12" x2={breakX} y2="78" stroke="#f59e0b" strokeDasharray="3 3" strokeWidth="1.2" />
                  <circle cx={breakX} cy={zeroY} r="3.5" fill="#f59e0b" />
                </>
              )}
              <circle cx={toX(a)} cy={toY(net)} r="4.5" fill={net >= 0 ? '#10b981' : '#f43f5e'} stroke="#fff" strokeWidth="1.5" />
              <text x="24" y={zeroY + 3} textAnchor="end" className="fill-slate-400 text-[8px] font-mono">0</text>
              <text x="28" y="88" className="fill-slate-400 text-[8px] font-mono">0%</text>
              <text x="188" y="88" textAnchor="middle" className="fill-slate-400 text-[8px] font-mono">当前胜率 {a}%</text>
              <text x="348" y="88" textAnchor="end" className="fill-slate-400 text-[8px] font-mono">100%</text>
            </svg>
          </>
        );
      }}
    </StudyLab>
  );
}
