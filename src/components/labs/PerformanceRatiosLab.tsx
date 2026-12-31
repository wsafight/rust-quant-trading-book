import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function PerformanceRatiosLab() {
  return (
    <StudyLab title="十二个月的绩效对照（第 6 月固定为 −跌幅，0% 即平盘）" onComplete={() => markLabComplete('06d-performance-ratios')}
      controls={[
        ['其余 11 个月收益 (%)', 0, 6, 2, 0.5],
        ['第六月跌幅 (%)', 0, 50, 12],
      ]}>
      {([a, b]) => {
        const r = Array.from({ length: 12 }, (_, i) => (i === 5 ? -b : a) / 100);
        const mean = r.reduce((v, x) => v + x, 0) / 12;
        const sd = Math.sqrt(r.reduce((v, x) => v + (x - mean) ** 2, 0) / 11);
        const down = b / 100 / Math.sqrt(12);
        // Compute path NAV, true peak-to-trough drawdown, and months needed to recover peak after month 6
        let nav = 1;
        let peak = 1;
        let maxDd = 0;
        let peakBeforeDip = 1;
        let recoveryMonths: number | null = b === 0 ? 0 : null;
        r.forEach((ret, i) => {
          nav *= 1 + ret;
          if (i === 4) peakBeforeDip = peak;
          if (nav > peak) peak = nav;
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
        return (
          <>
            全年 {(100 * total).toFixed(2)}% · 最大回撤 {(maxDd * 100).toFixed(2)}% · 回本：{recoveryText}
            <br />
            夏普 {ratio(mean * Math.sqrt(12), sd)} · Sortino {ratio(mean * Math.sqrt(12), down)} · Calmar {ratio(total, maxDd)}
          </>
        );
      }}
    </StudyLab>
  );
}
