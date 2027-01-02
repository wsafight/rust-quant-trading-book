import StudyLab from '../ui/StudyLab';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function RebalanceLab() {
  const complete = useLabCompletion('19b-portfolio-rebalance');
  return (
    <StudyLab title="股债再平衡台（初始 6 万股 + 4 万债，目标 60/40）" onComplete={complete}
      controls={[
        ['股票涨跌 (%)', -50, 50, 20],
        ['容忍带 (百分点)', 0, 10, 3, 0.5],
        ['单边费率 (bps)', 0, 50, 10, 5],
      ]}>
      {([a, b, c]) => {
        const stock = 60000 * (1 + a / 100);
        const total = stock + 40000;
        const weight = (stock / total) * 100;
        const trade = Math.abs(weight - 60) > b + 1e-10 ? stock - total * 0.6 : 0;
        const fee = Math.abs(trade) * 2 * (c / 10000);
        const toX = (wPct: number) => 24 + (Math.max(20, Math.min(90, wPct)) - 20) / 70 * 320;
        const bandLo = toX(60 - b);
        const bandHi = toX(60 + b);
        const curX = toX(weight);
        return (
          <>
            股票权重 {weight.toFixed(2)}% · {trade === 0 ? '不调仓' : `${trade > 0 ? '卖出' : '买入'}股票 ${Math.abs(trade).toFixed(2)} 元`} · 双边费用 {fee.toFixed(2)} 元
            <svg viewBox="0 0 368 58" className="mt-3 w-full max-w-md h-14 rounded-lg bg-slate-50/70 dark:bg-[#0b1017] border border-slate-200 dark:border-slate-800 select-none" aria-label="目标权重与容忍带偏移示意">
              <line x1="24" y1="28" x2="344" y2="28" stroke="#cbd5e1" strokeWidth="3" strokeLinecap="round" />
              <rect x={bandLo} y="17" width={Math.max(2, bandHi - bandLo)} height="22" rx="4" fill="#14b8a6" fillOpacity="0.22" stroke="#14b8a6" strokeWidth="1" />
              <line x1={toX(60)} y1="12" x2={toX(60)} y2="44" stroke="#0d9488" strokeDasharray="3 2" strokeWidth="1.4" />
              <circle cx={curX} cy="28" r="5" fill={trade === 0 ? '#10b981' : '#f59e0b'} stroke="#fff" strokeWidth="1.5" />
              <text x={toX(60)} y="54" textAnchor="middle" className="fill-teal-600 dark:fill-teal-400 text-[8px] font-mono">目标 60% (±{b}%)</text>
              <text x={curX} y="13" textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-[8px] font-mono">{weight.toFixed(1)}%</text>
            </svg>
          </>
        );
      }}
    </StudyLab>
  );
}
