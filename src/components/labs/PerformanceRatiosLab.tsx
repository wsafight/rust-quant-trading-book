import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function PerformanceRatiosLab() {
  return (
    <StudyLab title="十二个月的绩效对照" onComplete={() => markLabComplete('06d-performance-ratios')}
      controls={[
        ['其余月份收益 (%)', 0, 6, 2, 0.5],
        ['第六月跌幅 (%)', 0, 50, 12],
      ]}>
      {([a, b]) => {
        const r = Array.from({ length: 12 }, (_, i) => (i === 5 ? -b : a) / 100);
        const mean = r.reduce((v, x) => v + x, 0) / 12;
        const sd = Math.sqrt(r.reduce((v, x) => v + (x - mean) ** 2, 0) / 11);
        const down = b / 100 / Math.sqrt(12);
        const total = r.reduce((v, x) => v * (1 + x), 1) - 1;
        const ratio = (n: number, d: number) => d > 1e-12 ? (n / d).toFixed(2) : '未定义';
        return <>全年 {(100 * total).toFixed(2)}% · 最大回撤 {b}%<br />夏普 {ratio(mean * Math.sqrt(12), sd)} · Sortino {ratio(mean * Math.sqrt(12), down)} · Calmar {ratio(total, b / 100)}</>;
      }}
    </StudyLab>
  );
}
