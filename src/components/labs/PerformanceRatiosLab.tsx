import StudyLab from '../ui/StudyLab';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function PerformanceRatiosLab() {
  const complete = useLabCompletion('06d-performance-ratios');
  return (
    <StudyLab title="十二个月的绩效对照（第 6 月固定为 −跌幅，0% 即平盘）" onComplete={complete}
      controls={[
        ['其余 11 个月收益 (%)', 0, 6, 2, 0.5],
        ['第六月跌幅 (%)', 0, 50, 12],
        ['年化无风险利率 r_f (%)', 0, 6, 0, 0.5],
      ]}>
      {([a, b, rfAnnual]) => {
        const rfMonthly = rfAnnual / 100 / 12;
        const r = Array.from({ length: 12 }, (_, i) => (i === 5 ? -b : a) / 100);
        const excess = r.map((x) => x - rfMonthly);
        const meanExcess = excess.reduce((v, x) => v + x, 0) / 12;
        const sd = Math.sqrt(excess.reduce((v, x) => v + (x - meanExcess) ** 2, 0) / 11);
        const down = Math.sqrt(
          excess.reduce((v, x) => v + Math.min(0, x) ** 2, 0) / 12,
        );
        // Compute path NAV, true peak-to-trough drawdown, and months needed to recover peak after month 6
        let nav = 1;
        let peak = 1;
        let maxDd = 0;
        let peakBeforeDip = 1;
        let recoveryMonths: number | null = b === 0 ? 0 : null;
        const navs: number[] = [1];
        r.forEach((ret, i) => {
          nav *= 1 + ret;
          navs.push(nav);
          if (nav > peak) peak = nav;
          if (i === 4) peakBeforeDip = peak;
          maxDd = Math.max(maxDd, (peak - nav) / peak);
          if (i > 5 && recoveryMonths === null && nav >= peakBeforeDip - 1e-12) {
            recoveryMonths = i - 5;
          }
        });
        const total = nav - 1;
        const ratio = (n: number, d: number) => d > 1e-12 ? (n / d).toFixed(2) : '未定义';
        const recoveryText =
          b === 0
            ? '无回撤'
            : recoveryMonths !== null
              ? `第 ${6 + recoveryMonths} 月回本（耗时 ${recoveryMonths} 个月）`
              : a > 0
                ? `年内未回本（需约 ${Math.ceil(Math.log(1 / (1 - b / 100)) / Math.log(1 + a / 100))} 个月）`
                : '其余月无正收益，无法回本';
        const minNav = Math.min(...navs, 0.95);
        const maxNav = Math.max(...navs, 1.05);
        const toX = (idx: number) => 24 + (idx / 12) * 332;
        const toY = (v: number) => 76 - ((v - minNav) / Math.max(0.05, maxNav - minNav)) * 62;
        const path = navs.map((v, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(idx).toFixed(1)} ${toY(v).toFixed(1)}`).join(' ');
        return (
          <>
            全年 {(100 * total).toFixed(2)}% · 最大回撤 {(maxDd * 100).toFixed(2)}% · 回本：{recoveryText}
            <br />
            夏普 {ratio(meanExcess * Math.sqrt(12), sd)} · Sortino {ratio(meanExcess * Math.sqrt(12), down)} · Calmar {ratio(total, maxDd)}
            {b === 0 && a > 0 && rfAnnual === 0 && (
              <span className="block text-xs opacity-80">
                提示：第 6 月为 0% 而其余 11 月均为 +{a}%，12 个月并非完全相同，样本标准差仍非零，因此夏普有定义且偏高；而下行偏差与最大回撤为 0，Sortino 与 Calmar 未定义。
              </span>
            )}
            {rfAnnual > 0 && (
              <span className="block text-xs opacity-80">
                提示：当前扣除年化 {rfAnnual.toFixed(1)}% 无风险利率（月均 {(rfMonthly * 100).toFixed(2)}%）作为目标收益 MAR，观察无风险利率抬升如何压低夏普与 Sortino。
              </span>
            )}
            <svg viewBox="0 0 370 92" className="mt-3 w-full max-w-md h-24 select-none" aria-label="十二个月净值路径图">
              <line x1="24" y1={toY(peakBeforeDip)} x2="356" y2={toY(peakBeforeDip)} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth="1" />
              <path d={path} fill="none" stroke="#0d9488" strokeWidth="2.2" strokeLinejoin="round" />
              <circle cx={toX(5)} cy={toY(navs[5])} r="3" fill="#0d9488" />
              <circle cx={toX(6)} cy={toY(navs[6])} r="3.5" fill="#f43f5e" />
              <text x="20" y={toY(peakBeforeDip) + 3} textAnchor="end" className="fill-slate-400 text-[8px] font-mono">峰</text>
              <text x={toX(6)} y="88" textAnchor="middle" className="fill-rose-500 text-[8px] font-mono">M6</text>
              <text x={toX(12)} y="88" textAnchor="middle" className="fill-slate-400 text-[8px] font-mono">M12</text>
            </svg>
          </>
        );
      }}
    </StudyLab>
  );
}
